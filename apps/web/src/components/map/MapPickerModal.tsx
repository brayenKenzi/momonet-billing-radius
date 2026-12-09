"use client";

import React, { useEffect, useRef, useState } from "react";
import { Loader2, LocateFixed, MapPin, Search } from "lucide-react";
import "leaflet/dist/leaflet.css";
import { Button, Modal } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";
import type { GeocodeResult } from "@/components/map/LeafletMap";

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
  const instanceRef = useRef<import("leaflet").Map | null>(null);
  const markerRef = useRef<import("leaflet").CircleMarker | null>(null);
  const tileRef = useRef<import("leaflet").TileLayer | null>(null);
  const leafletRef = useRef<typeof import("leaflet") | null>(null);

  const [picked, setPicked] = useState<string>(initialCoords || "-5.147665, 119.432732");
  const [layerMode, setLayerMode] = useState<"street" | "satellite">("street");
  const [areaQuery, setAreaQuery] = useState("");
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    if (initialCoords) setPicked(initialCoords);
  }, [initialCoords]);

  useEffect(() => {
    if (!open) return;
    let mounted = true;
    let resizeObserver: ResizeObserver | null = null;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    const parts = (initialCoords || "-5.147665, 119.432732")
      .split(",")
      .map((s) => Number(s.trim()));
    const initLat = !Number.isNaN(parts[0]) ? parts[0] : -5.147665;
    const initLng = !Number.isNaN(parts[1]) ? parts[1] : 119.432732;

    import("leaflet").then((L) => {
      if (!mounted || !mapRef.current) return;
      leafletRef.current = L;
      const map = L.map(mapRef.current).setView([initLat, initLng], 15);
      instanceRef.current = map;

      tileRef.current = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap",
        maxZoom: 19
      }).addTo(map);

      const marker = L.circleMarker([initLat, initLng], {
        radius: 9,
        fillColor: "#0d9488",
        color: "#ffffff",
        weight: 2.5,
        fillOpacity: 0.95
      }).addTo(map);
      markerRef.current = marker;

      map.on("click", (ev) => {
        const coordStr = `${ev.latlng.lat.toFixed(6)}, ${ev.latlng.lng.toFixed(6)}`;
        setPicked(coordStr);
        marker.setLatLng(ev.latlng);
      });

      timerId = setTimeout(() => {
        map.invalidateSize();
      }, 150);

      if (typeof ResizeObserver !== "undefined") {
        resizeObserver = new ResizeObserver(() => {
          map.invalidateSize();
        });
        resizeObserver.observe(mapRef.current);
      }
    });

    return () => {
      mounted = false;
      if (timerId) clearTimeout(timerId);
      if (resizeObserver) resizeObserver.disconnect();
      if (instanceRef.current) {
        instanceRef.current.remove();
        instanceRef.current = null;
      }
      markerRef.current = null;
      tileRef.current = null;
    };
  }, [open, initialCoords]);

  useEffect(() => {
    const map = instanceRef.current;
    const L = leafletRef.current;
    if (!open || !map || !L) return;
    if (tileRef.current) map.removeLayer(tileRef.current);
    const url =
      layerMode === "satellite"
        ? "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
        : "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
    tileRef.current = L.tileLayer(url, {
      attribution: layerMode === "satellite" ? "&copy; Esri" : "&copy; OpenStreetMap",
      maxZoom: 19
    }).addTo(map);
  }, [open, layerMode]);

  const handleSearchArea = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = areaQuery.trim();
    if (q.length < 2) {
      setSearchError("Ketik minimal 2 karakter nama wilayah.");
      return;
    }
    setSearching(true);
    setSearchError(null);
    try {
      const list = await apiFetch<GeocodeResult[]>(`/api/map/geocode?q=${encodeURIComponent(q)}`);
      setResults(list);
      if (list.length === 0) setSearchError("Wilayah tidak ditemukan.");
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : "Gagal mencari wilayah");
    } finally {
      setSearching(false);
    }
  };

  const handlePickArea = (item: GeocodeResult) => {
    setResults([]);
    setAreaQuery(item.shortName);
    const coordStr = `${item.lat.toFixed(6)}, ${item.lng.toFixed(6)}`;
    setPicked(coordStr);
    if (markerRef.current) markerRef.current.setLatLng([item.lat, item.lng]);
    if (instanceRef.current) instanceRef.current.flyTo([item.lat, item.lng], 16, { duration: 0.6 });
  };

  const handleGps = () => {
    if (!navigator.geolocation) {
      setSearchError("Browser tidak mendukung GPS.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coordStr = `${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`;
        setPicked(coordStr);
        if (markerRef.current) markerRef.current.setLatLng([pos.coords.latitude, pos.coords.longitude]);
        if (instanceRef.current) {
          instanceRef.current.flyTo([pos.coords.latitude, pos.coords.longitude], 17, { duration: 0.6 });
        }
      },
      () => setSearchError("Gagal membaca GPS perangkat.")
    );
  };

  return (
    <Modal open={open} title="Pilih Titik Koordinat di Peta" onClose={onClose} wide>
      <div className="space-y-3">
        <div className="relative z-20 flex flex-wrap items-center justify-between gap-2">
          <form onSubmit={handleSearchArea} className="relative flex flex-1 items-center gap-1.5 min-w-[220px]">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                value={areaQuery}
                onChange={(e) => setAreaQuery(e.target.value)}
                placeholder="Cari wilayah/jalan untuk memindahkan peta..."
                className="h-9 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <Button type="submit" size="sm" disabled={searching}>
              {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Cari"}
            </Button>
            {results.length > 0 ? (
              <div className="absolute left-0 right-0 top-10 z-30 max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
                {results.map((r, i) => (
                  <button
                    key={`${r.lat}-${r.lng}-${i}`}
                    type="button"
                    onClick={() => handlePickArea(r)}
                    className="flex w-full items-start gap-2 border-b border-slate-100 px-3 py-2 text-left text-xs last:border-b-0 hover:bg-teal-50 dark:border-slate-800 dark:hover:bg-teal-950/30"
                  >
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />
                    <span className="truncate">{r.displayName}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </form>

          <div className="flex items-center gap-1.5">
            <Button type="button" size="sm" variant="secondary" onClick={handleGps}>
              <LocateFixed className="h-3.5 w-3.5" /> GPS Saya
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setLayerMode((m) => (m === "street" ? "satellite" : "street"))}
            >
              {layerMode === "street" ? "Mode Satelit" : "Mode Jalan"}
            </Button>
          </div>
        </div>

        {searchError ? <p className="text-xs text-rose-500">{searchError}</p> : null}

        <div
          ref={mapRef}
          className="relative z-0 h-[380px] w-full rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-950"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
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
