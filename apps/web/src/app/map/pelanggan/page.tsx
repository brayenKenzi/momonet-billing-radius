"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import {
  Activity,
  ExternalLink,
  MapPin,
  MessageCircle,
  Radio,
  RefreshCw,
  RotateCcw,
  Router as RouterIcon,
  Search,
  Wifi
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import {
  BannerNotice,
  Button,
  ErrorState,
  LoadingRows,
  Modal,
  StatusBadge,
  Surface
} from "@/components/ui/primitives";
import { apiFetch, fmtDate, fmtRp } from "@/lib/api";
import type { MapMarker } from "@/components/map/LeafletMap";

const LeafletMap = dynamic(() => import("@/components/map/LeafletMap"), { ssr: false });

interface MapCustomerRow {
  id: string;
  serviceNumber?: string;
  username: string;
  customerName: string;
  phone?: string;
  profileName: string;
  nasName?: string;
  status: string;
  address: string;
  regionId: string | null;
  regionName: string | null;
  isOnline?: boolean;
  activeIp?: string | null;
  nmsStatus?: string | null;
  nmsRxPower?: number | null;
  oltName?: string | null;
  coords: [number, number];
}

interface RegionOption {
  id: string;
  name: string;
}

interface MapCustomerDetail {
  subscription: {
    id: string;
    serviceNumber: string;
    username: string;
    status: string;
    serviceCategory: string;
    billingType: string;
    billingCycle: string;
    installAddress: string;
    coordinates: string | null;
    coords: [number, number] | null;
    staticIp: string | null;
    macAddress: string | null;
    activeDate: string;
    isolateDate: string | null;
    acsDeviceId: string | null;
    note: string | null;
    customer: {
      id: string;
      name: string;
      phone: string;
      email: string | null;
      address: string | null;
    };
    profile: {
      id: string;
      name: string;
      price: number;
      rateLimit: string | null;
    };
    nas: {
      id: string;
      name: string;
      ipAddress: string;
      snmpStatus: string | null;
    };
    region: { id: string; name: string } | null;
    mitra: { id: string; name: string } | null;
    unpaidInvoices: Array<{
      id: string;
      invoiceNumber: string;
      totalAmount: number;
      status: string;
      dueDate: string;
    }>;
  };
  radiusSession: {
    online: boolean;
    activeIp: string | null;
    macAddress: string | null;
    nasIp: string | null;
    sessionTime: number;
    inputOctets: number;
    outputOctets: number;
    startedAt: string | null;
  };
  nmsOnu: {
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
    rxBps: number | null;
    txBps: number | null;
    lastSeenAt: string;
    updatedAt: string;
  } | null;
  genieDevice: {
    id: string;
    serialNumber: string;
    manufacturer: string;
    productClass: string;
    online: boolean;
    rxPower: number | null;
    temperature: number | null;
    uptimeSec: number | null;
    pppoeUsername: string | null;
    pppoeIp: string | null;
    tr069Ip: string | null;
    ssid24: string | null;
    ssid5: string | null;
    lastInform: string | null;
    tags: string[];
  } | null;
  genieError: string | null;
  syncedAt: string;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx === 0 ? 0 : 2)} ${units[idx]}`;
}

function formatDuration(sec: number | null | undefined): string {
  if (!sec || sec <= 0) return "-";
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d}h ${h}j ${m}m`;
  if (h > 0) return `${h}j ${m}m`;
  return `${m}m`;
}

function formatRate(bps: number | null | undefined): string {
  if (bps === null || bps === undefined || bps <= 0) return "-";
  if (bps >= 1_000_000) return `${(bps / 1_000_000).toFixed(2)} Mbps`;
  if (bps >= 1_000) return `${(bps / 1_000).toFixed(1)} Kbps`;
  return `${Math.round(bps)} bps`;
}

function rxToneClass(rx: number | null | undefined): string {
  if (rx === null || rx === undefined) return "text-slate-500";
  if (rx <= -27) return "text-rose-600 font-bold dark:text-rose-400";
  if (rx <= -24) return "text-amber-600 font-bold dark:text-amber-400";
  return "text-emerald-600 font-bold dark:text-emerald-400";
}

function toWaNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 8) return null;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  return digits;
}

export default function MapPelangganPage() {
  const [rows, setRows] = useState<MapCustomerRow[]>([]);
  const [regions, setRegions] = useState<RegionOption[]>([]);
  const [search, setSearch] = useState("");
  const [regionId, setRegionId] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [inetFilter, setInetFilter] = useState<"" | "ONLINE" | "OFFLINE">("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailData, setDetailData] = useState<MapCustomerDetail | null>(null);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{ type: "success" | "error"; message: string } | null>(
    null
  );

  const loadMapData = useCallback(() => {
    setLoading(true);
    setError(null);
    Promise.all([
      apiFetch<MapCustomerRow[]>("/api/map/pelanggan"),
      apiFetch<RegionOption[]>("/api/regions").catch(() => [])
    ])
      .then(([pelanggan, reg]) => {
        setRows(pelanggan);
        setRegions(reg);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Gagal memuat peta"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadMapData();
  }, [loadMapData]);

  const fetchCustomerDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    setDetailError(null);
    setActionNotice(null);
    try {
      const res = await apiFetch<MapCustomerDetail>(`/api/map/pelanggan/${encodeURIComponent(id)}/detail`);
      setDetailData(res);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : "Gagal mengambil detail sinkronisasi pelanggan");
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const openCustomerDetail = useCallback(
    (marker: MapMarker) => {
      setSelectedId(marker.id);
      setDetailData(null);
      setDetailOpen(true);
      void fetchCustomerDetail(marker.id);
    },
    [fetchCustomerDetail]
  );

  const handleRestartOnu = async () => {
    if (!detailData?.nmsOnu) return;
    if (!confirm(`Restart ONU ${detailData.nmsOnu.macAddress} (${detailData.nmsOnu.onuIndex}) via NMS?`)) {
      return;
    }
    setActionBusy("nms-restart");
    setActionNotice(null);
    try {
      await apiFetch("/api/nms/onu/restart", {
        method: "POST",
        body: JSON.stringify({
          host: detailData.nmsOnu.oltHost,
          mac: detailData.nmsOnu.macAddress,
          index: detailData.nmsOnu.onuIndex
        })
      });
      setActionNotice({ type: "success", message: "Perintah restart ONU berhasil dikirim ke NMS." });
    } catch (err) {
      setActionNotice({
        type: "error",
        message: err instanceof Error ? err.message : "Gagal mengirim perintah restart ONU"
      });
    } finally {
      setActionBusy(null);
    }
  };

  const handleGenieAction = async (kind: "summon" | "reboot") => {
    if (!detailData?.genieDevice) return;
    if (
      kind === "reboot" &&
      !confirm(`Reboot ONT ${detailData.genieDevice.serialNumber} melalui GenieACS?`)
    ) {
      return;
    }
    setActionBusy(`acs-${kind}`);
    setActionNotice(null);
    try {
      await apiFetch(`/api/acs/devices/${encodeURIComponent(detailData.genieDevice.id)}/${kind}`, {
        method: "POST"
      });
      setActionNotice({
        type: "success",
        message:
          kind === "summon"
            ? "Permintaan refresh/summon ONT berhasil dikirim ke GenieACS."
            : "Perintah reboot ONT berhasil dikirim ke GenieACS."
      });
      if (selectedId) {
        setTimeout(() => {
          void fetchCustomerDetail(selectedId);
        }, 1200);
      }
    } catch (err) {
      setActionNotice({
        type: "error",
        message: err instanceof Error ? err.message : `Gagal menjalankan aksi ${kind} ONT`
      });
    } finally {
      setActionBusy(null);
    }
  };

  const filtered = rows.filter((r) => {
    if (regionId && r.regionId !== regionId) return false;
    if (statusFilter && r.status !== statusFilter) return false;
    if (inetFilter === "ONLINE" && !r.isOnline) return false;
    if (inetFilter === "OFFLINE" && r.isOnline) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      r.username.toLowerCase().includes(q) ||
      r.customerName.toLowerCase().includes(q) ||
      r.address.toLowerCase().includes(q) ||
      (r.regionName || "").toLowerCase().includes(q) ||
      (r.activeIp || "").toLowerCase().includes(q) ||
      (r.oltName || "").toLowerCase().includes(q)
    );
  });

  const onlineFilteredCount = filtered.filter((r) => Boolean(r.isOnline)).length;
  const offlineFilteredCount = filtered.length - onlineFilteredCount;

  const markers: MapMarker[] = filtered.map((r) => {
    const connText = r.isOnline ? "Online" : "Offline";
    const rxText =
      r.nmsRxPower !== null && r.nmsRxPower !== undefined ? ` · RX ${r.nmsRxPower} dBm` : "";
    return {
      id: r.id,
      lat: r.coords[0],
      lng: r.coords[1],
      title: `${r.customerName} (${r.username})`,
      subtitle: `${r.profileName} · ${connText} · ${r.status}${rxText}${
        r.regionName ? ` · Wilayah ${r.regionName}` : ""
      } · ${r.address}`,
      color: r.status === "ISOLATED" ? "#e11d48" : r.isOnline ? "#10b981" : "#f59e0b"
    };
  });

  const waTarget = detailData ? toWaNumber(detailData.subscription.customer.phone) : null;

  return (
    <AppShell
      title="Map Sebaran Pelanggan"
      subtitle="Klik pin pelanggan pada peta untuk melihat detail langganan, sesi internet, status OLT/ONU NMS, dan ONT GenieACS secara real-time."
      actions={
        <Button size="sm" variant="secondary" onClick={loadMapData}>
          <RefreshCw className="h-3.5 w-3.5" /> Muat Ulang Peta
        </Button>
      }
    >
      <div className="space-y-4">
        <Surface className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative min-w-[220px] flex-1 max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari username, nama, IP, OLT, alamat..."
                className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <select
              value={regionId}
              onChange={(e) => setRegionId(e.target.value)}
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">Semua Wilayah</option>
              {regions.map((reg) => (
                <option key={reg.id} value={reg.id}>
                  Wilayah: {reg.name}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">Semua Status</option>
              <option value="ACTIVE">Aktif</option>
              <option value="ISOLATED">Terisolir</option>
            </select>

            <select
              value={inetFilter}
              onChange={(e) => setInetFilter(e.target.value as "" | "ONLINE" | "OFFLINE")}
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">Semua Koneksi (INET)</option>
              <option value="ONLINE">Online Saja</option>
              <option value="OFFLINE">Offline Saja</option>
            </select>

            {search || regionId || statusFilter || inetFilter ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setSearch("");
                  setRegionId("");
                  setStatusFilter("");
                  setInetFilter("");
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </Button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <StatusBadge tone="sky">Pin Terpetakan: {markers.length}</StatusBadge>
            <StatusBadge tone="emerald">Online: {onlineFilteredCount}</StatusBadge>
            <StatusBadge tone="amber">Offline: {offlineFilteredCount}</StatusBadge>
          </div>
        </Surface>

        <Surface className="p-4">
          {loading ? (
            <LoadingRows />
          ) : error ? (
            <ErrorState message={error} onRetry={loadMapData} />
          ) : (
            <LeafletMap markers={markers} onMarkerClick={openCustomerDetail} />
          )}
        </Surface>
      </div>

      <Modal
        open={detailOpen}
        wide
        title={
          detailData
            ? `Detail Pelanggan: ${detailData.subscription.customer.name}`
            : "Memuat Detail Pelanggan..."
        }
        onClose={() => {
          setDetailOpen(false);
          setSelectedId(null);
        }}
      >
        {detailLoading ? (
          <LoadingRows rows={5} />
        ) : detailError ? (
          <ErrorState
            message={detailError}
            onRetry={() => {
              if (selectedId) void fetchCustomerDetail(selectedId);
            }}
          />
        ) : detailData ? (
          <div className="space-y-4 text-xs">
            {actionNotice ? (
              <BannerNotice type={actionNotice.type} message={actionNotice.message} />
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                  {detailData.subscription.serviceNumber}
                </span>
                <StatusBadge
                  tone={detailData.subscription.status === "ACTIVE" ? "emerald" : "rose"}
                >
                  {detailData.subscription.status}
                </StatusBadge>
                <StatusBadge tone={detailData.radiusSession.online ? "emerald" : "rose"}>
                  INET: {detailData.radiusSession.online ? "ONLINE" : "OFFLINE"}
                </StatusBadge>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-slate-500">
                  Sinkron: {fmtDate(detailData.syncedAt)}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => selectedId && void fetchCustomerDetail(selectedId)}
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Sinkronkan Ulang
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* 1. Data Billing & Pelanggan */}
              <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                <div className="mb-2.5 flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                    <MapPin className="h-4 w-4 text-teal-600" /> Billing & Langganan
                  </h3>
                  {waTarget ? (
                    <a
                      href={`https://wa.me/${waTarget}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                    >
                      <MessageCircle className="h-3 w-3" /> WhatsApp
                    </a>
                  ) : null}
                </div>
                <dl className="space-y-1.5">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Nama</dt>
                    <dd className="text-right font-semibold text-slate-900 dark:text-slate-100">
                      {detailData.subscription.customer.name}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">No. HP</dt>
                    <dd className="tabular-nums font-mono">{detailData.subscription.customer.phone}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Username PPPoE</dt>
                    <dd className="font-mono font-semibold text-teal-700 dark:text-teal-300">
                      {detailData.subscription.username}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Paket / Harga</dt>
                    <dd className="text-right font-semibold">
                      {detailData.subscription.profile.name} ·{" "}
                      {fmtRp(detailData.subscription.profile.price)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Router / Wilayah</dt>
                    <dd className="text-right">
                      {detailData.subscription.nas.name} ·{" "}
                      {detailData.subscription.region?.name || "Pusat"}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Tgl Aktif / Isolir</dt>
                    <dd className="tabular-nums text-right">
                      {fmtDate(detailData.subscription.activeDate)} /{" "}
                      {fmtDate(detailData.subscription.isolateDate)}
                    </dd>
                  </div>
                  <div className="border-t border-slate-100 pt-1.5 dark:border-slate-800">
                    <dt className="text-slate-500">Alamat Pemasangan</dt>
                    <dd className="mt-0.5 text-slate-800 dark:text-slate-200">
                      {detailData.subscription.installAddress}
                    </dd>
                    {detailData.subscription.coords ? (
                      <a
                        href={`https://www.google.com/maps?q=${detailData.subscription.coords[0]},${detailData.subscription.coords[1]}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex items-center gap-1 font-semibold text-teal-600 hover:underline"
                      >
                        {detailData.subscription.coords[0].toFixed(6)},{" "}
                        {detailData.subscription.coords[1].toFixed(6)}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : null}
                  </div>
                </dl>

                {detailData.subscription.unpaidInvoices.length > 0 ? (
                  <div className="mt-3 rounded-lg bg-rose-50 p-2.5 dark:bg-rose-950/40">
                    <p className="font-bold text-rose-700 dark:text-rose-300">
                      Tagihan Belum Lunas ({detailData.subscription.unpaidInvoices.length})
                    </p>
                    <ul className="mt-1 space-y-1">
                      {detailData.subscription.unpaidInvoices.map((inv) => (
                        <li key={inv.id} className="flex justify-between font-mono text-[11px]">
                          <span>{inv.invoiceNumber}</span>
                          <span className="font-bold">{fmtRp(inv.totalAmount)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>

              {/* 2. Sesi Internet Aktif */}
              <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                <div className="mb-2.5 flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                    <Activity className="h-4 w-4 text-sky-600" /> Sesi Internet
                  </h3>
                  <StatusBadge tone={detailData.radiusSession.online ? "emerald" : "amber"}>
                    {detailData.radiusSession.online ? "Tersambung" : "Tidak Aktif"}
                  </StatusBadge>
                </div>
                <dl className="space-y-1.5">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">IP Pelanggan</dt>
                    <dd className="font-mono font-semibold">
                      {detailData.radiusSession.activeIp || "-"}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">MAC Perangkat</dt>
                    <dd className="font-mono">{detailData.radiusSession.macAddress || "-"}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">IP Router NAS</dt>
                    <dd className="font-mono">{detailData.radiusSession.nasIp || "-"}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Mulai Sesi</dt>
                    <dd>{fmtDate(detailData.radiusSession.startedAt)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Durasi Sesi</dt>
                    <dd>{formatDuration(detailData.radiusSession.sessionTime)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Upload / Download</dt>
                    <dd className="tabular-nums font-mono">
                      {formatBytes(detailData.radiusSession.inputOctets)} /{" "}
                      {formatBytes(detailData.radiusSession.outputOctets)}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* 3. Sinkronisasi NMS (OLT & ONU) */}
              <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                <div className="mb-2.5 flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                    <Radio className="h-4 w-4 text-emerald-600" /> Sinkronisasi NMS (OLT / ONU)
                  </h3>
                  {detailData.nmsOnu ? (
                    <StatusBadge
                      tone={detailData.nmsOnu.status.toLowerCase() === "online" ? "emerald" : "rose"}
                    >
                      {detailData.nmsOnu.status}
                    </StatusBadge>
                  ) : null}
                </div>
                {detailData.nmsOnu ? (
                  <div className="space-y-3">
                    <dl className="space-y-1.5">
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">OLT</dt>
                        <dd className="text-right font-semibold">
                          {detailData.nmsOnu.oltName} ({detailData.nmsOnu.oltHost})
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Index / Nama ONU</dt>
                        <dd className="text-right font-mono">
                          {detailData.nmsOnu.onuIndex} · {detailData.nmsOnu.onuName}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">MAC ONU</dt>
                        <dd className="font-mono">{detailData.nmsOnu.macAddress}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Redaman RX / Drop</dt>
                        <dd className={rxToneClass(detailData.nmsOnu.rxPower)}>
                          {detailData.nmsOnu.rxPower !== null
                            ? `${detailData.nmsOnu.rxPower} dBm`
                            : "-"}{" "}
                          (Drop {detailData.nmsOnu.rxDrop})
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Traffic RX / TX</dt>
                        <dd className="tabular-nums font-mono">
                          {formatRate(detailData.nmsOnu.rxBps)} / {formatRate(detailData.nmsOnu.txBps)}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Router / Uptime NMS</dt>
                        <dd className="text-right">
                          {detailData.nmsOnu.routerName || "-"} · {detailData.nmsOnu.pppoeUptime || "-"}
                        </dd>
                      </div>
                    </dl>
                    <div className="flex justify-end pt-1">
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={actionBusy !== null}
                        onClick={handleRestartOnu}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {actionBusy === "nms-restart" ? "Mengirim..." : "Restart ONU"}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-slate-500">
                    Data ONU belum ditemukan pada sinkronisasi NMS untuk username{" "}
                    <span className="font-mono font-semibold">{detailData.subscription.username}</span>.
                    Pastikan sinkronisasi NMS sudah dijalankan.
                  </p>
                )}
              </div>

              {/* 4. Sinkronisasi GenieACS (ONT & Wi-Fi) */}
              <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                <div className="mb-2.5 flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                    <Wifi className="h-4 w-4 text-violet-600" /> Sinkronisasi GenieACS (ONT)
                  </h3>
                  {detailData.genieDevice ? (
                    <StatusBadge tone={detailData.genieDevice.online ? "emerald" : "rose"}>
                      {detailData.genieDevice.online ? "Online" : "Offline"}
                    </StatusBadge>
                  ) : null}
                </div>
                {detailData.genieDevice ? (
                  <div className="space-y-3">
                    <dl className="space-y-1.5">
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Vendor / Model</dt>
                        <dd className="text-right font-semibold">
                          {detailData.genieDevice.manufacturer} · {detailData.genieDevice.productClass}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Serial Number</dt>
                        <dd className="font-mono font-semibold">
                          {detailData.genieDevice.serialNumber}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">RX Power / Suhu</dt>
                        <dd className="tabular-nums">
                          <span className={rxToneClass(detailData.genieDevice.rxPower)}>
                            {detailData.genieDevice.rxPower !== null
                              ? `${detailData.genieDevice.rxPower} dBm`
                              : "-"}
                          </span>{" "}
                          ·{" "}
                          {detailData.genieDevice.temperature !== null
                            ? `${detailData.genieDevice.temperature}°C`
                            : "-"}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">SSID 2.4GHz / 5GHz</dt>
                        <dd className="text-right font-mono">
                          {detailData.genieDevice.ssid24 || "-"} /{" "}
                          {detailData.genieDevice.ssid5 || "-"}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">IP TR-069 / Uptime</dt>
                        <dd className="tabular-nums font-mono">
                          {detailData.genieDevice.tr069Ip || "-"} ·{" "}
                          {formatDuration(detailData.genieDevice.uptimeSec)}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Last Inform</dt>
                        <dd>{fmtDate(detailData.genieDevice.lastInform)}</dd>
                      </div>
                    </dl>
                    <div className="flex flex-wrap justify-end gap-2 pt-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={actionBusy !== null}
                        onClick={() => void handleGenieAction("summon")}
                      >
                        <RouterIcon className="h-3.5 w-3.5" />
                        {actionBusy === "acs-summon" ? "Memuat..." : "Summon ONT"}
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={actionBusy !== null}
                        onClick={() => void handleGenieAction("reboot")}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {actionBusy === "acs-reboot" ? "Reboot..." : "Reboot ONT"}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-slate-500">
                    {detailData.genieError
                      ? `GenieACS belum terhubung: ${detailData.genieError}`
                      : `Perangkat ONT GenieACS belum ditemukan untuk username ${detailData.subscription.username}.`}
                  </p>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </AppShell>
  );
}
