"use client";

import React, { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  title: string;
  subtitle: string;
  color?: string;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export default function LeafletMap({ markers }: { markers: MapMarker[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [layerMode, setLayerMode] = useState<"street" | "satellite">("street");

  useEffect(() => {
    let mapInstance: import("leaflet").Map | null = null;
    let mounted = true;

    import("leaflet").then((L) => {
      if (!mounted || !containerRef.current) return;
      const center: [number, number] =
        markers.length > 0 ? [markers[0].lat, markers[0].lng] : [-5.147665, 119.432732];

      mapInstance = L.map(containerRef.current).setView(center, markers.length > 0 ? 14 : 12);

      const tileUrl =
        layerMode === "satellite"
          ? "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
          : "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
      const attribution =
        layerMode === "satellite"
          ? "Tiles &copy; Esri"
          : "&copy; OpenStreetMap contributors";

      L.tileLayer(tileUrl, { attribution, maxZoom: 19 }).addTo(mapInstance);

      const latLngs: Array<[number, number]> = [];
      for (const m of markers) {
        latLngs.push([m.lat, m.lng]);
        L.circleMarker([m.lat, m.lng], {
          radius: 8,
          fillColor: m.color || "#0d9488",
          color: "#ffffff",
          weight: 2,
          opacity: 1,
          fillOpacity: 0.92
        })
          .bindPopup(
            `<div style="font-family:sans-serif;font-size:12px;"><strong>${escapeHtml(
              m.title
            )}</strong><br/><span>${escapeHtml(m.subtitle)}</span></div>`
          )
          .addTo(mapInstance);
      }

      if (latLngs.length > 1) {
        mapInstance.fitBounds(latLngs, { padding: [32, 32], maxZoom: 16 });
      }
    });

    return () => {
      mounted = false;
      if (mapInstance) mapInstance.remove();
    };
  }, [markers, layerMode]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setLayerMode("street")}
          className={`h-8 rounded-lg px-3 text-xs font-medium transition-colors ${
            layerMode === "street"
              ? "bg-teal-600 text-white"
              : "border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          }`}
        >
          Peta Jalan (OSM)
        </button>
        <button
          type="button"
          onClick={() => setLayerMode("satellite")}
          className={`h-8 rounded-lg px-3 text-xs font-medium transition-colors ${
            layerMode === "satellite"
              ? "bg-teal-600 text-white"
              : "border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          }`}
        >
          Satelit
        </button>
      </div>
      <div
        ref={containerRef}
        className="h-[520px] w-full rounded-xl border border-slate-200 dark:border-slate-800"
      />
    </div>
  );
}
