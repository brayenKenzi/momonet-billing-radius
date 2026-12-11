import { FastifyRequest } from "fastify";
import { prisma } from "./db";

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

export async function resolveTenantByHost(request: FastifyRequest) {
  const rawHost = request.headers["x-forwarded-host"] || request.headers.host;
  const host = normalizeHost(rawHost);
  if (!host) return null;

  const byDomain = await prisma.tenant.findFirst({
    where: { domain: { equals: host, mode: "insensitive" } }
  });
  if (byDomain) return byDomain;

  const label = extractSubdomainLabel(host);
  if (!label || label === "billing" || label === "radius" || label === "www") {
    return null;
  }

  return prisma.tenant.findFirst({
    where: { code: { equals: label, mode: "insensitive" } }
  });
}
