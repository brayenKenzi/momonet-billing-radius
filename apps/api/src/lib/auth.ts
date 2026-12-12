import { FastifyReply, FastifyRequest } from "fastify";
import { getCurrentTenantContext, isMasterContext, prisma } from "./db";
import { hashToken, verifyJwt } from "./crypto";
import { resolveTenantByHost } from "./tenant-host";

export interface AuthUser {
  id: string;
  tenantId: string;
  tenantCode: string;
  tenantName: string;
  isSuperAdmin: boolean;
  username: string;
  fullName: string;
  roleId: string;
  roleName: string;
  permissions: string[];
  sessionId: string;
}

declare module "fastify" {
  interface FastifyRequest {
    authUser?: AuthUser;
    hostTenantId?: string;
  }
}

export function isIpAllowedByWhitelist(ip: string, whitelistCsv: string | null | undefined): boolean {
  if (!whitelistCsv || !whitelistCsv.trim()) return true;
  const cleanIp = ip.replace(/^::ffff:/, "");
  if (cleanIp === "127.0.0.1" || cleanIp === "::1") return true;

  const entries = whitelistCsv
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (entries.length === 0) return true;

  for (const entry of entries) {
    if (entry === cleanIp) return true;
    if (entry.includes("/")) {
      const [net, bitsStr] = entry.split("/");
      const bits = Number(bitsStr);
      const ipParts = cleanIp.split(".").map(Number);
      const netParts = net.split(".").map(Number);
      if (ipParts.length === 4 && netParts.length === 4 && !Number.isNaN(bits) && bits >= 0 && bits <= 32) {
        const ipNum = ((ipParts[0] << 24) | (ipParts[1] << 16) | (ipParts[2] << 8) | ipParts[3]) >>> 0;
        const netNum = ((netParts[0] << 24) | (netParts[1] << 16) | (netParts[2] << 8) | netParts[3]) >>> 0;
        const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
        if ((ipNum & mask) === (netNum & mask)) return true;
      }
    }
  }
  return false;
}

export async function requireAuth(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const sys = await prisma.systemSetting.findUnique({
    where: { id: "default" },
    select: { adminWhitelistIp: true }
  });
  if (sys?.adminWhitelistIp && !isIpAllowedByWhitelist(request.ip, sys.adminWhitelistIp)) {
    reply.code(403).send({ error: "IP Anda tidak masuk dalam Whitelist IP Admin" });
    return;
  }

  const bearer = request.headers.authorization?.startsWith("Bearer ")
    ? request.headers.authorization.slice(7).trim()
    : null;
  const cookieToken = (request.cookies as Record<string, string | undefined>)?.br_token;
  const token = bearer || cookieToken;

  if (!token) {
    reply.code(401).send({ error: "Sesi login tidak ditemukan" });
    return;
  }

  const decoded = verifyJwt(token);
  if (!decoded || typeof decoded.sub !== "string") {
    reply.code(401).send({ error: "Token autentikasi tidak valid atau kadaluarsa" });
    return;
  }

  const session = await prisma.userSession.findUnique({
    where: { tokenHash: hashToken(token) },
    include: {
      user: {
        include: { role: true }
      }
    }
  });

  if (!session || session.expiresAt < new Date() || !session.user.isActive) {
    reply.code(401).send({ error: "Sesi telah berakhir atau dinonaktifkan" });
    return;
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: session.user.tenantId || "default" }
  });
  if (tenant && tenant.id !== "default" && !tenant.isActive) {
    reply.code(403).send({ error: `Akun Site / Tenant "${tenant.name}" sedang dinonaktifkan` });
    return;
  }
  if (tenant && tenant.id !== "default" && tenant.expiredAt && tenant.expiredAt < new Date()) {
    reply.code(403).send({ error: `Masa sewa Site / Tenant "${tenant.name}" telah berakhir` });
    return;
  }

  const inMaster = isMasterContext();
  const isSuperAdmin =
    inMaster &&
    session.user.role.permissions.includes("*") &&
    (session.user.tenantId === "default" || !session.user.tenantId);

  const hostTenant = inMaster ? await resolveTenantByHost(request).catch(() => null) : null;
  request.hostTenantId = hostTenant?.id;

  const activeCtx = getCurrentTenantContext();
  request.authUser = {
    id: session.user.id,
    tenantId: inMaster ? session.user.tenantId || "default" : "default",
    tenantCode: activeCtx?.tenantCode || tenant?.code || "utama",
    tenantName: activeCtx?.tenantName || tenant?.name || "Site Utama",
    isSuperAdmin,
    username: session.user.username,
    fullName: session.user.fullName,
    roleId: session.user.roleId,
    roleName: session.user.role.name,
    permissions: session.user.role.permissions,
    sessionId: session.id
  };
}

export function getEffectiveTenantId(request: FastifyRequest): string {
  // Di dalam database khusus client (Database-per-Tenant), seluruh tabel memakai tenantId = "default"
  if (!isMasterContext()) return "default";
  const user = request.authUser;
  if (!user) return "default";
  if (user.isSuperAdmin) {
    if (request.hostTenantId && request.hostTenantId !== "default") {
      return request.hostTenantId;
    }
    const headerTenant = String(request.headers["x-tenant-id"] || "").trim();
    if (headerTenant && headerTenant !== "ALL") {
      return headerTenant;
    }
  }
  return user.tenantId || "default";
}

export async function requireSuperAdmin(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  await requireAuth(request, reply);
  if (reply.sent || !request.authUser) return;
  if (!isMasterContext() || !request.authUser.isSuperAdmin) {
    reply.code(403).send({ error: "Akses khusus Administrator Pusat" });
  }
}

export function requirePermission(permission: string) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    await requireAuth(request, reply);
    if (reply.sent || !request.authUser) return;
    const perms = request.authUser.permissions;
    if (!perms.includes("*") && !perms.includes(permission)) {
      reply.code(403).send({ error: `Akses ditolak (butuh izin: ${permission})` });
    }
  };
}
