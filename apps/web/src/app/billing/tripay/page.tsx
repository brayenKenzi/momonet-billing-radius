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

interface PgRow {
  id: string;
  externalRef: string;
  channel: string;
  channelName: string | null;
  payCode: string | null;
  amount: number;
  feeMerchant: number;
  feeCustomer: number;
  netAmount: number;
  status: string;
  createdAt: string;
  invoice: {
    invoiceNumber: string;
    subscription: { customer: { name: string } };
  };
}

export default function TripayTransactionsPage() {
  const [rows, setRows] = useState<PgRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await apiFetch<PgRow[]>("/api/pg-transactions"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat transaksi Tripay");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <AppShell
      title="Transaksi Payment Gateway (Tripay)"
      subtitle="Monitoring transaksi VA, QRIS, dan E-Wallet Tripay beserta status webhook otomatis."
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
            title="Belum Ada Transaksi Tripay"
            description="Transaksi yang dibuat dari tombol Tripay pada Invoice Unpaid akan tampil beserta kode bayar dan status callback."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3 font-semibold">Reference</th>
                  <th className="px-5 py-3 font-semibold">Invoice</th>
                  <th className="px-5 py-3 font-semibold">Pelanggan</th>
                  <th className="px-5 py-3 font-semibold">Channel</th>
                  <th className="px-5 py-3 font-semibold">Pay Code</th>
                  <th className="px-5 py-3 font-semibold">Nominal</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold">Dibuat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="tabular-nums px-5 py-3.5 font-mono text-xs">{r.externalRef}</td>
                    <td className="tabular-nums px-5 py-3.5 font-mono text-xs">{r.invoice.invoiceNumber}</td>
                    <td className="px-5 py-3.5">{r.invoice.subscription.customer.name}</td>
                    <td className="px-5 py-3.5 text-xs">{r.channelName || r.channel}</td>
                    <td className="tabular-nums px-5 py-3.5 font-mono text-xs">{r.payCode || "-"}</td>
                    <td className="tabular-nums px-5 py-3.5 font-mono font-semibold">{fmtRp(r.amount)}</td>
                    <td className="px-5 py-3.5">
                      <StatusBadge tone={r.status === "PAID" ? "emerald" : "amber"}>
                        {r.status}
                      </StatusBadge>
                    </td>
                    <td className="tabular-nums px-5 py-3.5 text-xs">{fmtDateTime(r.createdAt)}</td>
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
