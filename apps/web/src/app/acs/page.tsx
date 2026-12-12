"use client";

import React, { useEffect, useState } from "react";
import { Link2, RefreshCw, RotateCcw, RotateCw, Search, Wifi, Zap } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { SelectionActionBar } from "@/components/ui/SelectionActionBar";
import {
  BannerNotice,
  Button,
  EmptyState,
  ErrorState,
  Input,
  LoadingRows,
  Modal,
  Select,
  StatusBadge,
  Surface
} from "@/components/ui/primitives";
import { apiFetch, fmtDateTime } from "@/lib/api";

interface AcsDevice {
  id: string;
  serialNumber: string;
  manufacturer: string;
  productClass: string;
  pppoeUsername: string | null;
  pppoeIp: string | null;
  tr069Ip: string | null;
  ssid24: string | null;
  ssid5: string | null;
  rxPower: number | null;
  temperature: number | null;
  uptimeSec: number | null;
  lastInform: string | null;
  online: boolean;
  tags?: string[];
}

function formatUptime(sec: number | null): string {
  if (sec === null || sec < 0) return "-";
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  if (days > 0) return `${days}h ${hours}j`;
  if (hours > 0) return `${hours}j ${mins}m`;
  return `${mins}m`;
}

export default function GenieAcsPage() {
  const [devices, setDevices] = useState<AcsDevice[]>([]);
  const [subs, setSubs] = useState<Array<{ id: string; username: string; customer: { name: string } }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");

  const [wifiTarget, setWifiTarget] = useState<AcsDevice | null>(null);
  const [wifiBand, setWifiBand] = useState<"2.4" | "5">("2.4");
  const [wifiSsid, setWifiSsid] = useState("");
  const [wifiPass, setWifiPass] = useState("");

  const [linkTarget, setLinkTarget] = useState<AcsDevice | null>(null);
  const [linkSubId, setLinkSubId] = useState("");
  const [resetTarget, setResetTarget] = useState<AcsDevice | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const apiStatus =
        statusFilter === "OFF_LT_24H" || statusFilter === "OFF_GT_24H" ? "OFFLINE" : statusFilter;
      const qs = new URLSearchParams({ status: apiStatus, search });
      const [devs, subList] = await Promise.all([
        apiFetch<AcsDevice[]>(`/api/acs/devices?${qs.toString()}`),
        apiFetch<Array<{ id: string; username: string; customer: { name: string } }>>("/api/subscriptions")
      ]);
      const now = Date.now();
      const dayMs = 24 * 3600 * 1000;
      const filteredDevs = devs.filter((d) => {
        if (statusFilter === "OFF_LT_24H") {
          const age = d.lastInform ? now - new Date(d.lastInform).getTime() : Number.POSITIVE_INFINITY;
          return !d.online && age < dayMs;
        }
        if (statusFilter === "OFF_GT_24H") {
          const age = d.lastInform ? now - new Date(d.lastInform).getTime() : Number.POSITIVE_INFINITY;
          return !d.online && age >= dayMs;
        }
        return true;
      });
      setDevices(filteredDevs);
      setSelectedIds([]);
      setSubs(subList);
      if (!linkSubId && subList[0]) setLinkSubId(subList[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal terhubung ke GenieACS NBI");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [statusFilter]);

  const handleAction = async (id: string, action: "summon" | "reboot" | "reset") => {
    setNotice(null);
    try {
      await apiFetch(`/api/acs/devices/${encodeURIComponent(id)}/${action}`, { method: "POST" });
      const label = action === "reset" ? "FACTORY RESET" : action.toUpperCase();
      setNotice({ type: "success", message: `Perintah ${label} dikirim ke ONT.` });
      if (action === "reset") setResetTarget(null);
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Task gagal" });
    }
  };

  const handleSaveWifi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wifiTarget) return;
    try {
      await apiFetch(`/api/acs/devices/${encodeURIComponent(wifiTarget.id)}/wifi`, {
        method: "POST",
        body: JSON.stringify({ band: wifiBand, ssid: wifiSsid, password: wifiPass })
      });
      setWifiTarget(null);
      setNotice({ type: "success", message: "Perubahan SSID/Password Wi-Fi dikirim ke ONT." });
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal ubah Wi-Fi" });
    }
  };

  const handleLinkSub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkTarget || !linkSubId) return;
    await apiFetch(`/api/acs/devices/${encodeURIComponent(linkTarget.id)}/link`, {
      method: "POST",
      body: JSON.stringify({ subscriptionId: linkSubId })
    });
    setLinkTarget(null);
    setNotice({ type: "success", message: "ONT berhasil ditautkan ke pelanggan (portal Wi-Fi aktif)." });
  };

  const rxTone = (rx: number | null) => {
    if (rx === null) return "slate";
    if (rx >= -24) return "emerald";
    if (rx >= -27) return "amber";
    return "rose";
  };

  return (
    <AppShell
      title="GenieACS (TR-069 Live)"
      subtitle="Terhubung langsung ke GenieACS NBI lokal untuk monitoring RX Power, Summon, Reboot, dan ubah Wi-Fi ONT."
      actions={
        <Button variant="secondary" onClick={load}>
          <RefreshCw className="h-4 w-4" /> Sinkron ONT ({devices.length})
        </Button>
      }
    >
      <div className="space-y-4">
        {notice ? <BannerNotice type={notice.type} message={notice.message} /> : null}

        <Surface className="p-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && load()}
                placeholder="Cari SN ONU, PPPoE username, atau SSID..."
                className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="sm:w-48">
              <option value="ALL">Semua ONU</option>
              <option value="ONLINE">ONU Online (&lt;15m)</option>
              <option value="OFFLINE">Semua Offline</option>
              <option value="OFF_LT_24H">Off &lt; 24 Jam</option>
              <option value="OFF_GT_24H">Off &gt; 24 Jam</option>
            </Select>
            <Button variant="secondary" onClick={load}>Cari</Button>
          </div>
        </Surface>

        <Surface className="overflow-hidden">
          {loading ? (
            <LoadingRows />
          ) : error ? (
            <ErrorState message={error} onRetry={load} />
          ) : devices.length === 0 ? (
            <EmptyState title="Tidak Ada Perangkat TR-069" description="Belum ada perangkat ONT yang cocok dengan filter." />
          ) : (
            <>
              {(() => {
                const selectedDevs = devices.filter((d) => selectedIds.includes(d.id));
                const singleDev = selectedDevs.length === 1 ? selectedDevs[0] : null;
                return (
                  <SelectionActionBar
                    count={selectedIds.length}
                    label="perangkat ONT dipilih"
                    singleName={singleDev ? `${singleDev.serialNumber} (${singleDev.pppoeUsername || "-"})` : null}
                    onClear={() => setSelectedIds([])}
                  >
                    {singleDev ? (
                      <>
                        <Button size="sm" variant="secondary" onClick={() => void handleAction(singleDev.id, "summon")}>
                          <Zap className="h-3.5 w-3.5" /> Summon
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setWifiTarget(singleDev);
                            setWifiSsid(singleDev.ssid24 || "");
                            setWifiPass("");
                          }}
                        >
                          <Wifi className="h-3.5 w-3.5" /> Ubah Wi-Fi
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => setLinkTarget(singleDev)}>
                          <Link2 className="h-3.5 w-3.5" /> Tautkan Pelanggan
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => void handleAction(singleDev.id, "reboot")}>
                          <RotateCw className="h-3.5 w-3.5" /> Reboot ONT
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => setResetTarget(singleDev)}>
                          <RotateCcw className="h-3.5 w-3.5" /> Factory Reset
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={async () => {
                            for (const d of selectedDevs) {
                              await handleAction(d.id, "summon");
                            }
                          }}
                        >
                          <Zap className="h-3.5 w-3.5" /> Summon ({selectedIds.length})
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={async () => {
                            for (const d of selectedDevs) {
                              await handleAction(d.id, "reboot");
                            }
                          }}
                        >
                          <RotateCw className="h-3.5 w-3.5" /> Reboot ({selectedIds.length})
                        </Button>
                      </>
                    )}
                  </SelectionActionBar>
                );
              })()}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-3">
                        <input
                          type="checkbox"
                          checked={devices.length > 0 && devices.every((d) => selectedIds.includes(d.id))}
                          onChange={() =>
                            setSelectedIds(
                              devices.length > 0 && devices.every((d) => selectedIds.includes(d.id))
                                ? []
                                : devices.map((d) => d.id)
                            )
                          }
                        />
                      </th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold">Username PPPoE</th>
                      <th className="px-4 py-3 font-semibold">SN / Tipe</th>
                      <th className="px-4 py-3 font-semibold">IP PPPoE / TR069</th>
                      <th className="px-4 py-3 font-semibold">SSID</th>
                      <th className="px-4 py-3 font-semibold">RX ONU</th>
                      <th className="px-4 py-3 font-semibold">Temp / Uptime</th>
                      <th className="px-4 py-3 font-semibold">Last Inform</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {devices.map((d) => (
                      <tr key={d.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-3 py-3">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(d.id)}
                            onChange={() =>
                              setSelectedIds((prev) =>
                                prev.includes(d.id) ? prev.filter((x) => x !== d.id) : [...prev, d.id]
                              )
                            }
                          />
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge tone={d.online ? "emerald" : "rose"}>
                            {d.online ? "Online" : "Offline"}
                          </StatusBadge>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-teal-700 dark:text-teal-300">
                          {d.pppoeUsername || "-"}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-mono text-xs font-bold">{d.serialNumber}</div>
                          <div className="text-[11px] text-slate-500">{d.manufacturer} · {d.productClass}</div>
                        </td>
                        <td className="tabular-nums px-4 py-3 font-mono text-xs">
                          <div>{d.pppoeIp || "-"}</div>
                          <div className="text-[11px] text-slate-500">{d.tr069Ip || "-"}</div>
                        </td>
                        <td className="px-4 py-3 text-xs">{d.ssid24 || "-"}</td>
                        <td className="tabular-nums px-4 py-3">
                          <StatusBadge tone={rxTone(d.rxPower)}>
                            {d.rxPower !== null ? `${d.rxPower} dBm` : "-"}
                          </StatusBadge>
                        </td>
                        <td className="tabular-nums px-4 py-3 text-xs">
                          <div>{d.temperature !== null ? `${d.temperature}°C` : "-"}</div>
                          <div className="text-[11px] text-slate-500">{formatUptime(d.uptimeSec)}</div>
                        </td>
                        <td className="tabular-nums px-4 py-3 text-xs text-slate-500">
                          {fmtDateTime(d.lastInform)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Surface>
      </div>

      <Modal open={!!wifiTarget} title={`Ubah Wi-Fi — ${wifiTarget?.serialNumber || ""}`} onClose={() => setWifiTarget(null)}>
        <form onSubmit={handleSaveWifi} className="space-y-4">
          <Select label="Frekuensi Band" value={wifiBand} onChange={(e) => setWifiBand(e.target.value as "2.4" | "5")}>
            <option value="2.4">2.4 GHz (WLAN 1)</option>
            <option value="5">5 GHz (WLAN 5)</option>
          </Select>
          <Input label="SSID Baru" value={wifiSsid} onChange={(e) => setWifiSsid(e.target.value)} />
          <Input label="Password Wi-Fi Baru" type="password" value={wifiPass} onChange={(e) => setWifiPass(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setWifiTarget(null)}>Batal</Button>
            <Button type="submit">Kirim ke ONT</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!linkTarget} title={`Tautkan ONT ${linkTarget?.serialNumber || ""} ke Pelanggan`} onClose={() => setLinkTarget(null)}>
        <form onSubmit={handleLinkSub} className="space-y-4">
          <Select label="Pilih Pelanggan PPPoE" value={linkSubId} onChange={(e) => setLinkSubId(e.target.value)}>
            {subs.map((s) => <option key={s.id} value={s.id}>{s.customer.name} ({s.username})</option>)}
          </Select>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setLinkTarget(null)}>Batal</Button>
            <Button type="submit">Tautkan ONT</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!resetTarget} title={`Konfirmasi Factory Reset ONT`} onClose={() => setResetTarget(null)}>
        <div className="space-y-4">
          <BannerNotice
            type="error"
            message={`Perhatian: Factory Reset akan mengembalikan ONT ${resetTarget?.serialNumber || ""} (${resetTarget?.pppoeUsername || "-"}) ke pengaturan pabrik!`}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setResetTarget(null)}>Batal</Button>
            <Button
              type="button"
              variant="danger"
              onClick={() => resetTarget && handleAction(resetTarget.id, "reset")}
            >
              Ya, Factory Reset ONT
            </Button>
          </div>
        </div>
      </Modal>
    </AppShell>
  );
}
