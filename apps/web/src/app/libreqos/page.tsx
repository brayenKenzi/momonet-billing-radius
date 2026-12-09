"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, Download, RefreshCw, Save } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import {
  BannerNotice,
  Button,
  ErrorState,
  Input,
  LoadingRows,
  Select,
  Surface
} from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface LibreCfg {
  enabled: boolean;
  mode: string;
  apiUrl: string | null;
  defaultParentNode: string;
  disableMikrotikQueue: boolean;
  lastSyncCount: number;
  lastSyncStatus: string | null;
}

export default function LibreQosPage() {
  const [cfg, setCfg] = useState<LibreCfg | null>(null);
  const [csvData, setCsvData] = useState<{ csv: string; count: number; doubleShapingRisk: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [c, out] = await Promise.all([
        apiFetch<LibreCfg>("/api/libreqos/config"),
        apiFetch<{ csv: string; count: number; doubleShapingRisk: boolean }>("/api/libreqos/csv")
      ]);
      setCfg(c);
      setCsvData(out);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat LibreQoS");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cfg) return;
    await apiFetch("/api/libreqos/config", { method: "PUT", body: JSON.stringify(cfg) });
    setNotice("Konfigurasi LibreQoS berhasil disimpan.");
    load();
  };

  const handleSync = async () => {
    const out = await apiFetch<{ csv: string; count: number; doubleShapingRisk: boolean }>("/api/libreqos/sync", { method: "POST" });
    setCsvData(out);
    setNotice(`ShapedDevices.csv di-generate untuk ${out.count} pelanggan aktif.`);
  };

  const downloadCsv = () => {
    if (!csvData) return;
    const blob = new Blob([csvData.csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ShapedDevices.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell
      title="LibreQoS Traffic Shaping"
      subtitle="Generate & sinkronkan ShapedDevices.csv dari pelanggan PPPoE aktif dengan aturan satu sumber shaping."
      actions={
        <>
          <Button variant="secondary" onClick={downloadCsv} disabled={!csvData}>
            <Download className="h-4 w-4" /> Unduh ShapedDevices.csv
          </Button>
          <Button onClick={handleSync}>
            <RefreshCw className="h-4 w-4" /> Generate & Sync
          </Button>
        </>
      }
    >
      {loading ? (
        <Surface><LoadingRows /></Surface>
      ) : error || !cfg ? (
        <Surface><ErrorState message={error || "Error"} onRetry={load} /></Surface>
      ) : (
        <div className="space-y-6">
          {notice ? <BannerNotice type="success" message={notice} /> : null}

          {csvData?.doubleShapingRisk ? (
            <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <strong>Peringatan Anti Double-Shaping:</strong> LibreQoS aktif namun opsi melepas Queue/Rate-Limit MikroTik belum dicentang. Pastikan tidak ada queue MikroTik dan LibreQoS yang saling membatasi, serta periksa FastTrack dan bridge hardware offload di router Anda.
              </div>
            </div>
          ) : null}

          <Surface className="p-6">
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Select label="Mode Integrasi" value={cfg.mode} onChange={(e) => setCfg({ ...cfg, mode: e.target.value })}>
                  <option value="CSV_EXPORT">Export ShapedDevices.csv</option>
                  <option value="API_PUSH">API Push</option>
                </Select>
                <Input label="Default Parent Node" value={cfg.defaultParentNode} onChange={(e) => setCfg({ ...cfg, defaultParentNode: e.target.value })} />
                <Input label="URL API LibreQoS (Opsional)" value={cfg.apiUrl || ""} onChange={(e) => setCfg({ ...cfg, apiUrl: e.target.value })} />
              </div>
              <div className="flex flex-wrap gap-6 text-sm">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={cfg.enabled} onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })} />
                  Aktifkan LibreQoS sebagai Shaper Utama
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={cfg.disableMikrotikQueue} onChange={(e) => setCfg({ ...cfg, disableMikrotikQueue: e.target.checked })} />
                  Konfirmasi 1 Sumber Shaping (MikroTik Queue dilepas/tidak bentrok)
                </label>
              </div>
              <Button type="submit"><Save className="h-4 w-4" /> Simpan Konfigurasi</Button>
            </form>
          </Surface>

          <Surface className="space-y-3 p-6">
            <h2 className="text-sm font-semibold">Preview ShapedDevices.csv ({csvData?.count ?? 0} subscriber)</h2>
            <pre className="max-h-72 overflow-auto rounded-xl bg-slate-950 p-4 font-mono text-xs text-emerald-300">
              {csvData?.csv}
            </pre>
          </Surface>
        </div>
      )}
    </AppShell>
  );
}
