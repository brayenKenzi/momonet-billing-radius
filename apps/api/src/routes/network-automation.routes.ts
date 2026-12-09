import { FastifyInstance } from "fastify";
import { libreQosSchema, oltSchema } from "@momonet/shared";
import { prisma } from "../lib/db";
import { encryptSecret } from "../lib/crypto";
import { requirePermission } from "../lib/auth";
import { enqueueGenieTask, listGenieDevices, setGenieWifi } from "../services/genieacs.service";
import { buildOltSnmpScript, testOltSnmp } from "../services/olt.service";
import { generateLibreQosCsv } from "../services/libreqos.service";

export async function registerNetworkAutomationRoutes(app: FastifyInstance) {
  // === GENIEACS (TR-069) ===
  app.get("/api/acs/devices", { preHandler: [requirePermission("acs.view")] }, async (request, reply) => {
    try {
      const q = request.query as { status?: string; search?: string };
      let devices = await listGenieDevices(300);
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
      return reply.code(502).send({
        error: err instanceof Error ? err.message : "Gagal menghubungi GenieACS NBI"
      });
    }
  });

  app.post("/api/acs/devices/:id/summon", { preHandler: [requirePermission("acs.view")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      return await enqueueGenieTask(decodeURIComponent(id), {
        name: "getParameterValues",
        parameterNames: ["InternetGatewayDevice.DeviceInfo.UpTime"]
      });
    } catch (err) {
      return reply.code(502).send({ error: err instanceof Error ? err.message : "Summon gagal" });
    }
  });

  app.post("/api/acs/devices/:id/reboot", { preHandler: [requirePermission("acs.reboot")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      return await enqueueGenieTask(decodeURIComponent(id), { name: "reboot" });
    } catch (err) {
      return reply.code(502).send({ error: err instanceof Error ? err.message : "Reboot gagal" });
    }
  });

  app.post("/api/acs/devices/:id/reset", { preHandler: [requirePermission("acs.reset")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      return await enqueueGenieTask(decodeURIComponent(id), { name: "factoryReset" });
    } catch (err) {
      return reply.code(502).send({ error: err instanceof Error ? err.message : "Factory reset gagal" });
    }
  });

  app.post("/api/acs/devices/:id/wifi", { preHandler: [requirePermission("acs.wifi")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = (request.body || {}) as { band?: "2.4" | "5"; ssid?: string; password?: string };
    try {
      return await setGenieWifi({
        deviceId: decodeURIComponent(id),
        band: body.band === "5" ? "5" : "2.4",
        ssid: body.ssid,
        password: body.password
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
  app.get("/api/olt", { preHandler: [requirePermission("ftth.view")] }, async () => {
    return prisma.olt.findMany({ orderBy: { name: "asc" } });
  });

  app.post("/api/olt", { preHandler: [requirePermission("ftth.create")] }, async (request, reply) => {
    const parsed = oltSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Data OLT tidak valid" });
    return reply.code(201).send(await prisma.olt.create({ data: parsed.data }));
  });

  app.put("/api/olt/:id", { preHandler: [requirePermission("ftth.update")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = oltSchema.partial().safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Data OLT tidak valid" });
    return prisma.olt.update({ where: { id }, data: parsed.data });
  });

  app.delete("/api/olt/:id", { preHandler: [requirePermission("ftth.delete")] }, async (request) => {
    const { id } = request.params as { id: string };
    await prisma.olt.delete({ where: { id } });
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
