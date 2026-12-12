import { FastifyInstance } from "fastify";
import { changePasswordSchema, formatRupiah, loginSchema, nasDeviceSchema, serviceProfileSchema, createSubscriptionSchema, billingSettingSchema } from "@momonet/shared";
import { getCurrentTenantContext, getRadiusPool, getRedis, getTenantPublicUrl, isMasterContext, prisma } from "../lib/db";
import { decryptSecret, encryptSecret, hashPassword, hashToken, signJwt, verifyPassword } from "../lib/crypto";
import { getEffectiveTenantId, requireAuth, requirePermission } from "../lib/auth";
import { resolveTenantByHost } from "../lib/tenant-host";
import { createRateLimiter } from "../lib/rate-limit";
import {
  closeStaleSession,
  ensureIsolirRadiusGroup,
  getActiveSessionForUser,
  getServiceRadiusGroupKey,
  listLatestSessionIps,
  listOfflineSessions,
  listOnlineSessions,
  removeNasFromRadius,
  removeSubscriptionFromRadius,
  syncNasToRadius,
  syncProfileToRadius,
  syncSubscriptionToRadius
} from "../services/radius-sync.service";
import {
  calculatePpnAmount,
  calculateProrataAmount,
  computeNextIsolateDate,
  computePlanChangeProrata,
  generateInvoiceNumber,
  isolateSubscription,
  unisolateSubscription
} from "../services/billing.service";
import { enqueueCoaDisconnect } from "../lib/queues";
import { buildRegistrationVariables, createAndEnqueueWaLog, queueTriggerNotification } from "../services/fonnte.service";
import {
  allocateNextActiveCidr,
  allocateNextVpnIp,
  buildVpnUsername,
  computeRouterIpPlan,
  findConflictingRouter,
  generateMikrotikRouterScript,
  generateRandomCredential,
  generateRemoteOntRoutesScript,
  generateStaticRoutingScript,
  isExternalVpnConnection
} from "../services/router-network.service";
import { syncAllRoutersSnmp, syncRouterSnmpById } from "../services/mikrotik-snmp.service";

function normalizeRadiusKeys(username: string): string[] {
  const clean = username.trim().toLowerCase();
  if (!clean) return [];
  const base = clean.split("@")[0];
  return base && base !== clean ? [clean, base] : [clean];
}

export function escapeMikrotikString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n]/g, " ");
}

export function formatMikrotikSecretLine(params: {
  username: string;
  password: string;
  serviceCategory?: string;
  profileName: string;
  customerName: string;
  staticIp?: string | null;
}): string {
  const service =
    params.serviceCategory === "HOTSPOT"
      ? "hotspot"
      : params.serviceCategory === "DHCP"
        ? "any"
        : "pppoe";
  const remotePart = params.staticIp ? ` remote-address="${escapeMikrotikString(params.staticIp)}"` : "";
  return `/ppp secret add name="${escapeMikrotikString(params.username)}" password="${escapeMikrotikString(params.password)}" service=${service} profile="${escapeMikrotikString(params.profileName)}"${remotePart} comment="${escapeMikrotikString(params.customerName)}"`;
}

export async function registerCoreRoutes(app: FastifyInstance) {
  // Healthcheck (Publik terbatas)
  app.get("/api/health", async () => {
    let dbOk = false;
    let radiusDbOk = false;
    let redisOk = false;
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbOk = true;
    } catch {
      dbOk = false;
    }
    try {
      await getRadiusPool().query("SELECT 1");
      radiusDbOk = true;
    } catch {
      radiusDbOk = false;
    }
    try {
      const pong = await getRedis().ping();
      redisOk = pong === "PONG";
    } catch {
      redisOk = false;
    }
    return {
      status: dbOk && radiusDbOk && redisOk ? "ok" : "degraded",
      timestamp: new Date().toISOString(),
      services: { billingDb: dbOk, radiusDb: radiusDbOk, redis: redisOk }
    };
  });

  // Auth Login (rate-limited: max 15 percobaan / 15 menit per IP)
  app.post(
    "/api/auth/login",
    {
      preHandler: [
        createRateLimiter({ keyPrefix: "admin_login", maxRequests: 15, windowSeconds: 900 })
      ]
    },
    async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || "Input tidak valid" });
    }
    const { username, password } = parsed.data;
    const user = await prisma.user.findUnique({
      where: { username },
      include: { role: true }
    });
    if (!user || !user.isActive || !verifyPassword(password, user.passwordHash)) {
      return reply.code(401).send({ error: "Username atau password salah" });
    }

    const tenant = await prisma.tenant.findUnique({
      where: { id: user.tenantId || "default" }
    });
    if (tenant && tenant.id !== "default" && !tenant.isActive) {
      return reply.code(403).send({ error: `Akun Site "${tenant.name}" sedang dinonaktifkan` });
    }
    if (tenant && tenant.id !== "default" && tenant.expiredAt && tenant.expiredAt < new Date()) {
      return reply.code(403).send({ error: `Masa aktif Site "${tenant.name}" telah berakhir` });
    }

    const isSuperAdmin =
      isMasterContext() &&
      user.role.permissions.includes("*") &&
      (!user.tenantId || user.tenantId === "default");

    if (isMasterContext()) {
      const hostTenant = await resolveTenantByHost(request).catch(() => null);
      if (hostTenant) {
        if (hostTenant.id !== "default" && !hostTenant.isActive) {
          return reply.code(403).send({ error: `Akun Site "${hostTenant.name}" sedang dinonaktifkan` });
        }
        if (hostTenant.id !== "default" && hostTenant.expiredAt && hostTenant.expiredAt < new Date()) {
          return reply.code(403).send({ error: `Masa aktif Site "${hostTenant.name}" telah berakhir` });
        }
        if (!isSuperAdmin && (user.tenantId || "default") !== hostTenant.id) {
          return reply.code(403).send({ error: "Akun ini tidak terdaftar untuk subdomain ini" });
        }
      }
    }

    const token = signJwt({ sub: user.id, username: user.username, role: user.role.name });
    const expiresAt = new Date(Date.now() + 7 * 86400 * 1000);
    await prisma.userSession.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(token),
        deviceInfo: request.headers["user-agent"]?.slice(0, 120) || "Web Browser",
        ipAddress: request.ip,
        expiresAt
      }
    });
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date(), lastLoginIp: request.ip }
    });
    await prisma.auditLog.create({
      data: {
        tenantId: user.tenantId || "default",
        userId: user.id,
        actorName: user.fullName,
        ipAddress: request.ip,
        action: "LOGIN",
        detail: `Login berhasil sebagai ${user.role.name}`
      }
    });

    const isHttps =
      request.protocol === "https" || request.headers["x-forwarded-proto"] === "https";
    reply.setCookie("br_token", token, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      maxAge: 7 * 86400
    });

    const tenantCtx = getCurrentTenantContext();
    return {
      token,
      user: {
        id: user.id,
        tenantId: user.tenantId || "default",
        tenantCode: tenant?.code || tenantCtx?.tenantCode || "utama",
        tenantName: tenant?.name || tenantCtx?.tenantName || "Site Utama",
        isSuperAdmin,
        fullName: user.fullName,
        username: user.username,
        role: user.role.name,
        permissions: user.role.permissions
      }
    };
  });

  app.post("/api/auth/logout", { preHandler: [requireAuth] }, async (request, reply) => {
    if (request.authUser) {
      await prisma.userSession.deleteMany({ where: { id: request.authUser.sessionId } });
    }
    reply.clearCookie("br_token", { path: "/" });
    return { ok: true };
  });

  app.get("/api/auth/me", { preHandler: [requireAuth] }, async (request) => {
    return { user: request.authUser };
  });

  app.post("/api/auth/change-password", { preHandler: [requireAuth] }, async (request, reply) => {
    const parsed = changePasswordSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || "Password tidak valid" });
    }
    const user = await prisma.user.findUniqueOrThrow({ where: { id: request.authUser!.id } });
    if (!verifyPassword(parsed.data.currentPassword, user.passwordHash)) {
      return reply.code(400).send({ error: "Password lama tidak sesuai" });
    }
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: hashPassword(parsed.data.newPassword) }
    });
    return { ok: true };
  });

  // Dashboard (/home)
  app.get("/api/dashboard", { preHandler: [requireAuth] }, async (request) => {
    const q = (request.query || {}) as { year?: string; month?: string };
    const tenantId = getEffectiveTenantId(request);
    const now = new Date();
    const selectedYear = Math.min(2100, Math.max(2020, Number(q.year) || now.getFullYear()));
    const selectedMonth = Math.min(12, Math.max(1, Number(q.month) || now.getMonth() + 1));

    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfMonth = new Date(selectedYear, selectedMonth - 1, 1);
    const endOfMonth = new Date(selectedYear, selectedMonth, 1);
    const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();

    const [
      todayInvoiceAgg,
      monthPayments,
      todayExpenseAgg,
      monthOtherIncomes,
      monthExpenses,
      isolatedCount,
      activeSubCount,
      totalSubscriptions,
      totalVouchers,
      nasCount,
      recentLogs,
      onlineSessions,
      soldVouchersToday,
      soldVouchersMonth,
      allVoucherUsernames,
      allSubUsernames
    ] = await Promise.all([
      prisma.payment.aggregate({
        _sum: { amount: true },
        where: { paidAt: { gte: startOfDay }, invoice: { subscription: { tenantId } } }
      }),
      prisma.payment.findMany({
        select: { amount: true, paidAt: true },
        where: { paidAt: { gte: startOfMonth, lt: endOfMonth }, invoice: { subscription: { tenantId } } }
      }),
      prisma.operatingTransaction.aggregate({
        _sum: { total: true },
        where: { tenantId, type: "EXPENSE", trxDate: { gte: startOfDay } }
      }),
      prisma.operatingTransaction.findMany({
        select: { total: true, trxDate: true },
        where: { tenantId, type: "INCOME", trxDate: { gte: startOfMonth, lt: endOfMonth } }
      }),
      prisma.operatingTransaction.findMany({
        select: { total: true, trxDate: true },
        where: { tenantId, type: "EXPENSE", trxDate: { gte: startOfMonth, lt: endOfMonth } }
      }),
      prisma.subscription.count({ where: { tenantId, status: "ISOLATED" } }),
      prisma.subscription.count({ where: { tenantId, status: "ACTIVE" } }),
      prisma.subscription.count({ where: { tenantId } }),
      prisma.voucher.count({ where: { tenantId } }),
      prisma.nasDevice.count({ where: { tenantId, isActive: true } }),
      prisma.auditLog.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" }, take: 8 }),
      listOnlineSessions(10000).catch(() => []),
      prisma.voucher.findMany({
        where: { tenantId, status: { in: ["ACTIVE", "EXPIRED"] }, activatedAt: { gte: startOfDay } },
        include: { profile: { select: { price: true } } }
      }),
      prisma.voucher.findMany({
        where: { tenantId, status: { in: ["ACTIVE", "EXPIRED"] }, activatedAt: { gte: startOfMonth, lt: endOfMonth } },
        include: { profile: { select: { price: true } } }
      }),
      prisma.voucher.findMany({ where: { tenantId }, select: { username: true } }),
      prisma.subscription.findMany({ where: { tenantId }, select: { username: true } })
    ]);

    const voucherSet = new Set(allVoucherUsernames.map((v) => v.username));
    const subSet = new Set((allSubUsernames || []).map((s) => s.username));
    const voucherOnline = onlineSessions.filter((s) => voucherSet.has(s.username)).length;
    const pppoeOnline = onlineSessions.filter((s) => subSet.has(s.username)).length;
    const voucherIncome = soldVouchersToday.reduce((sum, v) => sum + v.profile.price, 0);

    const dailyIncome = new Array<number>(daysInMonth).fill(0);
    const dailyExpense = new Array<number>(daysInMonth).fill(0);

    for (const p of monthPayments) {
      const idx = new Date(p.paidAt).getDate() - 1;
      if (idx >= 0 && idx < daysInMonth) dailyIncome[idx] += p.amount;
    }
    for (const v of soldVouchersMonth) {
      if (!v.activatedAt) continue;
      const idx = new Date(v.activatedAt).getDate() - 1;
      if (idx >= 0 && idx < daysInMonth) dailyIncome[idx] += v.profile.price;
    }
    for (const inc of monthOtherIncomes) {
      const idx = new Date(inc.trxDate).getDate() - 1;
      if (idx >= 0 && idx < daysInMonth) dailyIncome[idx] += inc.total;
    }
    for (const ex of monthExpenses) {
      const idx = new Date(ex.trxDate).getDate() - 1;
      if (idx >= 0 && idx < daysInMonth) dailyExpense[idx] += ex.total;
    }

    const dailyChart = Array.from({ length: daysInMonth }, (_, i) => ({
      day: i + 1,
      label: String(i + 1).padStart(2, "0"),
      income: dailyIncome[i],
      expense: dailyExpense[i]
    }));

    const monthIncome = dailyIncome.reduce((a, b) => a + b, 0);
    const monthExpense = dailyExpense.reduce((a, b) => a + b, 0);

    return {
      today: {
        voucherIncome,
        invoiceIncome: todayInvoiceAgg._sum.amount || 0,
        expense: todayExpenseAgg._sum.total || 0,
        voucherOnline,
        pppoeOnline,
        isolatedCustomers: isolatedCount
      },
      month: {
        year: selectedYear,
        month: selectedMonth,
        totalIncome: monthIncome,
        totalExpense: monthExpense,
        totalProfit: monthIncome - monthExpense
      },
      dailyChart,
      summary: {
        activeSubscriptions: activeSubCount,
        totalSubscriptions,
        totalVouchers,
        totalOnlineSessions: voucherOnline + pppoeOnline,
        nasCount
      },
      recentLogs
    };
  });

  // Router / NAS MikroTik (/routers)
  app.get("/api/routers", { preHandler: [requirePermission("router.view")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    const [rows, sessions] = await Promise.all([
      prisma.nasDevice.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" } }),
      listOnlineSessions(10000).catch(() => [])
    ]);
    const onlineByNasIp = new Map<string, number>();
    for (const s of sessions as Array<{ nas_ip?: string }>) {
      const ip = String(s.nas_ip || "").trim();
      if (!ip) continue;
      onlineByNasIp.set(ip, (onlineByNasIp.get(ip) || 0) + 1);
    }

    return rows.map((r) => ({
      ...r,
      secretEnc: undefined,
      vpnPasswordEnc: undefined,
      secretMasked: "••••••••",
      hasVpnCredentials: Boolean(r.vpnUsername && r.vpnPasswordEnc),
      onlineCount: onlineByNasIp.get(r.ipAddress) || 0,
      ipPlan: computeRouterIpPlan(r.activeCidr)
    }));
  });

  app.get("/api/routers/ip-plan", { preHandler: [requirePermission("router.view")] }, async (request) => {
    const q = (request.query || {}) as { cidr?: string };
    return computeRouterIpPlan(q.cidr || "10.200.0.1/20");
  });

  app.get("/api/routers/next-cidr", { preHandler: [requirePermission("router.view")] }, async (request) => {
    const q = (request.query || {}) as { prefix?: string; exclude?: string };
    const parsedPrefix = Number(q.prefix || 20);
    const prefix = Number.isInteger(parsedPrefix) && parsedPrefix >= 16 && parsedPrefix <= 28 ? parsedPrefix : 20;
    const existing = await prisma.nasDevice.findMany({ select: { activeCidr: true } });
    const dbCidrs = existing.map((r) => r.activeCidr).filter(Boolean);
    const excludeCidrs = (q.exclude || "")
      .split(",")
      .map((s) => s.trim())
      .filter((s) => /^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$/.test(s));

    let cidr: string;
    try {
      cidr = allocateNextActiveCidr([...dbCidrs, ...excludeCidrs], prefix);
    } catch {
      cidr = allocateNextActiveCidr(dbCidrs, prefix);
    }
    return { cidr, ipPlan: computeRouterIpPlan(cidr) };
  });

  app.get("/api/routers/remote-ont-routes", { preHandler: [requirePermission("router.script")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    const routers = await prisma.nasDevice.findMany({
      where: { tenantId },
      orderBy: { name: "asc" },
      select: { name: true, ipAddress: true, activeCidr: true, isActive: true }
    });
    return {
      script: generateRemoteOntRoutesScript(routers),
      sites: routers.map((r) => ({
        name: r.name,
        ipAddress: r.ipAddress,
        isActive: r.isActive,
        ...computeRouterIpPlan(r.activeCidr)
      }))
    };
  });

  app.get("/api/routers/static-routing-script", { preHandler: [requirePermission("router.script")] }, async (request) => {
    const q = (request.query || {}) as { gateway?: string };
    let fallbackHost = "billing.adtradius.my.id";
    try {
      fallbackHost = new URL(getTenantPublicUrl()).hostname;
    } catch {
      // ignore
    }
    const vpnHost = process.env.VPN_PUBLIC_HOST || fallbackHost;
    return { script: generateStaticRoutingScript(q.gateway || "192.168.1.1", vpnHost) };
  });

  app.post("/api/routers/snmp-sync-all", { preHandler: [requirePermission("router.view")] }, async () => {
    return syncAllRoutersSnmp();
  });

  app.post("/api/routers", { preHandler: [requirePermission("router.create")] }, async (request, reply) => {
    const parsed = nasDeviceSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || "Data router tidak valid" });
    }
    const d = parsed.data;
    const tenantId = getEffectiveTenantId(request);
    const [tenant, tenantRouterCount] = await Promise.all([
      prisma.tenant.findUnique({ where: { id: tenantId } }),
      prisma.nasDevice.count({ where: { tenantId } })
    ]);
    if (tenant && tenant.maxRouters > 0 && tenantRouterCount >= tenant.maxRouters) {
      return reply.code(403).send({
        error: `Batas kuota router site (${tenant.maxRouters} NAS) telah tercapai. Hubungi Super Admin untuk upgrade ke Unlimited.`
      });
    }
    const isExternal = isExternalVpnConnection(d.connectionType);
    const existingRows = await prisma.nasDevice.findMany({
      select: { id: true, name: true, ipAddress: true, activeCidr: true }
    });
    const existingIps = existingRows.map((r) => r.ipAddress);
    const existingCidrs = existingRows.map((r) => r.activeCidr);

    let resolvedIp = (d.ipAddress || "").trim();
    if (!resolvedIp) {
      if (!isExternal) {
        return reply.code(400).send({ error: "IP Address NAS wajib diisi untuk router LAN / IP Public" });
      }
      resolvedIp = allocateNextVpnIp(existingIps);
    }

    let resolvedActiveCidr = (d.activeCidr || "").trim();
    if (!resolvedActiveCidr) {
      resolvedActiveCidr = allocateNextActiveCidr(existingCidrs, 20);
    } else {
      const conflict = findConflictingRouter(resolvedActiveCidr, existingRows);
      if (conflict) {
        const suggestion = allocateNextActiveCidr(existingCidrs, 20);
        return reply.code(400).send({
          error: `Segment ${computeRouterIpPlan(resolvedActiveCidr).activeNetworkCidr} bentrok dengan router "${conflict.name}" (${conflict.plan.activeNetworkCidr}). Gunakan segment unik lain, misalnya ${suggestion}.`
        });
      }
    }

    const plainSecret = (d.secret || "").trim() || generateRandomCredential(16);
    const vpnUsername = isExternal ? buildVpnUsername(d.name) : null;
    const vpnPasswordPlain = isExternal ? generateRandomCredential(14) : null;
    const vpnProtocol = isExternal
      ? d.vpnProtocol || (d.connectionType === "L2TP" ? "L2TP" : d.connectionType === "SSTP" ? "SSTP" : "OVPN")
      : null;

    const created = await prisma.nasDevice.create({
      data: {
        tenantId,
        name: d.name,
        connectionType: d.connectionType,
        ipAddress: resolvedIp,
        secretEnc: encryptSecret(plainSecret),
        coaPort: d.coaPort,
        routerOsVersion: d.routerOsVersion,
        snmpCommunity: (d.snmpCommunity || "").trim() || "public",
        snmpPort: d.snmpPort,
        vpnUsername,
        vpnPasswordEnc: vpnPasswordPlain ? encryptSecret(vpnPasswordPlain) : null,
        vpnProtocol,
        activeCidr: resolvedActiveCidr,
        isolirAction: d.isolirAction || "WEBPROXY",
        natMode: d.natMode || "MASQUERADE",
        isActive: d.isActive,
        description: d.description || null
      }
    });

    await syncNasToRadius({
      ipAddress: created.ipAddress,
      name: created.name,
      secretPlain: plainSecret,
      isActive: created.isActive
    });

    await prisma.auditLog.create({
      data: {
        userId: request.authUser?.id,
        actorName: request.authUser?.fullName || "Admin",
        ipAddress: request.ip,
        action: "CREATE_ROUTER",
        detail: `Tambah NAS MikroTik ${created.name} (${created.ipAddress}, ${created.connectionType})`
      }
    });

    return reply.code(201).send({
      ...created,
      secretEnc: undefined,
      vpnPasswordEnc: undefined,
      secretMasked: "••••••••",
      hasVpnCredentials: Boolean(created.vpnUsername && created.vpnPasswordEnc),
      ipPlan: computeRouterIpPlan(created.activeCidr)
    });
  });

  app.get("/api/routers/:id/script", { preHandler: [requirePermission("router.script")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const q = (request.query || {}) as {
      routeros?: string;
      nat?: string;
      service?: string;
      vpn?: string;
      isolir?: string;
      cidr?: string;
    };
    const nas = await prisma.nasDevice.findUnique({ where: { id } });
    if (!nas) return reply.code(404).send({ error: "Router tidak ditemukan" });

    const secret = decryptSecret(nas.secretEnc);
    const vpnPassword = nas.vpnPasswordEnc ? decryptSecret(nas.vpnPasswordEnc) : null;
    const radiusServerIp = process.env.RADIUS_PUBLIC_OR_VPN_IP || "10.10.10.7";
    const vpnServerIp = process.env.VPN_GATEWAY_IP || "172.31.192.1";
    const billingPublicUrl = getTenantPublicUrl();
    let fallbackHost = "billing.adtradius.my.id";
    try {
      fallbackHost = new URL(billingPublicUrl).hostname;
    } catch {
      // ignore
    }
    const vpnHost = process.env.VPN_PUBLIC_HOST || fallbackHost;

    const generated = generateMikrotikRouterScript({
      routerName: nas.name,
      nasIp: nas.ipAddress,
      connectionType: nas.connectionType,
      routerOsVersion: q.routeros || nas.routerOsVersion,
      radiusSecret: secret,
      coaPort: nas.coaPort,
      snmpCommunity: nas.snmpCommunity || "public",
      radiusServerIp,
      vpnServerIp,
      vpnHost,
      vpnProtocol: q.vpn || nas.vpnProtocol,
      vpnUsername: nas.vpnUsername,
      vpnPassword,
      activeCidr: q.cidr || nas.activeCidr,
      isolirAction: q.isolir || nas.isolirAction,
      natMode: q.nat || nas.natMode,
      service: q.service || "PPPOE_HOTSPOT",
      billingPublicUrl
    });

    return {
      router: nas.name,
      nasIp: nas.ipAddress,
      connectionType: nas.connectionType,
      script: generated.script,
      ipPlan: generated.ipPlan
    };
  });

  app.post("/api/routers/:id/snmp", { preHandler: [requirePermission("router.view")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const q = (request.query || {}) as { detail?: string };
    const nas = await prisma.nasDevice.findUnique({ where: { id } });
    if (!nas) return reply.code(404).send({ error: "Router tidak ditemukan" });
    const detail = await syncRouterSnmpById(id, q.detail === "1");
    const updated = await prisma.nasDevice.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        ipAddress: true,
        snmpStatus: true,
        snmpIdentity: true,
        snmpModel: true,
        snmpRosVersion: true,
        snmpCpuLoad: true,
        snmpMemUsedPct: true,
        snmpUptime: true,
        snmpActivePppoe: true,
        snmpLastCheckedAt: true
      }
    });
    return { router: updated, detail };
  });

  app.put("/api/routers/:id", { preHandler: [requirePermission("router.update")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = nasDeviceSchema.partial().safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || "Data router tidak valid" });
    }
    const existing = await prisma.nasDevice.findUnique({ where: { id } });
    if (!existing) return reply.code(404).send({ error: "Router tidak ditemukan" });

    const d = parsed.data;
    const nextConn = d.connectionType ?? existing.connectionType;
    const isExternal = isExternalVpnConnection(nextConn);

    let nextIp = d.ipAddress !== undefined ? (d.ipAddress || "").trim() : existing.ipAddress;
    if (!nextIp && isExternal) {
      const others = await prisma.nasDevice.findMany({ where: { id: { not: id } }, select: { ipAddress: true } });
      nextIp = allocateNextVpnIp(others.map((o) => o.ipAddress));
    }
    if (!nextIp) {
      return reply.code(400).send({ error: "IP Address NAS tidak boleh kosong" });
    }

    if (d.activeCidr && d.activeCidr.trim() && d.activeCidr.trim() !== existing.activeCidr) {
      const othersForCidr = await prisma.nasDevice.findMany({
        where: { id: { not: id } },
        select: { id: true, name: true, activeCidr: true }
      });
      const conflict = findConflictingRouter(d.activeCidr.trim(), othersForCidr, id);
      if (conflict) {
        const suggestion = allocateNextActiveCidr(
          othersForCidr.map((o) => o.activeCidr),
          20
        );
        return reply.code(400).send({
          error: `Segment ${computeRouterIpPlan(d.activeCidr).activeNetworkCidr} bentrok dengan router "${conflict.name}" (${conflict.plan.activeNetworkCidr}). Saran segment bebas: ${suggestion}.`
        });
      }
    }

    const needVpnCreds = isExternal && (!existing.vpnUsername || !existing.vpnPasswordEnc);
    const updated = await prisma.nasDevice.update({
      where: { id },
      data: {
        ...(d.name !== undefined ? { name: d.name } : {}),
        ...(d.connectionType !== undefined ? { connectionType: d.connectionType } : {}),
        ipAddress: nextIp,
        ...(d.secret && d.secret.trim() ? { secretEnc: encryptSecret(d.secret.trim()) } : {}),
        ...(d.coaPort !== undefined ? { coaPort: d.coaPort } : {}),
        ...(d.routerOsVersion !== undefined ? { routerOsVersion: d.routerOsVersion } : {}),
        ...(d.snmpCommunity !== undefined ? { snmpCommunity: d.snmpCommunity } : {}),
        ...(d.snmpPort !== undefined ? { snmpPort: d.snmpPort } : {}),
        ...(d.vpnProtocol !== undefined ? { vpnProtocol: d.vpnProtocol } : {}),
        ...(d.activeCidr && d.activeCidr.trim() ? { activeCidr: d.activeCidr.trim() } : {}),
        ...(d.isolirAction !== undefined ? { isolirAction: d.isolirAction } : {}),
        ...(d.natMode !== undefined ? { natMode: d.natMode } : {}),
        ...(needVpnCreds
          ? {
              vpnUsername: buildVpnUsername(d.name || existing.name),
              vpnPasswordEnc: encryptSecret(generateRandomCredential(14))
            }
          : {}),
        ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
        ...(d.description !== undefined ? { description: d.description } : {})
      }
    });

    if (existing.ipAddress !== updated.ipAddress) {
      await removeNasFromRadius(existing.ipAddress);
    }
    await syncNasToRadius({
      ipAddress: updated.ipAddress,
      name: updated.name,
      secretPlain: d.secret && d.secret.trim() ? d.secret.trim() : decryptSecret(updated.secretEnc),
      isActive: updated.isActive
    });

    return {
      ...updated,
      secretEnc: undefined,
      vpnPasswordEnc: undefined,
      secretMasked: "••••••••",
      hasVpnCredentials: Boolean(updated.vpnUsername && updated.vpnPasswordEnc),
      ipPlan: computeRouterIpPlan(updated.activeCidr)
    };
  });

  app.delete("/api/routers/:id", { preHandler: [requirePermission("router.delete")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const nas = await prisma.nasDevice.findUnique({ where: { id } });
    if (!nas) return reply.code(404).send({ error: "Router tidak ditemukan" });
    await prisma.nasDevice.delete({ where: { id } });
    await removeNasFromRadius(nas.ipAddress);
    return { ok: true };
  });

  // Service Profiles (/profile/langganan)
  app.get("/api/profiles", { preHandler: [requirePermission("langganan.view")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    return prisma.serviceProfile.findMany({
      where: { tenantId },
      include: { _count: { select: { subscriptions: true } } },
      orderBy: { price: "asc" }
    });
  });

  app.post("/api/profiles/bulk", { preHandler: [requirePermission("langganan.update")] }, async (request, reply) => {
    const tenantId = getEffectiveTenantId(request);
    const b = (request.body || {}) as { ids?: string[]; action?: string };
    const ids = Array.isArray(b.ids) ? Array.from(new Set(b.ids.filter(Boolean))) : [];
    if (ids.length === 0) return reply.code(400).send({ error: "Pilih minimal 1 profile" });

    if (b.action === "SET_ACTIVE" || b.action === "SET_INACTIVE") {
      await prisma.serviceProfile.updateMany({
        where: { id: { in: ids }, tenantId },
        data: { isActive: b.action === "SET_ACTIVE" }
      });
      return { ok: true, affected: ids.length };
    }
    if (b.action === "DELETE") {
      const used = await prisma.subscription.count({ where: { profileId: { in: ids } } });
      if (used > 0) {
        return reply.code(400).send({ error: "Sebagian profile masih dipakai oleh pelanggan" });
      }
      await prisma.serviceProfile.deleteMany({ where: { id: { in: ids }, tenantId } });
      return { ok: true, affected: ids.length };
    }
    return reply.code(400).send({ error: "Aksi bulk tidak valid" });
  });

  app.post("/api/profiles", { preHandler: [requirePermission("langganan.create")] }, async (request, reply) => {
    const parsed = serviceProfileSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || "Data profile tidak valid" });
    }
    const d = parsed.data;
    const tenantId = getEffectiveTenantId(request);
    const cleanName = d.name.trim();
    const rawGroup = d.radiusGroup.trim() || "BILLING_ACTIVE";
    const normalizedGroup = rawGroup
      .toUpperCase()
      .replace(/[^A-Z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "");
    if (normalizedGroup.length < 2) {
      return reply.code(400).send({ error: "Nama Grup RADIUS minimal 2 karakter alfanumerik" });
    }

    const computedHpp = Math.max(0, d.price - d.commission);
    const profile = await prisma.serviceProfile.create({
      data: {
        ...d,
        tenantId,
        name: cleanName,
        radiusGroup: normalizedGroup,
        rateLimit: d.rateLimit.trim(),
        framedPool: d.framedPool?.trim() || null,
        hpp: computedHpp
      }
    });
    await syncProfileToRadius({
      groupKey: getServiceRadiusGroupKey(profile.id),
      mikrotikGroup: profile.radiusGroup,
      rateLimit: profile.rateLimit,
      framedPool: profile.framedPool,
      sharedUsers: profile.sharedUsers
    });
    return reply.code(201).send(profile);
  });

  app.put("/api/profiles/:id", { preHandler: [requirePermission("langganan.update")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = serviceProfileSchema.partial().safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || "Data profile tidak valid" });
    }
    const current = await prisma.serviceProfile.findUnique({ where: { id } });
    if (!current) return reply.code(404).send({ error: "Profile tidak ditemukan" });

    const patch = { ...parsed.data };
    if (patch.name !== undefined) {
      patch.name = patch.name.trim();
    }
    if (patch.radiusGroup !== undefined) {
      const normalizedGroup = patch.radiusGroup
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]+/g, "_")
        .replace(/^_+|_+$/g, "");
      if (normalizedGroup.length < 2) {
        return reply.code(400).send({ error: "Nama Grup RADIUS minimal 2 karakter alfanumerik" });
      }
      patch.radiusGroup = normalizedGroup;
    }
    if (patch.framedPool !== undefined) {
      patch.framedPool = patch.framedPool?.trim() || null;
    }
    if (patch.rateLimit !== undefined) {
      patch.rateLimit = patch.rateLimit.trim();
    }
    const nextPrice = patch.price ?? current.price;
    const nextCommission = patch.commission ?? current.commission;
    patch.hpp = Math.max(0, nextPrice - nextCommission);

    const updated = await prisma.serviceProfile.update({ where: { id }, data: patch });
    await syncProfileToRadius({
      groupKey: getServiceRadiusGroupKey(updated.id),
      mikrotikGroup: updated.radiusGroup,
      rateLimit: updated.rateLimit,
      framedPool: updated.framedPool,
      sharedUsers: updated.sharedUsers
    });
    return updated;
  });

  app.delete("/api/profiles/:id", { preHandler: [requirePermission("langganan.delete")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const count = await prisma.subscription.count({ where: { profileId: id } });
    if (count > 0) {
      return reply.code(400).send({ error: "Profile masih digunakan oleh pelanggan aktif" });
    }
    await prisma.serviceProfile.delete({ where: { id } });
    return { ok: true };
  });

  // Subscriptions (/langganan)
  app.get("/api/subscriptions/summary", { preHandler: [requirePermission("langganan.view")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const [total, psbThisMonth, inactive, isolated, subUsernames, onlineSessions] = await Promise.all([
      prisma.subscription.count({ where: { tenantId } }),
      prisma.subscription.count({ where: { tenantId, installDate: { gte: startOfMonth } } }),
      prisma.subscription.count({ where: { tenantId, status: { in: ["SUSPENDED", "TERMINATED"] } } }),
      prisma.subscription.count({ where: { tenantId, status: "ISOLATED" } }),
      prisma.subscription.findMany({ where: { tenantId }, select: { username: true } }),
      listOnlineSessions(10000).catch(() => [])
    ]);
    const subSet = new Set<string>();
    for (const s of subUsernames) {
      for (const k of normalizeRadiusKeys(s.username)) {
        subSet.add(k);
      }
    }
    const online = onlineSessions.filter((s) =>
      normalizeRadiusKeys(s.username).some((k) => subSet.has(k))
    ).length;
    return { total, psbThisMonth, inactive, isolated, online };
  });

  app.get("/api/subscriptions/export-secret", { preHandler: [requirePermission("langganan.view")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    const q = (request.query || {}) as { nasId?: string };
    const rows = await prisma.subscription.findMany({
      where: {
        tenantId,
        status: { not: "TERMINATED" },
        ...(q.nasId && q.nasId !== "ALL" ? { nasId: q.nasId } : {})
      },
      include: { profile: true, customer: true },
      orderBy: { serviceNumber: "desc" }
    });
    const lines = [
      `# Export Secret PPPoE/Hotspot (${rows.length} akun)`,
      ...rows.map((r) =>
        formatMikrotikSecretLine({
          username: r.username,
          password: decryptSecret(r.passwordEnc),
          serviceCategory: r.serviceCategory,
          profileName: r.profile.name,
          customerName: r.customer.name,
          staticIp: r.staticIp
        })
      )
    ];
    return { count: rows.length, script: lines.join("\n") };
  });

  app.get("/api/subscriptions", { preHandler: [requirePermission("langganan.view")] }, async (request) => {
    const q = (request.query || {}) as {
      status?: string;
      search?: string;
      profileId?: string;
      tierType?: string;
      nasId?: string;
      regionId?: string;
      mitraId?: string;
    };
    const tenantId = getEffectiveTenantId(request);
    const where: Record<string, unknown> = { tenantId };
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    if (q.status && q.status !== "ALL") {
      switch (q.status) {
        case "PPP":
        case "DHCP":
        case "HOTSPOT":
          where.serviceCategory = q.status;
          break;
        case "PSB_THIS_MONTH":
          where.installDate = { gte: startOfMonth };
          break;
        case "ACTIVE":
        case "TERMINATED":
          where.status = q.status;
          break;
        case "NON_AKTIF":
        case "SUSPENDED":
          where.status = { in: ["SUSPENDED", "TERMINATED"] };
          break;
        case "ISOLATED":
          where.status = "ISOLATED";
          break;
        case "ISOLIR_SYSTEM":
          where.status = "ISOLATED";
          where.manualIsolated = false;
          break;
        case "ISOLIR_MANUAL":
          where.status = "ISOLATED";
          where.manualIsolated = true;
          break;
        case "PRABAYAR":
        case "PASCABAYAR":
          where.billingType = q.status;
          break;
        case "SIKLUS_PROFILE":
        case "SIKLUS_TETAP":
        case "SIKLUS_BULAN":
          where.billingCycle = q.status;
          break;
        default:
          where.status = q.status;
          break;
      }
    }

    if (q.profileId && q.profileId !== "ALL") where.profileId = q.profileId;
    if (q.nasId && q.nasId !== "ALL") where.nasId = q.nasId;
    if (q.regionId && q.regionId !== "ALL") where.regionId = q.regionId;
    if (q.mitraId && q.mitraId !== "ALL") {
      where.mitraId = q.mitraId === "SYSTEM" ? null : q.mitraId;
    }
    if (q.tierType && q.tierType !== "ALL") {
      where.profile = { tierType: q.tierType };
    }

    if (q.search && q.search.trim()) {
      const term = q.search.trim();
      where.OR = [
        { username: { contains: term, mode: "insensitive" } },
        { serviceNumber: { contains: term, mode: "insensitive" } },
        { staticIp: { contains: term, mode: "insensitive" } },
        { macAddress: { contains: term, mode: "insensitive" } },
        { installAddress: { contains: term, mode: "insensitive" } },
        { customer: { name: { contains: term, mode: "insensitive" } } },
        { customer: { phone: { contains: term, mode: "insensitive" } } }
      ];
    }

    const [rows, onlineSessions, latestSessionIps] = await Promise.all([
      prisma.subscription.findMany({
        where,
        include: { customer: true, nas: true, profile: true, region: true, mitra: true },
        orderBy: { serviceNumber: "desc" }
      }),
      listOnlineSessions(10000).catch(() => []),
      listLatestSessionIps().catch(() => [])
    ]);

    const onlineMap = new Map<string, (typeof onlineSessions)[number]>();
    for (const s of onlineSessions) {
      for (const k of normalizeRadiusKeys(s.username)) {
        if (!onlineMap.has(k)) onlineMap.set(k, s);
      }
    }

    const latestIpMap = new Map<string, (typeof latestSessionIps)[number]>();
    for (const item of latestSessionIps) {
      for (const k of normalizeRadiusKeys(item.username)) {
        if (!latestIpMap.has(k)) latestIpMap.set(k, item);
      }
    }

    return rows.map((r) => {
      const keys = normalizeRadiusKeys(r.username);
      const sess = keys.map((k) => onlineMap.get(k)).find(Boolean);
      const latest = keys.map((k) => latestIpMap.get(k)).find(Boolean);
      return {
        ...r,
        passwordEnc: undefined,
        passwordMasked: "•••••••••••",
        isOnline: Boolean(sess),
        activeIp: sess?.framed_ip || r.staticIp || latest?.framed_ip || null,
        activeMac: sess?.mac_address || r.macAddress || latest?.mac_address || null
      };
    });
  });

  app.get("/api/subscriptions/:id/secret", { preHandler: [requirePermission("langganan.update")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const sub = await prisma.subscription.findUnique({ where: { id } });
    if (!sub) return reply.code(404).send({ error: "Langganan tidak ditemukan" });
    return {
      id: sub.id,
      username: sub.username,
      password: decryptSecret(sub.passwordEnc)
    };
  });

  app.post("/api/subscriptions/bulk", { preHandler: [requirePermission("langganan.update")] }, async (request, reply) => {
    const b = (request.body || {}) as {
      ids?: string[];
      action?: string;
      value?: string | null;
    };
    const ids = Array.isArray(b.ids) ? Array.from(new Set(b.ids.filter(Boolean))) : [];
    if (ids.length === 0 || ids.length > 200) {
      return reply.code(400).send({ error: "Pilih 1 sampai 200 pelanggan terlebih dahulu" });
    }
    if (!b.action) {
      return reply.code(400).send({ error: "Aksi massal wajib dipilih" });
    }

    if (b.action === "DELETE") {
      const perms = request.authUser?.permissions || [];
      if (!perms.includes("*") && !perms.includes("langganan.delete")) {
        return reply.code(403).send({ error: "Tidak memiliki izin hapus langganan" });
      }
      const subs = await prisma.subscription.findMany({ where: { id: { in: ids } } });
      await prisma.$transaction(async (tx) => {
        await tx.payment.deleteMany({ where: { invoice: { subscriptionId: { in: ids } } } });
        await tx.pgTransaction.deleteMany({ where: { invoice: { subscriptionId: { in: ids } } } });
        await tx.invoice.deleteMany({ where: { subscriptionId: { in: ids } } });
        await tx.subscription.deleteMany({ where: { id: { in: ids } } });
      });
      await Promise.all(subs.map((s) => removeSubscriptionFromRadius(s.username).catch(() => null)));
      await prisma.auditLog.create({
        data: {
          userId: request.authUser?.id,
          actorName: request.authUser?.fullName || "Admin",
          ipAddress: request.ip,
          action: "BULK_DELETE_SUBSCRIPTION",
          detail: `Hapus massal ${subs.length} pelanggan`
        }
      });
      return { ok: true, affected: subs.length };
    }

    const subs = await prisma.subscription.findMany({
      where: { id: { in: ids } },
      include: { profile: true }
    });
    if (subs.length === 0) return reply.code(404).send({ error: "Data pelanggan tidak ditemukan" });

    const actor = request.authUser?.fullName || "Admin";
    let affected = 0;

    switch (b.action) {
      case "ISOLIR_MANUAL":
        for (const s of subs) {
          await isolateSubscription(s.id, true, actor);
          affected++;
        }
        break;
      case "BUKA_ISOLIR":
        for (const s of subs) {
          await unisolateSubscription(s.id, actor);
          affected++;
        }
        break;
      case "SET_ACTIVE":
        await prisma.subscription.updateMany({
          where: { id: { in: ids } },
          data: { status: "ACTIVE", manualIsolated: false }
        });
        for (const s of subs) {
          await syncSubscriptionToRadius({
            username: s.username,
            passwordPlain: decryptSecret(s.passwordEnc),
            radiusGroup: getServiceRadiusGroupKey(s.profileId),
            status: "ACTIVE",
            staticIp: s.staticIp,
            addressList: s.addressList
          });
        }
        affected = subs.length;
        break;
      case "SET_INACTIVE":
        await prisma.subscription.updateMany({
          where: { id: { in: ids } },
          data: { status: "SUSPENDED" }
        });
        for (const s of subs) {
          await syncSubscriptionToRadius({
            username: s.username,
            passwordPlain: decryptSecret(s.passwordEnc),
            radiusGroup: getServiceRadiusGroupKey(s.profileId),
            status: "SUSPENDED",
            staticIp: s.staticIp,
            addressList: s.addressList
          });
        }
        affected = subs.length;
        break;
      case "CHANGE_REGION":
        await prisma.subscription.updateMany({
          where: { id: { in: ids } },
          data: { regionId: b.value || null }
        });
        affected = subs.length;
        break;
      case "CHANGE_ROUTER":
        if (!b.value) return reply.code(400).send({ error: "Router tujuan wajib dipilih" });
        await prisma.subscription.updateMany({
          where: { id: { in: ids } },
          data: { nasId: b.value }
        });
        affected = subs.length;
        break;
      case "SET_ADDRESS_LIST":
        await prisma.subscription.updateMany({
          where: { id: { in: ids } },
          data: { addressList: b.value || null }
        });
        for (const s of subs) {
          await syncSubscriptionToRadius({
            username: s.username,
            passwordPlain: decryptSecret(s.passwordEnc),
            radiusGroup: getServiceRadiusGroupKey(s.profileId),
            status: s.status,
            staticIp: s.staticIp,
            addressList: b.value || null
          });
        }
        affected = subs.length;
        break;
      case "CHANGE_CYCLE":
        if (!b.value || !["SIKLUS_PROFILE", "SIKLUS_TETAP", "SIKLUS_BULAN"].includes(b.value)) {
          return reply.code(400).send({ error: "Siklus tagihan tidak valid" });
        }
        await prisma.subscription.updateMany({
          where: { id: { in: ids } },
          data: { billingCycle: b.value as "SIKLUS_PROFILE" | "SIKLUS_TETAP" | "SIKLUS_BULAN" }
        });
        affected = subs.length;
        break;
      case "CHANGE_BILLING_TYPE":
        if (!b.value || !["PRABAYAR", "PASCABAYAR"].includes(b.value)) {
          return reply.code(400).send({ error: "Jenis tagihan tidak valid" });
        }
        await prisma.subscription.updateMany({
          where: { id: { in: ids } },
          data: { billingType: b.value as "PRABAYAR" | "PASCABAYAR" }
        });
        affected = subs.length;
        break;
      default:
        return reply.code(400).send({ error: "Aksi massal tidak dikenali" });
    }

    await prisma.auditLog.create({
      data: {
        userId: request.authUser?.id,
        actorName: actor,
        ipAddress: request.ip,
        action: `BULK_${b.action}`,
        detail: `Aksi massal ${b.action} pada ${affected} pelanggan`
      }
    });

    return { ok: true, affected };
  });

  app.post("/api/subscriptions", { preHandler: [requirePermission("langganan.create")] }, async (request, reply) => {
    const parsed = createSubscriptionSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || "Data langganan tidak valid" });
    }
    const d = parsed.data;
    const tenantId = getEffectiveTenantId(request);
    const [tenant, tenantSubCount, profile, nas, billingSetting] = await Promise.all([
      prisma.tenant.findUnique({ where: { id: tenantId } }),
      prisma.subscription.count({ where: { tenantId } }),
      prisma.serviceProfile.findUnique({ where: { id: d.profileId } }),
      prisma.nasDevice.findUnique({ where: { id: d.nasId } }),
      prisma.billingSetting.upsert({ where: { id: "default" }, update: {}, create: { id: "default" } })
    ]);
    if (tenant && tenant.maxCustomers > 0 && tenantSubCount >= tenant.maxCustomers) {
      return reply.code(403).send({
        error: `Batas kuota pelanggan site (${tenant.maxCustomers} pelanggan) telah tercapai. Hubungi Super Admin.`
      });
    }
    if (!profile || !nas) {
      return reply.code(400).send({ error: "Profile atau Router NAS tidak ditemukan" });
    }

    const activeDate = d.activeDate ? new Date(d.activeDate) : new Date();
    const isolateDate = computeNextIsolateDate({
      baseDate: activeDate,
      cycle: d.billingCycle,
      activeDays: profile.activeDays,
      monthlyIsolateDay: billingSetting.monthlyIsolateDay
    });

    const serviceNumber = `SVC-${Date.now().toString().slice(-6)}${Math.floor(10 + Math.random() * 89)}`;
    const customerCode = d.customerCode || `CUST-${Date.now().toString().slice(-6)}`;
    const finalUsername = billingSetting.usernameSuffix
      ? `${d.username}${billingSetting.usernameSuffix}`
      : d.username;

    const created = await prisma.$transaction(async (tx) => {
      const customer = await tx.customer.create({
        data: {
          tenantId,
          customerCode,
          name: d.customerName,
          phone: d.phone,
          address: d.installAddress,
          coordinates: d.coordinates || null
        }
      });

      const sub = await tx.subscription.create({
        data: {
          tenantId,
          serviceNumber,
          customerId: customer.id,
          nasId: nas.id,
          profileId: profile.id,
          regionId: d.regionId || null,
          mitraId: d.mitraId || null,
          serviceCategory: d.serviceCategory,
          username: finalUsername,
          passwordEnc: encryptSecret(d.password),
          staticIp: d.staticIp || null,
          macAddress: d.macAddress || null,
          addressList: d.addressList || null,
          installAddress: d.installAddress,
          coordinates: d.coordinates || null,
          billingCycle: d.billingCycle,
          billingType: d.billingType,
          status: "ACTIVE",
          applyPpn: d.applyPpn,
          installDate: d.installDate ? new Date(d.installDate) : new Date(),
          activeDate,
          isolateDate,
          note: d.note || null
        },
        include: { customer: true, profile: true, nas: true }
      });

      let firstInvoice = null;
      if (d.generateFirstInvoice) {
        const subtotal = d.applyProrata
          ? calculateProrataAmount(profile.price, activeDate, isolateDate)
          : profile.price;
        const ppnAmount = calculatePpnAmount(subtotal, d.applyPpn, billingSetting.ppnRate);
        const totalAmount = subtotal + ppnAmount;
        firstInvoice = await tx.invoice.create({
          data: {
            invoiceNumber: generateInvoiceNumber(activeDate),
            subscriptionId: sub.id,
            periodStart: activeDate,
            periodEnd: isolateDate,
            dueDate: isolateDate,
            subtotal,
            ppnAmount,
            totalAmount,
            status: "UNPAID",
            items: {
              create: [
                {
                  description: `Langganan ${profile.name}${d.applyProrata ? " (Prorata)" : ""}`,
                  qty: 1,
                  unitPrice: subtotal,
                  total: subtotal
                }
              ]
            }
          }
        });
      }

      return { sub, firstInvoice };
    });

    await syncSubscriptionToRadius({
      username: created.sub.username,
      passwordPlain: d.password,
      radiusGroup: getServiceRadiusGroupKey(profile.id),
      status: "ACTIVE",
      staticIp: d.staticIp,
      addressList: d.addressList
    });

    const publicUrl = getTenantPublicUrl();
    await queueTriggerNotification({
      triggerType: "REGISTRASI",
      phone: created.sub.customer.phone,
      variables: buildRegistrationVariables({
        customerName: created.sub.customer.name,
        serviceNumber: created.sub.serviceNumber,
        phone: created.sub.customer.phone,
        installAddress: created.sub.installAddress || created.sub.customer.address,
        packageName: profile.name,
        price: profile.price,
        billingType: created.sub.billingType === "PASCABAYAR" ? "Pascabayar" : "Prabayar",
        activeDate: created.sub.activeDate,
        isolateDate: created.sub.isolateDate,
        clientAreaUrl: `${publicUrl}/portal`
      })
    }).catch(() => null);

    await prisma.auditLog.create({
      data: {
        userId: request.authUser?.id,
        actorName: request.authUser?.fullName || "Admin",
        ipAddress: request.ip,
        action: "CREATE_SUBSCRIPTION",
        detail: `Registrasi ${created.sub.customer.name} (${created.sub.username})`
      }
    });

    return reply.code(201).send({
      subscription: { ...created.sub, passwordEnc: undefined },
      firstInvoice: created.firstInvoice
    });
  });

  app.post("/api/subscriptions/:id/isolate", { preHandler: [requirePermission("langganan.isolate")] }, async (request) => {
    const { id } = request.params as { id: string };
    return isolateSubscription(id, true, request.authUser?.fullName || "Admin");
  });

  app.post("/api/subscriptions/:id/unisolate", { preHandler: [requirePermission("langganan.isolate")] }, async (request) => {
    const { id } = request.params as { id: string };
    return unisolateSubscription(id, request.authUser?.fullName || "Admin");
  });

  app.post("/api/subscriptions/:id/stop", { preHandler: [requirePermission("langganan.update")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = (request.body || {}) as { reason?: string };
    const sub = await prisma.subscription.findUnique({ where: { id } });
    if (!sub) return reply.code(404).send({ error: "Langganan tidak ditemukan" });

    await prisma.subscription.update({
      where: { id },
      data: { status: "TERMINATED" }
    });
    await prisma.subscriptionStop.upsert({
      where: { subscriptionId: id },
      update: { reason: body.reason || null, stoppedAt: new Date() },
      create: {
        subscriptionId: id,
        registeredAt: sub.installDate,
        reason: body.reason || null
      }
    });
    await removeSubscriptionFromRadius(sub.username);
    return { ok: true };
  });

  app.get("/api/subscriptions/stops", { preHandler: [requirePermission("langganan.view")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    return prisma.subscriptionStop.findMany({
      where: { subscription: { tenantId } },
      include: { subscription: { include: { customer: true, profile: true, mitra: true } } },
      orderBy: { stoppedAt: "desc" }
    });
  });

  app.get("/api/subscriptions/online", { preHandler: [requirePermission("langganan.view")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    const [sessions, tenantSubs] = await Promise.all([
      listOnlineSessions(1000),
      prisma.subscription.findMany({ where: { tenantId }, select: { username: true } })
    ]);
    const subSet = new Set(tenantSubs.map((s) => s.username));
    return sessions.filter((s) => subSet.has(s.username));
  });

  app.get("/api/subscriptions/offline", { preHandler: [requirePermission("langganan.view")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    const [sessions, tenantSubs] = await Promise.all([
      listOfflineSessions(1000),
      prisma.subscription.findMany({ where: { tenantId }, select: { username: true } })
    ]);
    const subSet = new Set(tenantSubs.map((s) => s.username));
    return sessions.filter((s) => subSet.has(s.username));
  });

  app.post("/api/subscriptions/sessions/:username/kick", { preHandler: [requirePermission("langganan.kick")] }, async (request, reply) => {
    const { username } = request.params as { username: string };
    const sub = await prisma.subscription.findUnique({
      where: { username },
      include: { nas: true }
    });
    if (!sub) return reply.code(404).send({ error: "User tidak ditemukan" });
    const session = await getActiveSessionForUser(username);
    await enqueueCoaDisconnect({
      username,
      nasIp: session?.nasipaddress || sub.nas.ipAddress,
      coaPort: sub.nas.coaPort,
      secretEnc: sub.nas.secretEnc,
      action: "DISCONNECT",
      framedIp: session?.framedipaddress || sub.staticIp,
      acctSessionId: session?.acctsessionid || null
    });
    return { ok: true, message: `Permintaan disconnect CoA/PoD untuk ${username} dimasukkan ke antrean` };
  });

  app.delete("/api/subscriptions/sessions/:radacctId", { preHandler: [requirePermission("langganan.kick")] }, async (request) => {
    const { radacctId } = request.params as { radacctId: string };
    await closeStaleSession(Number(radacctId));
    return { ok: true };
  });

  // Global SET BILLING rules
  app.get("/api/billing-settings", { preHandler: [requirePermission("langganan.view")] }, async () => {
    return prisma.billingSetting.upsert({
      where: { id: "default" },
      update: {},
      create: { id: "default" }
    });
  });

  app.put("/api/billing-settings", { preHandler: [requirePermission("langganan.billing_rule")] }, async (request, reply) => {
    const parsed = billingSettingSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || "Pengaturan tidak valid" });
    }
    const updated = await prisma.billingSetting.upsert({
      where: { id: "default" },
      update: parsed.data,
      create: { id: "default", ...parsed.data }
    });
    return updated;
  });

  app.get("/api/subscriptions/:id/plan-change-preview", { preHandler: [requirePermission("langganan.update")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const q = (request.query || {}) as { profileId?: string; applyPpn?: string };
    if (!q.profileId) {
      return reply.code(400).send({ error: "profileId tujuan wajib diisi" });
    }

    const [existing, newProfile, billingSetting] = await Promise.all([
      prisma.subscription.findUnique({
        where: { id },
        include: {
          profile: true,
          invoices: {
            where: { status: { in: ["UNPAID", "SUSPENDED"] } },
            orderBy: { dueDate: "asc" },
            take: 1
          }
        }
      }),
      prisma.serviceProfile.findUnique({ where: { id: q.profileId } }),
      prisma.billingSetting.upsert({ where: { id: "default" }, update: {}, create: { id: "default" } })
    ]);

    if (!existing) return reply.code(404).send({ error: "Langganan tidak ditemukan" });
    if (!newProfile) return reply.code(404).send({ error: "Profile paket tujuan tidak ditemukan" });

    const usePpn = q.applyPpn !== undefined ? q.applyPpn === "true" : existing.applyPpn;
    const prorata = computePlanChangeProrata({
      oldPrice: existing.profile.price,
      newPrice: newProfile.price,
      oldActiveDays: existing.profile.activeDays,
      cycle: existing.billingCycle,
      activeDate: existing.activeDate,
      isolateDate: existing.isolateDate,
      applyPpn: usePpn,
      ppnRate: billingSetting.ppnRate
    });
    const openInv = existing.invoices[0] || null;

    return {
      oldProfile: {
        id: existing.profile.id,
        name: existing.profile.name,
        price: existing.profile.price,
        rateLimit: existing.profile.rateLimit
      },
      newProfile: {
        id: newProfile.id,
        name: newProfile.name,
        price: newProfile.price,
        rateLimit: newProfile.rateLimit
      },
      hasOpenInvoice: Boolean(openInv),
      openInvoice: openInv
        ? {
            id: openInv.id,
            invoiceNumber: openInv.invoiceNumber,
            totalAmount: openInv.totalAmount,
            dueDate: openInv.dueDate
          }
        : null,
      ppnRate: billingSetting.ppnRate,
      prorata
    };
  });

  app.put("/api/subscriptions/:id", { preHandler: [requirePermission("langganan.update")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const b = (request.body || {}) as {
      customerName?: string;
      phone?: string;
      installAddress?: string;
      coordinates?: string | null;
      regionId?: string | null;
      mitraId?: string | null;
      nasId?: string;
      profileId?: string;
      serviceCategory?: "PPP" | "DHCP" | "HOTSPOT";
      username?: string;
      password?: string;
      staticIp?: string | null;
      macAddress?: string | null;
      addressList?: string | null;
      billingCycle?: "SIKLUS_PROFILE" | "SIKLUS_TETAP" | "SIKLUS_BULAN";
      billingType?: "PRABAYAR" | "PASCABAYAR";
      applyPpn?: boolean;
      uniqueCode?: number | null;
      activeDate?: string;
      status?: "ACTIVE" | "ISOLATED" | "SUSPENDED" | "TERMINATED";
      note?: string | null;
      planChangeMode?: "PRORATA_NOW" | "NEXT_CYCLE_ONLY" | "FULL_NEW_INVOICE";
      sendCoaOnProfileChange?: boolean;
      sendWaOnProfileChange?: boolean;
    };

    const existing = await prisma.subscription.findUnique({
      where: { id },
      include: { customer: true, profile: true, nas: true }
    });
    if (!existing) return reply.code(404).send({ error: "Langganan tidak ditemukan" });

    const isProfileChanged = Boolean(b.profileId && b.profileId !== existing.profileId);
    let newProfile = existing.profile;
    if (isProfileChanged && b.profileId) {
      const targetProfile = await prisma.serviceProfile.findUnique({ where: { id: b.profileId } });
      if (!targetProfile) {
        return reply.code(404).send({ error: "Profile paket tujuan tidak ditemukan" });
      }
      newProfile = targetProfile;
    }

    if (b.customerName || b.phone || b.installAddress || b.coordinates !== undefined) {
      await prisma.customer.update({
        where: { id: existing.customerId },
        data: {
          ...(b.customerName ? { name: b.customerName } : {}),
          ...(b.phone ? { phone: b.phone } : {}),
          ...(b.installAddress ? { address: b.installAddress } : {}),
          ...(b.coordinates !== undefined ? { coordinates: b.coordinates || null } : {})
        }
      });
    }

    const now = new Date();
    const billingSetting = isProfileChanged
      ? await prisma.billingSetting.upsert({ where: { id: "default" }, update: {}, create: { id: "default" } })
      : null;

    const effectiveApplyPpn = b.applyPpn !== undefined ? b.applyPpn : existing.applyPpn;
    const effectiveCycle = b.billingCycle ?? existing.billingCycle;
    const planChangeMode = b.planChangeMode || "PRORATA_NOW";

    let nextIsolateDateUpdate: Date | undefined;
    const prorataResult =
      isProfileChanged && billingSetting
        ? computePlanChangeProrata({
            oldPrice: existing.profile.price,
            newPrice: newProfile.price,
            oldActiveDays: existing.profile.activeDays,
            cycle: effectiveCycle,
            activeDate: b.activeDate ? new Date(b.activeDate) : existing.activeDate,
            isolateDate: existing.isolateDate,
            applyPpn: effectiveApplyPpn,
            ppnRate: billingSetting.ppnRate,
            now
          })
        : null;

    if (isProfileChanged && billingSetting && planChangeMode === "FULL_NEW_INVOICE") {
      nextIsolateDateUpdate = computeNextIsolateDate({
        baseDate: now,
        cycle: effectiveCycle,
        activeDays: newProfile.activeDays,
        monthlyIsolateDay: billingSetting.monthlyIsolateDay
      });
    }

    const nextUsername = b.username && b.username.trim() ? b.username.trim() : undefined;
    const updated = await prisma.subscription.update({
      where: { id },
      data: {
        ...(b.nasId ? { nasId: b.nasId } : {}),
        ...(b.profileId ? { profileId: b.profileId } : {}),
        ...(b.regionId !== undefined ? { regionId: b.regionId || null } : {}),
        ...(b.mitraId !== undefined ? { mitraId: b.mitraId || null } : {}),
        ...(b.serviceCategory ? { serviceCategory: b.serviceCategory } : {}),
        ...(nextUsername ? { username: nextUsername } : {}),
        ...(b.password && b.password.trim() ? { passwordEnc: encryptSecret(b.password.trim()) } : {}),
        ...(b.staticIp !== undefined ? { staticIp: b.staticIp || null } : {}),
        ...(b.macAddress !== undefined ? { macAddress: b.macAddress || null } : {}),
        ...(b.addressList !== undefined ? { addressList: b.addressList || null } : {}),
        ...(b.installAddress ? { installAddress: b.installAddress } : {}),
        ...(b.coordinates !== undefined ? { coordinates: b.coordinates || null } : {}),
        ...(b.billingCycle ? { billingCycle: b.billingCycle } : {}),
        ...(b.billingType ? { billingType: b.billingType } : {}),
        ...(b.applyPpn !== undefined ? { applyPpn: b.applyPpn } : {}),
        ...(b.uniqueCode !== undefined ? { uniqueCode: b.uniqueCode } : {}),
        ...(b.activeDate ? { activeDate: new Date(b.activeDate) } : {}),
        ...(nextIsolateDateUpdate ? { isolateDate: nextIsolateDateUpdate } : {}),
        ...(b.status ? { status: b.status } : {}),
        ...(b.note !== undefined ? { note: b.note || null } : {})
      },
      include: { customer: true, profile: true, nas: true, region: true, mitra: true }
    });

    if (nextUsername && nextUsername !== existing.username) {
      await removeSubscriptionFromRadius(existing.username);
    }

    await syncSubscriptionToRadius({
      username: updated.username,
      passwordPlain: b.password && b.password.trim() ? b.password.trim() : decryptSecret(updated.passwordEnc),
      radiusGroup: getServiceRadiusGroupKey(updated.profileId),
      status: updated.status,
      staticIp: updated.staticIp,
      addressList: updated.addressList
    });

    let planChangeSummary: {
      changeType: "UPGRADE" | "DOWNGRADE" | "SAME_PRICE";
      mode: string;
      prorata: ReturnType<typeof computePlanChangeProrata>;
      createdInvoice: { id: string; invoiceNumber: string; totalAmount: number } | null;
      walletCredited: number;
      invoiceDiscounted: { invoiceNumber: string; discountAdded: number } | null;
      coaSent: boolean;
    } | null = null;

    if (isProfileChanged && prorataResult && billingSetting) {
      let createdInvoice: { id: string; invoiceNumber: string; totalAmount: number } | null = null;
      let walletCredited = 0;
      let invoiceDiscounted: { invoiceNumber: string; discountAdded: number } | null = null;

      if (planChangeMode === "PRORATA_NOW") {
        if (prorataResult.changeType === "UPGRADE" && prorataResult.prorataSubtotal > 0) {
          const dueDate =
            existing.isolateDate && existing.isolateDate > now
              ? existing.isolateDate
              : new Date(now.getTime() + 3 * 86400000);
          const inv = await prisma.invoice.create({
            data: {
              invoiceNumber: generateInvoiceNumber(now),
              subscriptionId: updated.id,
              periodStart: now,
              periodEnd: prorataResult.cycleEnd,
              dueDate,
              subtotal: prorataResult.prorataSubtotal,
              ppnAmount: prorataResult.ppnAmount,
              totalAmount: prorataResult.prorataTotal,
              status: "UNPAID",
              note: `Prorata Upgrade Paket (${existing.profile.name} -> ${newProfile.name})`,
              items: {
                create: [
                  {
                    description: `Upgrade Paket ${existing.profile.name} → ${newProfile.name} (Prorata ${prorataResult.remainingDays}/${prorataResult.totalDays} hari)`,
                    qty: 1,
                    unitPrice: prorataResult.prorataSubtotal,
                    total: prorataResult.prorataSubtotal
                  }
                ]
              }
            }
          });
          createdInvoice = { id: inv.id, invoiceNumber: inv.invoiceNumber, totalAmount: inv.totalAmount };
        } else if (prorataResult.changeType === "DOWNGRADE" && prorataResult.prorataSubtotal < 0) {
          let remainingCredit = Math.abs(prorataResult.prorataSubtotal);
          const openInv = await prisma.invoice.findFirst({
            where: { subscriptionId: updated.id, status: { in: ["UNPAID", "SUSPENDED"] } },
            orderBy: { dueDate: "asc" }
          });
          if (openInv) {
            const maxDiscountable = Math.max(0, openInv.subtotal - openInv.discount);
            const discountApplied = Math.min(remainingCredit, maxDiscountable);
            if (discountApplied > 0) {
              const nextDiscount = openInv.discount + discountApplied;
              const nextTotal = Math.max(
                0,
                openInv.subtotal - nextDiscount + openInv.ppnAmount + openInv.uniqueCode
              );
              await prisma.invoice.update({
                where: { id: openInv.id },
                data: {
                  discount: nextDiscount,
                  totalAmount: nextTotal,
                  note: `${openInv.note ? `${openInv.note} | ` : ""}Kredit Prorata Downgrade (${existing.profile.name} -> ${newProfile.name})`
                }
              });
              invoiceDiscounted = {
                invoiceNumber: openInv.invoiceNumber,
                discountAdded: discountApplied
              };
              remainingCredit -= discountApplied;
            }
          }

          if (remainingCredit > 0) {
            await prisma.$transaction(async (tx) => {
              const cust = await tx.customer.findUniqueOrThrow({ where: { id: updated.customerId } });
              const balanceBefore = cust.walletBalance;
              const balanceAfter = balanceBefore + remainingCredit;
              await tx.customer.update({
                where: { id: cust.id },
                data: { walletBalance: balanceAfter }
              });
              await tx.clientWalletLedger.create({
                data: {
                  customerId: cust.id,
                  type: "DOWNGRADE_PRORATA",
                  amount: remainingCredit,
                  balanceBefore,
                  balanceAfter,
                  reference: updated.serviceNumber,
                  description: `Kredit Prorata Downgrade ${existing.profile.name} -> ${newProfile.name} (${prorataResult.remainingDays}/${prorataResult.totalDays} hari)`
                }
              });
            });
            walletCredited = remainingCredit;
          }
        }
      } else if (planChangeMode === "FULL_NEW_INVOICE") {
        const subtotal = newProfile.price;
        const ppnAmount = calculatePpnAmount(subtotal, effectiveApplyPpn, billingSetting.ppnRate);
        const totalAmount = subtotal + ppnAmount;
        const endDate = nextIsolateDateUpdate || new Date(now.getTime() + newProfile.activeDays * 86400000);
        const inv = await prisma.invoice.create({
          data: {
            invoiceNumber: generateInvoiceNumber(now),
            subscriptionId: updated.id,
            periodStart: now,
            periodEnd: endDate,
            dueDate: endDate,
            subtotal,
            ppnAmount,
            totalAmount,
            status: "UNPAID",
            note: `Tagihan Penuh Ganti Paket (${existing.profile.name} -> ${newProfile.name})`,
            items: {
              create: [
                {
                  description: `Perubahan Paket ${existing.profile.name} → ${newProfile.name}`,
                  qty: 1,
                  unitPrice: subtotal,
                  total: subtotal
                }
              ]
            }
          }
        });
        createdInvoice = { id: inv.id, invoiceNumber: inv.invoiceNumber, totalAmount: inv.totalAmount };
      }

      let coaSent = false;
      if (b.sendCoaOnProfileChange !== false && updated.status === "ACTIVE") {
        const activeSession = await getActiveSessionForUser(updated.username).catch(() => null);
        await enqueueCoaDisconnect({
          username: updated.username,
          nasIp: activeSession?.nasipaddress || updated.nas.ipAddress,
          coaPort: updated.nas.coaPort,
          secretEnc: updated.nas.secretEnc,
          action: "DISCONNECT",
          framedIp: activeSession?.framedipaddress || updated.staticIp,
          acctSessionId: activeSession?.acctsessionid || null
        }).catch(() => null);
        coaSent = true;
      }

      const actionName =
        prorataResult.changeType === "UPGRADE"
          ? "UPGRADE_PACKAGE"
          : prorataResult.changeType === "DOWNGRADE"
            ? "DOWNGRADE_PACKAGE"
            : "CHANGE_PACKAGE";
      await prisma.auditLog.create({
        data: {
          userId: request.authUser?.id,
          actorName: request.authUser?.fullName || "Admin",
          ipAddress: request.ip,
          action: actionName,
          detail: `${actionName} ${updated.customer.name} (${updated.username}): ${existing.profile.name} -> ${newProfile.name} [Mode: ${planChangeMode}, Sisa: ${prorataResult.remainingDays}/${prorataResult.totalDays} hr, Prorata: ${formatRupiah(prorataResult.prorataTotal)}]`
        }
      });

      if (b.sendWaOnProfileChange !== false && updated.customer.phone) {
        const portalUrl = `${getTenantPublicUrl()}/portal`;
        const billingLine = createdInvoice
          ? `\nTagihan Prorata (${createdInvoice.invoiceNumber}): *${formatRupiah(createdInvoice.totalAmount)}*\nBayar di: ${portalUrl}`
          : invoiceDiscounted || walletCredited > 0
            ? `\nPenyesuaian Prorata: ${invoiceDiscounted ? `Potongan tagihan ${invoiceDiscounted.invoiceNumber} sebesar ${formatRupiah(invoiceDiscounted.discountAdded)}` : ""}${walletCredited > 0 ? `${invoiceDiscounted ? " & " : ""}Kredit saldo dompet ${formatRupiah(walletCredited)}` : ""}`
            : planChangeMode === "NEXT_CYCLE_ONLY"
              ? `\nHarga paket baru (${formatRupiah(newProfile.price)}/bln) berlaku mulai siklus tagihan berikutnya.`
              : "";
        const waMsg =
          `Halo *${updated.customer.name}*,\n\n` +
          `Paket layanan internet Anda (${updated.serviceNumber}) telah diperbarui:\n` +
          `• Paket Lama: ${existing.profile.name} (${formatRupiah(existing.profile.price)})\n` +
          `• Paket Baru: *${newProfile.name}* (${formatRupiah(newProfile.price)})${newProfile.rateLimit ? ` · Speed ${newProfile.rateLimit}` : ""}` +
          billingLine;
        await createAndEnqueueWaLog({ phone: updated.customer.phone, message: waMsg }).catch(() => null);
      }

      planChangeSummary = {
        changeType: prorataResult.changeType,
        mode: planChangeMode,
        prorata: prorataResult,
        createdInvoice,
        walletCredited,
        invoiceDiscounted,
        coaSent
      };
    }

    return { ...updated, passwordEnc: undefined, passwordMasked: "•••••••••••", planChangeSummary };
  });

  app.delete("/api/subscriptions/:id", { preHandler: [requirePermission("langganan.delete")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const sub = await prisma.subscription.findUnique({ where: { id } });
    if (!sub) return reply.code(404).send({ error: "Langganan tidak ditemukan" });
    await prisma.$transaction(async (tx) => {
      await tx.payment.deleteMany({ where: { invoice: { subscriptionId: id } } });
      await tx.pgTransaction.deleteMany({ where: { invoice: { subscriptionId: id } } });
      await tx.invoice.deleteMany({ where: { subscriptionId: id } });
      await tx.subscription.delete({ where: { id } });
    });
    await removeSubscriptionFromRadius(sub.username);
    return { ok: true };
  });

  // Regions
  app.get("/api/regions", { preHandler: [requireAuth] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    return prisma.region.findMany({
      where: { tenantId },
      include: {
        _count: {
          select: { subscriptions: true, odps: true, odcs: true }
        }
      },
      orderBy: { name: "asc" }
    });
  });

  app.post("/api/regions", { preHandler: [requirePermission("setting.manage")] }, async (request, reply) => {
    const tenantId = getEffectiveTenantId(request);
    const body = (request.body || {}) as { name?: string; description?: string | null };
    const cleanName = body.name?.trim() || "";
    if (!cleanName) {
      return reply.code(400).send({ error: "Nama wilayah wajib diisi" });
    }
    const existing = await prisma.region.findFirst({
      where: { tenantId, name: { equals: cleanName, mode: "insensitive" } }
    });
    if (existing) {
      return reply.code(409).send({ error: `Wilayah "${existing.name}" sudah terdaftar` });
    }
    const created = await prisma.region.create({
      data: { tenantId, name: cleanName, description: body.description?.trim() || null }
    });
    return reply.code(201).send(created);
  });

  app.put("/api/regions/:id", { preHandler: [requirePermission("setting.manage")] }, async (request, reply) => {
    const tenantId = getEffectiveTenantId(request);
    const { id } = request.params as { id: string };
    const body = (request.body || {}) as { name?: string; description?: string | null };
    const cleanName = body.name?.trim() || "";
    if (!cleanName) {
      return reply.code(400).send({ error: "Nama wilayah wajib diisi" });
    }
    const clash = await prisma.region.findFirst({
      where: {
        id: { not: id },
        tenantId,
        name: { equals: cleanName, mode: "insensitive" }
      }
    });
    if (clash) {
      return reply.code(409).send({ error: `Wilayah "${clash.name}" sudah terdaftar` });
    }
    const updated = await prisma.region.update({
      where: { id },
      data: { name: cleanName, description: body.description?.trim() || null }
    });
    return updated;
  });

  app.delete("/api/regions/:id", { preHandler: [requirePermission("setting.manage")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const region = await prisma.region.findUnique({
      where: { id },
      include: { _count: { select: { subscriptions: true, odps: true, odcs: true } } }
    });
    if (!region) {
      return reply.code(404).send({ error: "Wilayah tidak ditemukan" });
    }
    const usedTotal = region._count.subscriptions + region._count.odps + region._count.odcs;
    if (usedTotal > 0) {
      return reply.code(400).send({
        error: `Wilayah "${region.name}" masih dipakai oleh ${region._count.subscriptions} pelanggan, ${region._count.odps} ODP, dan ${region._count.odcs} ODC.`
      });
    }
    await prisma.region.delete({ where: { id } });
    return { ok: true };
  });
}
