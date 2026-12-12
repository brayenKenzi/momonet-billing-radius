import Fastify from "fastify";
import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import { registerCoreRoutes } from "./routes/core.routes";
import { registerBillingRoutes } from "./routes/billing.routes";
import { registerSystemRoutes, syncAllActiveRadiusRealms } from "./routes/system.routes";
import { registerVoucherMitraRoutes } from "./routes/voucher-mitra.routes";
import { registerPortalTicketFtthRoutes } from "./routes/portal-ticket-ftth.routes";
import { registerNetworkAutomationRoutes } from "./routes/network-automation.routes";
import { registerSaasRoutes } from "./routes/saas.routes";
import { masterPrisma, prisma, runWithTenantContext, runWithTenantDb } from "./lib/db";
import { resolveHostStatus } from "./lib/tenant-host";
import { decryptSecret } from "./lib/crypto";
import {
  ensureIsolirRadiusGroup,
  getServiceRadiusGroupKey,
  syncProfileToRadius,
  syncSubscriptionToRadius
} from "./services/radius-sync.service";
import { getVoucherRadiusGroupKey, syncVoucherProfileToRadius } from "./services/voucher.service";
import {
  migrateLegacyTenantToDedicatedDb,
  pushSchemaToTenantDatabase
} from "./services/tenant-db.service";

declare module "fastify" {
  interface FastifyRequest {
    rawBodyText?: string;
  }
}

async function syncRadiusForCurrentDatabase() {
  await ensureIsolirRadiusGroup();
  const [svcProfiles, vcProfiles, subs] = await Promise.all([
    prisma.serviceProfile.findMany(),
    prisma.voucherProfile.findMany(),
    prisma.subscription.findMany({
      where: { status: { in: ["ACTIVE", "ISOLATED"] } },
      select: {
        username: true,
        passwordEnc: true,
        profileId: true,
        status: true,
        staticIp: true,
        addressList: true
      }
    })
  ]);
  for (const p of svcProfiles) {
    await syncProfileToRadius({
      groupKey: getServiceRadiusGroupKey(p.id),
      mikrotikGroup: p.radiusGroup,
      rateLimit: p.rateLimit,
      framedPool: p.framedPool,
      sharedUsers: p.sharedUsers
    });
  }
  for (const vp of vcProfiles) {
    await syncVoucherProfileToRadius({
      groupKey: getVoucherRadiusGroupKey(vp.id),
      mikrotikGroup: vp.radiusGroup,
      rateLimit: vp.rateLimit,
      addressList: vp.addressList,
      sharedUsers: vp.sharedUsers,
      quotaMb: vp.quotaMb,
      durationMin: vp.durationMin
    });
  }
  for (const s of subs) {
    await syncSubscriptionToRadius({
      username: s.username,
      passwordPlain: decryptSecret(s.passwordEnc),
      radiusGroup: getServiceRadiusGroupKey(s.profileId),
      status: s.status,
      staticIp: s.staticIp,
      addressList: s.addressList
    });
  }
}

async function bootstrap() {
  const app = Fastify({
    trustProxy: true,
    logger: {
      level: process.env.NODE_ENV === "production" ? "info" : "debug"
    }
  });

  app.addContentTypeParser("application/json", { parseAs: "string" }, (req, body, done) => {
    const str = typeof body === "string" ? body : body.toString("utf8");
    req.rawBodyText = str;
    if (!str) {
      done(null, {});
      return;
    }
    try {
      done(null, JSON.parse(str));
    } catch (err) {
      done(err as Error, undefined);
    }
  });

  // Database-per-Tenant routing: ikat subdomain klien ke DB khusus, tolak subdomain tak terdaftar (404)
  app.addHook("onRequest", (request, reply, done) => {
    const url = request.url || "";
    if (url.startsWith("/api/health") || url.startsWith("/api/public/host-check")) {
      done();
      return;
    }

    resolveHostStatus(request)
      .then((status) => {
        if (status.kind === "unknown") {
          reply.code(404).send({
            error: "Site tidak ditemukan",
            code: "TENANT_NOT_FOUND",
            host: status.host
          });
          return;
        }
        if (status.kind === "master" || !status.tenant.dbName) {
          done();
          return;
        }
        const hostTenant = status.tenant;
        const isPublicSafe = url.startsWith("/api/public/");
        if (!isPublicSafe) {
          if (!hostTenant.isActive) {
            reply.code(403).send({ error: `Akun Site "${hostTenant.name}" sedang dinonaktifkan` });
            return;
          }
          if (hostTenant.expiredAt && hostTenant.expiredAt < new Date()) {
            reply.code(403).send({ error: `Masa aktif Site "${hostTenant.name}" telah berakhir` });
            return;
          }
        }
        runWithTenantContext(
          {
            dbName: hostTenant.dbName!,
            tenantId: hostTenant.id,
            tenantCode: hostTenant.code,
            tenantName: hostTenant.name,
            domain: hostTenant.domain || `${hostTenant.code}.adtradius.my.id`
          },
          () => done()
        );
      })
      .catch((err) => done(err as Error));
  });

  app.addHook("onSend", async (_request, reply, payload) => {
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("X-Frame-Options", "DENY");
    reply.header("Referrer-Policy", "strict-origin-when-cross-origin");
    reply.header("Permissions-Policy", "camera=(), microphone=(), geolocation=(self)");
    reply.header("X-XSS-Protection", "0");
    return payload;
  });

  app.setErrorHandler((err, _request, reply) => {
    const anyErr = err as {
      code?: string;
      statusCode?: number;
      message?: string;
      meta?: { target?: string | string[] };
    };
    if (anyErr.code === "P2002") {
      const rawTarget = anyErr.meta?.target;
      const targetStr = Array.isArray(rawTarget) ? rawTarget.join(", ") : String(rawTarget || "");
      let errorMsg = "Data duplikat sudah terdaftar (kode/username/IP harus unik)";
      if (targetStr.includes("radiusGroup")) {
        errorMsg = "Nama Grup RADIUS sudah digunakan oleh profile lain. Silakan gunakan nama Grup RADIUS yang berbeda.";
      } else if (targetStr.includes("username")) {
        errorMsg = "Username sudah terdaftar. Silakan gunakan username lain.";
      } else if (targetStr.includes("ipAddress")) {
        errorMsg = "IP Address sudah terdaftar.";
      } else if (targetStr.includes("name")) {
        errorMsg = "Nama data sudah terdaftar (tidak boleh duplikat).";
      } else if (targetStr.includes("code")) {
        errorMsg = "Kode sudah terdaftar.";
      } else if (targetStr) {
        errorMsg = `Data duplikat sudah terdaftar (${targetStr}).`;
      }
      return reply.code(409).send({ error: errorMsg });
    }
    if (anyErr.code === "P2003") {
      return reply.code(400).send({ error: "Referensi data terkait tidak valid atau masih dipakai" });
    }
    if (anyErr.code === "P2025") {
      return reply.code(404).send({ error: "Data tidak ditemukan" });
    }
    if (anyErr.statusCode && anyErr.statusCode < 500) {
      return reply.code(anyErr.statusCode).send({ error: anyErr.message || "Permintaan tidak valid" });
    }
    app.log.error(err);
    return reply.code(500).send({ error: "Terjadi kesalahan internal server" });
  });

  await app.register(cors, {
    origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(",") : true,
    credentials: true
  });
  await app.register(cookie);

  await registerCoreRoutes(app);
  await registerBillingRoutes(app);
  await registerSystemRoutes(app);
  await registerVoucherMitraRoutes(app);
  await registerPortalTicketFtthRoutes(app);
  await registerNetworkAutomationRoutes(app);
  await registerSaasRoutes(app);

  await masterPrisma.tenant
    .upsert({
      where: { id: "default" },
      update: {},
      create: {
        id: "default",
        code: "utama",
        name: "Site Utama",
        planName: "UNLIMITED",
        maxRouters: 0,
        maxCustomers: 0,
        maxVouchers: 0,
        monthlyFee: 0,
        isActive: true
      }
    })
    .catch(() => null);

  // Migrasi otomatis tenant lama yang belum punya database khusus & sinkron skema tenant DB
  try {
    const clientTenants = await masterPrisma.tenant.findMany({
      where: { id: { not: "default" } }
    });
    for (const t of clientTenants) {
      if (!t.dbName) {
        const dbName = await migrateLegacyTenantToDedicatedDb(t.id);
        app.log.info({ tenantId: t.id, code: t.code, dbName }, "[API] Tenant dimigrasikan ke database khusus");
      } else {
        await pushSchemaToTenantDatabase(t.dbName).catch((err) => {
          app.log.warn({ err, dbName: t.dbName }, "[API] Gagal sinkron skema database tenant saat startup");
        });
      }
    }
  } catch (migErr) {
    app.log.warn({ err: migErr }, "[API] Gagal pemeriksaan migrasi database tenant");
  }

  // Sinkronkan tabel radius_realms & isolasi group SUB_<id> / VC_<id> lintas master + semua DB klien
  try {
    await masterPrisma.systemSetting.upsert({
      where: { id: "default" },
      update: {},
      create: { id: "default" }
    });
    await syncAllActiveRadiusRealms();
    await syncRadiusForCurrentDatabase();

    const activeClientDbs = await masterPrisma.tenant.findMany({
      where: { id: { not: "default" }, isActive: true, dbName: { not: null } },
      select: { id: true, code: true, name: true, domain: true, dbName: true }
    });
    for (const t of activeClientDbs) {
      if (!t.dbName) continue;
      await runWithTenantDb(
        t.dbName,
        async () => {
          await syncRadiusForCurrentDatabase();
        },
        {
          tenantId: t.id,
          tenantCode: t.code,
          tenantName: t.name,
          domain: t.domain || ""
        }
      ).catch((err) => {
        app.log.warn({ err, dbName: t.dbName }, "[API] Gagal sinkron RADIUS untuk database tenant");
      });
    }
  } catch (syncErr) {
    app.log.warn({ err: syncErr }, "[API] Gagal sinkronisasi awal RADIUS realms/groups");
  }

  const port = Number(process.env.API_PORT || 4101);
  await app.listen({ port, host: "0.0.0.0" });
  console.log(`[API] Server berjalan di port ${port}`);
}

bootstrap().catch((err) => {
  console.error("[API] Gagal start:", err);
  process.exit(1);
});
