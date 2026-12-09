import { prisma } from "../lib/db";

export function parseMikrotikRateLimitToMbps(rateLimit: string): {
  uploadMbps: number;
  downloadMbps: number;
} {
  // Format umum MikroTik: "10M/20M" atau "10M/20M 15M/30M ..." atau "512k/2M"
  const firstToken = rateLimit.trim().split(/\s+/)[0] || "";
  const [rxTxA, rxTxB] = firstToken.split("/");
  const parsePart = (part: string | undefined): number => {
    if (!part) return 1;
    const m = part.trim().match(/^(\d+(?:\.\d+)?)([kKmMgG]?)$/);
    if (!m) return 1;
    const val = Number(m[1]);
    const unit = (m[2] || "").toLowerCase();
    if (unit === "k") return Math.max(0.1, Number((val / 1000).toFixed(2)));
    if (unit === "g") return val * 1000;
    return val; // default Mbps
  };
  return {
    uploadMbps: parsePart(rxTxA),
    downloadMbps: parsePart(rxTxB || rxTxA)
  };
}

export async function generateLibreQosCsv(): Promise<{
  csv: string;
  count: number;
  doubleShapingRisk: boolean;
}> {
  const [cfg, subs] = await Promise.all([
    prisma.libreQosSetting.upsert({
      where: { id: "default" },
      update: {},
      create: { id: "default" }
    }),
    prisma.subscription.findMany({
      where: { status: "ACTIVE" },
      include: { customer: true, profile: true, nas: true },
      orderBy: { serviceNumber: "asc" }
    })
  ]);

  const header =
    "Circuit ID,Circuit Name,Device ID,Device Name,Parent Node,MAC,IPv4,IPv6,Download Min Mbps,Upload Min Mbps,Download Max Mbps,Upload Max Mbps,Comment";
  const rows: string[] = [header];

  for (const s of subs) {
    const bw = parseMikrotikRateLimitToMbps(s.profile.rateLimit);
    const minDown = Math.max(1, Math.round(bw.downloadMbps * 0.25));
    const minUp = Math.max(1, Math.round(bw.uploadMbps * 0.25));
    const safeName = `${s.customer.name} (${s.username})`.replace(/,/g, " ");
    const parent = (s.nas.name || cfg.defaultParentNode).replace(/,/g, " ");
    const ipv4 = s.staticIp || "";
    rows.push(
      [
        s.serviceNumber,
        safeName,
        s.id,
        s.username,
        parent,
        s.macAddress || "",
        ipv4,
        "",
        minDown,
        minUp,
        bw.downloadMbps,
        bw.uploadMbps,
        `Profile:${s.profile.name.replace(/,/g, " ")}`
      ].join(",")
    );
  }

  return {
    csv: rows.join("\n"),
    count: subs.length,
    doubleShapingRisk: cfg.enabled && !cfg.disableMikrotikQueue
  };
}
