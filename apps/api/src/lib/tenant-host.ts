import { FastifyRequest } from "fastify";
import { masterPrisma } from "./db";

export interface ResolvedHostTenant {
  id: string;
  code: string;
  name: string;
  domain: string | null;
  dbName: string | null;
  isActive: boolean;
  expiredAt: Date | null;
}

const HOST_CACHE_TTL_MS = 10_000;
const hostCache = new Map<string, { expiresAt: number; value: ResolvedHostTenant | null }>();

export function invalidateTenantHostCache(): void {
  hostCache.clear();
}

export function normalizeHost(rawHost?: string | string[]): string | null {
  const first = Array.isArray(rawHost) ? rawHost[0] : rawHost;
  if (!first) return null;
  const host = first.split(",")[0].trim().toLowerCase().replace(/:\d+$/, "");
  if (!host) return null;
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") return null;
  // Abaikan IPv4 / IPv6 mentah
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")) return null;
  return host;
}

export function extractSubdomainLabel(host: string): string | null {
  const parts = host.split(".").filter(Boolean);
  if (parts.length < 3) return null;
  return parts[0] || null;
}

export async function resolveTenantByHost(
  request: FastifyRequest
): Promise<ResolvedHostTenant | null> {
  const rawHost = request.headers["x-forwarded-host"] || request.headers.host;
  const host = normalizeHost(rawHost);
  if (!host) return null;

  const cached = hostCache.get(host);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  let found = await masterPrisma.tenant.findFirst({
    where: { domain: { equals: host, mode: "insensitive" } },
    select: {
      id: true,
      code: true,
      name: true,
      domain: true,
      dbName: true,
      isActive: true,
      expiredAt: true
    }
  });

  if (!found) {
    const label = extractSubdomainLabel(host);
    if (label && label !== "billing" && label !== "radius" && label !== "www") {
      found = await masterPrisma.tenant.findFirst({
        where: { code: { equals: label, mode: "insensitive" } },
        select: {
          id: true,
          code: true,
          name: true,
          domain: true,
          dbName: true,
          isActive: true,
          expiredAt: true
        }
      });
    }
  }

  const resolved = found && found.id !== "default" ? found : null;
  hostCache.set(host, { expiresAt: Date.now() + HOST_CACHE_TTL_MS, value: resolved });
  return resolved;
}
