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

export type HostResolution =
  | { kind: "master" }
  | { kind: "tenant"; tenant: ResolvedHostTenant }
  | { kind: "unknown"; host: string };

const HOST_CACHE_TTL_MS = 10_000;
const resolutionCache = new Map<string, { expiresAt: number; value: HostResolution }>();
let masterConfigCache: { expiresAt: number; baseDomain: string; defaultTenantDomain: string | null } | null = null;

export function invalidateTenantHostCache(): void {
  resolutionCache.clear();
  masterConfigCache = null;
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

export function isMasterControlHost(
  host: string,
  baseDomain: string,
  defaultTenantDomain?: string | null
): boolean {
  const cleanHost = host.trim().toLowerCase().replace(/:\d+$/, "");
  if (!cleanHost || !cleanHost.includes(".")) return true;
  const cleanBase = baseDomain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  if (
    cleanBase &&
    (cleanHost === cleanBase ||
      cleanHost === `www.${cleanBase}` ||
      cleanHost === `billing.${cleanBase}` ||
      cleanHost === `radius.${cleanBase}`)
  ) {
    return true;
  }
  const cleanDefault = defaultTenantDomain?.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  if (cleanDefault && cleanHost === cleanDefault) {
    return true;
  }
  return false;
}

async function getMasterDomainConfig(): Promise<{ baseDomain: string; defaultTenantDomain: string | null }> {
  if (masterConfigCache && masterConfigCache.expiresAt > Date.now()) {
    return masterConfigCache;
  }
  const [sys, defTenant] = await Promise.all([
    masterPrisma.systemSetting.findUnique({
      where: { id: "default" },
      select: { saasBaseDomain: true }
    }),
    masterPrisma.tenant.findUnique({
      where: { id: "default" },
      select: { domain: true }
    })
  ]);
  const baseDomain = (sys?.saasBaseDomain || "adtradius.my.id")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "");
  const defaultTenantDomain = defTenant?.domain?.trim().toLowerCase() || null;
  masterConfigCache = {
    expiresAt: Date.now() + HOST_CACHE_TTL_MS,
    baseDomain,
    defaultTenantDomain
  };
  return masterConfigCache;
}

export async function resolveHostStatus(request: FastifyRequest): Promise<HostResolution> {
  const rawHost = request.headers["x-forwarded-host"] || request.headers.host;
  const host = normalizeHost(rawHost);
  if (!host || !host.includes(".")) {
    return { kind: "master" };
  }

  const cached = resolutionCache.get(host);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const { baseDomain, defaultTenantDomain } = await getMasterDomainConfig();
  if (isMasterControlHost(host, baseDomain, defaultTenantDomain)) {
    const res: HostResolution = { kind: "master" };
    resolutionCache.set(host, { expiresAt: Date.now() + HOST_CACHE_TTL_MS, value: res });
    return res;
  }

  let found = await masterPrisma.tenant.findFirst({
    where: { id: { not: "default" }, domain: { equals: host, mode: "insensitive" } },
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
        where: { id: { not: "default" }, code: { equals: label, mode: "insensitive" } },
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

  const resolved: HostResolution =
    found && found.id !== "default"
      ? { kind: "tenant", tenant: found }
      : { kind: "unknown", host };
  resolutionCache.set(host, { expiresAt: Date.now() + HOST_CACHE_TTL_MS, value: resolved });
  return resolved;
}

export async function resolveTenantByHost(
  request: FastifyRequest
): Promise<ResolvedHostTenant | null> {
  const status = await resolveHostStatus(request);
  return status.kind === "tenant" ? status.tenant : null;
}
