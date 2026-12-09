"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2, MessageCircle, Search, ShieldAlert } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";

interface IsolirInfoResponse {
  companyName: string;
  companySlogan: string;
  companyLogoUrl: string | null;
  csWhatsapp: string;
  companyAddress: string;
  portalInfoBanner: string;
  notFound?: boolean;
  lookup: {
    serviceNumber: string;
    customerName: string;
    packageName: string;
    status: string;
    unpaidInvoices: Array<{
      invoiceNumber: string;
      totalAmount: number;
      dueDate: string;
      status: string;
    }>;
  } | null;
}

function formatRupiahLocal(val: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(val);
}

export default function IsolirPage() {
  const [info, setInfo] = useState<IsolirInfoResponse | null>(null);
  const [identifier, setIdentifier] = useState("");
  const [searching, setSearching] = useState(false);

  const loadInfo = async (idf?: string) => {
    setSearching(Boolean(idf));
    try {
      const qs = idf ? `?identifier=${encodeURIComponent(idf.trim())}` : "";
      const res = await fetch(`/api/public/isolir-info${qs}`, { cache: "no-store" });
      if (res.ok) {
        setInfo((await res.json()) as IsolirInfoResponse);
      }
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    loadInfo();
  }, []);

  const waHref = info?.csWhatsapp
    ? `https://wa.me/${info.csWhatsapp.replace(/[^0-9]/g, "").replace(/^0/, "62")}`
    : null;

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-xl space-y-5">
        {/* Header Brand ISP */}
        <div className="flex items-center justify-center gap-3">
          <BrandMark
            branding={{
              companyName: info?.companyName || "Layanan Internet",
              companyLogoUrl: info?.companyLogoUrl || null
            }}
            size="md"
          />
          <div>
            <h1 className="text-lg font-bold tracking-tight">{info?.companyName || "Layanan Internet"}</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {info?.companySlogan || "Solusi Internet Cepat & Stabil"}
            </p>
          </div>
        </div>

        {/* Kartu Pemberitahuan Isolir */}
        <div className="overflow-hidden rounded-2xl border border-rose-200 bg-white shadow-sm dark:border-rose-900/50 dark:bg-slate-900">
          <div className="bg-rose-600 px-6 py-5 text-white">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15">
                <ShieldAlert className="h-6 w-6" />
              </div>
              <div>
                <span className="inline-block rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide">
                  Pemberitahuan Layanan
                </span>
                <h2 className="mt-1 text-lg font-bold">Koneksi Internet Sementara Terisolir</h2>
              </div>
            </div>
          </div>

          <div className="space-y-5 p-6 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <p>
              Mohon maaf atas ketidaknyamanannya. Layanan internet Anda saat ini sedang dibatasi sementara oleh sistem
              karena terdapat tagihan yang telah melewati batas jatuh tempo.
            </p>

            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-200">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <strong>Aktif Otomatis Setelah Pembayaran:</strong> Begitu pembayaran terkonfirmasi lunas, koneksi
                  internet Anda akan kembali normal secara otomatis dalam beberapa saat (jika belum tersambung, coba
                  matikan dan hidupkan ulang modem Anda).
                </div>
              </div>
            </div>

            {/* Cek Tagihan Cepat */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (identifier.trim()) loadInfo(identifier);
              }}
              className="space-y-2"
            >
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Cek Rincian Tagihan Anda
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Masukkan No. Layanan atau No. WhatsApp..."
                    className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searching || !identifier.trim()}
                  className="h-10 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-700"
                >
                  {searching ? "Mencari..." : "Cek Tagihan"}
                </button>
              </div>
            </form>

            {info?.notFound ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                Data pelanggan tidak ditemukan. Periksa kembali No. Layanan atau No. WhatsApp Anda.
              </div>
            ) : null}

            {info?.lookup ? (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-950">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5 dark:border-slate-800">
                  <div>
                    <div className="font-bold text-slate-900 dark:text-slate-100">{info.lookup.customerName}</div>
                    <div className="text-slate-500">
                      No. Layanan: {info.lookup.serviceNumber} · Paket: {info.lookup.packageName}
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      info.lookup.status === "ACTIVE"
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-rose-100 text-rose-700"
                    }`}
                  >
                    {info.lookup.status}
                  </span>
                </div>

                {info.lookup.unpaidInvoices.length === 0 ? (
                  <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" /> Tidak ada tagihan tertunggak.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {info.lookup.unpaidInvoices.map((inv) => (
                      <div
                        key={inv.invoiceNumber}
                        className="flex items-center justify-between rounded-lg bg-white px-3 py-2.5 shadow-sm dark:bg-slate-900"
                      >
                        <div>
                          <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {inv.invoiceNumber}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Jatuh tempo: {new Date(inv.dueDate).toLocaleDateString("id-ID")}
                          </div>
                        </div>
                        <div className="text-sm font-bold text-rose-600">{formatRupiahLocal(inv.totalAmount)}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null}

            {/* Tombol Aksi Utama */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <Link
                href="/portal"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 text-xs font-semibold text-white transition hover:bg-teal-700"
              >
                Bayar di Portal Pelanggan <ArrowRight className="h-4 w-4" />
              </Link>
              {waHref ? (
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300"
                >
                  <MessageCircle className="h-4 w-4" /> Hubungi Admin WhatsApp
                </a>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
