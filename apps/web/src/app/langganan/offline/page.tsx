"use client";

import React, { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import {
  Button,
  EmptyState,
  ErrorState,
  LoadingRows,
  StatusBadge,
  Surface
} from "@/components/ui/primitives";
import { apiFetch, fmtDateTime } from "@/lib/api";

interface OfflineRow {
  radacctid: number;
  username: string;
  nas_ip: string;
  framed_ip: string | null;
  mac_address: string | null;
  acctstoptime: string;
  acctterminatecause: string | null;
}

export default function LanggananOfflinePage() {
  const [rows, setRows] = useState<OfflineRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await apiFetch<OfflineRow[]>("/api/subscriptions/offline"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat histori offline");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <AppShell
      title="Langganan Offline"
      subtitle="Histori sesi terputus beserta alasan terminasi (Acct-Terminate-Cause) dari MikroTik NAS."
      actions={
        <Button variant="secondary" onClick={load}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      }
    >
      <Surface className="overflow-hidden">
        {loading ? (
          <LoadingRows />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : rows.length === 0 ? (
          <EmptyState
            title="Belum Ada Histori Offline"
            description="Riwayat sesi yang terputus akan tercatat di sini setelah accounting stop diterima."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3 font-semibold">Username</th>
                  <th className="px-5 py-3 font-semibold">NAS IP</th>
                  <th className="px-5 py-3 font-semibold">IP Terakhir</th>
                  <th className="px-5 py-3 font-semibold">MAC Address</th>
                  <th className="px-5 py-3 font-semibold">Last Offline</th>
                  <th className="px-5 py-3 font-semibold">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {rows.map((r) => (
                  <tr key={r.radacctid}>
                    <td className="px-5 py-3.5 font-mono text-xs font-semibold">{r.username}</td>
                    <td className="tabular-nums px-5 py-3.5 font-mono text-xs">{r.nas_ip}</td>
                    <td className="tabular-nums px-5 py-3.5 font-mono text-xs">{r.framed_ip || "-"}</td>
                    <td className="tabular-nums px-5 py-3.5 font-mono text-xs">{r.mac_address || "-"}</td>
                    <td className="tabular-nums px-5 py-3.5 text-xs">{fmtDateTime(r.acctstoptime)}</td>
                    <td className="px-5 py-3.5">
                      <StatusBadge tone="amber">{r.acctterminatecause || "Unknown"}</StatusBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Surface>
    </AppShell>
  );
}
