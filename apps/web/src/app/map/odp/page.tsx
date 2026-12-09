"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { RotateCcw, Search } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Button, ErrorState, LoadingRows, StatusBadge, Surface } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";
import type { MapMarker } from "@/components/map/LeafletMap";

const LeafletMap = dynamic(() => import("@/components/map/LeafletMap"), { ssr: false });

interface MapOdpRow {
  id: string;
  code: string;
  totalPort: number;
  usedPort: number;
  location: string | null;
  regionId: string | null;
  regionName: string | null;
  coords: [number, number];
}

interface RegionOption {
  id: string;
  name: string;
}

export default function MapOdpPage() {
  const [rows, setRows] = useState<MapOdpRow[]>([]);
  const [regions, setRegions] = useState<RegionOption[]>([]);
  const [search, setSearch] = useState("");
  const [regionId, setRegionId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch<MapOdpRow[]>("/api/map/odp"),
      apiFetch<RegionOption[]>("/api/regions").catch(() => [])
    ])
      .then(([odps, reg]) => {
        setRows(odps);
        setRegions(reg);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Gagal memuat peta ODP"))
      .finally(() => setLoading(false));
  }, []);

  const filtered = rows.filter((o) => {
    if (regionId && o.regionId !== regionId) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      o.code.toLowerCase().includes(q) ||
      (o.location || "").toLowerCase().includes(q) ||
      (o.regionName || "").toLowerCase().includes(q)
    );
  });

  const markers: MapMarker[] = filtered.map((o) => ({
    id: o.id,
    lat: o.coords[0],
    lng: o.coords[1],
    title: `ODP ${o.code}`,
    subtitle: `Port terisi: ${o.usedPort}/${o.totalPort}${o.regionName ? ` · Wilayah ${o.regionName}` : ""} · ${o.location || "-"}`,
    color: o.usedPort >= o.totalPort ? "#f59e0b" : "#0284c7"
  }));

  return (
    <AppShell
      title="Map ODP"
      subtitle="Sebaran titik ODP beserta kapasitas port, pencarian wilayah, dan filter area operasional."
    >
      <div className="space-y-4">
        <Surface className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative min-w-[220px] flex-1 max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari kode ODP atau lokasi..."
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

            {(search || regionId) ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setSearch("");
                  setRegionId("");
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </Button>
            ) : null}
          </div>

          <StatusBadge tone="sky">Total ODP di Peta: {markers.length}</StatusBadge>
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
