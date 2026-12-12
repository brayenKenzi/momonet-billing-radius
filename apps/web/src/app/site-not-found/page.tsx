import React from "react";
import { AlertTriangle, ArrowRight, Globe, PlusCircle } from "lucide-react";

export const metadata = {
  title: "Site Tidak Ditemukan | ADTRadius",
  description: "Subdomain billing yang Anda tuju belum terdaftar atau sudah tidak aktif."
};

export default function SiteNotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-12 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-2 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="rounded-2xl border border-slate-100 bg-white p-8 text-center dark:border-slate-800/80 dark:bg-slate-900">
          <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400">
            <AlertTriangle className="h-7 w-7" />
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 font-mono text-xs font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
            404 · SITE TIDAK DITEMUKAN
          </span>

          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Site Tidak Ditemukan
          </h1>

          <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Subdomain billing yang Anda tuju belum terdaftar atau sudah tidak aktif. Periksa kembali
            penulisan alamat subdomain ISP Anda, atau daftarkan workspace baru.
          </p>

          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <a
              href="https://adtradius.my.id"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-teal-600 px-5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-teal-700"
            >
              <Globe className="h-4 w-4" />
              Kembali ke Halaman Utama
              <ArrowRight className="h-4 w-4" />
            </a>
            <a
              href="https://adtradius.my.id/daftar"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-700 transition-colors duration-150 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <PlusCircle className="h-4 w-4 text-teal-600" />
              Daftar Subdomain Baru
            </a>
          </div>
        </div>
      </div>

      <p className="mt-6 text-xs text-slate-400">
        Platform Manajemen Billing ISP &amp; RADIUS · adtradius.my.id
      </p>
    </div>
  );
}
