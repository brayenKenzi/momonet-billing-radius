import crypto from "crypto";
import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { odcSchema, odpSchema, ticketSchema } from "@momonet/shared";
import { prisma } from "../lib/db";
import { decryptSecret, encryptSecret, hashToken, signJwt, verifyJwt } from "../lib/crypto";
import { getEffectiveTenantId, requireAuth, requirePermission } from "../lib/auth";
import { createRateLimiter } from "../lib/rate-limit";
import { computeTicketSlaMinutes, sendTelegramAlert } from "../services/telegram.service";
import { buildTicketVariables, createAndEnqueueWaLog, queueTriggerNotification } from "../services/fonnte.service";
import {
  createTripayClientTopup,
  createTripayTransaction,
  getTripayChannels,
  getTripayPpobChannels
} from "../services/tripay.service";
import { listGenieDevices, setGenieWifi } from "../services/genieacs.service";
import { listOnlineSessions } from "../services/radius-sync.service";

const geocodeCache = new Map<string, { expiresAt: number; data: unknown[] }>();

function parseCoords(raw: string | null | undefined): [number, number] | null {
  if (!raw) return null;
  const parts = raw.split(",").map((s) => Number(s.trim()));
  if (parts.length !== 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) return null;
  return [parts[0], parts[1]];
}

async function requireClientAuth(request: FastifyRequest, reply: FastifyReply) {
  const bearer = request.headers.authorization?.startsWith("Bearer ")
    ? request.headers.authorization.slice(7).trim()
    : null;
  if (!bearer) {
    reply.code(401).send({ error: "Token pelanggan diperlukan" });
    return null;
  }
  const decoded = verifyJwt(bearer);
  if (!decoded || decoded.kind !== "CLIENT" || typeof decoded.customerId !== "string") {
    reply.code(401).send({ error: "Sesi Portal Pelanggan tidak valid" });
    return null;
  }
  return decoded.customerId;
}

export async function registerPortalTicketFtthRoutes(app: FastifyInstance) {
  // === TIKET GANGGUAN & BOT TELEGRAM ===
  app.get("/api/tickets", { preHandler: [requirePermission("tiket.view")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    const rows = await prisma.ticket.findMany({
      where: { tenantId },
      include: { customer: true, replies: { orderBy: { createdAt: "asc" } } },
      orderBy: { createdAt: "desc" },
      take: 200
    });
    return rows.map((t) => ({
      ...t,
      sla: computeTicketSlaMinutes(t.createdAt, t.respondedAt, t.resolvedAt)
    }));
  });

  app.post("/api/tickets", { preHandler: [requirePermission("tiket.create")] }, async (request, reply) => {
    const tenantId = getEffectiveTenantId(request);
    const parsed = ticketSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Data tiket tidak valid" });
    const customer = await prisma.customer.findUnique({
      where: { id: parsed.data.customerId },
      include: { subscriptions: { take: 1, orderBy: { createdAt: "desc" } } }
    });
    if (!customer) return reply.code(404).send({ error: "Pelanggan tidak ditemukan" });

    const ticketNumber = `TKT-${Date.now().toString().slice(-6)}`;
    const created = await prisma.ticket.create({
      data: {
        tenantId,
        ticketNumber,
        customerId: customer.id,
        title: parsed.data.title,
        description: parsed.data.description || null,
        priority: parsed.data.priority,
        technician: parsed.data.technician || null,
        createdBy: request.authUser?.fullName || "Admin",
        status: "BARU"
      },
      include: { customer: true }
    });

    await sendTelegramAlert(
      `*Tiket Baru ${ticketNumber}*\nPelanggan: ${customer.name} (${customer.phone})\nJudul: ${created.title}\nPrioritas: ${created.priority}`
    ).catch(() => null);

    await queueTriggerNotification({
      triggerType: "TIKET_MASUK",
      phone: customer.phone,
      variables: buildTicketVariables({
        ticketNumber,
        serviceNumber: customer.subscriptions[0]?.serviceNumber || "-",
        title: created.title,
        description: created.description,
        customerName: customer.name,
        phone: customer.phone,
        address: customer.address,
        status: created.status,
        createdAt: created.createdAt
      })
    }).catch(() => null);

    return reply.code(201).send(created);
  });

  app.put("/api/tickets/:id/status", { preHandler: [requirePermission("tiket.update")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = (request.body || {}) as {
      status: string;
      technician?: string;
      note?: string;
      scheduledAt?: string;
    };
    const existing = await prisma.ticket.findUnique({
      where: { id },
      include: { customer: { include: { subscriptions: { take: 1, orderBy: { createdAt: "desc" } } } } }
    });
    if (!existing) return reply.code(404).send({ error: "Tiket tidak ditemukan" });

    const now = new Date();
    const updated = await prisma.ticket.update({
      where: { id },
      data: {
        status: body.status,
        technician: body.technician ?? existing.technician,
        respondedAt: existing.respondedAt || (body.status !== "BARU" ? now : null),
        resolvedAt: body.status === "SELESAI" ? now : existing.resolvedAt
      },
      include: { customer: true }
    });

    if (body.note) {
      await prisma.ticketReply.create({
        data: {
          ticketId: id,
          senderName: request.authUser?.fullName || "Admin",
          senderType: "ADMIN",
          message: body.note
        }
      });
    }

    const isScheduled = Boolean(body.scheduledAt) || body.status.toUpperCase() === "DIJADWALKAN";
    await queueTriggerNotification({
      triggerType: isScheduled ? "JADWAL_TIKET" : "UPDATE_TIKET",
      phone: existing.customer.phone,
      variables: buildTicketVariables({
        ticketNumber: existing.ticketNumber,
        serviceNumber: existing.customer.subscriptions[0]?.serviceNumber || "-",
        title: existing.title,
        description: body.note || existing.description || "-",
        customerName: existing.customer.name,
        phone: existing.customer.phone,
        address: existing.customer.address,
        status: body.status,
        createdAt: existing.createdAt,
        updatedAt: now,
        scheduledAt: body.scheduledAt || (body.technician ? `Teknisi: ${body.technician}` : undefined)
      })
    }).catch(() => null);

    return updated;
  });

  app.post("/api/tickets/:id/reply", { preHandler: [requirePermission("tiket.update")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = (request.body || {}) as { message?: string };
    if (!body.message?.trim()) return reply.code(400).send({ error: "Pesan balasan wajib diisi" });
    const ticket = await prisma.ticket.findUnique({ where: { id } });
    if (!ticket) return reply.code(404).send({ error: "Tiket tidak ditemukan" });
    const created = await prisma.ticketReply.create({
      data: {
        ticketId: id,
        senderName: request.authUser?.fullName || "Admin",
        senderType: "ADMIN",
        message: body.message.trim()
      }
    });
    if (!ticket.respondedAt) {
      await prisma.ticket.update({ where: { id }, data: { respondedAt: new Date() } });
    }
    return reply.code(201).send(created);
  });

  app.post("/api/tickets/telegram-test", { preHandler: [requirePermission("tiket.update")] }, async (request, reply) => {
    const body = (request.body || {}) as { telegramGroupId?: string; telegramBotToken?: string };
    if (body.telegramGroupId || body.telegramBotToken) {
      const updateData: Record<string, string> = {};
      if (body.telegramGroupId) updateData.telegramGroupId = body.telegramGroupId;
      if (body.telegramBotToken) updateData.telegramBotTokenEnc = encryptSecret(body.telegramBotToken);
      await prisma.systemSetting.upsert({
        where: { id: "default" },
        update: updateData,
        create: { id: "default", ...updateData }
      });
    }
    const sys = await prisma.systemSetting.findUnique({ where: { id: "default" } });
    const res = await sendTelegramAlert(`Tes koneksi Bot Telegram Teknisi ${sys?.companyName || "Billing ISP"} berhasil.`);
    if (!res.ok) return reply.code(400).send({ error: res.error });
    return { ok: true };
  });

  // === ODC, ODP & MAP FTTH ===
  app.get("/api/odc", { preHandler: [requirePermission("ftth.view")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    return prisma.odc.findMany({
      where: { tenantId },
      include: { region: true, _count: { select: { odps: true } } },
      orderBy: { code: "asc" }
    });
  });

  app.post("/api/odc", { preHandler: [requirePermission("ftth.create")] }, async (request, reply) => {
    const tenantId = getEffectiveTenantId(request);
    const parsed = odcSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Data ODC tidak valid" });
    return reply.code(201).send(await prisma.odc.create({ data: { ...parsed.data, tenantId } }));
  });

  app.get("/api/odp", { preHandler: [requirePermission("ftth.view")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    const rows = await prisma.odp.findMany({
      where: { tenantId },
      include: { region: true, odc: true },
      orderBy: { code: "asc" }
    });
    return rows.map((o) => ({
      ...o,
      freePort: Math.max(0, o.totalPort - o.usedPort),
      occupancyPct: o.totalPort > 0 ? Math.round((o.usedPort / o.totalPort) * 100) : 0
    }));
  });

  app.post("/api/odp", { preHandler: [requirePermission("ftth.create")] }, async (request, reply) => {
    const tenantId = getEffectiveTenantId(request);
    const parsed = odpSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Data ODP tidak valid" });
    return reply.code(201).send(await prisma.odp.create({ data: { ...parsed.data, tenantId } }));
  });

  app.put("/api/odp/:id", { preHandler: [requirePermission("ftth.update")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = odpSchema.partial().safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Data ODP tidak valid" });
    return prisma.odp.update({ where: { id }, data: parsed.data });
  });

  app.delete("/api/odp/:id", { preHandler: [requirePermission("ftth.delete")] }, async (request) => {
    const { id } = request.params as { id: string };
    await prisma.odp.delete({ where: { id } });
    return { ok: true };
  });

  app.get("/api/map/geocode", { preHandler: [requireAuth] }, async (request, reply) => {
    const q = String(((request.query as { q?: string }).q || "")).trim();
    if (q.length < 2 || q.length > 120) {
      return reply.code(400).send({ error: "Kata kunci wilayah minimal 2 karakter" });
    }
    const cacheKey = q.toLowerCase();
    const cached = geocodeCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&countrycodes=id&limit=6&q=${encodeURIComponent(q)}`;
      const resp = await fetch(url, {
        headers: {
          "User-Agent": "IspBillingSystem/1.0",
          "Accept-Language": "id"
        },
        signal: AbortSignal.timeout(5000)
      });
      if (!resp.ok) {
        return reply.code(502).send({ error: "Layanan pencarian wilayah sedang sibuk" });
      }
      const rows = (await resp.json()) as Array<{
        display_name?: string;
        name?: string;
        lat?: string;
        lon?: string;
        boundingbox?: [string, string, string, string];
        type?: string;
      }>;
      const results = rows
        .map((r) => {
          const lat = Number(r.lat);
          const lng = Number(r.lon);
          if (Number.isNaN(lat) || Number.isNaN(lng)) return null;
          const bbox =
            Array.isArray(r.boundingbox) && r.boundingbox.length === 4
              ? ([
                  Number(r.boundingbox[0]),
                  Number(r.boundingbox[1]),
                  Number(r.boundingbox[2]),
                  Number(r.boundingbox[3])
                ] as [number, number, number, number])
              : null;
          const displayName = r.display_name || r.name || `${lat}, ${lng}`;
          const shortName = displayName.split(",").slice(0, 2).join(", ").trim();
          return {
            displayName,
            shortName,
            lat,
            lng,
            boundingBox: bbox,
            type: r.type || "place"
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (geocodeCache.size >= 200) {
        const oldestKey = geocodeCache.keys().next().value;
        if (oldestKey) geocodeCache.delete(oldestKey);
      }
      geocodeCache.set(cacheKey, {
        expiresAt: Date.now() + 5 * 60 * 1000,
        data: results
      });
      return results;
    } catch {
      return reply.code(502).send({ error: "Gagal menghubungi layanan pencarian wilayah" });
    }
  });

  app.get("/api/map/pelanggan", { preHandler: [requirePermission("ftth.view")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    const [subs, onlineSessions, nmsOnus] = await Promise.all([
      prisma.subscription.findMany({
        where: { tenantId },
        include: { customer: true, profile: true, region: true, nas: true }
      }),
      listOnlineSessions(10000).catch(() => []),
      prisma.nmsOnuCache
        .findMany({
          where: {
            tenantId,
            OR: [{ subscriptionId: { not: null } }, { pppoeUsername: { not: null } }]
          },
          select: {
            subscriptionId: true,
            pppoeUsername: true,
            status: true,
            rxPower: true,
            oltName: true
          }
        })
        .catch(() => [])
    ]);

    const sessionByUser = new Map<string, (typeof onlineSessions)[number]>();
    for (const sess of onlineSessions) {
      if (sess.username) {
        sessionByUser.set(String(sess.username).toLowerCase(), sess);
      }
    }

    const nmsBySubId = new Map<string, (typeof nmsOnus)[number]>();
    const nmsByUser = new Map<string, (typeof nmsOnus)[number]>();
    for (const onu of nmsOnus) {
      if (onu.subscriptionId) nmsBySubId.set(onu.subscriptionId, onu);
      if (onu.pppoeUsername) nmsByUser.set(onu.pppoeUsername.toLowerCase(), onu);
    }

    return subs
      .map((s) => {
        const userKey = s.username.toLowerCase();
        const sess = sessionByUser.get(userKey);
        const onu = nmsBySubId.get(s.id) || nmsByUser.get(userKey);
        return {
          id: s.id,
          serviceNumber: s.serviceNumber,
          username: s.username,
          customerName: s.customer.name,
          phone: s.customer.phone,
          profileName: s.profile.name,
          profilePrice: s.profile.price,
          profileColor: s.profile.color || "#007BFF",
          nasName: s.nas.name,
          status: s.status,
          installDate: s.installDate,
          activeDate: s.activeDate,
          isolateDate: s.isolateDate,
          address: s.installAddress,
          regionId: s.regionId || null,
          regionName: s.region?.name || null,
          isOnline: Boolean(sess),
          activeIp: sess?.framed_ip ? String(sess.framed_ip) : s.staticIp || null,
          nmsStatus: onu?.status || null,
          nmsRxPower: onu?.rxPower ?? null,
          oltName: onu?.oltName || null,
          coords: parseCoords(s.coordinates || s.customer.coordinates)
        };
      })
      .filter((x) => x.coords !== null);
  });

  app.get("/api/map/pelanggan/:id/detail", { preHandler: [requirePermission("ftth.view")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const sub = await prisma.subscription.findUnique({
      where: { id },
      include: {
        customer: true,
        profile: true,
        nas: {
          select: {
            id: true,
            name: true,
            ipAddress: true,
            snmpStatus: true
          }
        },
        region: true,
        mitra: {
          select: { id: true, name: true }
        },
        invoices: {
          where: { status: "UNPAID" },
          orderBy: { dueDate: "asc" },
          take: 5,
          select: {
            id: true,
            invoiceNumber: true,
            totalAmount: true,
            status: true,
            dueDate: true
          }
        }
      }
    });

    if (!sub) {
      return reply.code(404).send({ error: "Pelanggan tidak ditemukan" });
    }

    let genieError: string | null = null;
    const [onlineSessions, nmsOnu, genieDevices] = await Promise.all([
      listOnlineSessions(1000).catch(() => []),
      prisma.nmsOnuCache
        .findFirst({
          where: {
            tenantId: sub.tenantId,
            OR: [
              { subscriptionId: sub.id },
              { pppoeUsername: { equals: sub.username, mode: "insensitive" } }
            ]
          },
          orderBy: { updatedAt: "desc" }
        })
        .catch(() => null),
      listGenieDevices(400, sub.tenantId).catch((err) => {
        genieError = err instanceof Error ? err.message : "GenieACS tidak terjangkau";
        return null;
      })
    ]);

    const userLower = sub.username.toLowerCase();
    const matchedSession = onlineSessions.find(
      (sess) => String(sess.username || "").toLowerCase() === userLower
    );

    const matchedGenie = Array.isArray(genieDevices)
      ? genieDevices.find((d) => {
          if (sub.acsDeviceId && d.id === sub.acsDeviceId) return true;
          return d.pppoeUsername?.toLowerCase() === userLower;
        }) || null
      : null;

    const coords = parseCoords(sub.coordinates || sub.customer.coordinates);

    return {
      subscription: {
        id: sub.id,
        serviceNumber: sub.serviceNumber,
        username: sub.username,
        status: sub.status,
        serviceCategory: sub.serviceCategory,
        billingType: sub.billingType,
        billingCycle: sub.billingCycle,
        installAddress: sub.installAddress,
        coordinates: sub.coordinates || sub.customer.coordinates || null,
        coords,
        staticIp: sub.staticIp,
        macAddress: sub.macAddress,
        activeDate: sub.activeDate,
        isolateDate: sub.isolateDate,
        acsDeviceId: sub.acsDeviceId,
        note: sub.note,
        customer: {
          id: sub.customer.id,
          name: sub.customer.name,
          phone: sub.customer.phone,
          email: sub.customer.email,
          address: sub.customer.address
        },
        profile: {
          id: sub.profile.id,
          name: sub.profile.name,
          price: sub.profile.price,
          rateLimit: sub.profile.rateLimit
        },
        nas: sub.nas,
        region: sub.region,
        mitra: sub.mitra,
        unpaidInvoices: sub.invoices
      },
      radiusSession: matchedSession
        ? {
            online: true,
            activeIp: matchedSession.framed_ip ? String(matchedSession.framed_ip) : null,
            macAddress: matchedSession.mac_address ? String(matchedSession.mac_address) : null,
            nasIp: matchedSession.nas_ip ? String(matchedSession.nas_ip) : null,
            sessionTime: matchedSession.acctsessiontime ? Number(matchedSession.acctsessiontime) : 0,
            inputOctets: matchedSession.acctinputoctets ? Number(matchedSession.acctinputoctets) : 0,
            outputOctets: matchedSession.acctoutputoctets ? Number(matchedSession.acctoutputoctets) : 0,
            startedAt: matchedSession.acctstarttime || null
          }
        : {
            online: false,
            activeIp: sub.staticIp || null,
            macAddress: sub.macAddress || null,
            nasIp: null,
            sessionTime: 0,
            inputOctets: 0,
            outputOctets: 0,
            startedAt: null
          },
      nmsOnu: nmsOnu
        ? {
            oltHost: nmsOnu.oltHost,
            oltName: nmsOnu.oltName,
            onuIndex: nmsOnu.onuIndex,
            onuName: nmsOnu.onuName,
            macAddress: nmsOnu.macAddress,
            status: nmsOnu.status,
            rxPower: nmsOnu.rxPower,
            rxDrop: nmsOnu.rxDrop,
            pppoeUsername: nmsOnu.pppoeUsername,
            pppoeAddress: nmsOnu.pppoeAddress,
            pppoeUptime: nmsOnu.pppoeUptime,
            routerName: nmsOnu.routerName,
            rxBps: nmsOnu.rxBps,
            txBps: nmsOnu.txBps,
            lastSeenAt: nmsOnu.lastSeenAt,
            updatedAt: nmsOnu.updatedAt
          }
        : null,
      genieDevice: matchedGenie
        ? {
            id: matchedGenie.id,
            serialNumber: matchedGenie.serialNumber,
            manufacturer: matchedGenie.manufacturer,
            productClass: matchedGenie.productClass,
            online: matchedGenie.online,
            rxPower: matchedGenie.rxPower,
            temperature: matchedGenie.temperature,
            uptimeSec: matchedGenie.uptimeSec,
            pppoeUsername: matchedGenie.pppoeUsername,
            pppoeIp: matchedGenie.pppoeIp,
            tr069Ip: matchedGenie.tr069Ip,
            ssid24: matchedGenie.ssid24,
            ssid5: matchedGenie.ssid5,
            lastInform: matchedGenie.lastInform,
            tags: matchedGenie.tags
          }
        : null,
      genieError,
      syncedAt: new Date().toISOString()
    };
  });

  app.get("/api/map/odp", { preHandler: [requirePermission("ftth.view")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    const odps = await prisma.odp.findMany({ where: { tenantId }, include: { region: true } });
    return odps
      .map((o) => ({
        id: o.id,
        code: o.code,
        totalPort: o.totalPort,
        usedPort: o.usedPort,
        location: o.location,
        regionId: o.regionId || null,
        regionName: o.region?.name || null,
        coords: parseCoords(o.coordinates)
      }))
      .filter((x) => x.coords !== null);
  });

  // === HMAC API KEYS (/setting Tab 5) ===
  app.get("/api/api-keys", { preHandler: [requirePermission("setting.manage")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    const rows = await prisma.apiKey.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" } });
    return rows.map((r) => ({ ...r, secretEnc: undefined, secretMasked: "••••••••" }));
  });

  app.post("/api/api-keys", { preHandler: [requirePermission("setting.manage")] }, async (request, reply) => {
    const tenantId = getEffectiveTenantId(request);
    const body = (request.body || {}) as { name: string; whitelistIp?: string };
    if (!body.name) return reply.code(400).send({ error: "Nama API Key wajib diisi" });
    const apiKey = `mk_${crypto.randomBytes(12).toString("hex")}`;
    const plainSecret = crypto.randomBytes(24).toString("hex");
    const created = await prisma.apiKey.create({
      data: {
        tenantId,
        name: body.name,
        apiKey,
        secretEnc: encryptSecret(plainSecret),
        whitelistIp: body.whitelistIp || null
      }
    });
    return reply.code(201).send({ ...created, secretEnc: undefined, plainSecret });
  });

  app.delete("/api/api-keys/:id", { preHandler: [requirePermission("setting.manage")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    const { id } = request.params as { id: string };
    await prisma.apiKey.deleteMany({ where: { id, tenantId } });
    return { ok: true };
  });

  // === PORTAL PELANGGAN REST API (/api/rest/v1/client/*) ===
  app.post(
    "/api/rest/v1/client/request-otp",
    {
      preHandler: [
        createRateLimiter({ keyPrefix: "client_otp", maxRequests: 5, windowSeconds: 900 })
      ]
    },
    async (request, reply) => {
    const body = (request.body || {}) as { identifier?: string };
    const idf = (body.identifier || "").trim();
    if (!idf) return reply.code(400).send({ error: "Masukkan No. HP atau No. Layanan" });

    const sub = await prisma.subscription.findFirst({
      where: {
        OR: [{ serviceNumber: idf }, { customer: { phone: { contains: idf.slice(-8) } } }]
      },
      include: { customer: true }
    });
    if (!sub) return reply.code(404).send({ error: "Pelanggan tidak ditemukan" });

    const otpCode = String(Math.floor(100000 + Math.random() * 900000));
    await prisma.clientOtp.create({
      data: {
        customerId: sub.customerId,
        phone: sub.customer.phone,
        codeHash: hashToken(otpCode),
        expiresAt: new Date(Date.now() + 10 * 60 * 1000)
      }
    });

    const setting = await prisma.systemSetting.findUnique({ where: { id: "default" } });
    const companyName = setting?.companyName || "Portal Pelanggan";
    await createAndEnqueueWaLog({
      phone: sub.customer.phone,
      message: `Halo *${sub.customer.name}*,\n\nKode OTP masuk ${companyName} Anda adalah: *${otpCode}*\n\nBerlaku selama 10 menit. Mohon tidak membagikan kode ini kepada siapa pun.`
    }).catch(() => null);

    return { ok: true, message: "Kode OTP dikirim ke WhatsApp terdaftar." };
  });

  app.post(
    "/api/rest/v1/client/login",
    {
      preHandler: [
        createRateLimiter({ keyPrefix: "client_login", maxRequests: 10, windowSeconds: 900 })
      ]
    },
    async (request, reply) => {
    const body = (request.body || {}) as { identifier?: string; otp?: string; password?: string };
    const idf = (body.identifier || "").trim();
    if (!idf) return reply.code(400).send({ error: "No. HP atau No. Layanan wajib diisi" });

    const [sys, sub] = await Promise.all([
      prisma.systemSetting.findUnique({ where: { id: "default" } }),
      prisma.subscription.findFirst({
        where: {
          OR: [{ serviceNumber: idf }, { username: idf }, { customer: { phone: { contains: idf.slice(-8) } } }]
        },
        include: { customer: true }
      })
    ]);
    if (!sub) return reply.code(404).send({ error: "Data pelanggan tidak ditemukan" });

    const mode = sys?.portalLoginMode || "NO_PASS_WEB_OTP";
    if (mode === "REQUIRE_PASS_ALL") {
      if (!body.password || decryptSecret(sub.passwordEnc) !== body.password) {
        return reply.code(401).send({ error: "Password PPPoE tidak cocok" });
      }
    } else if (mode === "NO_PASS_WEB_OTP" || mode === "NO_PASS_API_ONLY") {
      if (!body.otp || !body.otp.trim()) {
        return reply.code(401).send({ error: "Kode OTP WhatsApp wajib diisi" });
      }
      const otpRow = await prisma.clientOtp.findFirst({
        where: {
          customerId: sub.customerId,
          codeHash: hashToken(body.otp.trim()),
          usedAt: null,
          expiresAt: { gt: new Date() }
        },
        orderBy: { createdAt: "desc" }
      });
      if (!otpRow) return reply.code(401).send({ error: "Kode OTP salah atau kadaluarsa" });
      await prisma.clientOtp.update({ where: { id: otpRow.id }, data: { usedAt: new Date() } });
    }

    const token = signJwt({ kind: "CLIENT", customerId: sub.customerId, name: sub.customer.name }, 86400 * 7);
    return {
      token,
      customer: { id: sub.customer.id, name: sub.customer.name, phone: sub.customer.phone }
    };
  });

  app.get("/api/rest/v1/client/dashboard", async (request, reply) => {
    const customerId = await requireClientAuth(request, reply);
    if (!customerId) return;

    const [sys, customer, subscriptions, invoices, tickets, topups, walletLedger, onlineSessions] =
      await Promise.all([
        prisma.systemSetting.findUnique({ where: { id: "default" } }),
        prisma.customer.findUniqueOrThrow({ where: { id: customerId } }),
        prisma.subscription.findMany({
          where: { customerId },
          include: { profile: true, nas: true }
        }),
        prisma.invoice.findMany({
          where: { subscription: { customerId } },
          orderBy: { createdAt: "desc" },
          take: 25
        }),
        prisma.ticket.findMany({
          where: { customerId },
          include: { replies: { orderBy: { createdAt: "asc" } } },
          orderBy: { createdAt: "desc" }
        }),
        prisma.clientWalletTopup.findMany({
          where: { customerId },
          orderBy: { createdAt: "desc" },
          take: 15
        }),
        prisma.clientWalletLedger.findMany({
          where: { customerId },
          orderBy: { createdAt: "desc" },
          take: 20
        }),
        listOnlineSessions(500).catch(() => [])
      ]);

    const onlineMap = new Map(onlineSessions.map((s) => [s.username, s]));

    return {
      infoBanner: sys?.portalInfoBanner || "",
      companyName: sys?.companyName || "Billing ISP",
      companySlogan: sys?.companySlogan || "Solusi Internet Cepat & Stabil",
      companyLogoUrl: sys?.companyLogoUrl || null,
      csWhatsapp: sys?.csWhatsapp || "",
      hasPpobTripay: Boolean(
        sys?.tripayPpobMerchantCode && sys?.tripayPpobApiKeyEnc && sys?.tripayPpobPrivateKeyEnc
      ),
      customer: {
        id: customer.id,
        customerCode: customer.customerCode,
        name: customer.name,
        phone: customer.phone,
        email: customer.email,
        address: customer.address,
        walletBalance: customer.walletBalance
      },
      subscriptions: subscriptions.map((s) => {
        const sess = onlineMap.get(s.username);
        return {
          ...s,
          passwordEnc: undefined,
          isOnline: Boolean(sess),
          activeIp: sess?.framedipaddress || s.staticIp || null,
          activeMac: sess?.callingstationid || s.macAddress || null
        };
      }),
      invoices,
      tickets,
      topups,
      walletLedger
    };
  });

  app.get("/api/rest/v1/client/tagihan/:invoiceId/channels", async (request, reply) => {
    const customerId = await requireClientAuth(request, reply);
    if (!customerId) return;
    return getTripayChannels();
  });

  app.post("/api/rest/v1/client/tagihan/:invoiceId/pay", async (request, reply) => {
    const customerId = await requireClientAuth(request, reply);
    if (!customerId) return;
    const { invoiceId } = request.params as { invoiceId: string };
    const body = (request.body || {}) as { channelCode?: string };
    const inv = await prisma.invoice.findFirst({
      where: { id: invoiceId, subscription: { customerId } }
    });
    if (!inv) return reply.code(404).send({ error: "Tagihan tidak ditemukan" });
    return createTripayTransaction(inv.id, body.channelCode || "QRIS");
  });

  app.post("/api/rest/v1/client/tiket", async (request, reply) => {
    const customerId = await requireClientAuth(request, reply);
    if (!customerId) return;
    const body = (request.body || {}) as {
      title?: string;
      description?: string;
      priority?: string;
      serviceNumber?: string;
      address?: string;
      phone?: string;
    };
    if (!body.title) return reply.code(400).send({ error: "Judul keluhan wajib diisi" });
    const customer = await prisma.customer.findUniqueOrThrow({
      where: { id: customerId },
      include: { subscriptions: { take: 1, orderBy: { createdAt: "desc" } } }
    });
    const extraLines = [
      body.serviceNumber ? `No. Layanan: ${body.serviceNumber}` : "",
      body.address ? `Lokasi/Koordinat: ${body.address}` : "",
      body.phone ? `WA Kontak: ${body.phone}` : ""
    ].filter(Boolean);
    const fullDescription = [body.description || "", ...extraLines].filter(Boolean).join("\n");
    const priority = ["LOW", "MEDIUM", "HIGH", "URGENT"].includes((body.priority || "").toUpperCase())
      ? (body.priority || "").toUpperCase()
      : "MEDIUM";
    const created = await prisma.ticket.create({
      data: {
        ticketNumber: `TKT-${Date.now().toString().slice(-6)}`,
        customerId,
        title: body.title,
        description: fullDescription || null,
        priority,
        status: "BARU",
        createdBy: customer.name
      }
    });
    await queueTriggerNotification({
      triggerType: "TIKET_MASUK",
      phone: body.phone || customer.phone,
      variables: buildTicketVariables({
        ticketNumber: created.ticketNumber,
        serviceNumber: body.serviceNumber || customer.subscriptions[0]?.serviceNumber || "-",
        title: created.title,
        description: created.description,
        customerName: customer.name,
        phone: body.phone || customer.phone,
        address: body.address || customer.address,
        status: created.status,
        createdAt: created.createdAt
      })
    }).catch(() => null);
    return reply.code(201).send(created);
  });

  app.put("/api/rest/v1/client/profile", async (request, reply) => {
    const customerId = await requireClientAuth(request, reply);
    if (!customerId) return;
    const body = (request.body || {}) as { phone?: string; email?: string | null; address?: string };
    if (!body.phone?.trim() || !body.address?.trim()) {
      return reply.code(400).send({ error: "No. HP dan alamat wajib diisi" });
    }
    const updated = await prisma.customer.update({
      where: { id: customerId },
      data: {
        phone: body.phone.trim(),
        email: body.email?.trim() || null,
        address: body.address.trim()
      }
    });
    return {
      ok: true,
      customer: {
        id: updated.id,
        name: updated.name,
        phone: updated.phone,
        email: updated.email,
        address: updated.address,
        walletBalance: updated.walletBalance
      }
    };
  });

  app.get("/api/rest/v1/client/topup/channels", async (request, reply) => {
    const customerId = await requireClientAuth(request, reply);
    if (!customerId) return;
    return getTripayPpobChannels();
  });

  app.post("/api/rest/v1/client/topup", async (request, reply) => {
    const customerId = await requireClientAuth(request, reply);
    if (!customerId) return;
    const body = (request.body || {}) as { amount?: number; channelCode?: string };
    if (!body.amount || !body.channelCode) {
      return reply.code(400).send({ error: "Nominal dan channel pembayaran wajib diisi" });
    }
    try {
      const tx = await createTripayClientTopup(customerId, Number(body.amount), body.channelCode);
      return reply.code(201).send(tx);
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : "Gagal membuat transaksi Top-Up"
      });
    }
  });

  app.get("/api/rest/v1/client/wifi", async (request, reply) => {
    const customerId = await requireClientAuth(request, reply);
    if (!customerId) return;
    const subs = await prisma.subscription.findMany({ where: { customerId } });
    const linked = subs.filter((s) => s.acsDeviceId);
    if (linked.length === 0) return { devices: [] };
    const allDevices = await listGenieDevices(300).catch(() => []);
    const matched = linked.map((s) => {
      const acs = allDevices.find((d) => d.id === s.acsDeviceId);
      return {
        serviceNumber: s.serviceNumber,
        deviceId: s.acsDeviceId,
        manufacturer: acs?.manufacturer || "-",
        productClass: acs?.productClass || "-",
        rxPower: acs?.rxPower ?? null,
        uptimeSec: acs?.uptimeSec ?? null,
        ssid24: acs?.ssid24 || null,
        ssid5: acs?.ssid5 || null,
        online: acs?.online || false
      };
    });
    return { devices: matched };
  });

  app.post("/api/rest/v1/client/wifi/:serviceNumber", async (request, reply) => {
    const customerId = await requireClientAuth(request, reply);
    if (!customerId) return;
    const { serviceNumber } = request.params as { serviceNumber: string };
    const body = (request.body || {}) as { band?: "2.4" | "5"; ssid?: string; password?: string };
    const sub = await prisma.subscription.findFirst({ where: { serviceNumber, customerId } });
    if (!sub || !sub.acsDeviceId) {
      return reply.code(404).send({ error: "ONT belum ditautkan ke layanan ini" });
    }
    const result = await setGenieWifi({
      deviceId: sub.acsDeviceId,
      band: body.band === "5" ? "5" : "2.4",
      ssid: body.ssid,
      password: body.password
    });
    return { ok: true, result };
  });

  // Helper list customers untuk dropdown Tiket Admin
  app.get("/api/customers", { preHandler: [requireAuth] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    return prisma.customer.findMany({ where: { tenantId }, orderBy: { name: "asc" }, take: 300 });
  });
}
