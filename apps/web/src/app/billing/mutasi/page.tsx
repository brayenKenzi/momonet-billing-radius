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
import { apiFetch, fmtDateTime, fmtRp } from "@/lib/api";

interface MutationRow {
  id: string;
  category: string;
  description: string;
  credit: number;
  debit: number;
  balance: number;
  createdAt: string;
  mitra: { name: string };
}

export default function MutasiSaldoPage() {
  const [rows, setRows] = useState<MutationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setRows(await apiFetch<MutationRow[]>("/api/mutations"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat mutasi");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <AppShell
      title="Mutasi Saldo Mitra"
      subtitle="Buku besar kredit (top-up) dan debet (generate voucher / bayar tagihan) seluruh agen."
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
            title="Belum Ada Mutasi Saldo"
            description="Setiap TopUp atau pemotongan saldo generate voucher tercatat otomatis di sini."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3 font-semibold">Waktu</th>
                  <th className="px-5 py-3 font-semibold">Mitra</th>
                  <th className="px-5 py-3 font-semibold">Kategori</th>
                  <th className="px-5 py-3 font-semibold">Keterangan</th>
                  <th className="px-5 py-3 font-semibold">Kredit</th>
                  <th className="px-5 py-3 font-semibold">Debet</th>
                  <th className="px-5 py-3 text-right font-semibold">Saldo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {rows.map((m) => (
                  <tr key={m.id}>
                    <td className="tabular-nums px-5 py-3 text-xs">{fmtDateTime(m.createdAt)}</td>
                    <td className="px-5 py-3 font-medium">{m.mitra.name}</td>
                    <td className="px-5 py-3">
                      <StatusBadge tone="sky">{m.category}</StatusBadge>
                    </td>
                    <td className="px-5 py-3 text-xs">{m.description}</td>
                    <td className="tabular-nums px-5 py-3 font-mono text-xs text-emerald-600">
                      {m.credit > 0 ? `+${fmtRp(m.credit)}` : "-"}
                    </td>
                    <td className="tabular-nums px-5 py-3 font-mono text-xs text-rose-600">
                      {m.debit > 0 ? `-${fmtRp(m.debit)}` : "-"}
                    </td>
                    <td className="tabular-nums px-5 py-3 text-right font-mono font-bold">
                      {fmtRp(m.balance)}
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
