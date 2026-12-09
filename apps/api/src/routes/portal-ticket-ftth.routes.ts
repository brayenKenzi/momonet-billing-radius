import crypto from "crypto";
import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { odcSchema, odpSchema, ticketSchema } from "@momonet/shared";
import { prisma } from "../lib/db";
import { decryptSecret, encryptSecret, hashToken, signJwt, verifyJwt } from "../lib/crypto";
import { requireAuth, requirePermission } from "../lib/auth";
import { createRateLimiter } from "../lib/rate-limit";
import { computeTicketSlaMinutes, sendTelegramAlert } from "../services/telegram.service";
import { queueTriggerNotification } from "../services/fonnte.service";
import { createTripayTransaction, getTripayChannels } from "../services/tripay.service";
import { listGenieDevices, setGenieWifi } from "../services/genieacs.service";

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
  app.get("/api/tickets", { preHandler: [requirePermission("tiket.view")] }, async () => {
    const rows = await prisma.ticket.findMany({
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
    const parsed = ticketSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Data tiket tidak valid" });
    const customer = await prisma.customer.findUnique({ where: { id: parsed.data.customerId } });
    if (!customer) return reply.code(404).send({ error: "Pelanggan tidak ditemukan" });

    const ticketNumber = `TKT-${Date.now().toString().slice(-6)}`;
    const created = await prisma.ticket.create({
      data: {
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
      variables: { nama: customer.name, no_tiket: ticketNumber }
    }).catch(() => null);

    return reply.code(201).send(created);
  });

  app.put("/api/tickets/:id/status", { preHandler: [requirePermission("tiket.update")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = (request.body || {}) as { status: string; technician?: string; note?: string };
    const existing = await prisma.ticket.findUnique({
      where: { id },
      include: { customer: true }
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

    await queueTriggerNotification({
      triggerType: "UPDATE_TIKET",
      phone: existing.customer.phone,
      variables: {
        nama: existing.customer.name,
        no_tiket: existing.ticketNumber,
        status: body.status,
        catatan: body.note || "-"
      }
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
    const res = await sendTelegramAlert("Tes koneksi Bot Telegram Teknisi MomoNet RADIUS berhasil.");
    if (!res.ok) return reply.code(400).send({ error: res.error });
    return { ok: true };
  });

  // === ODC, ODP & MAP FTTH ===
  app.get("/api/odc", { preHandler: [requirePermission("ftth.view")] }, async () => {
    return prisma.odc.findMany({
      include: { region: true, _count: { select: { odps: true } } },
      orderBy: { code: "asc" }
    });
  });

  app.post("/api/odc", { preHandler: [requirePermission("ftth.create")] }, async (request, reply) => {
    const parsed = odcSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Data ODC tidak valid" });
    return reply.code(201).send(await prisma.odc.create({ data: parsed.data }));
  });

  app.get("/api/odp", { preHandler: [requirePermission("ftth.view")] }, async () => {
    const rows = await prisma.odp.findMany({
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
    const parsed = odpSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Data ODP tidak valid" });
    return reply.code(201).send(await prisma.odp.create({ data: parsed.data }));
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

  app.get("/api/map/pelanggan", { preHandler: [requirePermission("ftth.view")] }, async () => {
    const subs = await prisma.subscription.findMany({
      include: { customer: true, profile: true, region: true }
    });
    return subs
      .map((s) => ({
        id: s.id,
        serviceNumber: s.serviceNumber,
        username: s.username,
        customerName: s.customer.name,
        profileName: s.profile.name,
        status: s.status,
        address: s.installAddress,
        coords: parseCoords(s.coordinates || s.customer.coordinates)
      }))
      .filter((x) => x.coords !== null);
  });

  app.get("/api/map/odp", { preHandler: [requirePermission("ftth.view")] }, async () => {
    const odps = await prisma.odp.findMany({ include: { region: true } });
    return odps
      .map((o) => ({
        id: o.id,
        code: o.code,
        totalPort: o.totalPort,
        usedPort: o.usedPort,
        location: o.location,
        coords: parseCoords(o.coordinates)
      }))
      .filter((x) => x.coords !== null);
  });

  // === HMAC API KEYS (/setting Tab 5) ===
  app.get("/api/api-keys", { preHandler: [requirePermission("setting.manage")] }, async () => {
    const rows = await prisma.apiKey.findMany({ orderBy: { createdAt: "desc" } });
    return rows.map((r) => ({ ...r, secretEnc: undefined, secretMasked: "••••••••" }));
  });

  app.post("/api/api-keys", { preHandler: [requirePermission("setting.manage")] }, async (request, reply) => {
    const body = (request.body || {}) as { name: string; whitelistIp?: string };
    if (!body.name) return reply.code(400).send({ error: "Nama API Key wajib diisi" });
    const apiKey = `mk_${crypto.randomBytes(12).toString("hex")}`;
    const plainSecret = crypto.randomBytes(24).toString("hex");
    const created = await prisma.apiKey.create({
      data: {
        name: body.name,
        apiKey,
        secretEnc: encryptSecret(plainSecret),
        whitelistIp: body.whitelistIp || null
      }
    });
    return reply.code(201).send({ ...created, secretEnc: undefined, plainSecret });
  });

  app.delete("/api/api-keys/:id", { preHandler: [requirePermission("setting.manage")] }, async (request) => {
    const { id } = request.params as { id: string };
    await prisma.apiKey.delete({ where: { id } });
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

    await queueTriggerNotification({
      triggerType: "PENAGIHAN",
      phone: sub.customer.phone,
      variables: {
        nama: sub.customer.name,
        no_invoice: `OTP: *${otpCode}*`,
        nominal: "Portal Pelanggan",
        jatuh_tempo: "10 menit",
        link_bayar: "-"
      }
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

    const [sys, subscriptions, invoices, tickets] = await Promise.all([
      prisma.systemSetting.findUnique({ where: { id: "default" } }),
      prisma.subscription.findMany({
        where: { customerId },
        include: { profile: true }
      }),
      prisma.invoice.findMany({
        where: { subscription: { customerId } },
        orderBy: { createdAt: "desc" },
        take: 20
      }),
      prisma.ticket.findMany({
        where: { customerId },
        include: { replies: { orderBy: { createdAt: "asc" } } },
        orderBy: { createdAt: "desc" }
      })
    ]);

    return {
      infoBanner: sys?.portalInfoBanner || "",
      companyName: sys?.companyName || "MOMO NETWORK",
      subscriptions: subscriptions.map((s) => ({ ...s, passwordEnc: undefined })),
      invoices,
      tickets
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
    const body = (request.body || {}) as { title?: string; description?: string };
    if (!body.title) return reply.code(400).send({ error: "Judul keluhan wajib diisi" });
    const customer = await prisma.customer.findUniqueOrThrow({ where: { id: customerId } });
    const created = await prisma.ticket.create({
      data: {
        ticketNumber: `TKT-${Date.now().toString().slice(-6)}`,
        customerId,
        title: body.title,
        description: body.description || null,
        priority: "MEDIUM",
        status: "BARU",
        createdBy: customer.name
      }
    });
    return reply.code(201).send(created);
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
  app.get("/api/customers", { preHandler: [requireAuth] }, async () => {
    return prisma.customer.findMany({ orderBy: { name: "asc" }, take: 300 });
  });
}
