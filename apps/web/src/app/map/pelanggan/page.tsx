"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { RefreshCw, RotateCcw, Search } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import {
  Button,
  ErrorState,
  LoadingRows,
  StatusBadge,
  Surface
} from "@/components/ui/primitives";
import { apiFetch, escapeHtml, fmtDate, fmtRp, sanitizeHexColor } from "@/lib/api";
import type { MapMarker } from "@/components/map/LeafletMap";

const LeafletMap = dynamic(() => import("@/components/map/LeafletMap"), { ssr: false });

interface MapCustomerRow {
  id: string;
  serviceNumber?: string;
  username: string;
  customerName: string;
  phone?: string;
  profileName: string;
  profilePrice?: number;
  profileColor?: string;
  nasName?: string;
  status: string;
  installDate?: string;
  activeDate?: string;
  isolateDate?: string | null;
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

function toWaNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 8) return null;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  return digits;
}

function sanitizeIpHref(ip: string | null | undefined): string | null {
  if (!ip) return null;
  const clean = ip.trim();
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(clean) ? `http://${clean}/` : null;
}

function buildCompactCustomerPopupHtml(r: MapCustomerRow): string {
  const wa = toWaNumber(r.phone);
  const phoneDisplay = escapeHtml(r.phone || "-");
  const waHtml = wa
    ? `<a href="https://wa.me/${wa}" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:6px;color:#059669;font-weight:700;text-decoration:none;">&#128241; ${phoneDisplay}</a>`
    : `<span style="color:#475569;font-weight:600;">${phoneDisplay}</span>`;

  const badgeColor = sanitizeHexColor(r.profileColor, "#007BFF");
  const pkgLabel = `${escapeHtml(r.profileName)}${
    r.profilePrice !== undefined ? ` - ${escapeHtml(fmtRp(r.profilePrice))}` : ""
  }`;

  const ipUrl = sanitizeIpHref(r.activeIp);
  const ipHtml = ipUrl
    ? `<a href="${ipUrl}" target="_blank" rel="noopener noreferrer" style="color:#0284c7;font-weight:600;text-decoration:none;">${escapeHtml(r.activeIp || "-")} &#8599;</a>`
    : escapeHtml(r.activeIp || "-");

  let rxHtml = `<span style="color:#64748b;">Belum tersinkron</span>`;
  if (r.nmsRxPower !== null && r.nmsRxPower !== undefined) {
    const rxColor = r.nmsRxPower <= -27 ? "#dc2626" : r.nmsRxPower <= -24 ? "#d97706" : "#059669";
    const oltPart = r.oltName ? ` (${escapeHtml(r.oltName)})` : "";
    rxHtml = `<strong style="color:${rxColor};">${escapeHtml(String(r.nmsRxPower))} dBm</strong>${oltPart}`;
  }

  const inetColor = r.status === "ISOLATED" ? "#dc2626" : r.isOnline ? "#059669" : "#d97706";
  const inetLabel = r.status === "ISOLATED" ? "TERISOLIR" : r.isOnline ? "ONLINE" : "OFFLINE";
  const masaAktif = `${escapeHtml(fmtDate(r.activeDate))} - ${escapeHtml(fmtDate(r.isolateDate))}`;
  const gmapsNavUrl = `https://www.google.com/maps/dir/?api=1&destination=${r.coords[0]},${r.coords[1]}`;

  return `
    <div style="font-family:system-ui,sans-serif;font-size:12px;line-height:1.45;color:#1e293b;min-width:230px;">
      <div style="margin-bottom:6px;">${waHtml}</div>
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:6px 0;" />
      <div style="margin-bottom:6px;">
        <span style="display:inline-block;background:${badgeColor};color:#ffffff;font-weight:700;font-size:11px;padding:2px 8px;border-radius:6px;">${pkgLabel}</span>
      </div>
      <div><strong>Pelanggan :</strong> ${escapeHtml(r.customerName)}</div>
      <div><strong>No.Layanan :</strong> ${escapeHtml(r.serviceNumber || "-")}</div>
      <div><strong>Tgl Registrasi :</strong> ${escapeHtml(fmtDate(r.installDate))}</div>
      <div><strong>Masa Aktif :</strong> ${masaAktif}</div>
      <div><strong>Username :</strong> <code>${escapeHtml(r.username)}</code></div>
      <div><strong>IP Address :</strong> ${ipHtml}</div>
      <div><strong>Wilayah :</strong> ${escapeHtml(r.regionName || "Pusat")}</div>
      <div><strong>Alamat :</strong> ${escapeHtml(r.address || "-")}</div>
      <div><strong>Redaman (NMS) :</strong> ${rxHtml}</div>
      <div><strong>Status Internet :</strong> <strong style="color:${inetColor};">${inetLabel}</strong></div>
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:8px 0 6px;" />
      <a href="${gmapsNavUrl}" target="_blank" rel="noopener noreferrer" style="display:block;text-align:center;background:#10b981;color:#ffffff;font-weight:700;padding:6px 10px;border-radius:8px;text-decoration:none;">Lihat di Google Maps</a>
    </div>
  `;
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

  const markers: MapMarker[] = filtered.map((r) => ({
    id: r.id,
    lat: r.coords[0],
    lng: r.coords[1],
    title: `${r.customerName} (${r.username})`,
    subtitle: `${r.profileName} · ${r.isOnline ? "ONLINE" : "OFFLINE"}`,
    color: r.status === "ISOLATED" ? "#e11d48" : r.isOnline ? "#10b981" : "#f59e0b",
    popupHtml: buildCompactCustomerPopupHtml(r)
  }));

  return (
    <AppShell
      title="Map Sebaran Pelanggan"
      subtitle="Klik pin pelanggan pada peta untuk menampilkan kartu ringkas informasi pelanggan & redaman optik NMS."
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
            <LeafletMap markers={markers} />
          )}
        </Surface>
      </div>
    </AppShell>
  );
}
