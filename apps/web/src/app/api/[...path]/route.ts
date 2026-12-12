import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

async function proxyRequest(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path } = await context.params;
  const internalApi = process.env.INTERNAL_API_URL || "http://127.0.0.1:4101";
  const targetUrl = `${internalApi}/api/${path.join("/")}${request.nextUrl.search}`;

  const headers = new Headers();
  const forwardHeaders = [
    "authorization",
    "content-type",
    "cookie",
    "user-agent",
    "x-callback-signature",
    "x-forwarded-for",
    "x-real-ip",
    "x-tenant-id"
  ];
  for (const name of forwardHeaders) {
    const val = request.headers.get(name);
    if (val) headers.set(name, val);
  }
  const forwardedHost = request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (forwardedHost) headers.set("x-forwarded-host", forwardedHost);
  const forwardedProto = request.headers.get("x-forwarded-proto") || request.nextUrl.protocol.replace(":", "");
  if (forwardedProto) headers.set("x-forwarded-proto", forwardedProto);

  const hasBody = !["GET", "HEAD"].includes(request.method);
  const body = hasBody ? await request.arrayBuffer() : undefined;

  const upstream = await fetch(targetUrl, {
    method: request.method,
    headers,
    body: body && body.byteLength > 0 ? body : undefined,
    redirect: "manual"
  });

  const respHeaders = new Headers();
  const contentType = upstream.headers.get("content-type");
  if (contentType) respHeaders.set("content-type", contentType);
  const cacheControl = upstream.headers.get("cache-control");
  if (cacheControl) respHeaders.set("cache-control", cacheControl);
  const vary = upstream.headers.get("vary");
  if (vary) respHeaders.set("vary", vary);

  const setCookies =
    typeof upstream.headers.getSetCookie === "function"
      ? upstream.headers.getSetCookie()
      : [];
  for (const sc of setCookies) {
    respHeaders.append("set-cookie", sc);
  }
  if (setCookies.length === 0) {
    const singleCookie = upstream.headers.get("set-cookie");
    if (singleCookie) respHeaders.set("set-cookie", singleCookie);
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: respHeaders
  });
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, ctx);
}
export async function POST(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, ctx);
}
export async function PUT(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, ctx);
}
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, ctx);
}
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, ctx);
}
