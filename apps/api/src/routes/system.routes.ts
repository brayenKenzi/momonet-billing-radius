import { FastifyInstance } from "fastify";
import { ALL_PERMISSIONS, waConfigSchema, waSendSchema } from "@momonet/shared";
import { prisma } from "../lib/db";
import { encryptSecret, hashPassword } from "../lib/crypto";
import { requireAuth, requirePermission } from "../lib/auth";
import { createAndEnqueueWaLog } from "../services/fonnte.service";
import {
  RLRADIUS_WA_TEMPLATES,
  WA_TEMPLATE_META_BY_TRIGGER,
  type WaTriggerTypeKey
} from "../services/wa-templates";
import { enqueueWhatsappMessage } from "../lib/queues";

export function validateLogoUrl(raw: string | null | undefined): string | null {
  if (raw === undefined || raw === null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("data:")) {
    if (trimmed.length > 750_000) {
      throw new Error("Ukuran logo melebihi batas maksimal 500 KB");
    }
    if (!/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
      throw new Error("Format logo base64 harus PNG, JPG/JPEG, atau WEBP");
    }
    return trimmed;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("URL logo ISP tidak valid");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("URL logo ISP hanya boleh menggunakan http:// atau https://");
  }
  if (trimmed.length > 2048) {
    throw new Error("URL logo terlalu panjang (maks 2048 karakter)");
  }
  return trimmed;
}

export async function registerSystemRoutes(app: FastifyInstance) {
  // Public Branding (Nama & Logo ISP untuk Halaman Login & Portal)
  app.get("/api/public/branding", async () => {
    const s = await prisma.systemSetting.upsert({
      where: { id: "default" },
      update: {},
      create: { id: "default" }
    });
    return {
      companyName: s.companyName,
      companySlogan: s.companySlogan,
      companyLogoUrl: s.companyLogoUrl,
      csWhatsapp: s.csWhatsapp,
      portalInfoBanner: s.portalInfoBanner,
      portalLoginMode: s.portalLoginMode
    };
  });

  // WhatsApp Gateway (/whatsapp)
  app.get("/api/whatsapp/config", { preHandler: [requirePermission("whatsapp.view")] }, async () => {
    const setting = await prisma.systemSetting.upsert({
      where: { id: "default" },
      update: {},
      create: { id: "default" }
    });
    return {
      delaySeconds: setting.fonnteDelaySeconds,
      hasFonnteToken: Boolean(setting.fonnteTokenEnc || process.env.FONNTE_TOKEN)
    };
  });

  app.get("/api/whatsapp/logs", { preHandler: [requirePermission("whatsapp.view")] }, async () => {
    return prisma.waLog.findMany({ orderBy: { createdAt: "desc" }, take: 200 });
  });

  app.get("/api/whatsapp/templates", { preHandler: [requirePermission("whatsapp.view")] }, async () => {
    let existing = await prisma.waTemplate.findMany();
    const existingSet = new Set(existing.map((row) => row.triggerType));
    const missing = RLRADIUS_WA_TEMPLATES.filter((tpl) => !existingSet.has(tpl.triggerType));
    if (missing.length > 0) {
      await Promise.all(
        missing.map((tpl) =>
          prisma.waTemplate.upsert({
            where: { triggerType: tpl.triggerType },
            update: {},
            create: {
              triggerType: tpl.triggerType,
              title: tpl.title,
              body: tpl.defaultBody,
              defaultBody: tpl.defaultBody,
              isActive: true
            }
          })
        )
      );
      existing = await prisma.waTemplate.findMany();
    }
    return existing
      .map((row) => {
        const meta = WA_TEMPLATE_META_BY_TRIGGER[row.triggerType as WaTriggerTypeKey];
        return {
          ...row,
          order: meta?.order ?? 99,
          variables: meta?.variables ?? []
        };
      })
      .sort((a, b) => a.order - b.order);
  });

  app.put("/api/whatsapp/templates/bulk", { preHandler: [requirePermission("whatsapp.config")] }, async (request, reply) => {
    const body = (request.body || {}) as {
      templates?: Array<{ id?: unknown; body?: unknown; isActive?: unknown }>;
    };
    if (
      !Array.isArray(body.templates) ||
      body.templates.length === 0 ||
      body.templates.some((item) => typeof item.id !== "string" || !item.id || typeof item.body !== "string")
    ) {
      return reply.code(400).send({ error: "Daftar template tidak valid" });
    }
    const items = body.templates as Array<{ id: string; body: string; isActive?: boolean }>;
    await prisma.$transaction(
      items.map((item) =>
        prisma.waTemplate.update({
          where: { id: item.id },
          data: {
            body: item.body,
            ...(typeof item.isActive === "boolean" ? { isActive: item.isActive } : {})
          }
        })
      )
    );
    return { ok: true, updatedCount: items.length };
  });

  app.post("/api/whatsapp/templates/reset-all", { preHandler: [requirePermission("whatsapp.config")] }, async () => {
    await prisma.$transaction(
      RLRADIUS_WA_TEMPLATES.map((tpl) =>
        prisma.waTemplate.upsert({
          where: { triggerType: tpl.triggerType },
          update: {
            title: tpl.title,
            body: tpl.defaultBody,
            defaultBody: tpl.defaultBody,
            isActive: true
          },
          create: {
            triggerType: tpl.triggerType,
            title: tpl.title,
            body: tpl.defaultBody,
            defaultBody: tpl.defaultBody,
            isActive: true
          }
        })
      )
    );
    return { ok: true, count: RLRADIUS_WA_TEMPLATES.length };
  });

  app.put("/api/whatsapp/templates/:id", { preHandler: [requirePermission("whatsapp.config")] }, async (request) => {
    const { id } = request.params as { id: string };
    const body = (request.body || {}) as { body?: string; isActive?: boolean; resetDefault?: boolean };
    const existing = await prisma.waTemplate.findUniqueOrThrow({ where: { id } });
    const meta = WA_TEMPLATE_META_BY_TRIGGER[existing.triggerType as WaTriggerTypeKey];
    const canonicalDefault = meta?.defaultBody ?? existing.defaultBody;
    return prisma.waTemplate.update({
      where: { id },
      data: {
        title: meta?.title ?? existing.title,
        defaultBody: canonicalDefault,
        body: body.resetDefault ? canonicalDefault : body.body ?? existing.body,
        isActive: body.isActive ?? existing.isActive
      }
    });
  });

  app.post("/api/whatsapp/send", { preHandler: [requirePermission("whatsapp.send")] }, async (request, reply) => {
    const parsed = waSendSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || "Pesan tidak valid" });
    }
    const res = await createAndEnqueueWaLog({
      phone: parsed.data.phone,
      message: parsed.data.message,
      extraDelayMs: 0
    });
    const log = await prisma.waLog.findUnique({ where: { id: res.id } });
    return reply.code(res.deduplicated ? 200 : 201).send({ ...log, deduplicated: res.deduplicated });
  });

  app.post("/api/whatsapp/blast", { preHandler: [requirePermission("whatsapp.blast")] }, async (request, reply) => {
    const body = (request.body || {}) as { target?: "ALL_ACTIVE" | "UNPAID" | "ALL_CUSTOMERS"; message?: string };
    if (!body.message || !body.message.trim()) {
      return reply.code(400).send({ error: "Pesan blast wajib diisi" });
    }
    const subs =
      body.target === "UNPAID"
        ? await prisma.subscription.findMany({
            where: { invoices: { some: { status: { in: ["UNPAID", "SUSPENDED"] } } } },
            include: { customer: true }
          })
        : body.target === "ALL_CUSTOMERS"
          ? await prisma.subscription.findMany({
              include: { customer: true }
            })
          : await prisma.subscription.findMany({
              where: { status: { in: ["ACTIVE", "ISOLATED"] } },
              include: { customer: true }
            });

    const setting = await prisma.systemSetting.findUnique({ where: { id: "default" } });
    const stepMs = (setting?.fonnteDelaySeconds ?? 3) * 1000;
    const seenPhones = new Set<string>();
    let queued = 0;

    for (const s of subs) {
      if (!s.customer.phone || seenPhones.has(s.customer.phone)) continue;
      seenPhones.add(s.customer.phone);
      const personalMsg = body.message
        .replace(/\{nama_pelanggan\}/g, s.customer.name)
        .replace(/\{nama\}/g, s.customer.name)
        .replace(/\{nolayanan\}/g, s.serviceNumber)
        .replace(/\{id_pelanggan\}/g, s.serviceNumber);
      const res = await createAndEnqueueWaLog({
        phone: s.customer.phone,
        message: personalMsg,
        extraDelayMs: queued * stepMs
      });
      if (!res.deduplicated) queued += 1;
    }

    return { ok: true, queued };
  });

  app.post("/api/whatsapp/logs/:id/retry", { preHandler: [requirePermission("whatsapp.send")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const log = await prisma.waLog.findUnique({ where: { id } });
    if (!log) return reply.code(404).send({ error: "Log pesan tidak ditemukan" });
    if (log.status === "SENT" || log.status === "SENDING") {
      return reply.code(400).send({ error: "Pesan sudah terkirim atau sedang diproses" });
    }
    await prisma.waLog.update({ where: { id }, data: { status: "QUEUED", errorMsg: null } });
    await enqueueWhatsappMessage({ waLogId: log.id, phone: log.phone, message: log.message });
    return { ok: true };
  });

  app.delete("/api/whatsapp/logs/:id", { preHandler: [requirePermission("whatsapp.config")] }, async (request) => {
    const { id } = request.params as { id: string };
    await prisma.waLog.delete({ where: { id } });
    return { ok: true };
  });

  app.delete("/api/whatsapp/logs", { preHandler: [requirePermission("whatsapp.config")] }, async () => {
    await prisma.waLog.deleteMany({});
    return { ok: true };
  });

  app.put("/api/whatsapp/config", { preHandler: [requirePermission("whatsapp.config")] }, async (request, reply) => {
    const parsed = waConfigSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Konfigurasi WA tidak valid" });
    }
    const data: Record<string, unknown> = {
      fonnteDelaySeconds: parsed.data.delaySeconds
    };
    if (parsed.data.fonnteToken && parsed.data.fonnteToken.trim().length > 0) {
      data.fonnteTokenEnc = encryptSecret(parsed.data.fonnteToken.trim());
    }
    await prisma.systemSetting.upsert({
      where: { id: "default" },
      update: data,
      create: { id: "default", ...data }
    });
    return { ok: true };
  });

  // System Settings 5 Tabs (/setting)
  app.get("/api/settings", { preHandler: [requirePermission("setting.manage")] }, async () => {
    const s = await prisma.systemSetting.upsert({
      where: { id: "default" },
      update: {},
      create: { id: "default" }
    });
    return {
      ...s,
      tripayApiKeyEnc: undefined,
      tripayPrivateKeyEnc: undefined,
      tripayPpobApiKeyEnc: undefined,
      tripayPpobPrivateKeyEnc: undefined,
      fonnteTokenEnc: undefined,
      telegramBotTokenEnc: undefined,
      hasTripayKeys: Boolean(s.tripayApiKeyEnc && s.tripayPrivateKeyEnc),
      hasTripayPpobKeys: Boolean(s.tripayPpobApiKeyEnc && s.tripayPpobPrivateKeyEnc),
      hasFonnteToken: Boolean(s.fonnteTokenEnc)
    };
  });

  app.put("/api/settings", { preHandler: [requirePermission("setting.manage")] }, async (request, reply) => {
    const body = (request.body || {}) as Record<string, unknown>;
    const updateData: Record<string, unknown> = {};
    const stringFields = [
      "companyName",
      "companySlogan",
      "companyAddress",
      "csWhatsapp",
      "invoiceSignerName",
      "invoiceSignerRole",
      "invoiceFooter",
      "invoiceWatermark",
      "portalInfoBanner",
      "portalLoginMode",
      "tripayEnv",
      "tripayMerchantCode",
      "tripayPpobEnv",
      "tripayPpobMerchantCode",
      "telegramGroupId",
      "hotspotName",
      "hotspotDnsName",
      "genieacsNbiUrl",
      "adminWhitelistIp"
    ];
    for (const f of stringFields) {
      if (typeof body[f] === "string") {
        updateData[f] = body[f];
      }
    }
    if (body.companyLogoUrl === null || body.companyLogoUrl === "") {
      updateData.companyLogoUrl = null;
    } else if (typeof body.companyLogoUrl === "string") {
      try {
        updateData.companyLogoUrl = validateLogoUrl(body.companyLogoUrl);
      } catch (err) {
        return reply.code(400).send({
          error: err instanceof Error ? err.message : "Logo ISP tidak valid"
        });
      }
    }
    if (typeof body.fonnteDelaySeconds === "number") {
      updateData.fonnteDelaySeconds = body.fonnteDelaySeconds;
    }
    if (typeof body.tripayApiKey === "string" && body.tripayApiKey.trim()) {
      updateData.tripayApiKeyEnc = encryptSecret(body.tripayApiKey.trim());
    }
    if (typeof body.tripayPrivateKey === "string" && body.tripayPrivateKey.trim()) {
      updateData.tripayPrivateKeyEnc = encryptSecret(body.tripayPrivateKey.trim());
    }
    if (typeof body.tripayPpobApiKey === "string" && body.tripayPpobApiKey.trim()) {
      updateData.tripayPpobApiKeyEnc = encryptSecret(body.tripayPpobApiKey.trim());
    }
    if (typeof body.tripayPpobPrivateKey === "string" && body.tripayPpobPrivateKey.trim()) {
      updateData.tripayPpobPrivateKeyEnc = encryptSecret(body.tripayPpobPrivateKey.trim());
    }
    if (typeof body.fonnteToken === "string" && body.fonnteToken.trim()) {
      updateData.fonnteTokenEnc = encryptSecret(body.fonnteToken.trim());
    }

    await prisma.systemSetting.upsert({
      where: { id: "default" },
      update: updateData,
      create: { id: "default", ...updateData }
    });
    return { ok: true };
  });

  // Admin, Roles & Audit Logs (/admin & /logs)
  app.get("/api/admin/users", { preHandler: [requirePermission("admin.manage")] }, async () => {
    const users = await prisma.user.findMany({
      include: {
        role: true,
        sessions: { where: { expiresAt: { gt: new Date() } }, take: 1, orderBy: { createdAt: "desc" } }
      },
      orderBy: { createdAt: "asc" }
    });
    return users.map((u) => ({
      ...u,
      passwordHash: undefined,
      isOnline: u.sessions.length > 0
    }));
  });

  app.post("/api/admin/users", { preHandler: [requirePermission("admin.manage")] }, async (request, reply) => {
    const b = (request.body || {}) as {
      fullName: string;
      username: string;
      password: string;
      phone?: string;
      email?: string;
      roleId: string;
    };
    if (!b.fullName || !b.username || !b.password || !b.roleId) {
      return reply.code(400).send({ error: "Lengkapi nama, username, password, dan role" });
    }
    const user = await prisma.user.create({
      data: {
        fullName: b.fullName,
        username: b.username,
        phone: b.phone || null,
        email: b.email || null,
        passwordHash: hashPassword(b.password),
        roleId: b.roleId
      }
    });
    return reply.code(201).send({ ...user, passwordHash: undefined });
  });

  app.post("/api/admin/users/:id/kick", { preHandler: [requirePermission("admin.manage")] }, async (request) => {
    const { id } = request.params as { id: string };
    await prisma.userSession.deleteMany({ where: { userId: id } });
    return { ok: true };
  });

  app.delete("/api/admin/users/:id", { preHandler: [requirePermission("admin.manage")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    if (request.authUser?.id === id) {
      return reply.code(400).send({ error: "Tidak dapat menghapus akun yang sedang digunakan" });
    }
    await prisma.user.delete({ where: { id } });
    return { ok: true };
  });

  app.get("/api/admin/roles", { preHandler: [requirePermission("admin.manage")] }, async () => {
    return prisma.role.findMany({ orderBy: { createdAt: "asc" } });
  });

  app.get("/api/admin/permissions", { preHandler: [requirePermission("admin.manage")] }, async () => {
    return ALL_PERMISSIONS;
  });

  app.post("/api/admin/roles", { preHandler: [requirePermission("admin.manage")] }, async (request, reply) => {
    const body = (request.body || {}) as { name?: string; description?: string; permissions?: string[] };
    if (!body.name?.trim()) return reply.code(400).send({ error: "Nama role wajib diisi" });
    const created = await prisma.role.create({
      data: {
        name: body.name.trim(),
        description: body.description || null,
        isSystem: false,
        permissions: Array.isArray(body.permissions) ? body.permissions : []
      }
    });
    return reply.code(201).send(created);
  });

  app.put("/api/admin/roles/:id", { preHandler: [requirePermission("admin.manage")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = (request.body || {}) as { permissions?: string[]; description?: string };
    const role = await prisma.role.findUnique({ where: { id } });
    if (!role) return reply.code(404).send({ error: "Role tidak ditemukan" });
    return prisma.role.update({
      where: { id },
      data: {
        ...(Array.isArray(body.permissions) ? { permissions: body.permissions } : {}),
        ...(body.description !== undefined ? { description: body.description } : {})
      }
    });
  });

  app.get("/api/logs", { preHandler: [requireAuth] }, async () => {
    return prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 300 });
  });

  app.delete("/api/logs", { preHandler: [requirePermission("admin.manage")] }, async () => {
    await prisma.auditLog.deleteMany({});
    return { ok: true };
  });
}
