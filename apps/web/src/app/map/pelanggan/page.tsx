"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Search } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ErrorState, LoadingRows, StatusBadge, Surface } from "@/components/ui/primitives";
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
  coords: [number, number];
}

export default function MapPelangganPage() {
  const [rows, setRows] = useState<MapCustomerRow[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<MapCustomerRow[]>("/api/map/pelanggan")
      .then(setRows)
      .catch((err) => setError(err instanceof Error ? err.message : "Gagal memuat peta"))
      .finally(() => setLoading(false));
  }, []);

  const filtered = rows.filter(
    (r) =>
      !search ||
      r.username.toLowerCase().includes(search.toLowerCase()) ||
      r.customerName.toLowerCase().includes(search.toLowerCase())
  );

  const markers: MapMarker[] = filtered.map((r) => ({
    id: r.id,
    lat: r.coords[0],
    lng: r.coords[1],
    title: `${r.customerName} (${r.username})`,
    subtitle: `${r.profileName} · ${r.status} · ${r.address}`,
    color: r.status === "ISOLATED" ? "#e11d48" : "#10b981"
  }));

  return (
    <AppShell
      title="Map Sebaran Pelanggan"
      subtitle="Peta interaktif lokasi pemasangan pelanggan PPPoE (hijau = aktif, merah = terisolir)."
    >
      <div className="space-y-4">
        <Surface className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari username atau nama pelanggan..."
              className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div className="flex items-center gap-2 text-xs">
            <StatusBadge tone="emerald">Pin Terpetakan: {markers.length}</StatusBadge>
            <span className="text-slate-500">
              Tambahkan titik koordinat di Data Langganan menggunakan Map Picker.
            </span>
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
