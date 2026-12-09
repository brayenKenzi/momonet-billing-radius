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

interface VoucherOfflineRow {
  radacctid: number;
  username: string;
  nas_ip: string;
  framed_ip: string | null;
  acctstoptime: string;
  acctterminatecause: string | null;
}

export default function VoucherOfflinePage() {
  const [rows, setRows] = useState<VoucherOfflineRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setRows(await apiFetch<VoucherOfflineRow[]>("/api/vouchers/offline"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat voucher offline");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <AppShell
      title="Voucher Offline"
      subtitle="Histori sesi voucher yang telah selesai atau terputus."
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
            title="Belum Ada Histori Voucher Offline"
            description="Sesi voucher yang selesai akan tampil beserta penyebab terminasinya."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3 font-semibold">Kode Voucher</th>
                  <th className="px-5 py-3 font-semibold">NAS IP</th>
                  <th className="px-5 py-3 font-semibold">IP Terakhir</th>
                  <th className="px-5 py-3 font-semibold">Last Offline</th>
                  <th className="px-5 py-3 font-semibold">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {rows.map((r) => (
                  <tr key={r.radacctid}>
                    <td className="px-5 py-3 font-mono text-xs font-semibold">{r.username}</td>
                    <td className="tabular-nums px-5 py-3 font-mono text-xs">{r.nas_ip}</td>
                    <td className="tabular-nums px-5 py-3 font-mono text-xs">{r.framed_ip || "-"}</td>
                    <td className="tabular-nums px-5 py-3 text-xs">{fmtDateTime(r.acctstoptime)}</td>
                    <td className="px-5 py-3">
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
