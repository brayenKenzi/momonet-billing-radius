"use client";

import React, { useEffect, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Button, ErrorState, LoadingRows, Surface } from "@/components/ui/primitives";
import { apiFetch, fmtRp } from "@/lib/api";

interface FinanceSummary {
  month: {
    pppoeRevenue: number;
    voucherRevenue: number;
    otherIncome: number;
    pgFee: number;
    operatingExpense: number;
    grossRevenue: number;
    netProfit: number;
  };
  aging: {
    current: number;
    days1_30: number;
    days31_60: number;
    over60: number;
  };
  bhpUso: {
    grossRevenue: number;
    bhpAmount: number;
    usoAmount: number;
    totalObligation: number;
  };
}

export default function KeuanganPage() {
  const [data, setData] = useState<FinanceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setData(await apiFetch<FinanceSummary>("/api/finance/summary"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat laporan keuangan");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const exportCsv = () => {
    if (!data) return;
    const csv = [
      "Komponen,Nilai",
      `Pendapatan PPPoE,"${fmtRp(data.month.pppoeRevenue)}"`,
      `Pendapatan Voucher,"${fmtRp(data.month.voucherRevenue)}"`,
      `Pendapatan Lain,"${fmtRp(data.month.otherIncome)}"`,
      `Biaya Fee PG,"${fmtRp(data.month.pgFee)}"`,
      `Pengeluaran Operasional,"${fmtRp(data.month.operatingExpense)}"`,
      `Profit Bersih,"${fmtRp(data.month.netProfit)}"`,
      `Estimasi BHP 0.5%,"${fmtRp(data.bhpUso.bhpAmount)}"`,
      `Estimasi USO 1.25%,"${fmtRp(data.bhpUso.usoAmount)}"`
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "laporan-keuangan-bhp-uso.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell
      title="Keuangan, Aging Piutang & BHP/USO"
      subtitle="Laporan Laba/Rugi bulan berjalan, analisis umur piutang, dan kalkulasi kewajiban regulasi BHP (0.5%) & USO (1.25%)."
      actions={
        <>
          <Button variant="secondary" onClick={exportCsv} disabled={!data}>
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Button onClick={load}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </>
      }
    >
      {loading ? (
        <Surface><LoadingRows /></Surface>
      ) : error || !data ? (
        <Surface><ErrorState message={error || "Gagal memuat"} onRetry={load} /></Surface>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: "Pendapatan Kotor", val: fmtRp(data.month.grossRevenue), tone: "text-emerald-600" },
              { label: "Fee Payment Gateway", val: fmtRp(data.month.pgFee), tone: "text-amber-600" },
              { label: "Biaya Operasional", val: fmtRp(data.month.operatingExpense), tone: "text-rose-600" },
              { label: "Laba / Profit Bersih", val: fmtRp(data.month.netProfit), tone: "text-teal-600" }
            ].map((c) => (
              <Surface key={c.label} className="p-5">
                <div className="text-xs font-semibold uppercase text-slate-500">{c.label}</div>
                <div className={`tabular-nums mt-2 font-mono text-2xl font-bold ${c.tone}`}>{c.val}</div>
              </Surface>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Surface className="space-y-3 p-6">
              <h2 className="text-base font-semibold">Aging Piutang (Invoice Unpaid)</h2>
              {[
                { label: "Belum Jatuh Tempo", val: data.aging.current },
                { label: "Telat 1 – 30 Hari", val: data.aging.days1_30 },
                { label: "Telat 31 – 60 Hari", val: data.aging.days31_60 },
                { label: "Telat > 60 Hari", val: data.aging.over60 }
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm dark:border-slate-800">
                  <span>{row.label}</span>
                  <span className="tabular-nums font-mono font-semibold">{fmtRp(row.val)}</span>
                </div>
              ))}
            </Surface>

            <Surface className="space-y-3 p-6">
              <h2 className="text-base font-semibold">Estimasi Kewajiban PNBP BHP & USO</h2>
              <div className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm dark:border-slate-800">
                <span>Pendapatan Kena BHP/USO</span>
                <span className="tabular-nums font-mono font-semibold">{fmtRp(data.bhpUso.grossRevenue)}</span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm dark:border-slate-800">
                <span>BHP Telekomunikasi (0.5%)</span>
                <span className="tabular-nums font-mono font-semibold">{fmtRp(data.bhpUso.bhpAmount)}</span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm dark:border-slate-800">
                <span>Kontribusi USO (1.25%)</span>
                <span className="tabular-nums font-mono font-semibold">{fmtRp(data.bhpUso.usoAmount)}</span>
              </div>
              <div className="flex items-center justify-between rounded-xl bg-teal-50 px-4 py-3 text-sm font-bold text-teal-800 dark:bg-teal-500/10 dark:text-teal-300">
                <span>Total Estimasi BHP + USO</span>
                <span className="tabular-nums font-mono">{fmtRp(data.bhpUso.totalObligation)}</span>
              </div>
            </Surface>
          </div>
        </div>
      )}
    </AppShell>
  );
}
