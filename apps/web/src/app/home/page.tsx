"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CalendarCheck,
  CalendarMinus,
  CalendarX2,
  CheckCircle2,
  Coins,
  Database,
  FileText,
  Layers,
  RefreshCw,
  Router,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
  Wifi
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import {
  Button,
  ErrorState,
  LoadingRows,
  Select,
  StatusBadge,
  Surface
} from "@/components/ui/primitives";
import { apiFetch, fmtDateTime, fmtRp } from "@/lib/api";

interface DailyChartPoint {
  day: number;
  label: string;
  income: number;
  expense: number;
}

interface DashboardPayload {
  today: {
    voucherIncome: number;
    invoiceIncome: number;
    expense: number;
    voucherOnline: number;
    pppoeOnline: number;
    isolatedCustomers: number;
  };
  month: {
    year: number;
    month: number;
    totalIncome: number;
    totalExpense: number;
    totalProfit: number;
  };
  dailyChart: DailyChartPoint[];
  summary: {
    activeSubscriptions: number;
    totalSubscriptions: number;
    totalVouchers: number;
    totalOnlineSessions: number;
    nasCount: number;
  };
  recentLogs: Array<{
    id: string;
    actorName: string;
    ipAddress: string | null;
    action: string;
    detail: string;
    createdAt: string;
  }>;
}

interface HealthPayload {
  status: string;
  services: { billingDb: boolean; radiusDb: boolean; redis: boolean };
}

const MONTHS_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember"
];

function logTone(action: string): { badge: "emerald" | "sky" | "amber" | "rose"; dot: string } {
  const upper = action.toUpperCase();
  if (upper.includes("ISOLIR") || upper.includes("DELETE") || upper.includes("FAIL")) {
    return { badge: "rose", dot: "bg-rose-500 text-white" };
  }
  if (upper.includes("KICK") || upper.includes("STOP") || upper.includes("LOGOUT")) {
    return { badge: "amber", dot: "bg-amber-500 text-white" };
  }
  if (upper.includes("LOGIN") || upper.includes("PAY") || upper.includes("UNISOLATE")) {
    return { badge: "emerald", dot: "bg-emerald-500 text-white" };
  }
  return { badge: "sky", dot: "bg-sky-500 text-white" };
}

export default function DashboardPage() {
  const now = new Date();
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1);
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hoveredDay, setHoveredDay] = useState<DailyChartPoint | null>(null);

  const load = async (year = selectedYear, month = selectedMonth) => {
    setLoading(true);
    setError(null);
    try {
      const [d, h] = await Promise.all([
        apiFetch<DashboardPayload>(`/api/dashboard?year=${year}&month=${month}`),
        apiFetch<HealthPayload>("/api/health")
      ]);
      setData(d);
      setHealth(h);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat dashboard");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(selectedYear, selectedMonth);
  }, [selectedYear, selectedMonth]);

  const kpiCards = data
    ? [
        {
          label: "Pemasukan Voucher",
          value: fmtRp(data.today.voucherIncome),
          sub: "Keuangan Hotspot Hari Ini",
          href: "/voucher/terjual",
          icon: Coins,
          live: false,
          alert: false,
          cardStyle:
            "border-sky-200/80 bg-gradient-to-br from-white via-sky-50/60 to-blue-50/90 hover:border-sky-400 hover:shadow-lg hover:shadow-sky-500/10 dark:border-sky-500/25 dark:from-slate-900 dark:via-slate-900 dark:to-sky-950/50 dark:hover:border-sky-400/60",
          accentBar: "from-sky-500 to-blue-600",
          valueColor: "text-sky-700 dark:text-sky-300",
          iconBg: "bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-md shadow-sky-500/30"
        },
        {
          label: "Pemasukan Invoice",
          value: fmtRp(data.today.invoiceIncome),
          sub: "Pembayaran Tagihan Hari Ini",
          href: "/billing/paid",
          icon: CalendarCheck,
          live: false,
          alert: false,
          cardStyle:
            "border-emerald-200/80 bg-gradient-to-br from-white via-emerald-50/60 to-teal-50/90 hover:border-emerald-400 hover:shadow-lg hover:shadow-emerald-500/10 dark:border-emerald-500/25 dark:from-slate-900 dark:via-slate-900 dark:to-emerald-950/50 dark:hover:border-emerald-400/60",
          accentBar: "from-emerald-500 to-teal-600",
          valueColor: "text-emerald-700 dark:text-emerald-300",
          iconBg: "bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md shadow-emerald-500/30"
        },
        {
          label: "Pengeluaran",
          value: fmtRp(data.today.expense),
          sub: "Kas Operasional Hari Ini",
          href: "/transaksi",
          icon: CalendarMinus,
          live: false,
          alert: false,
          cardStyle:
            "border-amber-200/80 bg-gradient-to-br from-white via-amber-50/60 to-orange-50/90 hover:border-amber-400 hover:shadow-lg hover:shadow-amber-500/10 dark:border-amber-500/25 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/50 dark:hover:border-amber-400/60",
          accentBar: "from-amber-500 to-orange-500",
          valueColor: "text-amber-700 dark:text-amber-300",
          iconBg: "bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-md shadow-amber-500/30"
        },
        {
          label: "Voucher Online",
          value: String(data.today.voucherOnline),
          sub: "Device Hotspot Aktif",
          href: "/voucher/online",
          icon: Wifi,
          live: true,
          alert: false,
          cardStyle:
            "border-cyan-200/80 bg-gradient-to-br from-white via-cyan-50/60 to-teal-50/90 hover:border-cyan-400 hover:shadow-lg hover:shadow-cyan-500/10 dark:border-cyan-500/25 dark:from-slate-900 dark:via-slate-900 dark:to-cyan-950/50 dark:hover:border-cyan-400/60",
          accentBar: "from-cyan-500 to-teal-500",
          valueColor: "text-cyan-700 dark:text-cyan-300",
          iconBg: "bg-gradient-to-br from-cyan-500 to-teal-600 text-white shadow-md shadow-cyan-500/30"
        },
        {
          label: "Pelanggan Online",
          value: String(data.today.pppoeOnline),
          sub: `${data.summary.activeSubscriptions} pelanggan aktif`,
          href: "/langganan/online",
          icon: Users,
          live: true,
          alert: false,
          cardStyle:
            "border-violet-200/80 bg-gradient-to-br from-white via-violet-50/60 to-indigo-50/90 hover:border-violet-400 hover:shadow-lg hover:shadow-violet-500/10 dark:border-violet-500/25 dark:from-slate-900 dark:via-slate-900 dark:to-violet-950/50 dark:hover:border-violet-400/60",
          accentBar: "from-violet-500 to-indigo-600",
          valueColor: "text-violet-700 dark:text-violet-300",
          iconBg: "bg-gradient-to-br from-violet-500 to-indigo-600 text-white shadow-md shadow-violet-500/30"
        },
        {
          label: "Pelanggan Terisolir",
          value: String(data.today.isolatedCustomers),
          sub: "Layanan Sementara Terisolir",
          href: "/langganan",
          icon: CalendarX2,
          live: false,
          alert: data.today.isolatedCustomers > 0,
          cardStyle:
            "border-rose-200/80 bg-gradient-to-br from-white via-rose-50/60 to-red-50/90 hover:border-rose-400 hover:shadow-lg hover:shadow-rose-500/10 dark:border-rose-500/25 dark:from-slate-900 dark:via-slate-900 dark:to-rose-950/50 dark:hover:border-rose-400/60",
          accentBar: "from-rose-500 to-red-600",
          valueColor: "text-rose-700 dark:text-rose-300",
          iconBg: "bg-gradient-to-br from-rose-500 to-red-600 text-white shadow-md shadow-rose-500/30"
        }
      ]
    : [];

  // Build SVG path for Grafik Pemasukan & Pengeluaran
  const chartPoints = data?.dailyChart ?? [];
  const maxChartValue = Math.max(
    100_000,
    ...chartPoints.map((p) => Math.max(p.income, p.expense))
  );
  const svgW = 860;
  const svgH = 220;
  const padL = 14;
  const padR = 14;
  const padT = 18;
  const padB = 26;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const getCoord = (idx: number, val: number) => {
    const x =
      chartPoints.length <= 1
        ? padL + plotW / 2
        : padL + (idx / (chartPoints.length - 1)) * plotW;
    const y = padT + plotH - (val / maxChartValue) * plotH;
    return { x, y };
  };

  const buildLinePath = (key: "income" | "expense") => {
    if (chartPoints.length === 0) return "";
    return chartPoints
      .map((pt, i) => {
        const { x, y } = getCoord(i, pt[key]);
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  };

  const buildAreaPath = (key: "income" | "expense") => {
    if (chartPoints.length === 0) return "";
    const line = buildLinePath(key);
    const first = getCoord(0, chartPoints[0][key]);
    const last = getCoord(chartPoints.length - 1, chartPoints[chartPoints.length - 1][key]);
    const baseY = (padT + plotH).toFixed(1);
    return `${line} L${last.x.toFixed(1)},${baseY} L${first.x.toFixed(1)},${baseY} Z`;
  };

  const capacityBars = data
    ? [
        {
          label: "Sesi Online",
          value: data.summary.totalOnlineSessions,
          max: Math.max(50, data.summary.activeSubscriptions || 50),
          bar: "from-emerald-400 to-teal-500",
          text: "text-emerald-600 dark:text-emerald-400"
        },
        {
          label: "Pelanggan Aktif",
          value: data.summary.activeSubscriptions,
          max: Math.max(10, data.summary.totalSubscriptions),
          bar: "from-sky-400 to-indigo-500",
          text: "text-sky-600 dark:text-sky-400"
        },
        {
          label: "Stok & Voucher",
          value: data.summary.totalVouchers,
          max: Math.max(100, data.summary.totalVouchers),
          bar: "from-violet-400 to-purple-500",
          text: "text-violet-600 dark:text-violet-400"
        },
        {
          label: "Router Aktif",
          value: data.summary.nasCount,
          max: Math.max(5, data.summary.nasCount),
          bar: "from-cyan-400 to-blue-500",
          text: "text-cyan-600 dark:text-cyan-400"
        }
      ]
    : [];

  return (
    <AppShell
      title="Dashboard"
      subtitle="Pantau ringkasan pelanggan, transaksi keuangan, dan layanan internet hari ini."
      actions={
        <>
          <Link href="/langganan">
            <Button variant="secondary">Kelola Data Pelanggan</Button>
          </Link>
          <Button onClick={() => load(selectedYear, selectedMonth)} variant="primary">
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </>
      }
    >
      {loading ? (
        <Surface>
          <LoadingRows rows={6} />
        </Surface>
      ) : error ? (
        <Surface>
          <ErrorState message={error} onRetry={() => load(selectedYear, selectedMonth)} />
        </Surface>
      ) : data ? (
        <div className="space-y-6">
          {/* Header Seksi Ringkasan Hari Ini */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-600 text-white shadow-sm">
                <Layers className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                  Ringkasan Hari Ini
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Klik salah satu kartu metrik untuk menuju modul terkait
                </p>
              </div>
            </div>
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-live-ring absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
              </span>
              LIVE
            </div>
          </div>

          {/* 6 Kartu KPI Berwarna & Terfokus dengan Animasi Masuk Berurutan */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {kpiCards.map((card, idx) => {
              const Icon = card.icon;
              return (
                <Link
                  key={card.label}
                  href={card.href}
                  style={{ animationDelay: `${idx * 55}ms` }}
                  className={`animate-dash-in dash-kpi-card group relative overflow-hidden rounded-2xl border p-5 shadow-sm hover:-translate-y-1 ${card.cardStyle}`}
                >
                  <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${card.accentBar}`} />
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                          {card.label}
                        </p>
                        {card.live ? (
                          <span className="relative flex h-2 w-2" title="Aktif real-time">
                            <span className="animate-live-ring absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
                            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                          </span>
                        ) : null}
                        {card.alert ? (
                          <span className="inline-flex items-center rounded-full bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-300">
                            Perhatian
                          </span>
                        ) : null}
                      </div>
                      <p className={`tabular-nums mt-2.5 text-2xl font-extrabold tracking-tight ${card.valueColor}`}>
                        {card.value}
                      </p>
                      <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                        <span>{card.sub}</span>
                        <ArrowUpRight className="h-3.5 w-3.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100" />
                      </p>
                    </div>
                    <div
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl transition-transform duration-200 group-hover:scale-110 ${card.iconBg}`}
                    >
                      <Icon className="h-6 w-6" />
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>

          {/* Baris Tengah: Transaksi Bulan Ini & Kesehatan Server */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="animate-dash-in lg:col-span-2" style={{ animationDelay: "180ms" }}>
            <Surface className="p-6">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-balance text-base font-bold text-slate-900 dark:text-slate-100">
                    Transaksi Bulan {MONTHS_ID[(data.month.month || 1) - 1]} {data.month.year}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Ringkasan pemasukan, pengeluaran, dan keuntungan bulan berjalan
                  </p>
                </div>
                <Link href="/billing/unpaid">
                  <Button variant="secondary" size="sm">
                    <FileText className="h-4 w-4" /> Cek Tagihan
                  </Button>
                </Link>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="dash-kpi-card rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-teal-50/70 p-4 hover:-translate-y-0.5 dark:border-emerald-500/25 dark:from-emerald-950/40 dark:to-slate-900">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      Total Pemasukan
                    </span>
                    <TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  </div>
                  <div className="tabular-nums mt-2 text-xl font-extrabold text-emerald-700 dark:text-emerald-300">
                    {fmtRp(data.month.totalIncome)}
                  </div>
                </div>

                <div className="dash-kpi-card rounded-xl border border-rose-200 bg-gradient-to-br from-rose-50 to-orange-50/70 p-4 hover:-translate-y-0.5 dark:border-rose-500/25 dark:from-rose-950/40 dark:to-slate-900">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                      Total Pengeluaran
                    </span>
                    <TrendingDown className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                  </div>
                  <div className="tabular-nums mt-2 text-xl font-extrabold text-rose-700 dark:text-rose-300">
                    {fmtRp(data.month.totalExpense)}
                  </div>
                </div>

                <div className="dash-kpi-card rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50 to-sky-50/70 p-4 hover:-translate-y-0.5 dark:border-indigo-500/25 dark:from-indigo-950/40 dark:to-slate-900">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                      Profit Bersih
                    </span>
                    <Wallet className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  </div>
                  <div className="tabular-nums mt-2 text-xl font-extrabold text-indigo-700 dark:text-indigo-300">
                    {fmtRp(data.month.totalProfit)}
                  </div>
                </div>
              </div>

              {/* Kapasitas & Utilisasi Cepat */}
              <div className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-200 pt-5 sm:grid-cols-2 dark:border-slate-800">
                {capacityBars.map((bar) => {
                  const pct = Math.min(100, Math.round((bar.value / Math.max(1, bar.max)) * 100));
                  return (
                    <div key={bar.label} className="rounded-xl bg-slate-50/80 p-3 dark:bg-slate-950/70">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-600 dark:text-slate-300">{bar.label}</span>
                        <span className={`tabular-nums font-bold ${bar.text}`}>
                          {bar.value} / {bar.max}
                        </span>
                      </div>
                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full bg-gradient-to-r transition-all duration-500 ${bar.bar}`}
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </Surface>
            </div>

            {/* Status Layanan */}
            <div className="animate-dash-in" style={{ animationDelay: "230ms" }}>
            <Surface className="p-6">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-balance text-base font-bold text-slate-900 dark:text-slate-100">
                  Status Layanan
                </h2>
                <Activity className="h-4 w-4 text-teal-600 dark:text-teal-400" />
              </div>
              <div className="space-y-3">
                {[
                  { label: "Sistem Billing", ok: health?.services.billingDb },
                  { label: "Koneksi Jaringan", ok: health?.services.radiusDb },
                  { label: "Antrean Notifikasi", ok: health?.services.redis }
                ].map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-slate-800"
                  >
                    <span className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                      <Database className="h-4 w-4 text-slate-400" />
                      {item.label}
                    </span>
                    <StatusBadge tone={item.ok ? "emerald" : "rose"}>
                      {item.ok ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" /> Online
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="h-3.5 w-3.5" /> Gangguan
                        </>
                      )}
                    </StatusBadge>
                  </div>
                ))}
                <div className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-slate-800">
                  <span className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <Router className="h-4 w-4 text-slate-400" />
                    Router Aktif
                  </span>
                  <span className="tabular-nums font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {data.summary.nasCount} Router
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50/70 px-3.5 py-2.5 text-sm dark:border-rose-500/25 dark:bg-rose-950/30">
                  <span className="flex items-center gap-2 text-rose-700 dark:text-rose-300">
                    <ShieldAlert className="h-4 w-4" />
                    Pelanggan Terisolir
                  </span>
                  <span className="tabular-nums font-mono font-bold text-rose-700 dark:text-rose-300">
                    {data.today.isolatedCustomers} Pelanggan
                  </span>
                </div>
              </div>
            </Surface>
            </div>
          </div>

          {/* Grafik Pemasukan & Pengeluaran Harian */}
          <div className="animate-dash-in" style={{ animationDelay: "280ms" }}>
          <Surface className="p-6">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-balance text-base font-bold text-slate-900 dark:text-slate-100">
                  Grafik Pemasukan &amp; Pengeluaran
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tren harian bulan {MONTHS_ID[selectedMonth - 1]} {selectedYear}
                  {hoveredDay
                    ? ` — Tgl ${hoveredDay.label}: Masuk ${fmtRp(hoveredDay.income)} | Keluar ${fmtRp(hoveredDay.expense)}`
                    : " (arahkan kursor ke titik tanggal untuk detail nominal)"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-3 text-xs font-semibold">
                  <span className="inline-flex items-center gap-1.5 text-sky-600 dark:text-sky-400">
                    <span className="h-2.5 w-2.5 rounded-full bg-sky-500" /> Pemasukan
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
                    <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Pengeluaran
                  </span>
                </div>
                <Select
                  value={String(selectedYear)}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="w-24"
                >
                  {[2024, 2025, 2026, 2027].map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </Select>
                <Select
                  value={String(selectedMonth)}
                  onChange={(e) => setSelectedMonth(Number(e.target.value))}
                  className="w-36"
                >
                  {MONTHS_ID.map((mName, idx) => (
                    <option key={mName} value={idx + 1}>
                      {mName}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="w-full overflow-x-auto">
              <svg viewBox={`0 0 ${svgW} ${svgH}`} className="h-56 w-full min-w-[540px]">
                <defs>
                  <linearGradient id="incomeGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0ea5e9" stopOpacity="0.32" />
                    <stop offset="100%" stopColor="#0ea5e9" stopOpacity="0.02" />
                  </linearGradient>
                  <linearGradient id="expenseGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#f43f5e" stopOpacity="0.24" />
                    <stop offset="100%" stopColor="#f43f5e" stopOpacity="0.02" />
                  </linearGradient>
                </defs>

                {[0.25, 0.5, 0.75, 1].map((ratio) => {
                  const y = padT + plotH - ratio * plotH;
                  return (
                    <line
                      key={ratio}
                      x1={padL}
                      x2={svgW - padR}
                      y1={y}
                      y2={y}
                      stroke="currentColor"
                      className="text-slate-200 dark:text-slate-800"
                      strokeDasharray="4 4"
                    />
                  );
                })}

                <path d={buildAreaPath("income")} fill="url(#incomeGrad)" />
                <path d={buildAreaPath("expense")} fill="url(#expenseGrad)" />
                <path
                  d={buildLinePath("income")}
                  fill="none"
                  stroke="#0ea5e9"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d={buildLinePath("expense")}
                  fill="none"
                  stroke="#f43f5e"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {chartPoints.map((pt, idx) => {
                  const inc = getCoord(idx, pt.income);
                  const exp = getCoord(idx, pt.expense);
                  const showTick = idx === 0 || idx === chartPoints.length - 1 || (idx + 1) % 5 === 0;
                  return (
                    <g
                      key={pt.day}
                      onMouseEnter={() => setHoveredDay(pt)}
                      onMouseLeave={() => setHoveredDay(null)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={inc.x - 10}
                        y={padT}
                        width={20}
                        height={plotH}
                        fill="transparent"
                      />
                      <circle cx={inc.x} cy={inc.y} r={hoveredDay?.day === pt.day ? 5 : 2.5} fill="#0ea5e9" />
                      <circle cx={exp.x} cy={exp.y} r={hoveredDay?.day === pt.day ? 5 : 2.5} fill="#f43f5e" />
                      {showTick ? (
                        <text
                          x={inc.x}
                          y={svgH - 6}
                          textAnchor="middle"
                          className="fill-slate-400 text-[10px]"
                        >
                          {pt.label}
                        </text>
                      ) : null}
                    </g>
                  );
                })}
              </svg>
            </div>
          </Surface>
          </div>

          {/* Log Aktivitas Terbaru */}
          <div className="animate-dash-in" style={{ animationDelay: "330ms" }}>
          <Surface className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <div>
                <h2 className="text-balance text-base font-bold text-slate-900 dark:text-slate-100">
                  Log Aplikasi Terbaru
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Catatan aktivitas login, pembayaran, dan perubahan data terbaru
                </p>
              </div>
              <Link href="/logs">
                <Button variant="ghost" size="sm">
                  Lihat Semua
                </Button>
              </Link>
            </div>
            {/* Tampilan Mobile Responsive Cards */}
            <div className="block divide-y divide-slate-200 dark:divide-slate-800 md:hidden">
              {data.recentLogs.length === 0 ? (
                <div className="px-4 py-8 text-center text-sm text-slate-500">
                  Belum ada aktivitas tercatat.
                </div>
              ) : (
                data.recentLogs.map((log) => {
                  const tone = logTone(log.action);
                  return (
                    <div key={log.id} className="space-y-2 p-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                          <span className={`inline-flex h-2 w-2 rounded-full ${tone.dot}`} />
                          {log.actorName}
                        </span>
                        <StatusBadge tone={tone.badge}>{log.action}</StatusBadge>
                      </div>
                      <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200 break-words">
                        {log.detail}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="tabular-nums">{fmtDateTime(log.createdAt)}</span>
                        <span className="tabular-nums font-mono">{log.ipAddress || "-"}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Tampilan Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-6 py-3 font-semibold">Waktu</th>
                    <th className="px-6 py-3 font-semibold">Aktor</th>
                    <th className="px-6 py-3 font-semibold">Aksi</th>
                    <th className="px-6 py-3 font-semibold">Detail</th>
                    <th className="px-6 py-3 font-semibold">IP Address</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {data.recentLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-6 py-8 text-center text-slate-500">
                        Belum ada aktivitas tercatat.
                      </td>
                    </tr>
                  ) : (
                    data.recentLogs.map((log) => {
                      const tone = logTone(log.action);
                      return (
                        <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="tabular-nums whitespace-nowrap px-6 py-3 text-xs text-slate-500 dark:text-slate-400">
                            {fmtDateTime(log.createdAt)}
                          </td>
                          <td className="px-6 py-3 font-medium text-slate-900 dark:text-slate-100">
                            <span className="inline-flex items-center gap-2">
                              <span className={`inline-flex h-2 w-2 rounded-full ${tone.dot}`} />
                              {log.actorName}
                            </span>
                          </td>
                          <td className="px-6 py-3">
                            <StatusBadge tone={tone.badge}>{log.action}</StatusBadge>
                          </td>
                          <td className="px-6 py-3 text-slate-600 dark:text-slate-300">{log.detail}</td>
                          <td className="tabular-nums px-6 py-3 font-mono text-xs text-slate-500">
                            {log.ipAddress || "-"}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </Surface>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
