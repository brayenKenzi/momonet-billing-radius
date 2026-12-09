import { FastifyReply, FastifyRequest } from "fastify";
import { prisma } from "./db";
import { hashToken, verifyJwt } from "./crypto";

export interface AuthUser {
  id: string;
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

  request.authUser = {
    id: session.user.id,
    username: session.user.username,
    fullName: session.user.fullName,
    roleId: session.user.roleId,
    roleName: session.user.role.name,
    permissions: session.user.role.permissions,
    sessionId: session.id
  };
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
