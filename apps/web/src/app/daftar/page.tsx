"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  RefreshCw,
  ShieldCheck
} from "lucide-react";
import { SaasNavbar } from "@/components/saas/SaasNavbar";

interface PublicPlan {
  slug: "starter" | "basic" | "premium" | "gold" | "corporate";
  name: string;
  tagline: string;
  monthlyPrice: number;
  yearlyPrice: number;
  maxCustomers: number;
  maxVouchers: number;
  activeSessions: number;
}

interface PaymentChannel {
  code: string;
  name: string;
  group: string;
  active: boolean;
}

interface SaasOrder {
  id: string;
  orderCode: string;
  planSlug: string;
  planName: string;
  billingCycle: string;
  amount: number;
  subdomainCode: string;
  domain: string;
  ispName: string;
  ownerName: string;
  ownerPhone: string;
  adminUsername: string;
  channel: string;
  channelName: string | null;
  externalRef: string | null;
  payCode: string | null;
  checkoutUrl: string | null;
  status: string;
  expiredAt: string | null;
  dashboardUrl: string | null;
}

function fmtIdr(val: number): string {
  return `Rp ${val.toLocaleString("id-ID")}`;
}

function DaftarContent() {
  const searchParams = useSearchParams();
  const initialPlan = (searchParams.get("plan") || "premium") as PublicPlan["slug"];
  const initialCycle = searchParams.get("cycle") === "YEARLY" ? "YEARLY" : "MONTHLY";
  const initialOrderCode = searchParams.get("order") || "";

  const [baseDomain, setBaseDomain] = useState("brayenkenzi.my.id");
  const [plans, setPlans] = useState<PublicPlan[]>([]);
  const [channels, setChannels] = useState<PaymentChannel[]>([]);

  const [planSlug, setPlanSlug] = useState<PublicPlan["slug"]>(initialPlan);
  const [billingCycle, setBillingCycle] = useState<"MONTHLY" | "YEARLY">(initialCycle);
  const [subdomainCode, setSubdomainCode] = useState("");
  const [ispName, setIspName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [adminUsername, setAdminUsername] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [channel, setChannel] = useState("MANUAL");

  const [subCheck, setSubCheck] = useState<{
    checking: boolean;
    available?: boolean;
    domain?: string;
    reason?: string;
  }>({ checking: false });

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [order, setOrder] = useState<SaasOrder | null>(null);
  const [copied, setCopied] = useState(false);

  const loadOrder = useCallback(async (orderCode: string) => {
    try {
      const resp = await fetch(`/api/public/saas/orders/${encodeURIComponent(orderCode)}`, {
        cache: "no-store"
      });
      if (!resp.ok) return;
      const data = (await resp.json()) as SaasOrder;
      setOrder(data);
    } catch {
      // Abaikan gangguan sementara saat polling
    }
  }, []);

  useEffect(() => {
    Promise.all([
      fetch("/api/public/saas/config", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
      fetch("/api/public/saas/channels", { cache: "no-store" }).then((r) => (r.ok ? r.json() : []))
    ]).then(([cfg, chs]) => {
      if (cfg?.baseDomain) setBaseDomain(cfg.baseDomain);
      if (Array.isArray(cfg?.plans) && cfg.plans.length > 0) {
        setPlans(cfg.plans);
      }
      if (Array.isArray(chs) && chs.length > 0) {
        setChannels(chs);
        setChannel(chs[0].code);
      }
    });
  }, []);

  useEffect(() => {
    if (initialOrderCode) {
      void loadOrder(initialOrderCode);
    }
  }, [initialOrderCode, loadOrder]);

  useEffect(() => {
    if (!order || order.status === "PAID") return;
    const timer = setInterval(() => {
      void loadOrder(order.orderCode);
    }, 5000);
    return () => clearInterval(timer);
  }, [order, loadOrder]);

  useEffect(() => {
    const clean = subdomainCode.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
    if (!clean || clean.length < 3) {
      setSubCheck({ checking: false });
      return;
    }
    const timer = setTimeout(async () => {
      setSubCheck({ checking: true });
      try {
        const resp = await fetch(`/api/public/saas/check-subdomain?code=${encodeURIComponent(clean)}`, {
          cache: "no-store"
        });
        const data = (await resp.json()) as {
          available: boolean;
          domain: string;
          reason?: string;
        };
        setSubCheck({
          checking: false,
          available: data.available,
          domain: data.domain,
          reason: data.reason
        });
      } catch {
        setSubCheck({ checking: false });
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [subdomainCode]);

  const selectedPlan = plans.find((p) => p.slug === planSlug) || plans[2] || plans[0];
  const currentAmount = selectedPlan
    ? billingCycle === "YEARLY"
      ? selectedPlan.yearlyPrice
      : selectedPlan.monthlyPrice
    : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const resp = await fetch("/api/public/saas/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planSlug,
          billingCycle,
          subdomainCode,
          ispName,
          ownerName,
          ownerPhone,
          adminUsername,
          adminPassword,
          channel
        })
      });
      const json = (await resp.json()) as SaasOrder & { error?: string };
      if (!resp.ok) {
        throw new Error(json.error || "Gagal membuat pesanan pendaftaran");
      }
      setOrder(json);
      if (typeof window !== "undefined") {
        window.history.replaceState(null, "", `/daftar?order=${encodeURIComponent(json.orderCode)}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan saat mendaftar");
    } finally {
      setSubmitting(false);
    }
  };

  if (order) {
    const isPaid = order.status === "PAID" && Boolean(order.dashboardUrl);
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-8">
          {isPaid ? (
            <div className="space-y-5 text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                <CheckCircle2 className="h-9 w-9" />
              </div>
              <div>
                <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
                  Subdomain Billing Berhasil Diaktifkan!
                </h1>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  Pembayaran untuk <strong>{order.ispName}</strong> telah terkonfirmasi. Workspace Anda sudah
                  siap digunakan.
                </p>
              </div>
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-left text-sm dark:border-emerald-900 dark:bg-emerald-950/30">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <div className="text-xs text-slate-500">Alamat Dashboard Anda</div>
                    <div className="font-mono font-bold text-teal-700 dark:text-teal-300">{order.domain}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Username Admin</div>
                    <div className="font-mono font-bold">{order.adminUsername}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Paket Aktif</div>
                    <div className="font-semibold">{order.planName}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Kode Pesanan</div>
                    <div className="font-mono text-xs">{order.orderCode}</div>
                  </div>
                </div>
              </div>
              <a
                href={order.dashboardUrl || `https://${order.domain}/login`}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-6 py-3 text-sm font-bold text-white transition hover:bg-teal-700"
              >
                Buka Dashboard {order.domain} <ExternalLink className="h-4 w-4" />
              </a>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                    <Clock className="h-3.5 w-3.5" /> MENUNGGU PEMBAYARAN ({order.status})
                  </span>
                  <h1 className="mt-2 text-xl font-extrabold text-slate-900 dark:text-white">
                    Selesaikan Pembayaran Aktivasi Subdomain
                  </h1>
                  <p className="text-xs text-slate-500">
                    Subdomain <strong className="font-mono">{order.domain}</strong> akan dibuat otomatis
                    begitu pembayaran diterima.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadOrder(order.orderCode)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Cek Status
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 rounded-2xl bg-slate-50 p-4 text-sm dark:bg-slate-950 sm:grid-cols-2">
                <div>
                  <div className="text-xs text-slate-500">Kode Order</div>
                  <div className="font-mono font-bold">{order.orderCode}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Total Tagihan</div>
                  <div className="tabular-nums font-mono text-lg font-extrabold text-teal-700 dark:text-teal-300">
                    {fmtIdr(order.amount)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Paket &amp; Siklus</div>
                  <div className="font-semibold">
                    {order.planName} ({order.billingCycle === "YEARLY" ? "Tahunan" : "Bulanan"})
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Metode Bayar</div>
                  <div className="font-semibold">{order.channelName || order.channel}</div>
                </div>
              </div>

              {order.payCode ? (
                <div className="rounded-2xl border border-teal-200 bg-teal-50/70 p-4 dark:border-teal-900 dark:bg-teal-950/30">
                  <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Nomor Virtual Account / Kode Pembayaran
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="font-mono text-lg font-extrabold tracking-wider text-teal-800 dark:text-teal-200">
                      {order.payCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(order.payCode || "");
                        setCopied(true);
                        setTimeout(() => setCopied(false), 1500);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-slate-700 shadow-sm dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Copy className="h-3.5 w-3.5" /> {copied ? "Tersalin" : "Salin"}
                    </button>
                  </div>
                </div>
              ) : null}

              {order.checkoutUrl ? (
                <a
                  href={order.checkoutUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-6 py-3 text-sm font-bold text-white transition hover:bg-teal-700"
                >
                  Bayar Sekarang via Tripay <ExternalLink className="h-4 w-4" />
                </a>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                  Pesanan Anda menggunakan konfirmasi manual admin. Setelah melakukan pembayaran, admin utama
                  dapat mengonfirmasi order <code>{order.orderCode}</code> melalui Setting → Tab Domain.
                </div>
              )}

              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-600" />
                  Halaman ini mengecek status pembayaran otomatis tiap 5 detik...
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setOrder(null);
                    if (typeof window !== "undefined") {
                      window.history.replaceState(null, "", "/daftar");
                    }
                  }}
                  className="font-semibold text-teal-600 hover:underline"
                >
                  Buat Pesanan Baru
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white sm:text-3xl">
            Pendaftaran Billing RADIUS &amp; Pembuatan Subdomain
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Subdomain khusus ISP Anda akan terbuat otomatis begitu pembayaran berhasil.
          </p>
        </div>
        <Link href="/login" className="text-sm font-semibold text-teal-600 hover:underline">
          Sudah punya akun? Login
        </Link>
      </div>

      {error ? (
        <div className="mb-6 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Step 1: Pilih Paket */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold">1. Pilih Paket &amp; Siklus</h2>
              <div className="inline-flex rounded-lg border border-slate-200 p-0.5 text-xs dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setBillingCycle("MONTHLY")}
                  className={`rounded-md px-2.5 py-1 font-bold ${
                    billingCycle === "MONTHLY" ? "bg-teal-600 text-white" : ""
                  }`}
                >
                  Bulanan
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle("YEARLY")}
                  className={`rounded-md px-2.5 py-1 font-bold ${
                    billingCycle === "YEARLY" ? "bg-teal-600 text-white" : ""
                  }`}
                >
                  Tahunan
                </button>
              </div>
            </div>

            <div className="mt-4 space-y-2.5">
              {plans.map((p) => {
                const selected = p.slug === planSlug;
                const price = billingCycle === "YEARLY" ? p.yearlyPrice : p.monthlyPrice;
                return (
                  <button
                    key={p.slug}
                    type="button"
                    onClick={() => setPlanSlug(p.slug)}
                    className={`w-full rounded-xl border p-3.5 text-left transition ${
                      selected
                        ? "border-teal-600 bg-teal-50/70 ring-1 ring-teal-600 dark:bg-teal-950/30"
                        : "border-slate-200 hover:border-slate-300 dark:border-slate-800"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">{p.name}</span>
                      <span className="tabular-nums font-mono text-sm font-extrabold text-teal-700 dark:text-teal-300">
                        {fmtIdr(price)}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      {p.maxCustomers} PPPoE · {p.maxVouchers.toLocaleString("id-ID")} Voucher · Unlimited NAS
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Step 2: Data Subdomain, ISP, Admin & Pembayaran */}
        <div className="space-y-5 lg:col-span-7">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-bold">2. Data Subdomain &amp; Akun Administrator</h2>

            <div className="mt-4 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Subdomain Billing Anda *
                </label>
                <div className="flex items-center overflow-hidden rounded-xl border border-slate-200 bg-white focus-within:border-teal-600 dark:border-slate-700 dark:bg-slate-950">
                  <span className="pl-3 text-slate-400">
                    <Globe className="h-4 w-4" />
                  </span>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={32}
                    placeholder="qairennet"
                    value={subdomainCode}
                    onChange={(e) => setSubdomainCode(e.target.value.toLowerCase())}
                    className="h-10 flex-1 bg-transparent px-2.5 font-mono text-sm focus:outline-none"
                  />
                  <span className="border-l border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900">
                    .{baseDomain}
                  </span>
                </div>
                {subCheck.checking ? (
                  <p className="mt-1 text-xs text-slate-500">Memeriksa ketersediaan subdomain...</p>
                ) : subCheck.available === true ? (
                  <p className="mt-1 text-xs font-semibold text-emerald-600">
                    Tersedia: https://{subCheck.domain}
                  </p>
                ) : subCheck.available === false ? (
                  <p className="mt-1 text-xs font-semibold text-rose-600">{subCheck.reason}</p>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Nama Brand ISP / Usaha *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Qairen Fiber Net"
                    value={ispName}
                    onChange={(e) => setIspName(e.target.value)}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Nama Pemilik / PIC *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Nama lengkap"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    No. WhatsApp *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="62812xxxxxxx"
                    value={ownerPhone}
                    onChange={(e) => setOwnerPhone(e.target.value)}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Username Admin *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    placeholder="adminqairen"
                    value={adminUsername}
                    onChange={(e) => setAdminUsername(e.target.value)}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Password Admin *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="Min 6 karakter"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Metode Pembayaran *
                </label>
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  {channels.map((ch) => (
                    <option key={ch.code} value={ch.code}>
                      {ch.name} ({ch.group})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                <div>
                  <div className="text-xs text-slate-500">Total Pembayaran</div>
                  <div className="tabular-nums font-mono text-xl font-extrabold text-teal-700 dark:text-teal-300">
                    {fmtIdr(currentAmount)}
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={submitting || subCheck.available === false}
                  className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-teal-700 disabled:opacity-50"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {submitting ? "Memproses Pesanan..." : "Daftar & Lanjut Pembayaran"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}

export default function DaftarPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <SaasNavbar brandName="Billing RADIUS Cloud" onHomeHref="/promo" />
      <Suspense fallback={<div className="p-12 text-center text-sm text-slate-500">Memuat formulir...</div>}>
        <DaftarContent />
      </Suspense>
    </div>
  );
}
