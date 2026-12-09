"use client";

import React, { useEffect, useRef, useState } from "react";
import { Compass, Loader2, LocateFixed, MapPin, RotateCcw, Search, X } from "lucide-react";
import "leaflet/dist/leaflet.css";
import { apiFetch } from "@/lib/api";

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  title: string;
  subtitle: string;
  color?: string;
}

export interface GeocodeResult {
  displayName: string;
  shortName: string;
  lat: number;
  lng: number;
  boundingBox: [number, number, number, number] | null;
  type: string;
}

type LayerMode = "street" | "satellite" | "topo";

const TILE_CONFIG: Record<LayerMode, { url: string; attribution: string }> = {
  street: {
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "&copy; OpenStreetMap contributors"
  },
  satellite: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri"
  },
  topo: {
    url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    attribution: "Map data &copy; OpenStreetMap contributors, SRTM"
  }
};

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export default function LeafletMap({
  markers,
  onMarkerClick
}: {
  markers: MapMarker[];
  onMarkerClick?: (marker: MapMarker) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const leafletRef = useRef<typeof import("leaflet") | null>(null);
  const tileLayerRef = useRef<import("leaflet").TileLayer | null>(null);
  const markersLayerRef = useRef<import("leaflet").LayerGroup | null>(null);
  const searchLayerRef = useRef<import("leaflet").LayerGroup | null>(null);
  const hasAutoFittedRef = useRef(false);
  const onMarkerClickRef = useRef(onMarkerClick);

  useEffect(() => {
    onMarkerClickRef.current = onMarkerClick;
  }, [onMarkerClick]);

  const [ready, setReady] = useState(false);
  const [layerMode, setLayerMode] = useState<LayerMode>("street");
  const [areaQuery, setAreaQuery] = useState("");
  const [areaResults, setAreaResults] = useState<GeocodeResult[]>([]);
  const [searchingArea, setSearchingArea] = useState(false);
  const [areaError, setAreaError] = useState<string | null>(null);
  const [selectedArea, setSelectedArea] = useState<GeocodeResult | null>(null);
  const [locating, setLocating] = useState(false);

  // Inisialisasi instance map Leaflet hanya sekali agar mulus & tidak reset zoom saat filter berubah
  useEffect(() => {
    let mounted = true;
    let resizeObserver: ResizeObserver | null = null;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    import("leaflet").then((L) => {
      if (!mounted || !containerRef.current || mapRef.current) return;
      leafletRef.current = L;

      const map = L.map(containerRef.current, {
        center: [-5.147665, 119.432732],
        zoom: 12,
        zoomControl: true
      });
      mapRef.current = map;

      tileLayerRef.current = L.tileLayer(TILE_CONFIG.street.url, {
        attribution: TILE_CONFIG.street.attribution,
        maxZoom: 19
      }).addTo(map);

      markersLayerRef.current = L.layerGroup().addTo(map);
      searchLayerRef.current = L.layerGroup().addTo(map);

      timerId = setTimeout(() => {
        map.invalidateSize();
      }, 150);

      if (typeof ResizeObserver !== "undefined") {
        resizeObserver = new ResizeObserver(() => {
          map.invalidateSize();
        });
        resizeObserver.observe(containerRef.current);
      }

      setReady(true);
    });

    return () => {
      mounted = false;
      if (timerId) clearTimeout(timerId);
      if (resizeObserver) resizeObserver.disconnect();
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      tileLayerRef.current = null;
      markersLayerRef.current = null;
      searchLayerRef.current = null;
      hasAutoFittedRef.current = false;
    };
  }, []);

  // Ganti basemap tanpa recreate instance map
  useEffect(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    if (!ready || !map || !L) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const cfg = TILE_CONFIG[layerMode];
    tileLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: 19
    }).addTo(map);
  }, [ready, layerMode]);

  // Update pin marker setiap kali filter/data berubah tanpa membuang peta
  useEffect(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    const layer = markersLayerRef.current;
    if (!ready || !map || !L || !layer) return;

    layer.clearLayers();
    const latLngs: Array<[number, number]> = [];

    for (const m of markers) {
      latLngs.push([m.lat, m.lng]);
      const gmapsUrl = `https://www.google.com/maps?q=${m.lat},${m.lng}`;
      const marker = L.circleMarker([m.lat, m.lng], {
        radius: 8,
        fillColor: m.color || "#0d9488",
        color: "#ffffff",
        weight: 2,
        opacity: 1,
        fillOpacity: 0.94
      })
        .bindPopup(
          `<div style="font-family:sans-serif;font-size:12px;line-height:1.45;">
            <strong>${escapeHtml(m.title)}</strong><br/>
            <span>${escapeHtml(m.subtitle)}</span><br/>
            ${
              onMarkerClickRef.current
                ? `<span style="color:#0f766e;font-weight:600;display:inline-block;margin-top:4px;">Klik pin untuk detail lengkap &amp; sinkronisasi &rarr;</span><br/>`
                : ""
            }
            <a href="${gmapsUrl}" target="_blank" rel="noopener noreferrer" style="color:#0d9488;font-weight:600;text-decoration:none;display:inline-block;margin-top:4px;">Buka di Google Maps &rarr;</a>
          </div>`
        )
        .on("click", () => {
          onMarkerClickRef.current?.(m);
        })
        .addTo(layer);
      void marker;
    }

    if (latLngs.length > 0 && !selectedArea) {
      if (latLngs.length === 1) {
        map.setView(latLngs[0], 15);
      } else {
        map.fitBounds(latLngs, { padding: [36, 36], maxZoom: 16 });
      }
      hasAutoFittedRef.current = true;
    }
  }, [ready, markers, selectedArea]);

  const handleSearchArea = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = areaQuery.trim();
    if (q.length < 2) {
      setAreaError("Masukkan minimal 2 karakter nama kota, kecamatan, atau desa.");
      return;
    }
    setSearchingArea(true);
    setAreaError(null);
    try {
      const res = await apiFetch<GeocodeResult[]>(`/api/map/geocode?q=${encodeURIComponent(q)}`);
      setAreaResults(res);
      if (res.length === 0) {
        setAreaError("Wilayah tidak ditemukan. Coba kata kunci kecamatan/kabupaten/kota.");
      }
    } catch (err) {
      setAreaError(err instanceof Error ? err.message : "Gagal mencari wilayah");
    } finally {
      setSearchingArea(false);
    }
  };

  const handleSelectArea = (item: GeocodeResult) => {
    const map = mapRef.current;
    const L = leafletRef.current;
    const searchLayer = searchLayerRef.current;
    if (!map || !L || !searchLayer) return;

    setSelectedArea(item);
    setAreaResults([]);
    setAreaQuery(item.shortName);
    searchLayer.clearLayers();

    const popupHtml = `<div style="font-family:sans-serif;font-size:12px;">
      <strong>${escapeHtml(item.shortName)}</strong><br/>
      <span>${escapeHtml(item.displayName)}</span><br/>
      <code style="font-size:11px;color:#0f766e;">${item.lat.toFixed(6)}, ${item.lng.toFixed(6)}</code>
    </div>`;

    const pin = L.circleMarker([item.lat, item.lng], {
      radius: 10,
      fillColor: "#2563eb",
      color: "#ffffff",
      weight: 3,
      opacity: 1,
      fillOpacity: 0.9
    })
      .bindPopup(popupHtml)
      .addTo(searchLayer);

    if (item.boundingBox) {
      const [south, north, west, east] = item.boundingBox;
      map.flyToBounds(
        [
          [south, west],
          [north, east]
        ],
        { padding: [32, 32], maxZoom: 15, duration: 0.7 }
      );
    } else {
      map.flyTo([item.lat, item.lng], 14, { duration: 0.7 });
    }
    pin.openPopup();
  };

  const handleClearArea = () => {
    setSelectedArea(null);
    setAreaQuery("");
    setAreaResults([]);
    setAreaError(null);
    searchLayerRef.current?.clearLayers();
  };

  const handleFitMarkers = () => {
    const map = mapRef.current;
    if (!map) return;
    if (markers.length === 1) {
      map.flyTo([markers[0].lat, markers[0].lng], 15, { duration: 0.6 });
    } else if (markers.length > 1) {
      map.flyToBounds(
        markers.map((m) => [m.lat, m.lng] as [number, number]),
        { padding: [36, 36], maxZoom: 16, duration: 0.6 }
      );
    } else {
      map.flyTo([-5.147665, 119.432732], 12, { duration: 0.6 });
    }
  };

  const handleLocateMe = () => {
    const map = mapRef.current;
    const L = leafletRef.current;
    const searchLayer = searchLayerRef.current;
    if (!map || !L || !searchLayer || !navigator.geolocation) {
      setAreaError("Browser Anda tidak mendukung akses lokasi GPS.");
      return;
    }
    setLocating(true);
    setAreaError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const { latitude, longitude } = pos.coords;
        searchLayer.clearLayers();
        L.circleMarker([latitude, longitude], {
          radius: 9,
          fillColor: "#7c3aed",
          color: "#ffffff",
          weight: 2.5,
          fillOpacity: 0.95
        })
          .bindPopup(`<strong>Lokasi Perangkat Anda</strong><br/>${latitude.toFixed(6)}, ${longitude.toFixed(6)}`)
          .addTo(searchLayer)
          .openPopup();
        map.flyTo([latitude, longitude], 16, { duration: 0.7 });
      },
      () => {
        setLocating(false);
        setAreaError("Izin lokasi GPS ditolak atau tidak tersedia.");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  return (
    <div className="space-y-3">
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-2.5">
        {/* Pencarian Wilayah Geografis */}
        <form onSubmit={handleSearchArea} className="relative flex w-full max-w-md items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={areaQuery}
              onChange={(e) => setAreaQuery(e.target.value)}
              placeholder="Cari wilayah / kecamatan / kota (mis. Kotamobagu)..."
              className="h-9 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            {(areaQuery || selectedArea) ? (
              <button
                type="button"
                onClick={handleClearArea}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                title="Bersihkan pencarian wilayah"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>
          <button
            type="submit"
            disabled={searchingArea}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-teal-600 px-3 text-xs font-semibold text-white transition hover:bg-teal-700 disabled:opacity-60"
          >
            {searchingArea ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Compass className="h-3.5 w-3.5" />}
            Cari Wilayah
          </button>

          {areaResults.length > 0 ? (
            <div className="absolute left-0 right-0 top-10 z-30 max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
              {areaResults.map((item, idx) => (
                <button
                  key={`${item.lat}-${item.lng}-${idx}`}
                  type="button"
                  onClick={() => handleSelectArea(item)}
                  className="flex w-full items-start gap-2 border-b border-slate-100 px-3 py-2 text-left text-xs last:border-b-0 hover:bg-teal-50 dark:border-slate-800 dark:hover:bg-teal-950/30"
                >
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{item.shortName}</div>
                    <div className="truncate text-[11px] text-slate-500">{item.displayName}</div>
                  </div>
                </button>
              ))}
            </div>
          ) : null}
        </form>

        {/* Kontrol GPS, Reset Pin & Layer */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleLocateMe}
            disabled={locating}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            title="Arahkan ke lokasi GPS Anda"
          >
            <LocateFixed className="h-3.5 w-3.5 text-teal-600" />
            {locating ? "Mencari..." : "GPS Saya"}
          </button>
          <button
            type="button"
            onClick={handleFitMarkers}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            title="Fokus ke semua titik pin"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Fit Semua Pin
          </button>
          <div className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
            {(
              [
                { id: "street", label: "Jalan" },
                { id: "satellite", label: "Satelit" },
                { id: "topo", label: "Topografi" }
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setLayerMode(mode.id)}
                className={`h-7 rounded-md px-2.5 text-xs font-medium transition-colors ${
                  layerMode === mode.id
                    ? "bg-teal-600 text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {areaError ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
          {areaError}
        </div>
      ) : null}

      <div
        ref={containerRef}
        className="relative z-0 h-[520px] w-full rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-950"
      />
    </div>
  );
}
