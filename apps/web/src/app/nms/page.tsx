"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Code2,
  Eye,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  Settings2,
  Trash2,
  Wifi,
  WifiOff
} from "lucide-react";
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

interface NmsOltSummary {
  host: string;
  name: string;
  total: number;
  online: number;
  offline: number;
  weakSignal: number;
  matchedBilling: number;
}

interface NmsAlarmRow {
  id: number | string;
  key?: string;
  at?: number;
  until?: number | null;
  kind?: string;
  title?: string;
  detail?: string;
}

interface NmsRouterSnmpRow {
  id: string;
  name: string;
  ipAddress: string;
  connectionType: string;
  snmpStatus: string | null;
  snmpIdentity: string | null;
  snmpModel: string | null;
  snmpRosVersion: string | null;
  snmpCpuLoad: number | null;
  snmpMemUsedPct: number | null;
  snmpUptime: string | null;
  snmpActivePppoe: number | null;
  snmpLastCheckedAt: string | null;
}

interface NmsOverviewData {
  configured: boolean;
  syncEnabled: boolean;
  syncIntervalMin: number;
  lastSyncAt: string | null;
  lastSyncStatus: string | null;
  summary: {
    oltCount: number;
    totalOnu: number;
    onlineOnu: number;
    offlineOnu: number;
    weakSignalOnu: number;
    matchedBillingCount: number;
  };
  olts: NmsOltSummary[];
  routers?: NmsRouterSnmpRow[];
  alarms: NmsAlarmRow[];
  olderAlarmCount: number;
}

interface NmsOnuItem {
  id: string;
  oltHost: string;
  oltName: string;
  onuIndex: string;
  onuName: string;
  macAddress: string;
  status: string;
  rxPower: number | null;
  rxDrop: number;
  pppoeUsername: string | null;
  pppoeAddress: string | null;
  pppoeUptime: string | null;
  routerName: string | null;
  txBps: number | null;
  rxBps: number | null;
  subscriptionId: string | null;
  lastSeenAt: string;
  billingSubscription: {
    id: string;
    serviceNumber: string;
    username: string;
    status: string;
    customer: { name: string; phone: string };
    profile: { name: string };
  } | null;
}

interface NmsOnuListResponse {
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  items: NmsOnuItem[];
}

interface NmsConfigData {
  nmsUrl: string;
  nmsUsername: string;
  hasPassword: boolean;
  syncEnabled: boolean;
  syncIntervalMin: number;
  lastSyncAt: string | null;
  lastSyncStatus: string | null;
}

interface OnuDetailResponse {
  client?: {
    name?: string;
    mac?: string;
    index?: string;
    status?: string;
    rx?: number | null;
    pppoe?: { username?: string; address?: string; uptime?: string; routerName?: string };
    source?: { name?: string; host?: string };
  };
  history?: Array<{ at?: number; rx?: number | null; status?: string }>;
  billingSubscription?: NmsOnuItem["billingSubscription"];
}

interface OltRow {
  id: string;
  name: string;
  vendor: string;
  model: string;
  type: string;
  remoteIp: string;
  snmpPort: number;
  communityRead: string;
  communityWrite?: string | null;
}

const emptyOltForm = {
  name: "",
  vendor: "ZTE",
  model: "C320",
  type: "GPON",
  remoteIp: "",
  snmpPort: "161",
  communityRead: "public",
  communityWrite: "private"
};

function formatSpeed(bps: number | null): string {
  if (bps === null || bps === undefined || bps <= 0) return "0 bps";
  if (bps >= 1_000_000) return `${(bps / 1_000_000).toFixed(2)} Mbps`;
  if (bps >= 1_000) return `${(bps / 1_000).toFixed(1)} Kbps`;
  return `${bps} bps`;
}

export default function NmsPage() {
  const [tab, setTab] = useState<"overview" | "onus" | "alarms" | "local">("overview");
  const [overview, setOverview] = useState<NmsOverviewData | null>(null);
  const [onuList, setOnuList] = useState<NmsOnuListResponse | null>(null);
  const [localOlts, setLocalOlts] = useState<OltRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [onusLoading, setOnusLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // Filter daftar ONU
  const [oltFilter, setOltFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [signalFilter, setSignalFilter] = useState("");
  const [billingFilter, setBillingFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);

  // Modal Konfigurasi NMS
  const [cfgOpen, setCfgOpen] = useState(false);
  const [nmsUrl, setNmsUrl] = useState("");
  const [nmsUsername, setNmsUsername] = useState("");
  const [nmsPassword, setNmsPassword] = useState("");
  const [hasNmsPassword, setHasNmsPassword] = useState(false);
  const [syncEnabled, setSyncEnabled] = useState(true);
  const [syncIntervalMin, setSyncIntervalMin] = useState("5");
  const [testingConn, setTestingConn] = useState(false);

  // Modal Detail ONU
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<OnuDetailResponse | null>(null);
  const [restartingKey, setRestartingKey] = useState<string | null>(null);

  // Modal OLT Lokal SNMP
  const [oltModalOpen, setOltModalOpen] = useState(false);
  const [editingOltId, setEditingOltId] = useState<string | null>(null);
  const [oltForm, setOltForm] = useState(emptyOltForm);
  const [scriptText, setScriptText] = useState<string | null>(null);
  const [selectedOnuIds, setSelectedOnuIds] = useState<string[]>([]);
  const [selectedOltIds, setSelectedOltIds] = useState<string[]>([]);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, olts, cfg] = await Promise.all([
        apiFetch<NmsOverviewData>("/api/nms/overview"),
        apiFetch<OltRow[]>("/api/olt"),
        apiFetch<NmsConfigData>("/api/nms/config")
      ]);
      setOverview(ov);
      setLocalOlts(olts);
      setSelectedOltIds([]);
      setNmsUrl(cfg.nmsUrl || "");
      setNmsUsername(cfg.nmsUsername || "");
      setHasNmsPassword(cfg.hasPassword);
      setSyncEnabled(cfg.syncEnabled);
      setSyncIntervalMin(String(cfg.syncIntervalMin || 5));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat data NMS");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadOnus = useCallback(async () => {
    setOnusLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: "50"
      });
      if (oltFilter) params.set("oltHost", oltFilter);
      if (statusFilter) params.set("status", statusFilter);
      if (signalFilter) params.set("signal", signalFilter);
      if (billingFilter) params.set("billing", billingFilter);
      if (searchQuery.trim()) params.set("search", searchQuery.trim());
      const res = await apiFetch<NmsOnuListResponse>(`/api/nms/onus?${params.toString()}`);
      setOnuList(res);
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal memuat daftar ONU" });
    } finally {
      setOnusLoading(false);
    }
  }, [page, oltFilter, statusFilter, signalFilter, billingFilter, searchQuery]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (tab === "onus") {
      loadOnus();
    }
  }, [tab, loadOnus]);

  const handleSyncNow = async () => {
    setSyncing(true);
    setNotice(null);
    try {
      const res = await apiFetch<{
        skippedNoChange: boolean;
        durationMs: number;
        oltCount: number;
        totalOnu: number;
        createdCount: number;
        updatedCount: number;
        removedCount: number;
        matchedBillingCount: number;
      }>("/api/nms/sync", { method: "POST" });
      setNotice({
        type: "success",
        message: res.skippedNoChange
          ? `Sinkronisasi selesai (${res.durationMs} md) — data identik (${res.oltCount} OLT, ${res.totalOnu} ONU), 0 penulisan DB.`
          : `Sinkronisasi berhasil (${res.durationMs} md): ${res.oltCount} OLT, ${res.totalOnu} ONU (+${res.createdCount} ~${res.updatedCount} -${res.removedCount}), ${res.matchedBillingCount} cocok Billing.`
      });
      await loadOverview();
      if (tab === "onus") await loadOnus();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Sinkronisasi gagal" });
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveNmsConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    try {
      await apiFetch("/api/nms/config", {
        method: "PUT",
        body: JSON.stringify({
          nmsUrl,
          nmsUsername,
          nmsPassword: nmsPassword || undefined,
          syncEnabled,
          syncIntervalMin: Number(syncIntervalMin || 5)
        })
      });
      setNmsPassword("");
      setCfgOpen(false);
      setNotice({ type: "success", message: "Konfigurasi NMS berhasil disimpan." });
      loadOverview();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menyimpan konfigurasi NMS" });
    }
  };

  const handleTestNms = async () => {
    setTestingConn(true);
    setNotice(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        message: string;
        oltCount: number;
        totalOnu: number;
      }>("/api/nms/test", {
        method: "POST",
        body: JSON.stringify({
          nmsUrl,
          nmsUsername,
          nmsPassword: nmsPassword || undefined
        })
      });
      setNotice({
        type: "success",
        message: `Koneksi NMS OK (${res.message}) — Terdeteksi ${res.oltCount} OLT & ${res.totalOnu} ONU.`
      });
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Uji koneksi NMS gagal" });
    } finally {
      setTestingConn(false);
    }
  };

  const handleOpenDetail = async (onu: NmsOnuItem) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailData(null);
    try {
      const params = new URLSearchParams({
        host: onu.oltHost,
        mac: onu.macAddress,
        index: onu.onuIndex,
        days: "1"
      });
      const res = await apiFetch<OnuDetailResponse>(`/api/nms/onu/detail?${params.toString()}`);
      setDetailData(res);
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal memuat detail ONU" });
      setDetailOpen(false);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleRestartOnu = async (onu: NmsOnuItem) => {
    if (!confirm(`Restart modem/ONU "${onu.onuName}" (${onu.macAddress}) pada OLT ${onu.oltName}?`)) return;
    const key = `${onu.oltHost}-${onu.onuIndex}-${onu.macAddress}`;
    setRestartingKey(key);
    try {
      const res = await apiFetch<{ message: string }>("/api/nms/onu/restart", {
        method: "POST",
        body: JSON.stringify({
          host: onu.oltHost,
          mac: onu.macAddress,
          index: onu.onuIndex
        })
      });
      setNotice({ type: "success", message: res.message });
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal restart ONU" });
    } finally {
      setRestartingKey(null);
    }
  };

  // OLT Lokal handlers
  const handleSaveLocalOlt = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = { ...oltForm, snmpPort: Number(oltForm.snmpPort) };
      if (editingOltId) {
        await apiFetch(`/api/olt/${editingOltId}`, { method: "PUT", body: JSON.stringify(payload) });
        setNotice({ type: "success", message: "Konfigurasi OLT lokal diperbarui." });
      } else {
        await apiFetch("/api/olt", { method: "POST", body: JSON.stringify(payload) });
        setNotice({ type: "success", message: "OLT lokal ditambahkan." });
      }
      setOltModalOpen(false);
      setEditingOltId(null);
      loadOverview();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menyimpan OLT" });
    }
  };

  const handleTestSnmp = async (row: OltRow) => {
    const res = await apiFetch<{ ok: boolean; sysDescr?: string; error?: string }>(
      `/api/olt/${row.id}/test-snmp`,
      { method: "POST" }
    );
    setNotice({
      type: res.ok ? "success" : "error",
      message: res.ok ? `SNMP OK: ${res.sysDescr}` : `SNMP Gagal: ${res.error}`
    });
  };

  const summary = overview?.summary;

  return (
    <AppShell
      title="NMS Terintegrasi (Monitoring OLT & ONU)"
      subtitle="Pemantauan seluruh OLT, redaman RX ONU, status PPPoE, dan korelasi otomatis ke pelanggan Billing dengan lintas sinkron efisien."
      actions={
        <>
          <Button variant="secondary" onClick={() => setCfgOpen(true)}>
            <Settings2 className="h-4 w-4" /> Konfigurasi NMS
          </Button>
          <Button onClick={handleSyncNow} disabled={syncing}>
            <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Menyinkronkan..." : "Sinkronkan Sekarang"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {notice ? <BannerNotice type={notice.type} message={notice.message} /> : null}

        {/* 4 Kartu Ringkasan Warna Polos (Tanpa Gradasi) */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-2xl bg-blue-600 p-4 text-white shadow-sm">
            <div className="flex items-center justify-between text-xs font-medium text-blue-100">
              <span>Total OLT Terhubung</span>
              <Server className="h-4 w-4" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums">{summary?.oltCount ?? 0}</div>
            <div className="mt-1 text-[11px] text-blue-100">Total ONU: {summary?.totalOnu ?? 0}</div>
          </div>

          <div className="rounded-2xl bg-emerald-600 p-4 text-white shadow-sm">
            <div className="flex items-center justify-between text-xs font-medium text-emerald-100">
              <span>ONU Online</span>
              <Wifi className="h-4 w-4" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums">{summary?.onlineOnu ?? 0}</div>
            <div className="mt-1 text-[11px] text-emerald-100">
              {summary && summary.totalOnu > 0
                ? `${Math.round((summary.onlineOnu / summary.totalOnu) * 100)}% dari total ONU`
                : "Menunggu sinkronisasi"}
            </div>
          </div>

          <div className="rounded-2xl bg-rose-600 p-4 text-white shadow-sm">
            <div className="flex items-center justify-between text-xs font-medium text-rose-100">
              <span>ONU Offline</span>
              <WifiOff className="h-4 w-4" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums">{summary?.offlineOnu ?? 0}</div>
            <div className="mt-1 text-[11px] text-rose-100">Perlu pengecekan jalur / modem</div>
          </div>

          <div className="rounded-2xl bg-amber-600 p-4 text-white shadow-sm">
            <div className="flex items-center justify-between text-xs font-medium text-amber-100">
              <span>Sinyal Lemah / Cocok Billing</span>
              <AlertTriangle className="h-4 w-4" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums">
              {summary?.weakSignalOnu ?? 0} <span className="text-sm font-normal">/ {summary?.matchedBillingCount ?? 0}</span>
            </div>
            <div className="mt-1 text-[11px] text-amber-100">Redaman &lt; -25 dBm / Terhubung Pelanggan</div>
          </div>
        </div>

        {/* Status Lintas Sinkron */}
        <Surface className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={overview?.configured ? "emerald" : "amber"}>
              {overview?.configured ? "NMS Terhubung" : "NMS Belum Dikonfigurasi"}
            </StatusBadge>
            <span className="text-slate-600 dark:text-slate-300">
              Sinkron Otomatis:{" "}
              <strong>
                {overview?.syncEnabled ? `Aktif (Tiap ${overview.syncIntervalMin} Menit)` : "Nonaktif"}
              </strong>
            </span>
            {overview?.lastSyncAt ? (
              <span className="text-slate-500">
                · Terakhir: <strong>{fmtDateTime(overview.lastSyncAt)}</strong> ({overview.lastSyncStatus || "-"})
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant={tab === "overview" ? "primary" : "secondary"} onClick={() => setTab("overview")}>
              Ringkasan OLT ({overview?.olts.length ?? 0})
            </Button>
            <Button size="sm" variant={tab === "onus" ? "primary" : "secondary"} onClick={() => setTab("onus")}>
              Daftar ONU &amp; Billing ({summary?.totalOnu ?? 0})
            </Button>
            <Button size="sm" variant={tab === "alarms" ? "primary" : "secondary"} onClick={() => setTab("alarms")}>
              Alarm NMS ({overview?.alarms.length ?? 0})
            </Button>
            <Button size="sm" variant={tab === "local" ? "primary" : "secondary"} onClick={() => setTab("local")}>
              OLT Lokal ({localOlts.length})
            </Button>
          </div>
        </Surface>

        {loading ? (
          <Surface><LoadingRows /></Surface>
        ) : error ? (
          <Surface><ErrorState message={error} onRetry={loadOverview} /></Surface>
        ) : tab === "overview" ? (
          !overview || overview.olts.length === 0 ? (
            <Surface className="p-6">
              <EmptyState
                title="Belum Ada Data Sinkronisasi NMS"
                description="Pastikan URL, Username, dan Password NMS sudah diatur di Konfigurasi NMS, lalu tekan Sinkronkan Sekarang."
              />
            </Surface>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {overview.olts.map((olt) => {
                  const pct = olt.total > 0 ? Math.round((olt.online / olt.total) * 100) : 0;
                  return (
                    <Surface key={olt.host} className="p-5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{olt.name}</h3>
                          <p className="font-mono text-xs text-slate-500">{olt.host}</p>
                        </div>
                        <StatusBadge tone={pct >= 80 ? "emerald" : pct >= 50 ? "amber" : "rose"}>
                          {pct}% Online
                        </StatusBadge>
                      </div>

                      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div className="h-full bg-emerald-600 transition-all" style={{ width: `${pct}%` }} />
                      </div>

                      <div className="mt-4 grid grid-cols-4 gap-2 text-center text-xs">
                        <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-950">
                          <div className="font-bold text-slate-900 dark:text-slate-100">{olt.total}</div>
                          <div className="text-[10px] text-slate-500">Total</div>
                        </div>
                        <div className="rounded-lg bg-emerald-50 p-2 dark:bg-emerald-950/30">
                          <div className="font-bold text-emerald-700 dark:text-emerald-300">{olt.online}</div>
                          <div className="text-[10px] text-emerald-600 dark:text-emerald-400">Online</div>
                        </div>
                        <div className="rounded-lg bg-rose-50 p-2 dark:bg-rose-950/30">
                          <div className="font-bold text-rose-700 dark:text-rose-300">{olt.offline}</div>
                          <div className="text-[10px] text-rose-600 dark:text-rose-400">Offline</div>
                        </div>
                        <div className="rounded-lg bg-amber-50 p-2 dark:bg-amber-950/30">
                          <div className="font-bold text-amber-700 dark:text-amber-300">{olt.weakSignal}</div>
                          <div className="text-[10px] text-amber-600 dark:text-amber-400">Lemah</div>
                        </div>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <Link2 className="h-3.5 w-3.5 text-teal-600" />
                          Cocok Billing: <strong>{olt.matchedBilling}</strong>
                        </span>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setOltFilter(olt.host);
                            setPage(1);
                            setTab("onus");
                          }}
                        >
                          Lihat ONU &rarr;
                        </Button>
                      </div>
                    </Surface>
                  );
                })}
              </div>

              {overview.routers && overview.routers.length > 0 ? (
                <Surface className="overflow-hidden">
                  <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      Status Router MikroTik Terhubung (SNMP)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Data kesehatan router NAS disinkronkan via SNMP untuk korelasi menyeluruh antara OLT, MikroTik, dan Billing.
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-950">
                        <tr>
                          <th className="px-4 py-2.5 font-semibold">Router / Identity</th>
                          <th className="px-4 py-2.5 font-semibold">IP Address</th>
                          <th className="px-4 py-2.5 font-semibold">SNMP</th>
                          <th className="px-4 py-2.5 font-semibold">CPU / RAM</th>
                          <th className="px-4 py-2.5 font-semibold">PPPoE</th>
                          <th className="px-4 py-2.5 font-semibold">Uptime</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {overview.routers.map((r) => (
                          <tr key={r.id}>
                            <td className="px-4 py-2.5">
                              <div className="font-semibold text-slate-900 dark:text-slate-100">{r.name}</div>
                              <div className="text-[11px] text-slate-500">{r.snmpIdentity || r.snmpModel || "-"}</div>
                            </td>
                            <td className="px-4 py-2.5 font-mono">{r.ipAddress}</td>
                            <td className="px-4 py-2.5">
                              <StatusBadge
                                tone={
                                  r.snmpStatus === "CONNECTED"
                                    ? "emerald"
                                    : r.snmpStatus === "DISCONNECTED"
                                      ? "rose"
                                      : "amber"
                                }
                              >
                                {r.snmpStatus || "BELUM DICEK"}
                              </StatusBadge>
                            </td>
                            <td className="tabular-nums px-4 py-2.5">
                              CPU {r.snmpCpuLoad ?? "-"}% · RAM {r.snmpMemUsedPct ?? "-"}%
                            </td>
                            <td className="tabular-nums px-4 py-2.5 font-semibold">{r.snmpActivePppoe ?? "-"}</td>
                            <td className="px-4 py-2.5 text-slate-500">{r.snmpUptime || "-"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Surface>
              ) : null}
            </div>
          )
        ) : tab === "onus" ? (
          <Surface className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-2.5 border-b border-slate-200 p-4 dark:border-slate-800">
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Cari nama ONU, MAC, PPPoE username, IP, atau index..."
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <select
                value={oltFilter}
                onChange={(e) => {
                  setOltFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">Semua OLT</option>
                {overview?.olts.map((o) => (
                  <option key={o.host} value={o.host}>
                    {o.name} ({o.total})
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">Semua Status</option>
                <option value="Online">Online</option>
                <option value="Offline">Offline</option>
              </select>

              <select
                value={signalFilter}
                onChange={(e) => {
                  setSignalFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">Semua Sinyal RX</option>
                <option value="WEAK">Sinyal Lemah (&lt; -25 dBm)</option>
              </select>

              <select
                value={billingFilter}
                onChange={(e) => {
                  setBillingFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">Semua Korelasi Billing</option>
                <option value="MATCHED">Terkait Pelanggan Billing</option>
                <option value="UNMATCHED">Belum Terkait Billing</option>
              </select>
            </div>

            {onusLoading ? (
              <div className="p-4"><LoadingRows /></div>
            ) : !onuList || onuList.items.length === 0 ? (
              <EmptyState title="Tidak Ada ONU Ditemukan" description="Ubah filter pencarian atau jalankan sinkronisasi NMS." />
            ) : (
              <>
                {(() => {
                  const selectedOnus = onuList.items.filter((o) => selectedOnuIds.includes(o.id));
                  const singleOnu = selectedOnus.length === 1 ? selectedOnus[0] : null;
                  const singleRowKey = singleOnu
                    ? `${singleOnu.oltHost}-${singleOnu.onuIndex}-${singleOnu.macAddress}`
                    : "";
                  return (
                    <SelectionActionBar
                      count={selectedOnuIds.length}
                      label="ONU dipilih"
                      singleName={singleOnu ? `${singleOnu.onuName} (${singleOnu.onuIndex})` : null}
                      onClear={() => setSelectedOnuIds([])}
                    >
                      {singleOnu ? (
                        <>
                          <Button size="sm" variant="secondary" onClick={() => void handleOpenDetail(singleOnu)}>
                            <Eye className="h-3.5 w-3.5" /> Detail &amp; Sinyal
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={restartingKey === singleRowKey}
                            onClick={() => void handleRestartOnu(singleOnu)}
                          >
                            <RotateCcw className={`h-3.5 w-3.5 ${restartingKey === singleRowKey ? "animate-spin" : ""}`} /> Restart Modem
                          </Button>
                        </>
                      ) : (
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={async () => {
                            for (const o of selectedOnus) {
                              await handleRestartOnu(o);
                            }
                          }}
                        >
                          <RotateCcw className="h-3.5 w-3.5" /> Restart ({selectedOnuIds.length})
                        </Button>
                      )}
                    </SelectionActionBar>
                  );
                })()}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                      <tr>
                        <th className="px-3 py-3">
                          <input
                            type="checkbox"
                            checked={onuList.items.length > 0 && onuList.items.every((o) => selectedOnuIds.includes(o.id))}
                            onChange={() =>
                              setSelectedOnuIds(
                                onuList.items.length > 0 && onuList.items.every((o) => selectedOnuIds.includes(o.id))
                                  ? []
                                  : onuList.items.map((o) => o.id)
                              )
                            }
                          />
                        </th>
                        <th className="px-4 py-3 font-semibold">ONU / Index / MAC</th>
                        <th className="px-4 py-3 font-semibold">OLT</th>
                        <th className="px-4 py-3 font-semibold">Status</th>
                        <th className="px-4 py-3 font-semibold">Redaman RX</th>
                        <th className="px-4 py-3 font-semibold">Sesi PPPoE</th>
                        <th className="px-4 py-3 font-semibold">Pelanggan Billing</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {onuList.items.map((onu) => {
                        const rxTone =
                          onu.rxPower === null
                            ? "text-slate-400"
                            : onu.rxPower < -25
                              ? "font-semibold text-rose-600"
                              : onu.rxPower < -22
                                ? "font-semibold text-amber-600"
                                : "font-semibold text-emerald-600";
                        return (
                          <tr key={onu.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                            <td className="px-3 py-3">
                              <input
                                type="checkbox"
                                checked={selectedOnuIds.includes(onu.id)}
                                onChange={() =>
                                  setSelectedOnuIds((prev) =>
                                    prev.includes(onu.id) ? prev.filter((x) => x !== onu.id) : [...prev, onu.id]
                                  )
                                }
                              />
                            </td>
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() => void handleOpenDetail(onu)}
                                className="text-left font-semibold text-teal-700 hover:underline dark:text-teal-300"
                                title="Klik untuk lihat detail & riwayat sinyal"
                              >
                                {onu.onuName}
                              </button>
                              <div className="font-mono text-[11px] text-slate-500">
                                {onu.onuIndex} · {onu.macAddress}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-medium">{onu.oltName}</div>
                              <div className="font-mono text-[11px] text-slate-400">{onu.oltHost}</div>
                            </td>
                            <td className="px-4 py-3">
                              <StatusBadge tone={onu.status === "Online" ? "emerald" : "rose"}>
                                {onu.status}
                              </StatusBadge>
                            </td>
                            <td className="tabular-nums px-4 py-3">
                              <span className={rxTone}>
                                {onu.rxPower !== null ? `${onu.rxPower} dBm` : "-"}
                              </span>
                              {onu.rxDrop > 0 ? (
                                <div className="text-[10px] text-rose-500">Drop -{onu.rxDrop} dB</div>
                              ) : null}
                            </td>
                            <td className="px-4 py-3">
                              {onu.pppoeUsername ? (
                                <div>
                                  <div className="font-mono font-semibold text-teal-700 dark:text-teal-300">
                                    {onu.pppoeUsername}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {onu.pppoeAddress || "-"} · {onu.routerName || "-"}
                                  </div>
                                  <div className="text-[10px] text-slate-400">
                                    ↓ {formatSpeed(onu.rxBps)} / ↑ {formatSpeed(onu.txBps)}
                                  </div>
                                </div>
                              ) : (
                                <span className="text-slate-400">Belum terdeteksi PPPoE</span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              {onu.billingSubscription ? (
                                <div>
                                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                                    {onu.billingSubscription.customer.name}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {onu.billingSubscription.profile.name} ·{" "}
                                    <span
                                      className={
                                        onu.billingSubscription.status === "ISOLATED"
                                          ? "font-semibold text-rose-600"
                                          : "font-semibold text-emerald-600"
                                      }
                                    >
                                      {onu.billingSubscription.status}
                                    </span>
                                  </div>
                                </div>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs dark:border-slate-800">
                  <span>
                    Menampilkan halaman <strong>{onuList.page}</strong> dari <strong>{onuList.totalPages}</strong> (Total{" "}
                    {onuList.total} ONU)
                  </span>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Sebelumnya
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={page >= onuList.totalPages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Berikutnya
                    </Button>
                  </div>
                </div>
              </>
            )}
          </Surface>
        ) : tab === "alarms" ? (
          <Surface className="overflow-hidden">
            {!overview || overview.alarms.length === 0 ? (
              <EmptyState title="Tidak Ada Alarm Hari Ini" description="Semua OLT dan ONU terpantau normal." />
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {overview.alarms.map((al) => (
                  <div key={String(al.id)} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 text-xs">
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{al.title || "Alarm NMS"}</div>
                      <div className="text-slate-500">{al.detail || "-"}</div>
                    </div>
                    <div className="text-right">
                      <StatusBadge tone={al.until ? "emerald" : "rose"}>
                        {al.until ? "Pulih" : "Aktif"}
                      </StatusBadge>
                      {al.at ? (
                        <div className="mt-1 text-[11px] text-slate-400">
                          {fmtDateTime(new Date(al.at).toISOString())}
                        </div>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Surface>
        ) : (
          <Surface className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <div className="text-xs text-slate-500">
                Daftar perangkat OLT tersinkron maupun yang dikelola langsung via SNMP.
              </div>
              <Button
                size="sm"
                onClick={() => {
                  setEditingOltId(null);
                  setOltForm(emptyOltForm);
                  setOltModalOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Tambah OLT
              </Button>
            </div>
            {localOlts.length === 0 ? (
              <EmptyState title="Belum Ada OLT Terdaftar" description="Tambahkan OLT atau sinkronkan dari NMS." />
            ) : (
              <>
                {(() => {
                  const selectedOlts = localOlts.filter((o) => selectedOltIds.includes(o.id));
                  const singleOlt = selectedOlts.length === 1 ? selectedOlts[0] : null;
                  const openEditOlt = (o: OltRow) => {
                    setEditingOltId(o.id);
                    setOltForm({
                      name: o.name,
                      vendor: o.vendor,
                      model: o.model,
                      type: o.type,
                      remoteIp: o.remoteIp,
                      snmpPort: String(o.snmpPort),
                      communityRead: o.communityRead,
                      communityWrite: o.communityWrite ?? "private"
                    });
                    setOltModalOpen(true);
                  };
                  return (
                    <SelectionActionBar
                      count={selectedOltIds.length}
                      label="OLT dipilih"
                      singleName={singleOlt?.name}
                      onClear={() => setSelectedOltIds([])}
                    >
                      {singleOlt ? (
                        <>
                          <Button size="sm" variant="secondary" onClick={() => void handleTestSnmp(singleOlt)}>
                            <Activity className="h-3.5 w-3.5" /> Test SNMP
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={async () => {
                              const res = await apiFetch<{ script: string }>(`/api/olt/${singleOlt.id}/script`);
                              setScriptText(res.script);
                            }}
                          >
                            <Code2 className="h-3.5 w-3.5" /> Script
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => openEditOlt(singleOlt)}>
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={async () => {
                              await apiFetch(`/api/olt/${singleOlt.id}`, { method: "DELETE" });
                              await loadOverview();
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Hapus
                          </Button>
                        </>
                      ) : (
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={async () => {
                            if (!confirm(`Hapus ${selectedOlts.length} OLT terpilih?`)) return;
                            for (const o of selectedOlts) {
                              await apiFetch(`/api/olt/${o.id}`, { method: "DELETE" });
                            }
                            await loadOverview();
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Hapus ({selectedOltIds.length})
                        </Button>
                      )}
                    </SelectionActionBar>
                  );
                })()}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={localOlts.length > 0 && localOlts.every((o) => selectedOltIds.includes(o.id))}
                            onChange={() =>
                              setSelectedOltIds(
                                localOlts.length > 0 && localOlts.every((o) => selectedOltIds.includes(o.id))
                                  ? []
                                  : localOlts.map((o) => o.id)
                              )
                            }
                          />
                        </th>
                        <th className="px-5 py-3 font-semibold">Nama OLT</th>
                        <th className="px-5 py-3 font-semibold">Vendor / Model</th>
                        <th className="px-5 py-3 font-semibold">Jenis</th>
                        <th className="px-5 py-3 font-semibold">IP Remote : Port</th>
                        <th className="px-5 py-3 font-semibold">Community</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {localOlts.map((o) => (
                        <tr key={o.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-3">
                            <input
                              type="checkbox"
                              checked={selectedOltIds.includes(o.id)}
                              onChange={() =>
                                setSelectedOltIds((prev) =>
                                  prev.includes(o.id) ? prev.filter((x) => x !== o.id) : [...prev, o.id]
                                )
                              }
                            />
                          </td>
                          <td className="px-5 py-3 font-semibold">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingOltId(o.id);
                                setOltForm({
                                  name: o.name,
                                  vendor: o.vendor,
                                  model: o.model,
                                  type: o.type,
                                  remoteIp: o.remoteIp,
                                  snmpPort: String(o.snmpPort),
                                  communityRead: o.communityRead,
                                  communityWrite: o.communityWrite ?? "private"
                                });
                                setOltModalOpen(true);
                              }}
                              className="text-left text-teal-700 hover:underline dark:text-teal-300"
                              title="Klik untuk edit OLT"
                            >
                              {o.name}
                            </button>
                          </td>
                          <td className="px-5 py-3 text-xs">{o.vendor} {o.model}</td>
                          <td className="px-5 py-3"><StatusBadge tone="sky">{o.type}</StatusBadge></td>
                          <td className="tabular-nums px-5 py-3 font-mono text-xs">{o.remoteIp}:{o.snmpPort}</td>
                          <td className="px-5 py-3 font-mono text-xs">{o.communityRead}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Surface>
        )}
      </div>

      {/* Modal Konfigurasi NMS */}
      <Modal open={cfgOpen} title="Konfigurasi Koneksi NMS & Lintas Sinkron" onClose={() => setCfgOpen(false)}>
        <form onSubmit={handleSaveNmsConfig} className="space-y-4">
          <Input
            label="Alamat Server NMS"
            placeholder="http://ip-server-nms:8080"
            value={nmsUrl}
            onChange={(e) => setNmsUrl(e.target.value)}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Username NMS"
              value={nmsUsername}
              onChange={(e) => setNmsUsername(e.target.value)}
              required
            />
            <Input
              label={hasNmsPassword ? "Password NMS (kosongkan jika tetap)" : "Password NMS"}
              type="password"
              value={nmsPassword}
              onChange={(e) => setNmsPassword(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Lintas Sinkron Otomatis"
              value={syncEnabled ? "1" : "0"}
              onChange={(e) => setSyncEnabled(e.target.value === "1")}
            >
              <option value="1">Aktif (Terjadwal di Latar Belakang)</option>
              <option value="0">Nonaktif (Manual Saja)</option>
            </Select>
            <Input
              label="Interval Sinkron (Menit)"
              type="number"
              min={1}
              max={60}
              value={syncIntervalMin}
              onChange={(e) => setSyncIntervalMin(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <Button type="button" variant="secondary" disabled={testingConn} onClick={handleTestNms}>
              <CheckCircle2 className="h-4 w-4" /> {testingConn ? "Menguji..." : "Uji Koneksi NMS"}
            </Button>
            <div className="flex gap-2">
              <Button type="button" variant="secondary" onClick={() => setCfgOpen(false)}>Batal</Button>
              <Button type="submit">Simpan NMS</Button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Modal Detail ONU & Riwayat RX */}
      <Modal open={detailOpen} title="Detail ONU & Riwayat Redaman" onClose={() => setDetailOpen(false)} wide>
        {detailLoading ? (
          <LoadingRows />
        ) : detailData?.client ? (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-950 md:grid-cols-4">
              <div>
                <div className="text-slate-500">Nama ONU</div>
                <div className="font-bold text-slate-900 dark:text-slate-100">{detailData.client.name || "-"}</div>
              </div>
              <div>
                <div className="text-slate-500">MAC / Index</div>
                <div className="font-mono font-semibold">{detailData.client.mac} ({detailData.client.index})</div>
              </div>
              <div>
                <div className="text-slate-500">Redaman RX</div>
                <div className="font-bold text-teal-700 dark:text-teal-300">
                  {detailData.client.rx !== null && detailData.client.rx !== undefined ? `${detailData.client.rx} dBm` : "-"}
                </div>
              </div>
              <div>
                <div className="text-slate-500">PPPoE / Pelanggan</div>
                <div className="font-semibold">
                  {detailData.billingSubscription
                    ? `${detailData.billingSubscription.customer.name} (${detailData.billingSubscription.username})`
                    : detailData.client.pppoe?.username || "-"}
                </div>
              </div>
            </div>

            {detailData.history && detailData.history.length > 0 ? (
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <div className="mb-2 font-semibold text-slate-700 dark:text-slate-200">
                  Riwayat Sinyal RX (24 Jam Terakhir · {detailData.history.length} sampel)
                </div>
                <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {detailData.history.slice(-15).reverse().map((pt, idx) => (
                    <div key={idx} className="flex items-center justify-between py-1.5">
                      <span className="text-slate-500">
                        {pt.at ? fmtDateTime(new Date(pt.at).toISOString()) : "-"}
                      </span>
                      <span className="font-mono font-semibold">
                        {pt.rx !== null && pt.rx !== undefined ? `${pt.rx} dBm` : pt.status || "-"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <EmptyState title="Data detail tidak tersedia" description="Coba muat ulang atau sinkronkan NMS." />
        )}
      </Modal>

      {/* Modal Tambah/Edit OLT Lokal */}
      <Modal open={oltModalOpen} title={editingOltId ? "Edit OLT Lokal" : "Tambah OLT Lokal"} onClose={() => { setOltModalOpen(false); setEditingOltId(null); }}>
        <form onSubmit={handleSaveLocalOlt} className="space-y-4">
          <Input label="Nama OLT" placeholder="OLT-PUSAT-ZTE" value={oltForm.name} onChange={(e) => setOltForm({ ...oltForm, name: e.target.value })} required />
          <div className="grid grid-cols-3 gap-3">
            <Input label="Vendor" value={oltForm.vendor} onChange={(e) => setOltForm({ ...oltForm, vendor: e.target.value })} required />
            <Input label="Model" value={oltForm.model} onChange={(e) => setOltForm({ ...oltForm, model: e.target.value })} required />
            <Select label="Jenis" value={oltForm.type} onChange={(e) => setOltForm({ ...oltForm, type: e.target.value })}>
              <option value="GPON">GPON</option>
              <option value="EPON">EPON</option>
              <option value="XGPON">XGPON</option>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="IP Manajemen OLT" value={oltForm.remoteIp} onChange={(e) => setOltForm({ ...oltForm, remoteIp: e.target.value })} required />
            <Input label="Port SNMP" type="number" value={oltForm.snmpPort} onChange={(e) => setOltForm({ ...oltForm, snmpPort: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Community Read" value={oltForm.communityRead} onChange={(e) => setOltForm({ ...oltForm, communityRead: e.target.value })} />
            <Input label="Community Write" value={oltForm.communityWrite} onChange={(e) => setOltForm({ ...oltForm, communityWrite: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => { setOltModalOpen(false); setEditingOltId(null); }}>Batal</Button>
            <Button type="submit">{editingOltId ? "Perbarui OLT" : "Simpan OLT"}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!scriptText} title="Panduan Script SNMP OLT" onClose={() => setScriptText(null)}>
        <pre className="overflow-x-auto rounded-xl bg-slate-950 p-4 font-mono text-xs text-emerald-300">
          {scriptText}
        </pre>
      </Modal>
    </AppShell>
  );
}
