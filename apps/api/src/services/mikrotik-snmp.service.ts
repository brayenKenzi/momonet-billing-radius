import { execFile } from "child_process";
import { promisify } from "util";
import { prisma } from "../lib/db";
import { validateOltTarget } from "./olt.service";

const execFileAsync = promisify(execFile);

export interface MikrotikInterfaceStat {
  index: string;
  name: string;
  type: string;
  operStatus: "UP" | "DOWN";
  inBytes: number;
  outBytes: number;
}

export interface MikrotikSnmpDetail {
  ok: boolean;
  identity: string | null;
  model: string | null;
  rosVersion: string | null;
  uptime: string | null;
  cpuLoad: number | null;
  memUsedPct: number | null;
  activePppoe: number | null;
  interfaces: MikrotikInterfaceStat[];
  error?: string;
}

function parseSnmpString(raw: string): string {
  const idx = raw.indexOf(":");
  const val = idx >= 0 ? raw.slice(idx + 1).trim() : raw.trim();
  return val.replace(/^"(.*)"$/, "$1").trim();
}

function parseSnmpInt(raw: string): number | null {
  const idx = raw.indexOf(":");
  const val = idx >= 0 ? raw.slice(idx + 1).trim() : raw.trim();
  const match = val.match(/-?\d+/);
  return match ? Number(match[0]) : null;
}

function parseSnmpUptime(raw: string): string {
  const match = raw.match(/\)\s+(.+)$/);
  if (match) return match[1].trim();
  return parseSnmpString(raw);
}

async function snmpGet(target: string, community: string, oid: string): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync(
      "snmpget",
      ["-v2c", "-c", community, "-t", "2", "-r", "1", "-Oq", target, oid],
      { timeout: 4500 }
    );
    const trimmed = stdout.trim();
    if (!trimmed || /No Such Object|No Such Instance/i.test(trimmed)) return null;
    return trimmed;
  } catch {
    return null;
  }
}

async function snmpWalk(target: string, community: string, oid: string): Promise<Array<{ oid: string; raw: string }>> {
  try {
    const { stdout } = await execFileAsync(
      "snmpwalk",
      ["-v2c", "-c", community, "-t", "2", "-r", "1", "-On", target, oid],
      { timeout: 6500, maxBuffer: 2 * 1024 * 1024 }
    );
    const lines = stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const out: Array<{ oid: string; raw: string }> = [];
    for (const line of lines) {
      const eqIdx = line.indexOf("=");
      if (eqIdx <= 0) continue;
      out.push({
        oid: line.slice(0, eqIdx).trim(),
        raw: line.slice(eqIdx + 1).trim()
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function queryMikrotikSnmp(params: {
  ipAddress: string;
  snmpPort?: number;
  snmpCommunity?: string | null;
  includeInterfaces?: boolean;
}): Promise<MikrotikSnmpDetail> {
  const community = (params.snmpCommunity || "public").trim() || "public";
  const port = params.snmpPort || 161;
  try {
    validateOltTarget(params.ipAddress, community);
  } catch (err) {
    return {
      ok: false,
      identity: null,
      model: null,
      rosVersion: null,
      uptime: null,
      cpuLoad: null,
      memUsedPct: null,
      activePppoe: null,
      interfaces: [],
      error: err instanceof Error ? err.message : "Target SNMP tidak valid"
    };
  }

  const target = `${params.ipAddress}:${port}`;
  const [sysDescrRaw, sysNameRaw, uptimeRaw, rosVerRaw] = await Promise.all([
    snmpGet(target, community, "1.3.6.1.2.1.1.1.0"),
    snmpGet(target, community, "1.3.6.1.2.1.1.5.0"),
    snmpGet(target, community, "1.3.6.1.2.1.1.3.0"),
    snmpGet(target, community, "1.3.6.1.4.1.14988.1.1.4.4.0")
  ]);

  if (!sysDescrRaw && !sysNameRaw) {
    return {
      ok: false,
      identity: null,
      model: null,
      rosVersion: null,
      uptime: null,
      cpuLoad: null,
      memUsedPct: null,
      activePppoe: null,
      interfaces: [],
      error: "SNMP timeout atau community tidak cocok"
    };
  }

  const [cpuRows, storageDescrRows, storageSizeRows, storageUsedRows, ifTypeRows] = await Promise.all([
    snmpWalk(target, community, "1.3.6.1.2.1.25.3.3.1.2"),
    snmpWalk(target, community, "1.3.6.1.2.1.25.2.3.1.3"),
    snmpWalk(target, community, "1.3.6.1.2.1.25.2.3.1.5"),
    snmpWalk(target, community, "1.3.6.1.2.1.25.2.3.1.6"),
    snmpWalk(target, community, "1.3.6.1.2.1.2.2.1.3")
  ]);

  const cpuValues = cpuRows
    .map((r) => parseSnmpInt(r.raw))
    .filter((n): n is number => n !== null && n >= 0 && n <= 100);
  const cpuLoad =
    cpuValues.length > 0
      ? Math.round(cpuValues.reduce((sum, n) => sum + n, 0) / cpuValues.length)
      : null;

  let memUsedPct: number | null = null;
  const memEntry = storageDescrRows.find((r) => /main memory|ram/i.test(parseSnmpString(r.raw)));
  if (memEntry) {
    const idx = memEntry.oid.split(".").pop();
    const totalRow = storageSizeRows.find((r) => r.oid.endsWith(`.${idx}`));
    const usedRow = storageUsedRows.find((r) => r.oid.endsWith(`.${idx}`));
    const totalVal = totalRow ? parseSnmpInt(totalRow.raw) : null;
    const usedVal = usedRow ? parseSnmpInt(usedRow.raw) : null;
    if (totalVal && totalVal > 0 && usedVal !== null) {
      memUsedPct = Math.min(100, Math.max(0, Math.round((usedVal / totalVal) * 100)));
    }
  }

  const activePppoe = ifTypeRows.filter((r) => parseSnmpInt(r.raw) === 23).length;

  let interfaces: MikrotikInterfaceStat[] = [];
  if (params.includeInterfaces) {
    const [descrRows, statusRows, inRows, outRows] = await Promise.all([
      snmpWalk(target, community, "1.3.6.1.2.1.2.2.1.2"),
      snmpWalk(target, community, "1.3.6.1.2.1.2.2.1.8"),
      snmpWalk(target, community, "1.3.6.1.2.1.2.2.1.10"),
      snmpWalk(target, community, "1.3.6.1.2.1.2.2.1.16")
    ]);
    const statusMap = new Map(statusRows.map((r) => [r.oid.split(".").pop() || "", parseSnmpInt(r.raw)]));
    const inMap = new Map(inRows.map((r) => [r.oid.split(".").pop() || "", parseSnmpInt(r.raw) || 0]));
    const outMap = new Map(outRows.map((r) => [r.oid.split(".").pop() || "", parseSnmpInt(r.raw) || 0]));
    const typeMap = new Map(ifTypeRows.map((r) => [r.oid.split(".").pop() || "", parseSnmpInt(r.raw) || 0]));

    interfaces = descrRows
      .slice(0, 60)
      .map((r) => {
        const idx = r.oid.split(".").pop() || "";
        const ifTypeNum = typeMap.get(idx) || 0;
        return {
          index: idx,
          name: parseSnmpString(r.raw),
          type: ifTypeNum === 23 ? "pppoe" : ifTypeNum === 6 ? "ether" : ifTypeNum === 209 ? "bridge" : String(ifTypeNum),
          operStatus: (statusMap.get(idx) === 1 ? "UP" : "DOWN") as "UP" | "DOWN",
          inBytes: inMap.get(idx) || 0,
          outBytes: outMap.get(idx) || 0
        };
      });
  }

  return {
    ok: true,
    identity: sysNameRaw ? parseSnmpString(sysNameRaw) : null,
    model: sysDescrRaw ? parseSnmpString(sysDescrRaw) : null,
    rosVersion: rosVerRaw ? parseSnmpString(rosVerRaw) : null,
    uptime: uptimeRaw ? parseSnmpUptime(uptimeRaw) : null,
    cpuLoad,
    memUsedPct,
    activePppoe,
    interfaces
  };
}

export async function syncRouterSnmpById(
  nasId: string,
  includeInterfaces = false
): Promise<MikrotikSnmpDetail> {
  const nas = await prisma.nasDevice.findUniqueOrThrow({ where: { id: nasId } });
  const detail = await queryMikrotikSnmp({
    ipAddress: nas.ipAddress,
    snmpPort: nas.snmpPort,
    snmpCommunity: nas.snmpCommunity,
    includeInterfaces
  });

  const now = new Date();
  await prisma.nasDevice.update({
    where: { id: nas.id },
    data: {
      snmpStatus: detail.ok ? "CONNECTED" : "DISCONNECTED",
      snmpIdentity: detail.ok ? detail.identity : nas.snmpIdentity,
      snmpModel: detail.ok ? detail.model : nas.snmpModel,
      snmpRosVersion: detail.ok ? detail.rosVersion : nas.snmpRosVersion,
      snmpCpuLoad: detail.ok ? detail.cpuLoad : nas.snmpCpuLoad,
      snmpMemUsedPct: detail.ok ? detail.memUsedPct : nas.snmpMemUsedPct,
      snmpUptime: detail.ok ? detail.uptime : nas.snmpUptime,
      snmpActivePppoe: detail.ok ? detail.activePppoe : nas.snmpActivePppoe,
      snmpLastCheckedAt: now,
      ...(detail.ok ? { lastSeenAt: now } : {})
    }
  });

  return detail;
}

export async function syncAllRoutersSnmp(): Promise<{
  total: number;
  connected: number;
  disconnected: number;
}> {
  const routers = await prisma.nasDevice.findMany({ where: { isActive: true } });
  let connected = 0;
  let disconnected = 0;

  for (let i = 0; i < routers.length; i += 4) {
    const batch = routers.slice(i, i + 4);
    const results = await Promise.all(
      batch.map((r) => syncRouterSnmpById(r.id, false).catch(() => ({ ok: false })))
    );
    for (const res of results) {
      if (res.ok) connected += 1;
      else disconnected += 1;
    }
  }

  return { total: routers.length, connected, disconnected };
}
