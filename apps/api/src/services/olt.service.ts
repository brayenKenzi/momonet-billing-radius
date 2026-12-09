import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

export function validateOltTarget(remoteIp: string, community: string): void {
  if (!/^[a-zA-Z0-9.-]+$/.test(remoteIp)) {
    throw new Error("Format IP/Hostname OLT tidak valid");
  }
  if (!community || community.startsWith("-") || !/^[a-zA-Z0-9_.-]+$/.test(community)) {
    throw new Error("Community SNMP tidak valid");
  }
}

export async function testOltSnmp(params: {
  remoteIp: string;
  snmpPort: number;
  communityRead: string;
}): Promise<{ ok: boolean; sysDescr?: string; uptime?: string; error?: string }> {
  try {
    validateOltTarget(params.remoteIp, params.communityRead);
    const target = `${params.remoteIp}:${params.snmpPort}`;
    const [descr, uptime] = await Promise.all([
      execFileAsync(
        "snmpget",
        ["-v2c", "-c", params.communityRead, "-t", "3", "-r", "1", target, "1.3.6.1.2.1.1.1.0"],
        { timeout: 5000 }
      ),
      execFileAsync(
        "snmpget",
        ["-v2c", "-c", params.communityRead, "-t", "3", "-r", "1", target, "1.3.6.1.2.1.1.3.0"],
        { timeout: 5000 }
      )
    ]);
    return {
      ok: true,
      sysDescr: descr.stdout.trim(),
      uptime: uptime.stdout.trim()
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "SNMP timeout / unreachable"
    };
  }
}

export function buildOltSnmpScript(params: {
  vendor: string;
  communityRead: string;
  communityWrite: string;
}): string {
  const v = params.vendor.toUpperCase();
  if (v.includes("ZTE")) {
    return [
      `! Konfigurasi SNMP OLT ZTE C300/C320`,
      `configure terminal`,
      `snmp-server community ${params.communityRead} view DefaultView ro`,
      `snmp-server community ${params.communityWrite} view DefaultView rw`,
      `snmp-server enable traps`,
      `end`,
      `write`
    ].join("\n");
  }
  if (v.includes("HUAWEI")) {
    return [
      `# Konfigurasi SNMP OLT Huawei MA5600/MA5800`,
      `system-view`,
      `snmp-agent`,
      `snmp-agent sys-info version v2c`,
      `snmp-agent community read ${params.communityRead}`,
      `snmp-agent community write ${params.communityWrite}`,
      `save`
    ].join("\n");
  }
  return [
    `# Konfigurasi SNMPv2c Umum (${params.vendor})`,
    `Community Read  : ${params.communityRead}`,
    `Community Write : ${params.communityWrite}`,
    `Pastikan UDP port 161 diizinkan dari IP VPN / Server 10.10.10.7.`
  ].join("\n");
}
