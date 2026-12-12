import { NextRequest, NextResponse } from "next/server";

const STATIC_MASTER_HOSTS = new Set([
  "adtradius.my.id",
  "www.adtradius.my.id",
  "billing.adtradius.my.id",
  "radius.adtradius.my.id"
]);

function normalizeHostHeader(rawHost: string): string {
  return rawHost.split(",")[0].trim().toLowerCase().replace(/:\d+$/, "");
}

function isFastPathMasterHost(host: string): boolean {
  if (!host || !host.includes(".")) return true;
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")) return true;
  return STATIC_MASTER_HOSTS.has(host);
}

export async function middleware(request: NextRequest) {
  const rawHost =
    request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
  const host = normalizeHostHeader(rawHost);

  if (isFastPathMasterHost(host)) {
    return NextResponse.next();
  }

  const internalApi = (process.env.INTERNAL_API_URL || "http://127.0.0.1:4101").replace(
    /\/+$/,
    ""
  );

  try {
    const res = await fetch(`${internalApi}/api/public/host-check`, {
      headers: { "x-forwarded-host": host },
      cache: "no-store",
      signal: AbortSignal.timeout(2500)
    });
    if (res.status === 404) {
      return NextResponse.rewrite(new URL("/site-not-found", request.url), {
        status: 404
      });
    }
  } catch {
    // Biarkan request lanjut jika API sedang restart sesaat
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|manifest.webmanifest|site-not-found|api/).*)"
  ]
};
