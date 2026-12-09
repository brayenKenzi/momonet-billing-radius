"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState, ErrorState, LoadingRows, Surface } from "@/components/ui/primitives";
import { apiFetch, fmtDate } from "@/lib/api";

interface StopRow {
  id: string;
  registeredAt: string;
  stoppedAt: string;
  reason: string | null;
  subscription: {
    serviceNumber: string;
    username: string;
    customer: { name: string };
    profile: { name: string };
  };
}

export default function StopLanggananPage() {
  const [rows, setRows] = useState<StopRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setRows(await apiFetch<StopRow[]>("/api/subscriptions/stops"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat data stop");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <AppShell
      title="Stop Langganan"
      subtitle="Daftar pelanggan yang berhenti berlangganan permanen beserta riwayat tanggal berhenti."
    >
      <Surface className="overflow-hidden">
        {loading ? (
          <LoadingRows />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : rows.length === 0 ? (
          <EmptyState
            title="Belum Ada Pelanggan Berhenti"
            description="Pelanggan yang dihentikan permanen akan diarsipkan di sini dan dinonaktifkan akses koneksinya."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3 font-semibold">No. Layanan</th>
                  <th className="px-5 py-3 font-semibold">Pelanggan</th>
                  <th className="px-5 py-3 font-semibold">Profile</th>
                  <th className="px-5 py-3 font-semibold">Tgl Daftar</th>
                  <th className="px-5 py-3 font-semibold">Tgl Stop</th>
                  <th className="px-5 py-3 font-semibold">Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="tabular-nums px-5 py-3.5 font-mono text-xs">
                      {r.subscription.serviceNumber}
                    </td>
                    <td className="px-5 py-3.5 font-medium">{r.subscription.customer.name}</td>
                    <td className="px-5 py-3.5">{r.subscription.profile.name}</td>
                    <td className="tabular-nums px-5 py-3.5 text-xs">{fmtDate(r.registeredAt)}</td>
                    <td className="tabular-nums px-5 py-3.5 text-xs">{fmtDate(r.stoppedAt)}</td>
                    <td className="px-5 py-3.5 text-xs text-slate-500">{r.reason || "-"}</td>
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
