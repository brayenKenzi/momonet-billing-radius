"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { RotateCcw, Search } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Button, ErrorState, LoadingRows, StatusBadge, Surface } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";
import type { MapMarker } from "@/components/map/LeafletMap";

const LeafletMap = dynamic(() => import("@/components/map/LeafletMap"), { ssr: false });

interface MapCustomerRow {
  id: string;
  username: string;
  customerName: string;
  profileName: string;
  status: string;
  address: string;
  regionId: string | null;
  regionName: string | null;
  coords: [number, number];
}

interface RegionOption {
  id: string;
  name: string;
}

export default function MapPelangganPage() {
  const [rows, setRows] = useState<MapCustomerRow[]>([]);
  const [regions, setRegions] = useState<RegionOption[]>([]);
  const [search, setSearch] = useState("");
  const [regionId, setRegionId] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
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

  const filtered = rows.filter((r) => {
    if (regionId && r.regionId !== regionId) return false;
    if (statusFilter && r.status !== statusFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      r.username.toLowerCase().includes(q) ||
      r.customerName.toLowerCase().includes(q) ||
      r.address.toLowerCase().includes(q) ||
      (r.regionName || "").toLowerCase().includes(q)
    );
  });

  const markers: MapMarker[] = filtered.map((r) => ({
    id: r.id,
    lat: r.coords[0],
    lng: r.coords[1],
    title: `${r.customerName} (${r.username})`,
    subtitle: `${r.profileName} · ${r.status}${r.regionName ? ` · Wilayah ${r.regionName}` : ""} · ${r.address}`,
    color: r.status === "ISOLATED" ? "#e11d48" : "#10b981"
  }));

  return (
    <AppShell
      title="Map Sebaran Pelanggan"
      subtitle="Peta interaktif lokasi pelanggan, pencarian wilayah geografis, dan filter area operasional."
    >
      <div className="space-y-4">
        <Surface className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative min-w-[220px] flex-1 max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari username, nama, atau alamat..."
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

            {(search || regionId || statusFilter) ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setSearch("");
                  setRegionId("");
                  setStatusFilter("");
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </Button>
            ) : null}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <StatusBadge tone="emerald">Pin Terpetakan: {markers.length}</StatusBadge>
          </div>
        </Surface>

        <Surface className="p-4">
          {loading ? (
            <LoadingRows />
          ) : error ? (
            <ErrorState message={error} />
          ) : (
            <LeafletMap markers={markers} />
          )}
        </Surface>
      </div>
    </AppShell>
  );
}
