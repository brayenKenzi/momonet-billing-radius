"use client";

import React, { useEffect, useState } from "react";
import { Printer, RefreshCw } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import {
  Button,
  EmptyState,
  ErrorState,
  LoadingRows,
  StatusBadge,
  Surface
} from "@/components/ui/primitives";
import { escapeHtml, apiFetch, fmtDateTime, fmtRp } from "@/lib/api";
import { usePublicBranding } from "@/components/BrandMark";

interface PaidRow {
  id: string;
  invoiceNumber: string;
  paidAt: string | null;
  paidByAdmin: string | null;
  paymentMethod: string | null;
  paymentChannel: string | null;
  totalAmount: number;
  subscription: {
    serviceNumber: string;
    customer: { name: string };
    profile: { name: string };
  };
}

export default function InvoicePaidPage() {
  const branding = usePublicBranding();
  const [rows, setRows] = useState<PaidRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await apiFetch<PaidRow[]>("/api/invoices?status=PAID"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handlePrintReceipt = (r: PaidRow) => {
    const w = window.open("", "_blank", "width=550,height=580");
    if (!w) return;
    w.document.write(`<html><body style="font-family:sans-serif;padding:24px;border:2px solid #0d9488;">
      <h2 style="margin:0;color:#0d9488;">KUITANSI PEMBAYARAN LUNAS</h2>
      <p style="margin:4px 0 16px;color:#64748b;">${escapeHtml(branding.companyName)}</p><hr/>
      <p><b>No. Invoice:</b> ${escapeHtml(r.invoiceNumber)}</p>
      <p><b>Pelanggan:</b> ${escapeHtml(r.subscription.customer.name)} (${escapeHtml(r.subscription.serviceNumber)})</p>
      <p><b>Paket Layanan:</b> ${escapeHtml(r.subscription.profile.name)}</p>
      <p><b>Tgl Lunas:</b> ${escapeHtml(fmtDateTime(r.paidAt))}</p>
      <p><b>Metode:</b> ${escapeHtml(r.paymentChannel || r.paymentMethod || "LUNAS")}</p>
      <h2 style="color:#059669;">TOTAL DIBAYAR: ${escapeHtml(fmtRp(r.totalAmount))}</h2>
      <p style="margin-top:32px;font-size:12px;">Penerima: ${escapeHtml(r.paidByAdmin || "Admin")}</p>
      <script>window.print();</script></body></html>`);
    w.document.close();
  };

  return (
    <AppShell
      title="Invoice Paid"
      subtitle="Riwayat pelunasan invoice PPPoE/DHCP beserta metode, admin pencatat, dan cetak kuitansi."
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
            title="Belum Ada Invoice Lunas"
            description="Invoice yang telah dibayar tunai, transfer, atau via Tripay akan tampil di sini."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3 font-semibold">Invoice</th>
                  <th className="px-5 py-3 font-semibold">Pelanggan</th>
                  <th className="px-5 py-3 font-semibold">Paket</th>
                  <th className="px-5 py-3 font-semibold">Tgl Bayar</th>
                  <th className="px-5 py-3 font-semibold">Cara / Channel</th>
                  <th className="px-5 py-3 font-semibold">Admin</th>
                  <th className="px-5 py-3 text-right font-semibold">Total</th>
                  <th className="px-5 py-3 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="tabular-nums px-5 py-3.5 font-mono text-xs font-semibold">{r.invoiceNumber}</td>
                    <td className="px-5 py-3.5 font-medium">{r.subscription.customer.name}</td>
                    <td className="px-5 py-3.5 text-xs">{r.subscription.profile.name}</td>
                    <td className="tabular-nums px-5 py-3.5 text-xs">{fmtDateTime(r.paidAt)}</td>
                    <td className="px-5 py-3.5">
                      <StatusBadge tone="emerald">{r.paymentChannel || r.paymentMethod || "LUNAS"}</StatusBadge>
                    </td>
                    <td className="px-5 py-3.5 text-xs">{r.paidByAdmin || "-"}</td>
                    <td className="tabular-nums px-5 py-3.5 text-right font-mono font-bold">{fmtRp(r.totalAmount)}</td>
                    <td className="px-5 py-3.5 text-right">
                      <Button size="sm" variant="secondary" onClick={() => handlePrintReceipt(r)} title="Cetak Kuitansi">
                        <Printer className="h-3.5 w-3.5" /> Kuitansi
                      </Button>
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
