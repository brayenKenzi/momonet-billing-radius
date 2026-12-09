"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { AppShell } from "@/components/layout/AppShell";
import { ErrorState, LoadingRows, StatusBadge, Surface } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";
import type { MapMarker } from "@/components/map/LeafletMap";

const LeafletMap = dynamic(() => import("@/components/map/LeafletMap"), { ssr: false });

interface MapOdpRow {
  id: string;
  code: string;
  totalPort: number;
  usedPort: number;
  location: string | null;
  coords: [number, number];
}

export default function MapOdpPage() {
  const [rows, setRows] = useState<MapOdpRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<MapOdpRow[]>("/api/map/odp")
      .then(setRows)
      .catch((err) => setError(err instanceof Error ? err.message : "Gagal memuat peta ODP"))
      .finally(() => setLoading(false));
  }, []);

  const markers: MapMarker[] = rows.map((o) => ({
    id: o.id,
    lat: o.coords[0],
    lng: o.coords[1],
    title: `ODP ${o.code}`,
    subtitle: `Port terisi: ${o.usedPort}/${o.totalPort} · ${o.location || "-"}`,
    color: o.usedPort >= o.totalPort ? "#f59e0b" : "#0284c7"
  }));

  return (
    <AppShell
      title="Map ODP FTTH"
      subtitle="Sebaran titik splitter ODP beserta kapasitas port (biru = tersedia, kuning = penuh)."
    >
      <div className="space-y-4">
        <Surface className="flex items-center justify-between p-4 text-xs">
          <StatusBadge tone="sky">Total ODP di Peta: {markers.length}</StatusBadge>
          <span className="text-slate-500">
            Pilih koordinat ODP langsung dari menu ODP / ODC via Map Picker.
          </span>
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
