"use client";

import React, { useMemo, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Input, Select, Surface } from "@/components/ui/primitives";

function ipToInt(ip: string): number | null {
  const parts = ip.trim().split(".");
  if (parts.length !== 4) return null;
  let num = 0;
  for (const p of parts) {
    const v = Number(p);
    if (!Number.isInteger(v) || v < 0 || v > 255) return null;
    num = (num << 8) + v;
  }
  return num >>> 0;
}

function intToIp(num: number): string {
  return [(num >>> 24) & 255, (num >>> 16) & 255, (num >>> 8) & 255, num & 255].join(".");
}

export default function ToolsPage() {
  const [ipInput, setIpInput] = useState("10.10.10.0");
  const [prefix, setPrefix] = useState("24");

  const [maxUp, setMaxUp] = useState("10M");
  const [maxDown, setMaxDown] = useState("20M");
  const [burstUp, setBurstUp] = useState("15M");
  const [burstDown, setBurstDown] = useState("30M");
  const [burstTime, setBurstTime] = useState("10");

  const [encap, setEncap] = useState("1492");
  const [wanCount, setWanCount] = useState("2");
  const [addrListName, setAddrListName] = useState("CLIENT_VIP");
  const [addrSubnets, setAddrListSubnets] = useState("10.20.0.0/24\n10.20.1.0/24");

  const cidrInfo = useMemo(() => {
    const base = ipToInt(ipInput);
    const p = Number(prefix);
    if (base === null || p < 0 || p > 32) return null;
    const mask = p === 0 ? 0 : (0xffffffff << (32 - p)) >>> 0;
    const network = (base & mask) >>> 0;
    const broadcast = (network | (~mask >>> 0)) >>> 0;
    const hosts = p >= 31 ? (p === 32 ? 1 : 2) : Math.pow(2, 32 - p) - 2;
    return {
      network: intToIp(network),
      netmask: intToIp(mask),
      broadcast: intToIp(broadcast),
      range: p >= 31 ? `${intToIp(network)} - ${intToIp(broadcast)}` : `${intToIp(network + 1)} - ${intToIp(broadcast - 1)}`,
      hosts
    };
  }, [ipInput, prefix]);

  const rateLimitStr = `${maxUp}/${maxDown} ${burstUp}/${burstDown} ${maxUp}/${maxDown} ${burstTime}/${burstTime} 8`;
  const mssValue = Number(encap) - 40;
  const mssScript = `/ip firewall mangle add chain=forward protocol=tcp tcp-flags=syn tcp-mss=${mssValue + 1}-65535 action=change-mss new-mss=${mssValue} passthrough=yes comment="Clamp MSS untuk MTU ${encap}"`;

  const wans = Math.max(2, Math.min(8, Number(wanCount) || 2));
  const pccScript = Array.from({ length: wans })
    .map(
      (_, i) =>
        `/ip firewall mangle add chain=prerouting dst-address-type=!local in-interface=LAN per-connection-classifier=both-addresses:${wans}/${i} action=mark-connection new-connection-mark=WAN${i + 1}_conn passthrough=yes`
    )
    .join("\n");

  const addrScript = addrSubnets
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => `/ip firewall address-list add list=${addrListName} address=${s}`)
    .join("\n");

  return (
    <AppShell
      title="Tools Jaringan & MikroTik"
      subtitle="Kalkulator IP/CIDR, generator Burst Limit, MTU/MSS, Load Balance PCC, dan Address-List MikroTik."
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Surface className="space-y-4 p-6">
          <h2 className="text-base font-semibold">1. IP / CIDR Kalkulator</h2>
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <Input label="IP Address" value={ipInput} onChange={(e) => setIpInput(e.target.value)} />
            </div>
            <Input label="Prefix (/)" type="number" min={0} max={32} value={prefix} onChange={(e) => setPrefix(e.target.value)} />
          </div>
          {cidrInfo ? (
            <div className="space-y-1.5 rounded-xl bg-slate-50 p-4 font-mono text-xs dark:bg-slate-950">
              <div>Network: <strong>{cidrInfo.network}/{prefix}</strong></div>
              <div>Netmask: <strong>{cidrInfo.netmask}</strong></div>
              <div>Broadcast: <strong>{cidrInfo.broadcast}</strong></div>
              <div>Usable Range: <strong>{cidrInfo.range}</strong></div>
              <div className="tabular-nums">Total Host: <strong>{cidrInfo.hosts}</strong></div>
            </div>
          ) : (
            <p className="text-xs text-rose-500">Format IP atau prefix tidak valid.</p>
          )}
        </Surface>

        <Surface className="space-y-4 p-6">
          <h2 className="text-base font-semibold">2. Generator Mikrotik-Rate-Limit Burst</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Input label="Max Up" value={maxUp} onChange={(e) => setMaxUp(e.target.value)} />
            <Input label="Max Down" value={maxDown} onChange={(e) => setMaxDown(e.target.value)} />
            <Input label="Burst Time (s)" value={burstTime} onChange={(e) => setBurstTime(e.target.value)} />
            <Input label="Burst Up" value={burstUp} onChange={(e) => setBurstUp(e.target.value)} />
            <Input label="Burst Down" value={burstDown} onChange={(e) => setBurstDown(e.target.value)} />
          </div>
          <div className="rounded-xl bg-slate-950 p-4 font-mono text-xs text-emerald-300">
            Mikrotik-Rate-Limit := &quot;{rateLimitStr}&quot;
          </div>
        </Surface>

        <Surface className="space-y-4 p-6">
          <h2 className="text-base font-semibold">3. Kalkulator MTU / Change-MSS MikroTik</h2>
          <Select label="Jenis Enkapsulasi Link" value={encap} onChange={(e) => setEncap(e.target.value)}>
            <option value="1500">Ethernet Standar (MTU 1500 → MSS 1460)</option>
            <option value="1492">PPPoE (MTU 1492 → MSS 1452)</option>
            <option value="1488">PPPoE + 1 VLAN Tag (MTU 1488 → MSS 1448)</option>
            <option value="1476">GRE Tunnel (MTU 1476 → MSS 1436)</option>
          </Select>
          <pre className="overflow-x-auto rounded-xl bg-slate-950 p-4 font-mono text-xs text-emerald-300">
            {mssScript}
          </pre>
        </Surface>

        <Surface className="space-y-4 p-6">
          <h2 className="text-base font-semibold">4. Kalkulator Load Balance PCC (Multi-WAN)</h2>
          <Input label="Jumlah Line WAN (2–8)" type="number" min={2} max={8} value={wanCount} onChange={(e) => setWanCount(e.target.value)} />
          <pre className="overflow-x-auto rounded-xl bg-slate-950 p-4 font-mono text-xs text-emerald-300">
            {pccScript}
          </pre>
        </Surface>

        <Surface className="space-y-4 p-6 lg:col-span-2">
          <h2 className="text-base font-semibold">5. Generator Address-List MikroTik</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-3">
              <Input label="Nama List" value={addrListName} onChange={(e) => setAddrListName(e.target.value)} />
              <textarea
                rows={4}
                value={addrSubnets}
                onChange={(e) => setAddrListSubnets(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white p-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <pre className="overflow-x-auto rounded-xl bg-slate-950 p-4 font-mono text-xs text-emerald-300">
              {addrScript}
            </pre>
          </div>
        </Surface>
      </div>
    </AppShell>
  );
}
