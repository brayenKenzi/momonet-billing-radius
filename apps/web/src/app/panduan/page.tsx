import React from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, CheckCircle2, Router, ShieldCheck, Ticket, Webhook } from "lucide-react";
import { SaasNavbar } from "@/components/saas/SaasNavbar";

const GUIDES = [
  {
    icon: Router,
    title: "1. Menambahkan Router MikroTik (ROS6 & ROS7)",
    steps: [
      "Buka menu Router MikroTik lalu klik Tambah Router.",
      "Isi nama site, metode koneksi (LAN atau VPN/Tunnel), dan gunakan tombol Auto Segment agar IP Active & IP Isolir tidak bentrok.",
      "Klik tombol Script lalu salin script ROS v6 atau ROS v7 ke New Terminal di Winbox."
    ]
  },
  {
    icon: ShieldCheck,
    title: "2. Pengaturan Domain / Realm PPPoE Fleksibel",
    steps: [
      "Jika pada MikroTik > RADIUS Anda mengisi kolom Domain (misal momonet), user ONT dengan format username@momonet akan dinormalisasi otomatis.",
      "Aktifkan atau matikan daftar realm langsung melalui menu Setting → Tab Domain tanpa perlu restart server."
    ]
  },
  {
    icon: Webhook,
    title: "3. Isolir Otomatis & Pembayaran Tripay",
    steps: [
      "Masukkan Merchant Code, API Key, dan Private Key Tripay di menu Setting → Tab Tripay.",
      "Atur callback URL Tripay mengarah ke https://domain-anda/api/webhooks/tripay.",
      "Begitu invoice dibayar lunas, sistem mengirim CoA Disconnect dan mengembalikan pelanggan ke IP Active otomatis."
    ]
  },
  {
    icon: Ticket,
    title: "4. Pembuatan Profile & Voucher Hotspot Massal",
    steps: [
      "Buat Profile Langganan atau Profile Voucher dengan warna berbeda otomatis dan Mikrotik Group sesuai router Anda.",
      "Di menu Voucher → Stok VC, klik Buat VC untuk menghasilkan ribuan kode sekaligus sesuai kombinasi karakter pilihan."
    ]
  }
];

export default function PanduanPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <SaasNavbar brandName="Billing RADIUS Cloud" onHomeHref="/promo" />
      <main className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-bold text-teal-700 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-300">
            <BookOpen className="h-3.5 w-3.5" /> DOKUMENTASI &amp; PANDUAN SETUP
          </span>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl">
            Panduan Implementasi Billing &amp; MikroTik RADIUS
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-slate-600 dark:text-slate-300">
            Ikuti langkah ringkas berikut untuk mengaktifkan subdomain billing baru dan menghubungkannya dengan
            perangkat MikroTik di jaringan Anda.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
          {GUIDES.map((g) => {
            const Icon = g.icon;
            return (
              <div
                key={g.title}
                className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-600 dark:bg-teal-950/60 dark:text-teal-400">
                    <Icon className="h-5 w-5" />
                  </span>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">{g.title}</h2>
                </div>
                <ul className="mt-4 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                  {g.steps.map((st) => (
                    <li key={st} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      <span>{st}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>

        <div className="mt-12 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-teal-200 bg-teal-50 p-6 dark:border-teal-900 dark:bg-teal-950/40">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Belum memiliki subdomain billing sendiri?
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Daftarkan akun baru dan subdomain langsung siap digunakan setelah pembayaran terkonfirmasi.
            </p>
          </div>
          <Link
            href="/daftar"
            className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-teal-700"
          >
            Daftar Sekarang <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </main>
    </div>
  );
}
