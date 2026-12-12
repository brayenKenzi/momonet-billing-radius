import { FastifyInstance } from "fastify";
import { libreQosSchema, oltSchema } from "@momonet/shared";
import { prisma } from "../lib/db";
import { encryptSecret } from "../lib/crypto";
import { getEffectiveTenantId, requirePermission } from "../lib/auth";
import { enqueueGenieTask, listGenieDevices, setGenieWifi } from "../services/genieacs.service";
import { buildOltSnmpScript, testOltSnmp } from "../services/olt.service";
import { generateLibreQosCsv } from "../services/libreqos.service";
import {
  getNmsOnuDetail,
  getNmsOverview,
  getNmsRuntimeConfig,
  restartNmsOnu,
  syncNmsDelta,
  testNmsConnection,
  updateNmsRuntimeConfig
} from "../services/nms.service";

export async function registerNetworkAutomationRoutes(app: FastifyInstance) {
  // === GENIEACS (TR-069) ===
  app.get("/api/acs/devices", { preHandler: [requirePermission("acs.view")] }, async (request, reply) => {
    const tenantId = getEffectiveTenantId(request);
    try {
      const q = request.query as { status?: string; search?: string };
      let devices = await listGenieDevices(300, tenantId);
      if (q.status === "ONLINE") devices = devices.filter((d) => d.online);
      else if (q.status === "OFFLINE") devices = devices.filter((d) => !d.online);
      if (q.search) {
        const s = q.search.toLowerCase();
        devices = devices.filter(
          (d) =>
            d.id.toLowerCase().includes(s) ||
            d.serialNumber.toLowerCase().includes(s) ||
            (d.pppoeUsername || "").toLowerCase().includes(s) ||
            (d.ssid24 || "").toLowerCase().includes(s)
        );
      }
      return devices;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menghubungi GenieACS NBI";
      if (msg.includes("belum dikonfigurasi")) {
        return [];
      }
      return reply.code(502).send({ error: msg });
    }
  });

  app.post("/api/acs/devices/:id/summon", { preHandler: [requirePermission("acs.view")] }, async (request, reply) => {
    const tenantId = getEffectiveTenantId(request);
    const { id } = request.params as { id: string };
    try {
      return await enqueueGenieTask(
        decodeURIComponent(id),
        {
          name: "getParameterValues",
          parameterNames: ["InternetGatewayDevice.DeviceInfo.UpTime"]
        },
        tenantId
      );
    } catch (err) {
      return reply.code(502).send({ error: err instanceof Error ? err.message : "Summon gagal" });
    }
  });

  app.post("/api/acs/devices/:id/reboot", { preHandler: [requirePermission("acs.reboot")] }, async (request, reply) => {
    const tenantId = getEffectiveTenantId(request);
    const { id } = request.params as { id: string };
    try {
      return await enqueueGenieTask(decodeURIComponent(id), { name: "reboot" }, tenantId);
    } catch (err) {
      return reply.code(502).send({ error: err instanceof Error ? err.message : "Reboot gagal" });
    }
  });

  app.post("/api/acs/devices/:id/reset", { preHandler: [requirePermission("acs.reset")] }, async (request, reply) => {
    const tenantId = getEffectiveTenantId(request);
    const { id } = request.params as { id: string };
    try {
      return await enqueueGenieTask(decodeURIComponent(id), { name: "factoryReset" }, tenantId);
    } catch (err) {
      return reply.code(502).send({ error: err instanceof Error ? err.message : "Factory reset gagal" });
    }
  });

  app.post("/api/acs/devices/:id/wifi", { preHandler: [requirePermission("acs.wifi")] }, async (request, reply) => {
    const tenantId = getEffectiveTenantId(request);
    const { id } = request.params as { id: string };
    const body = (request.body || {}) as { band?: "2.4" | "5"; ssid?: string; password?: string };
    try {
      return await setGenieWifi({
        deviceId: decodeURIComponent(id),
        band: body.band === "5" ? "5" : "2.4",
        ssid: body.ssid,
        password: body.password,
        tenantId
      });
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "Update Wi-Fi gagal" });
    }
  });

  app.post("/api/acs/devices/:id/link", { preHandler: [requirePermission("acs.view")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = (request.body || {}) as { subscriptionId: string };
    if (!body.subscriptionId) return reply.code(400).send({ error: "subscriptionId wajib diisi" });
    await prisma.subscription.update({
      where: { id: body.subscriptionId },
      data: { acsDeviceId: decodeURIComponent(id) }
    });
    return { ok: true };
  });

  // === OLT SNMP ===
  app.get("/api/olt", { preHandler: [requirePermission("ftth.view")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    return prisma.olt.findMany({ where: { tenantId }, orderBy: { name: "asc" } });
  });

  app.post("/api/olt", { preHandler: [requirePermission("ftth.create")] }, async (request, reply) => {
    const tenantId = getEffectiveTenantId(request);
    const parsed = oltSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Data OLT tidak valid" });
    return reply.code(201).send(await prisma.olt.create({ data: { ...parsed.data, tenantId } }));
  });

  app.put("/api/olt/:id", { preHandler: [requirePermission("ftth.update")] }, async (request, reply) => {
    const tenantId = getEffectiveTenantId(request);
    const { id } = request.params as { id: string };
    const parsed = oltSchema.partial().safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Data OLT tidak valid" });
    const existing = await prisma.olt.findFirst({ where: { id, tenantId } });
    if (!existing) return reply.code(404).send({ error: "OLT tidak ditemukan" });
    return prisma.olt.update({ where: { id }, data: parsed.data });
  });

  app.delete("/api/olt/:id", { preHandler: [requirePermission("ftth.delete")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    const { id } = request.params as { id: string };
    await prisma.olt.deleteMany({ where: { id, tenantId } });
    return { ok: true };
  });

  app.post("/api/olt/:id/test-snmp", { preHandler: [requirePermission("ftth.view")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const olt = await prisma.olt.findUnique({ where: { id } });
    if (!olt) return reply.code(404).send({ error: "OLT tidak ditemukan" });
    return testOltSnmp({
      remoteIp: olt.remoteIp,
      snmpPort: olt.snmpPort,
      communityRead: olt.communityRead
    });
  });

  app.get("/api/olt/:id/script", { preHandler: [requirePermission("ftth.view")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const olt = await prisma.olt.findUnique({ where: { id } });
    if (!olt) return reply.code(404).send({ error: "OLT tidak ditemukan" });
    return {
      olt: olt.name,
      script: buildOltSnmpScript({
        vendor: olt.vendor,
        communityRead: olt.communityRead,
        communityWrite: olt.communityWrite
      })
    };
  });

  // === NMS TERINTEGRASI (ADT MONITORING 8080 + LINTAS SINKRON) ===
  app.get("/api/nms/config", { preHandler: [requirePermission("ftth.view")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    const cfg = await getNmsRuntimeConfig(tenantId);
    return {
      nmsUrl: cfg.url,
      nmsUsername: cfg.username,
      hasPassword: cfg.hasPassword,
      syncEnabled: cfg.syncEnabled,
      syncIntervalMin: cfg.syncIntervalMin,
      lastSyncAt: cfg.lastSyncAt,
      lastSyncStatus: cfg.lastSyncStatus
    };
  });

  app.put("/api/nms/config", { preHandler: [requirePermission("ftth.update")] }, async (request, reply) => {
    const tenantId = getEffectiveTenantId(request);
    const body = (request.body || {}) as {
      nmsUrl?: string;
      nmsUsername?: string;
      nmsPassword?: string;
      syncEnabled?: boolean;
      syncIntervalMin?: number;
    };
    try {
      await updateNmsRuntimeConfig(
        {
          nmsUrl: body.nmsUrl || "",
          nmsUsername: body.nmsUsername || "",
          nmsPassword: body.nmsPassword,
          nmsSyncEnabled: body.syncEnabled,
          nmsSyncIntervalMin: body.syncIntervalMin
        },
        tenantId
      );
      return { ok: true };
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "Konfigurasi NMS tidak valid" });
    }
  });

  app.post("/api/nms/test", { preHandler: [requirePermission("ftth.view")] }, async (request, reply) => {
    const body = (request.body || {}) as {
      nmsUrl?: string;
      nmsUsername?: string;
      nmsPassword?: string;
    };
    try {
      return await testNmsConnection(body);
    } catch (err) {
      return reply.code(502).send({ error: err instanceof Error ? err.message : "Koneksi ke NMS gagal" });
    }
  });

  app.post("/api/nms/sync", { preHandler: [requirePermission("ftth.update")] }, async (request, reply) => {
    const tenantId = getEffectiveTenantId(request);
    try {
      if (tenantId !== "default") {
        const cfg = await getNmsRuntimeConfig(tenantId);
        if (!cfg.url) {
          return { ok: true, skippedNoChange: true, totalOnu: 0 };
        }
      }
      return await syncNmsDelta({ force: true });
    } catch (err) {
      return reply.code(502).send({ error: err instanceof Error ? err.message : "Sinkronisasi NMS gagal" });
    }
  });

  app.get("/api/nms/overview", { preHandler: [requirePermission("ftth.view")] }, async (request, reply) => {
    const tenantId = getEffectiveTenantId(request);
    try {
      return await getNmsOverview(tenantId);
    } catch (err) {
      return reply.code(500).send({ error: err instanceof Error ? err.message : "Gagal memuat ringkasan NMS" });
    }
  });

  app.get("/api/nms/onus", { preHandler: [requirePermission("ftth.view")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    const q = request.query as {
      oltHost?: string;
      status?: string;
      signal?: string;
      billing?: string;
      search?: string;
      page?: string;
      pageSize?: string;
    };
    const page = Math.max(1, Number(q.page || 1));
    const pageSize = Math.min(100, Math.max(10, Number(q.pageSize || 50)));

    const where: Record<string, unknown> = { tenantId };
    if (q.oltHost) where.oltHost = q.oltHost;
    if (q.status === "Online" || q.status === "Offline") where.status = q.status;
    if (q.signal === "WEAK") where.rxPower = { lt: -25 };
    if (q.billing === "MATCHED") where.subscriptionId = { not: null };
    else if (q.billing === "UNMATCHED") where.subscriptionId = null;

    if (q.search && q.search.trim()) {
      const s = q.search.trim();
      where.OR = [
        { onuName: { contains: s, mode: "insensitive" } },
        { macAddress: { contains: s, mode: "insensitive" } },
        { pppoeUsername: { contains: s, mode: "insensitive" } },
        { onuIndex: { contains: s, mode: "insensitive" } },
        { pppoeAddress: { contains: s, mode: "insensitive" } },
        { oltName: { contains: s, mode: "insensitive" } }
      ];
    }

    const [total, rows] = await Promise.all([
      prisma.nmsOnuCache.count({ where }),
      prisma.nmsOnuCache.findMany({
        where,
        orderBy: [{ status: "desc" }, { oltName: "asc" }, { onuName: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize
      })
    ]);

    const subIds = [...new Set(rows.map((r) => r.subscriptionId).filter((id): id is string => Boolean(id)))];
    const subs = subIds.length
      ? await prisma.subscription.findMany({
          where: { id: { in: subIds } },
          select: {
            id: true,
            serviceNumber: true,
            username: true,
            status: true,
            customer: { select: { name: true, phone: true } },
            profile: { select: { name: true } }
          }
        })
      : [];
    const subById = new Map(subs.map((s) => [s.id, s]));

    return {
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      items: rows.map((row) => {
        const sub = row.subscriptionId ? subById.get(row.subscriptionId) || null : null;
        return {
          ...row,
          billingSubscription: sub
        };
      })
    };
  });

  app.get("/api/nms/onu/detail", { preHandler: [requirePermission("ftth.view")] }, async (request, reply) => {
    const tenantId = getEffectiveTenantId(request);
    const q = request.query as { host?: string; mac?: string; index?: string; days?: string };
    if (!q.host || !q.mac || !q.index) {
      return reply.code(400).send({ error: "Parameter host, mac, dan index wajib diisi" });
    }
    try {
      const detail = await getNmsOnuDetail(q.host, q.mac, q.index, q.days || "1");
      const cached = await prisma.nmsOnuCache.findFirst({
        where: { tenantId, oltHost: q.host, macAddress: q.mac.toUpperCase(), onuIndex: q.index }
      });
      const sub = cached?.subscriptionId
        ? await prisma.subscription.findUnique({
            where: { id: cached.subscriptionId },
            select: {
              id: true,
              serviceNumber: true,
              username: true,
              status: true,
              customer: { select: { name: true, phone: true } },
              profile: { select: { name: true } }
            }
          })
        : null;
      return { ...detail, billingSubscription: sub };
    } catch (err) {
      return reply.code(502).send({ error: err instanceof Error ? err.message : "Gagal memuat detail ONU" });
    }
  });

  app.post("/api/nms/onu/restart", { preHandler: [requirePermission("ftth.update")] }, async (request, reply) => {
    const body = (request.body || {}) as { host?: string; mac?: string; index?: string };
    if (!body.host || !body.mac || !body.index) {
      return reply.code(400).send({ error: "host, mac, dan index ONU wajib diisi" });
    }
    try {
      return await restartNmsOnu({
        host: body.host,
        mac: body.mac,
        index: body.index,
        actorName: request.authUser?.fullName || "Admin",
        ipAddress: request.ip
      });
    } catch (err) {
      return reply.code(502).send({ error: err instanceof Error ? err.message : "Gagal restart ONU via NMS" });
    }
  });

  // === LIBREQOS ===
  app.get("/api/libreqos/config", { preHandler: [requirePermission("router.view")] }, async () => {
    const cfg = await prisma.libreQosSetting.upsert({
      where: { id: "default" },
      update: {},
      create: { id: "default" }
    });
    return { ...cfg, apiKeyEnc: undefined, hasApiKey: Boolean(cfg.apiKeyEnc) };
  });

  app.put("/api/libreqos/config", { preHandler: [requirePermission("router.script")] }, async (request, reply) => {
    const parsed = libreQosSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Konfigurasi LibreQoS tidak valid" });
    const data: Record<string, unknown> = {
      enabled: parsed.data.enabled,
      mode: parsed.data.mode,
      apiUrl: parsed.data.apiUrl || null,
      defaultParentNode: parsed.data.defaultParentNode,
      disableMikrotikQueue: parsed.data.disableMikrotikQueue
    };
    if (parsed.data.apiKey && parsed.data.apiKey.trim()) {
      data.apiKeyEnc = encryptSecret(parsed.data.apiKey.trim());
    }
    return prisma.libreQosSetting.upsert({
      where: { id: "default" },
      update: data,
      create: { id: "default", ...data }
    });
  });

  app.get("/api/libreqos/csv", { preHandler: [requirePermission("router.view")] }, async () => {
    return generateLibreQosCsv();
  });

  app.post("/api/libreqos/sync", { preHandler: [requirePermission("router.script")] }, async () => {
    const out = await generateLibreQosCsv();
    await prisma.libreQosSetting.update({
      where: { id: "default" },
      data: {
        lastSyncAt: new Date(),
        lastSyncCount: out.count,
        lastSyncStatus: out.doubleShapingRisk ? "SYNCED_WITH_DOUBLE_SHAPING_WARNING" : "SYNCED_OK"
      }
    });
    return out;
  });
}
