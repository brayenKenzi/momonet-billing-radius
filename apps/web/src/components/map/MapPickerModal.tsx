"use client";

import React, { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import { Button, Modal } from "@/components/ui/primitives";

export function MapPickerModal({
  open,
  initialCoords,
  onClose,
  onSelect
}: {
  open: boolean;
  initialCoords?: string;
  onClose: () => void;
  onSelect: (coords: string) => void;
}) {
  const mapRef = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<string>(initialCoords || "-5.147665, 119.432732");

  useEffect(() => {
    if (initialCoords) setPicked(initialCoords);
  }, [initialCoords]);

  useEffect(() => {
    if (!open) return;
    let mapInstance: import("leaflet").Map | null = null;
    let marker: import("leaflet").CircleMarker | null = null;
    let mounted = true;

    const parts = (initialCoords || "-5.147665, 119.432732")
      .split(",")
      .map((s) => Number(s.trim()));
    const initLat = !Number.isNaN(parts[0]) ? parts[0] : -5.147665;
    const initLng = !Number.isNaN(parts[1]) ? parts[1] : 119.432732;

    import("leaflet").then((L) => {
      if (!mounted || !mapRef.current) return;
      mapInstance = L.map(mapRef.current).setView([initLat, initLng], 14);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap",
        maxZoom: 19
      }).addTo(mapInstance);

      marker = L.circleMarker([initLat, initLng], {
        radius: 9,
        fillColor: "#0d9488",
        color: "#ffffff",
        weight: 2,
        fillOpacity: 0.95
      }).addTo(mapInstance);

      mapInstance.on("click", (ev) => {
        const coordStr = `${ev.latlng.lat.toFixed(6)}, ${ev.latlng.lng.toFixed(6)}`;
        setPicked(coordStr);
        if (marker) marker.setLatLng(ev.latlng);
      });
    });

    return () => {
      mounted = false;
      if (mapInstance) mapInstance.remove();
    };
  }, [open, initialCoords]);

  return (
    <Modal open={open} title="Pilih Titik Koordinat di Peta" onClose={onClose} wide>
      <div className="space-y-4">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Klik langsung pada peta untuk menentukan titik koordinat lokasi pemasangan / ODP.
        </p>
        <div
          ref={mapRef}
          className="h-[380px] w-full rounded-xl border border-slate-200 dark:border-slate-800"
        />
        <div className="flex items-center justify-between gap-3">
          <div className="rounded-xl bg-slate-50 px-3 py-2 font-mono text-xs dark:bg-slate-950">
            Koordinat Terpilih: <strong>{picked}</strong>
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              Batal
            </Button>
            <Button
              type="button"
              onClick={() => {
                onSelect(picked);
                onClose();
              }}
            >
              Gunakan Koordinat Ini
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
