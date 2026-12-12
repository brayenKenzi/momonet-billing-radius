import crypto from "crypto";
import { FastifyInstance } from "fastify";
import { ALL_PERMISSIONS, waConfigSchema, waSendSchema } from "@momonet/shared";
import { prisma } from "../lib/db";
import { encryptSecret, hashPassword } from "../lib/crypto";
import { getEffectiveTenantId, requireAuth, requirePermission, requireSuperAdmin } from "../lib/auth";
import { resolveTenantByHost } from "../lib/tenant-host";
import { syncRadiusRealms } from "../services/radius-sync.service";
import { createRateLimiter } from "../lib/rate-limit";
import { createAndEnqueueWaLog } from "../services/fonnte.service";
import {
  DEFAULT_WA_TEMPLATES,
  WA_TEMPLATE_META_BY_TRIGGER,
  type WaTriggerTypeKey
} from "../services/wa-templates";
import { enqueueWhatsappMessage } from "../lib/queues";

export function maskCustomerName(fullName: string): string {
  return fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      if (word.length <= 2) return `${word[0] || "*"}*`;
      if (word.length <= 4) return `${word[0]}${"*".repeat(word.length - 2)}${word[word.length - 1]}`;
      return `${word.slice(0, 2)}${"*".repeat(word.length - 3)}${word.slice(-1)}`;
    })
    .join(" ");
}

const DEFAULT_FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <rect width="64" height="64" rx="16" fill="#0d9488"/>
  <path d="M18 36a14 14 0 0 1 28 0" stroke="#ffffff" stroke-width="4.5" stroke-linecap="round"/>
  <path d="M24.5 41.5a8.5 8.5 0 0 1 15 0" stroke="#99f6e4" stroke-width="4.5" stroke-linecap="round"/>
  <circle cx="32" cy="47" r="3.5" fill="#ffffff"/>
</svg>`;

export function computeLogoVersion(logoUrl: string | null | undefined, updatedAt?: Date): string {
  const source = `${logoUrl || "default"}|${updatedAt ? updatedAt.getTime() : 0}`;
  return crypto.createHash("sha1").update(source).digest("hex").slice(0, 10);
}

export function decodeFaviconPayload(
  logoUrl: string | null | undefined
): { buffer: Buffer; contentType: string } | null {
  if (!logoUrl) return null;
  const trimmed = logoUrl.trim();
  const match = trimmed.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) return null;
  const mime = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
  const buffer = Buffer.from(match[2], "base64");
  if (buffer.byteLength === 0) return null;
  return { buffer, contentType: mime };
}

function isSafeExternalIconUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "::1" ||
      host.startsWith("127.") ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.") ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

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

export async function syncAllActiveRadiusRealms(): Promise<void> {
  const settings = await prisma.systemSetting.findMany({
    where: { radiusStripRealm: true },
    select: { radiusRealms: true }
  });
  const combined = Array.from(
    new Set(
      settings
        .flatMap((s) => (s.radiusRealms || "").split(/[\s,;]+/))
        .map((r) => r.trim().toLowerCase())
        .filter(Boolean)
    )
  );
  await syncRadiusRealms(combined.join(","), combined.length > 0);
}

export async function registerSystemRoutes(app: FastifyInstance) {
  // Public Branding (Nama & Logo ISP untuk Halaman Login & Portal per subdomain)
  app.get("/api/public/branding", async (request) => {
    const hostTenant = await resolveTenantByHost(request).catch(() => null);
    const settingId = hostTenant?.id || "default";
    const s = await prisma.systemSetting.upsert({
      where: { id: settingId },
      update: {},
      create: {
        id: settingId,
        companyName: hostTenant?.name || "Billing ISP",
        hotspotName: hostTenant?.name || "HOTSPOT ISP"
      }
    });
    return {
      companyName: s.companyName,
      companySlogan: s.companySlogan,
      companyLogoUrl: s.companyLogoUrl,
      logoVersion: computeLogoVersion(s.companyLogoUrl, s.updatedAt),
      csWhatsapp: s.csWhatsapp,
      portalInfoBanner: s.portalInfoBanner,
      portalLoginMode: s.portalLoginMode,
      tenantCode: hostTenant?.code || "utama"
    };
  });

  app.get(
    "/api/public/isolir-info",
    {
      preHandler: [
        createRateLimiter({ keyPrefix: "isolir_lookup", maxRequests: 15, windowSeconds: 300 })
      ]
    },
    async (request, reply) => {
    const q = (request.query || {}) as { identifier?: string };
    const hostTenant = await resolveTenantByHost(request).catch(() => null);
    const settingId = hostTenant?.id || "default";
    const s = await prisma.systemSetting.upsert({
      where: { id: settingId },
      update: {},
      create: {
        id: settingId,
        companyName: hostTenant?.name || "Billing ISP"
      }
    });
    const base = {
      companyName: s.companyName,
      companySlogan: s.companySlogan,
      companyLogoUrl: s.companyLogoUrl,
      csWhatsapp: s.csWhatsapp,
      companyAddress: s.companyAddress,
      portalInfoBanner: s.portalInfoBanner
    };
    const idf = (q.identifier || "").trim();
    if (!idf) {
      return { ...base, lookup: null };
    }
    if (idf.length < 4 || idf.length > 64) {
      return reply.code(400).send({ error: "Nomor layanan atau WhatsApp minimal 4 karakter" });
    }
    const digitsOnly = idf.replace(/[^0-9]/g, "");
    const sub = await prisma.subscription.findFirst({
      where: {
        OR: [
          { serviceNumber: idf },
          { username: idf },
          ...(digitsOnly.length >= 8 ? [{ customer: { phone: { endsWith: digitsOnly.slice(-8) } } }] : [])
        ]
      },
      include: {
        customer: { select: { name: true } },
        profile: { select: { name: true } },
        invoices: {
          where: { status: { in: ["UNPAID", "SUSPENDED"] } },
          orderBy: { dueDate: "asc" },
          take: 3
        }
      }
    });
    if (!sub) {
      return { ...base, lookup: null, notFound: true };
    }
    return {
      ...base,
      lookup: {
        serviceNumber: sub.serviceNumber,
        customerName: maskCustomerName(sub.customer.name),
        packageName: sub.profile.name,
        status: sub.status,
        unpaidInvoices: sub.invoices.map((inv) => ({
          invoiceNumber: inv.invoiceNumber,
          totalAmount: inv.totalAmount,
          dueDate: inv.dueDate,
          status: inv.status
        }))
      }
    };
  });

  app.get("/api/public/favicon", async (_request, reply) => {
    const s = await prisma.systemSetting.findUnique({
      where: { id: "default" },
      select: { companyLogoUrl: true }
    });
    const decoded = decodeFaviconPayload(s?.companyLogoUrl);
    if (decoded) {
      return reply
        .header("Content-Type", decoded.contentType)
        .header("Cache-Control", "public, max-age=300")
        .send(decoded.buffer);
    }

    if (s?.companyLogoUrl && isSafeExternalIconUrl(s.companyLogoUrl)) {
      try {
        const res = await fetch(s.companyLogoUrl, {
          signal: AbortSignal.timeout(3000)
        });
        const ct = res.headers.get("content-type") || "";
        if (res.ok && ct.startsWith("image/")) {
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.byteLength > 0 && buf.byteLength <= 1_048_576) {
            return reply
              .header("Content-Type", ct.split(";")[0])
              .header("Cache-Control", "public, max-age=300")
              .send(buf);
          }
        }
      } catch {
        // Fallback ke ikon SVG standar
      }
    }

    return reply
      .header("Content-Type", "image/svg+xml; charset=utf-8")
      .header("Cache-Control", "public, max-age=300")
      .send(DEFAULT_FAVICON_SVG);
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

  app.get("/api/whatsapp/logs", { preHandler: [requirePermission("whatsapp.view")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    return prisma.waLog.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" }, take: 200 });
  });

  app.get("/api/whatsapp/templates", { preHandler: [requirePermission("whatsapp.view")] }, async () => {
    let existing = await prisma.waTemplate.findMany();
    const existingSet = new Set(existing.map((row) => row.triggerType));
    const missing = DEFAULT_WA_TEMPLATES.filter((tpl) => !existingSet.has(tpl.triggerType));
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
      DEFAULT_WA_TEMPLATES.map((tpl) =>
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
    return { ok: true, count: DEFAULT_WA_TEMPLATES.length };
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
  app.get("/api/settings", { preHandler: [requirePermission("setting.manage")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
    const s = await prisma.systemSetting.upsert({
      where: { id: tenantId },
      update: {},
      create: {
        id: tenantId,
        companyName: tenant?.name || "Billing ISP",
        hotspotName: tenant?.name || "HOTSPOT ISP"
      }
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
    const tenantId = getEffectiveTenantId(request);
    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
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
      "adminWhitelistIp",
      "radiusRealms"
    ];
    for (const f of stringFields) {
      if (typeof body[f] === "string") {
        updateData[f] = body[f];
      }
    }
    if (
      typeof body.saasBaseDomain === "string" &&
      tenantId === "default" &&
      request.authUser?.isSuperAdmin
    ) {
      const cleanedBase = body.saasBaseDomain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/+$/, "");
      if (cleanedBase) {
        updateData.saasBaseDomain = cleanedBase;
      }
    }
    if (typeof body.radiusStripRealm === "boolean") {
      updateData.radiusStripRealm = body.radiusStripRealm;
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
      where: { id: tenantId },
      update: updateData,
      create: {
        id: tenantId,
        companyName: tenant?.name || "Billing ISP",
        hotspotName: tenant?.name || "HOTSPOT ISP",
        ...updateData
      }
    });
    if (body.radiusRealms !== undefined || body.radiusStripRealm !== undefined) {
      await syncAllActiveRadiusRealms().catch(() => null);
    }
    return { ok: true };
  });

  // Admin, Roles & Audit Logs (/admin & /logs)
  app.get("/api/admin/users", { preHandler: [requirePermission("admin.manage")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    const users = await prisma.user.findMany({
      where: { tenantId },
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
    const tenantId = getEffectiveTenantId(request);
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
        tenantId,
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

  app.get("/api/logs", { preHandler: [requireAuth] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    return prisma.auditLog.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" }, take: 300 });
  });

  app.delete("/api/logs", { preHandler: [requirePermission("admin.manage")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    await prisma.auditLog.deleteMany({ where: { tenantId } });
    return { ok: true };
  });

  // === MULTI-SITE / AKUN PENYEWA RADIUS (/tenants) ===
  app.get("/api/tenants/switchable", { preHandler: [requireAuth] }, async (request) => {
    if (request.authUser?.isSuperAdmin) {
      return prisma.tenant.findMany({
        where: { isActive: true },
        orderBy: { createdAt: "asc" },
        select: { id: true, code: true, name: true, planName: true }
      });
    }
    return prisma.tenant.findMany({
      where: { id: request.authUser?.tenantId || "default" },
      select: { id: true, code: true, name: true, planName: true }
    });
  });

  app.get("/api/tenants", { preHandler: [requireSuperAdmin] }, async () => {
    const tenants = await prisma.tenant.findMany({ orderBy: { createdAt: "asc" } });
    const [userCounts, routerCounts, subCounts, voucherCounts] = await Promise.all([
      prisma.user.groupBy({ by: ["tenantId"], _count: { id: true } }),
      prisma.nasDevice.groupBy({ by: ["tenantId"], _count: { id: true } }),
      prisma.subscription.groupBy({ by: ["tenantId"], _count: { id: true } }),
      prisma.voucher.groupBy({ by: ["tenantId"], _count: { id: true } })
    ]);
    const toMap = (rows: Array<{ tenantId: string; _count: { id: number } }>) =>
      new Map(rows.map((r) => [r.tenantId, r._count.id]));
    const uMap = toMap(userCounts);
    const rMap = toMap(routerCounts);
    const sMap = toMap(subCounts);
    const vMap = toMap(voucherCounts);

    return tenants.map((t) => ({
      ...t,
      stats: {
        users: uMap.get(t.id) || 0,
        routers: rMap.get(t.id) || 0,
        customers: sMap.get(t.id) || 0,
        vouchers: vMap.get(t.id) || 0
      }
    }));
  });

  app.post("/api/tenants", { preHandler: [requireSuperAdmin] }, async (request, reply) => {
    const b = (request.body || {}) as {
      code?: string;
      name?: string;
      domain?: string;
      ownerName?: string;
      ownerPhone?: string;
      planName?: string;
      maxRouters?: number;
      maxCustomers?: number;
      maxVouchers?: number;
      monthlyFee?: number;
      radiusPrefix?: string;
      expiredAt?: string | null;
      note?: string;
      adminFullName?: string;
      adminUsername?: string;
      adminPassword?: string;
    };
    const cleanCode = (b.code || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "");
    const cleanName = (b.name || "").trim();
    if (!cleanCode || cleanCode.length < 2 || !cleanName) {
      return reply.code(400).send({ error: "Subdomain / Kode Site (minimal 2 huruf/angka) dan Nama Site wajib diisi" });
    }
    if (!b.adminUsername || b.adminUsername.trim().length < 3 || !b.adminPassword || b.adminPassword.length < 6) {
      return reply.code(400).send({ error: "Username admin (min 3 karakter) & Password admin (min 6 karakter) wajib diisi" });
    }

    const defaultSetting = await prisma.systemSetting.findUnique({ where: { id: "default" } });
    const baseDomain = (defaultSetting?.saasBaseDomain || "brayenkenzi.my.id")
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/\/+$/, "");
    const resolvedDomain = (b.domain || "").trim().toLowerCase() || `${cleanCode}.${baseDomain}`;

    const duplicateDomain = await prisma.tenant.findFirst({
      where: { domain: { equals: resolvedDomain, mode: "insensitive" } }
    });
    if (duplicateDomain) {
      return reply.code(409).send({ error: `Domain/subdomain "${resolvedDomain}" sudah digunakan oleh site lain` });
    }

    const adminRole = await prisma.role.findFirst({
      where: {
        OR: [{ name: "ADMIN" }, { name: "SUPERADMIN" }, { permissions: { has: "*" } }]
      },
      orderBy: { createdAt: "asc" }
    });
    if (!adminRole) {
      return reply.code(500).send({ error: "Role admin default tidak ditemukan" });
    }

    const created = await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          code: cleanCode,
          name: cleanName,
          domain: resolvedDomain,
          ownerName: b.ownerName?.trim() || null,
          ownerPhone: b.ownerPhone?.trim() || null,
          planName: (b.planName || "UNLIMITED").trim() || "UNLIMITED",
          maxRouters: Math.max(0, Number(b.maxRouters) || 0),
          maxCustomers: Math.max(0, Number(b.maxCustomers) || 0),
          maxVouchers: Math.max(0, Number(b.maxVouchers) || 0),
          monthlyFee: Math.max(0, Number(b.monthlyFee) || 0),
          radiusPrefix: (b.radiusPrefix || "").trim().toUpperCase(),
          expiredAt: b.expiredAt ? new Date(b.expiredAt) : null,
          note: b.note?.trim() || null,
          isActive: true
        }
      });

      await tx.systemSetting.upsert({
        where: { id: tenant.id },
        update: {
          companyName: cleanName,
          hotspotName: cleanName,
          genieacsNbiUrl: "",
          hotspotDnsName: "",
          nmsUrl: ""
        },
        create: {
          id: tenant.id,
          companyName: cleanName,
          hotspotName: cleanName,
          genieacsNbiUrl: "",
          hotspotDnsName: "",
          nmsUrl: "",
          radiusRealms: cleanCode,
          radiusStripRealm: true
        }
      });

      await tx.region.create({
        data: {
          tenantId: tenant.id,
          name: "Pusat",
          description: `Wilayah default ${tenant.name}`
        }
      });

      const adminUser = await tx.user.create({
        data: {
          tenantId: tenant.id,
          fullName: (b.adminFullName || `Admin ${cleanName}`).trim(),
          username: b.adminUsername!.trim(),
          phone: b.ownerPhone?.trim() || null,
          passwordHash: hashPassword(b.adminPassword!),
          roleId: adminRole.id,
          isActive: true
        }
      });

      return { tenant, adminUsername: adminUser.username, subdomainUrl: `https://${resolvedDomain}` };
    });

    await syncAllActiveRadiusRealms().catch(() => null);

    await prisma.auditLog.create({
      data: {
        userId: request.authUser?.id,
        actorName: request.authUser?.fullName || "Super Admin",
        ipAddress: request.ip,
        action: "CREATE_TENANT",
        detail: `Buat Site & Subdomain otomatis ${created.tenant.name} (${created.tenant.domain}) dengan admin ${created.adminUsername}`
      }
    });

    return reply.code(201).send(created);
  });

  app.put("/api/tenants/:id", { preHandler: [requireSuperAdmin] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const b = (request.body || {}) as {
      name?: string;
      domain?: string | null;
      ownerName?: string | null;
      ownerPhone?: string | null;
      planName?: string;
      maxRouters?: number;
      maxCustomers?: number;
      maxVouchers?: number;
      monthlyFee?: number;
      radiusPrefix?: string;
      isActive?: boolean;
      expiredAt?: string | null;
      note?: string | null;
    };
    if (id === "default" && b.isActive === false) {
      return reply.code(400).send({ error: "Site Utama tidak dapat dinonaktifkan" });
    }
    const updated = await prisma.tenant.update({
      where: { id },
      data: {
        ...(b.name !== undefined ? { name: b.name.trim() } : {}),
        ...(b.domain !== undefined ? { domain: b.domain?.trim() || null } : {}),
        ...(b.ownerName !== undefined ? { ownerName: b.ownerName?.trim() || null } : {}),
        ...(b.ownerPhone !== undefined ? { ownerPhone: b.ownerPhone?.trim() || null } : {}),
        ...(b.planName !== undefined ? { planName: b.planName.trim() || "UNLIMITED" } : {}),
        ...(b.maxRouters !== undefined ? { maxRouters: Math.max(0, Number(b.maxRouters) || 0) } : {}),
        ...(b.maxCustomers !== undefined ? { maxCustomers: Math.max(0, Number(b.maxCustomers) || 0) } : {}),
        ...(b.maxVouchers !== undefined ? { maxVouchers: Math.max(0, Number(b.maxVouchers) || 0) } : {}),
        ...(b.monthlyFee !== undefined ? { monthlyFee: Math.max(0, Number(b.monthlyFee) || 0) } : {}),
        ...(b.radiusPrefix !== undefined ? { radiusPrefix: b.radiusPrefix.trim().toUpperCase() } : {}),
        ...(id === "default"
          ? { isActive: true, expiredAt: null }
          : {
              ...(b.isActive !== undefined ? { isActive: Boolean(b.isActive) } : {}),
              ...(b.expiredAt !== undefined ? { expiredAt: b.expiredAt ? new Date(b.expiredAt) : null } : {})
            }),
        ...(b.note !== undefined ? { note: b.note?.trim() || null } : {})
      }
    });
    return updated;
  });

  app.delete("/api/tenants/:id", { preHandler: [requireSuperAdmin] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    if (id === "default") {
      return reply.code(400).send({ error: "Site Utama (default) tidak dapat dihapus" });
    }
    const [nasCnt, subCnt, vcCnt] = await Promise.all([
      prisma.nasDevice.count({ where: { tenantId: id } }),
      prisma.subscription.count({ where: { tenantId: id } }),
      prisma.voucher.count({ where: { tenantId: id } })
    ]);
    if (nasCnt + subCnt + vcCnt > 0) {
      return reply.code(400).send({
        error: `Site masih memiliki ${nasCnt} router, ${subCnt} pelanggan, dan ${vcCnt} voucher.`
      });
    }
    await prisma.$transaction(async (tx) => {
      await tx.region.deleteMany({ where: { tenantId: id } });
      await tx.user.deleteMany({ where: { tenantId: id } });
      await tx.systemSetting.deleteMany({ where: { id } });
      await tx.tenant.delete({ where: { id } });
    });
    await syncAllActiveRadiusRealms().catch(() => null);
    return { ok: true };
  });
}
