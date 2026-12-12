"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BarChart3,
  Check,
  ChevronDown,
  CreditCard,
  Globe,
  MapPin,
  MessageSquare,
  Router,
  ShieldCheck,
  Ticket,
  Users,
  Zap
} from "lucide-react";
import { SaasNavbar } from "./SaasNavbar";

interface PublicPlan {
  slug: string;
  name: string;
  tagline: string;
  monthlyPrice: number;
  yearlyPrice: number;
  maxCustomers: number;
  maxVouchers: number;
  activeSessions: number;
  popular?: boolean;
  features: string[];
}

interface PublicConfig {
  baseDomain: string;
  plans: PublicPlan[];
  branding: {
    companyName: string;
    companySlogan: string;
    csWhatsapp: string;
  };
}

const FALLBACK_PLANS: PublicPlan[] = [
  {
    slug: "starter",
    name: "Radius Starter",
    tagline: "Cocok untuk RT/RW Net pemula & warung voucher",
    monthlyPrice: 100000,
    yearlyPrice: 1000000,
    maxCustomers: 200,
    maxVouchers: 10000,
    activeSessions: 300,
    features: [
      "Unlimited Router NAS MikroTik",
      "Maks 200 Pelanggan PPPoE",
      "Maks 10.000 Stok Voucher Hotspot",
      "Auto-Isolir CoA & Halaman Isolir",
      "Notifikasi WhatsApp Otomatis",
      "Payment Gateway Tripay & Portal Pelanggan"
    ]
  },
  {
    slug: "basic",
    name: "Radius Basic",
    tagline: "Untuk jaringan FTTH & Hotspot berkembang",
    monthlyPrice: 150000,
    yearlyPrice: 1500000,
    maxCustomers: 350,
    maxVouchers: 20000,
    activeSessions: 500,
    features: [
      "Unlimited Router NAS MikroTik",
      "Maks 350 Pelanggan PPPoE",
      "Maks 20.000 Stok Voucher Hotspot",
      "Peta ODC / ODP & Pemetaan Pelanggan",
      "Manajemen Reseller, Biller & Sales",
      "Laporan Keuangan & Mutasi Saldo"
    ]
  },
  {
    slug: "premium",
    name: "Radius Premium",
    tagline: "Pilihan paling populer untuk ISP lokal aktif",
    monthlyPrice: 250000,
    yearlyPrice: 2500000,
    maxCustomers: 700,
    maxVouchers: 40000,
    activeSessions: 1000,
    popular: true,
    features: [
      "Unlimited Router NAS MikroTik",
      "Maks 700 Pelanggan PPPoE",
      "Maks 40.000 Stok Voucher Hotspot",
      "Integrasi NMS / GenieACS & SNMP MikroTik",
      "Monitoring Redaman ONT di Peta",
      "Multi-Realm Fleksibel & Portal PPOB"
    ]
  },
  {
    slug: "gold",
    name: "Radius Gold",
    tagline: "Skala besar dengan kebutuhan manajemen lengkap",
    monthlyPrice: 400000,
    yearlyPrice: 4000000,
    maxCustomers: 1200,
    maxVouchers: 60000,
    activeSessions: 1800,
    features: [
      "Unlimited Router NAS MikroTik",
      "Maks 1.200 Pelanggan PPPoE",
      "Maks 60.000 Stok Voucher Hotspot",
      "Laporan Pajak PPN & BHP/USO ISP",
      "Multi-Admin & Role Akses Granular",
      "Template Voucher Custom & API Integration"
    ]
  },
  {
    slug: "corporate",
    name: "Radius Corporate",
    tagline: "Performa tinggi untuk ISP berizin & multi-wilayah",
    monthlyPrice: 600000,
    yearlyPrice: 6000000,
    maxCustomers: 2000,
    maxVouchers: 120000,
    activeSessions: 3000,
    features: [
      "Unlimited Router NAS MikroTik",
      "Maks 2.000 Pelanggan PPPoE",
      "Maks 120.000 Stok Voucher Hotspot",
      "Prioritas Antrean RADIUS & Isolir Massal",
      "Dukungan Teknis Setup & Migrasi",
      "Custom Subdomain & Branding Penuh"
    ]
  }
];

const DEMO_TABS = [
  {
    id: "ringkasan",
    label: "Ringkasan",
    stats: [
      { label: "Total Pelanggan", value: "1.240" },
      { label: "Sesi Online", value: "1.182" },
      { label: "Pendapatan Bulan Ini", value: "Rp 42.500.000" },
      { label: "Tingkat Lunas", value: "95,4%" }
    ],
    rows: [
      { col1: "budi.net@ispku", col2: "20 Mbps Rumahan", col3: "10.12.4.18", col4: "ONLINE" },
      { col1: "budi.fiber", col2: "30 Mbps Bisnis", col3: "10.12.4.92", col4: "ONLINE" },
      { col1: "toko.harapan", col2: "15 Mbps Rumahan", col3: "10.200.0.14", col4: "ISOLIR" }
    ]
  },
  {
    id: "pelanggan",
    label: "Pelanggan PPPoE",
    stats: [
      { label: "PPPoE Aktif", value: "842" },
      { label: "Terisolir Otomatis", value: "19" },
      { label: "ONT Redaman Baik", value: "98%" },
      { label: "MikroTik Terhubung", value: "6 NAS" }
    ],
    rows: [
      { col1: "PLG-0081 · Ahmad", col2: "ROS7 CCR2004", col3: "-18.4 dBm", col4: "AKTIF" },
      { col1: "PLG-0112 · Warung Jaya", col2: "ROS7 RB4011", col3: "-21.0 dBm", col4: "AKTIF" },
      { col1: "PLG-0149 · Sari Net", col2: "ROS6 RB1100", col3: "-27.8 dBm", col4: "PERINGATAN" }
    ]
  },
  {
    id: "voucher",
    label: "Voucher Hotspot",
    stats: [
      { label: "Stok Siap Jual", value: "7.500" },
      { label: "Voucher Terjual", value: "3.140" },
      { label: "Mitra Reseller", value: "18 Agen" },
      { label: "Omzet Voucher", value: "Rp 15.700.000" }
    ],
    rows: [
      { col1: "vc8k2m4p", col2: "Paket 6 Jam (Rp 2.000)", col3: "Agen Karya", col4: "STOK" },
      { col1: "vc9n4p7w", col2: "Paket 1 Hari (Rp 5.000)", col3: "Warung Mbak", col4: "TERJUAL" },
      { col1: "vc2x6q8z", col2: "Paket 7 Hari (Rp 20.000)", col3: "Stok Pusat", col4: "STOK" }
    ]
  },
  {
    id: "billing",
    label: "Billing & Tagihan",
    stats: [
      { label: "Invoice Terbit", value: "860" },
      { label: "Lunas via Tripay", value: "612" },
      { label: "Lunas via Kasir/Mitra", value: "215" },
      { label: "Belum Bayar", value: "33" }
    ],
    rows: [
      { col1: "INV-202612-001", col2: "QRIS Tripay", col3: "Rp 150.000", col4: "LUNAS" },
      { col1: "INV-202612-002", col2: "BRI Virtual Account", col3: "Rp 250.000", col4: "LUNAS" },
      { col1: "INV-202612-003", col2: "Menunggu Bayar", col3: "Rp 150.000", col4: "UNPAID" }
    ]
  },
  {
    id: "router",
    label: "Router MikroTik",
    stats: [
      { label: "NAS Online", value: "6 / 6" },
      { label: "Auto Segment IP", value: "Aktif" },
      { label: "SNMP Polling", value: "Normal" },
      { label: "Isolir Redirect", value: "Otomatis" }
    ],
    rows: [
      { col1: "CCR-CORE-01", col2: "10.10.10.2 · Active 10.12.0.0/22", col3: "CPU 14%", col4: "CONNECTED" },
      { col1: "RB4011-SITE-B", col2: "10.10.20.2 · Active 10.16.0.0/22", col3: "CPU 22%", col4: "CONNECTED" },
      { col1: "RB750GR3-TIMUR", col2: "VPN IP · Active 10.20.0.0/22", col3: "CPU 19%", col4: "CONNECTED" }
    ]
  }
];

const FAQS = [
  {
    q: "Apakah subdomain dan dashboard billing langsung aktif setelah saya membayar?",
    a: "Ya. Sesaat setelah pembayaran via QRIS atau Virtual Account terkonfirmasi oleh gateway pembayaran, sistem secara otomatis membuat workspace terisolasi beserta alamat subdomain pilihan Anda (misalnya namaisp.brayenkenzi.my.id) dan mengirim detail login."
  },
  {
    q: "Apakah mendukung MikroTik RouterOS v6 maupun v7 tanpa IP Publik?",
    a: "Ya. Setiap penambahan Router NAS menyediakan generator script konfigurasi otomatis untuk ROS6 dan ROS7 lengkap dengan pembagian IP pool Active dan IP pool Isolir per site tanpa konflik antar cabang."
  },
  {
    q: "Bagaimana cara kerja Isolir Otomatis dan Buka Isolir?",
    a: "Ketika tagihan melewati tanggal jatuh tempo, sistem memindahkan akun ke pool Isolir dan mengirim sinyal CoA Disconnect (port 3799) ke MikroTik agar pelanggan diarahkan ke halaman info tagihan. Begitu invoice dibayar, CoA langsung memutus sesi isolir agar pelanggan online kembali dalam hitungan detik."
  },
  {
    q: "Apakah bisa menggunakan Realm / Domain pada login PPPoE seperti user@namaisp?",
    a: "Bisa. Setiap site memiliki pengaturan Domain/Realm fleksibel di menu Setting. Anda dapat mengaktifkan atau menonaktifkan normalisasi suffix @domain langsung dari dashboard tanpa menyentuh server."
  },
  {
    q: "Apakah bisa membuat voucher ribuan kode dalam satu waktu?",
    a: "Sangat cepat. Generator voucher mendukung pembuatan hingga 10.000 kode per batch dengan pilihan 6 kombinasi karakter (huruf kecil+angka, huruf besar+angka, campuran, angka saja, dll) dan pagination cepat agar tabel tetap ringan."
  },
  {
    q: "Payment Gateway dan WhatsApp Gateway apa yang didukung?",
    a: "Anda dapat menghubungkan akun Tripay milik ISP Anda sendiri (memisahkan merchant tagihan internet dan PPOB) serta gateway WhatsApp Fonnte untuk notifikasi registrasi, invoice baru, pengingat jatuh tempo, isolir, dan bukti lunas."
  }
];

function fmtIdr(val: number): string {
  return `Rp ${val.toLocaleString("id-ID")}`;
}

export function SaasLandingPage({
  onHomeHref = "/promo"
}: {
  onHomeHref?: string;
}) {
  const [config, setConfig] = useState<PublicConfig>({
    baseDomain: "brayenkenzi.my.id",
    plans: FALLBACK_PLANS,
    branding: {
      companyName: "Billing RADIUS Cloud",
      companySlogan: "Otomasi RADIUS & Billing ISP",
      csWhatsapp: ""
    }
  });
  const [cycle, setCycle] = useState<"MONTHLY" | "YEARLY">("MONTHLY");
  const [demoTab, setDemoTab] = useState("ringkasan");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    fetch("/api/public/saas/config", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: PublicConfig | null) => {
        if (data?.plans?.length) {
          setConfig(data);
        }
      })
      .catch(() => null);
  }, []);

  const currentDemo = DEMO_TABS.find((t) => t.id === demoTab) || DEMO_TABS[0];
  const waHref = config.branding.csWhatsapp
    ? `https://wa.me/${config.branding.csWhatsapp.replace(/[^0-9]/g, "").replace(/^0/, "62")}`
    : "/daftar";

  return (
    <div id="home" className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <SaasNavbar brandName="Billing RADIUS Cloud" onHomeHref={onHomeHref} />

      {/* HERO SECTION */}
      <section className="border-b border-slate-200 bg-white py-16 dark:border-slate-800 dark:bg-slate-900 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-4xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-3.5 py-1 text-xs font-bold tracking-wide text-teal-700 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-300">
              <Zap className="h-3.5 w-3.5" />
              SUBDOMAIN OTOMATIS SETELAH BAYAR • MULTI-MIKROTIK • AUTO-ISOLIR CoA
            </span>
            <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-5xl sm:leading-tight">
              Billing MikroTik, Isolir Otomatis, &amp; Voucher Hotspot dalam Satu Dashboard
            </h1>
            <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-slate-600 dark:text-slate-300 sm:text-lg">
              Kelola ribuan pelanggan PPPoE dan stok voucher tanpa ribet. Daftarkan ISP Anda, bayar
              otomatis via QRIS / Virtual Account, dan subdomain{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-sm font-semibold text-teal-700 dark:bg-slate-800 dark:text-teal-300">
                namaisp.{config.baseDomain}
              </code>{" "}
              langsung aktif dalam hitungan detik.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/daftar"
                className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-teal-700"
              >
                Daftar &amp; Buat Subdomain <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#harga"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-6 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Lihat Paket &amp; Harga
              </a>
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4 text-emerald-600" /> Support MikroTik ROS6 &amp; ROS7
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4 text-emerald-600" /> Generator Script &amp; IP Pool Anti-Konflik
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4 text-emerald-600" /> Integrasi Tripay, Fonnte &amp; NMS OLT
              </span>
            </div>
          </div>

          {/* Interactive Sample Dashboard Preview */}
          <div className="mx-auto mt-12 max-w-5xl overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 text-white shadow-xl dark:border-slate-700">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                <span>Pratinjau Panel Billing RADIUS • {config.baseDomain}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DEMO_TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDemoTab(t.id)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                      demoTab === t.id
                        ? "bg-teal-600 text-white"
                        : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-4 p-5">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {currentDemo.stats.map((s) => (
                  <div key={s.label} className="rounded-xl border border-slate-800 bg-slate-800/60 p-3">
                    <div className="text-[11px] text-slate-400">{s.label}</div>
                    <div className="tabular-nums mt-1 text-lg font-extrabold text-white">{s.value}</div>
                  </div>
                ))}
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-800">
                <table className="w-full text-left text-xs">
                  <tbody className="divide-y divide-slate-800">
                    {currentDemo.rows.map((r) => (
                      <tr key={r.col1}>
                        <td className="px-4 py-2.5 font-mono font-semibold text-teal-300">{r.col1}</td>
                        <td className="px-4 py-2.5 text-slate-300">{r.col2}</td>
                        <td className="tabular-nums px-4 py-2.5 font-mono text-slate-400">{r.col3}</td>
                        <td className="px-4 py-2.5 text-right">
                          <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                            {r.col4}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section id="fitur" className="py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <div className="text-xs font-bold uppercase tracking-widest text-teal-600 dark:text-teal-400">
              Fitur Lengkap Operasional ISP
            </div>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">
              Semua Kebutuhan Jaringan &amp; Penagihan dalam Satu Panel
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: ShieldCheck,
                title: "RADIUS & Auto-Isolir CoA",
                desc: "Autentikasi PPPoE, DHCP, dan Hotspot secara real-time lengkap dengan kick CoA 3799 otomatis saat jatuh tempo."
              },
              {
                icon: CreditCard,
                title: "Billing & Payment Gateway",
                desc: "Terbit tagihan otomatis bulanan/prorata, integrasi QRIS & Virtual Account Tripay, langsung membuka isolir saat lunas."
              },
              {
                icon: Ticket,
                title: "Voucher Hotspot Massal",
                desc: "Buat ribuan kode voucher sekaligus dengan 6 pilihan kombinasi karakter, template cetak custom, dan saldo mitra reseller."
              },
              {
                icon: Router,
                title: "Multi-Router & Auto Segment IP",
                desc: "Alokasi IP Active & IP Isolir berbeda tiap site agar seluruh ONT tetap bisa diremote tanpa konflik IP."
              },
              {
                icon: MessageSquare,
                title: "Notifikasi WhatsApp Otomatis",
                desc: "Kirim pengingat tagihan, info isolir, kode OTP portal pelanggan, dan kuitansi pembayaran otomatis via Fonnte."
              },
              {
                icon: MapPin,
                title: "Peta ODP, NMS & SNMP",
                desc: "Visualisasi lokasi pelanggan, okupansi port ODP/ODC, redaman Rx ONT dari GenieACS/NMS, dan status CPU router."
              },
              {
                icon: Globe,
                title: "Subdomain & Realm Fleksibel",
                desc: "Setiap ISP mendapat alamat subdomain terisolasi sendiri serta dukungan suffix @domain yang bisa diatur dari setting."
              },
              {
                icon: BarChart3,
                title: "Laporan Keuangan & Pajak ISP",
                desc: "Rekap pemasukan, kas operasional, komisi biller/reseller, serta perhitungan PPN dan BHP/USO dalam satu tempat."
              }
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-slate-200 bg-white p-6 transition hover:border-teal-300 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-600 dark:bg-teal-950/60 dark:text-teal-400">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-base font-bold text-slate-900 dark:text-white">{item.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="cara-kerja" className="border-y border-slate-200 bg-white py-16 dark:border-slate-800 dark:bg-slate-900 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <div className="text-xs font-bold uppercase tracking-widest text-teal-600 dark:text-teal-400">
              Alur Aktivasi Otomatis
            </div>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">
              Mulai Beroperasi dalam 4 Langkah Mudah
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: "01",
                title: "Pilih Paket & Nama Subdomain",
                desc: `Tentukan paket kapasitas lalu pilih alamat subdomain Anda sendiri (contoh: ispku.${config.baseDomain}).`
              },
              {
                step: "02",
                title: "Selesaikan Pembayaran",
                desc: "Pilih QRIS, Virtual Account, atau transfer bank untuk mengaktifkan pesanan seketika."
              },
              {
                step: "03",
                title: "Subdomain Aktif Otomatis",
                desc: "Dashboard & ruang kerja ISP Anda terbuat otomatis begitu pembayaran lunas tanpa menunggu admin."
              },
              {
                step: "04",
                title: "Hubungkan MikroTik & Jalan",
                desc: "Tambahkan router NAS, salin script otomatis ke Terminal Winbox, dan mulai kelola pelanggan."
              }
            ].map((s) => (
              <div key={s.step} className="rounded-2xl border border-slate-200 bg-slate-50 p-6 dark:border-slate-800 dark:bg-slate-950">
                <div className="font-mono text-2xl font-extrabold text-teal-600 dark:text-teal-400">{s.step}</div>
                <h3 className="mt-3 text-base font-bold text-slate-900 dark:text-white">{s.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* PRICING */}
      <section id="harga" className="py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <div className="text-xs font-bold uppercase tracking-widest text-teal-600 dark:text-teal-400">
              Paket &amp; Harga Layanan
            </div>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">
              Pilih Paket Sesuai Pertumbuhan Jaringan Anda
            </h2>
            <div className="mt-6 inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setCycle("MONTHLY")}
                className={`rounded-lg px-4 py-2 text-xs font-bold transition ${
                  cycle === "MONTHLY" ? "bg-teal-600 text-white" : "text-slate-600 dark:text-slate-300"
                }`}
              >
                Bulanan
              </button>
              <button
                type="button"
                onClick={() => setCycle("YEARLY")}
                className={`rounded-lg px-4 py-2 text-xs font-bold transition ${
                  cycle === "YEARLY" ? "bg-teal-600 text-white" : "text-slate-600 dark:text-slate-300"
                }`}
              >
                Tahunan (Gratis 2 Bulan)
              </button>
            </div>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-5">
            {config.plans.map((p) => {
              const displayPrice = cycle === "YEARLY" ? p.yearlyPrice : p.monthlyPrice;
              return (
                <div
                  key={p.slug}
                  className={`flex flex-col justify-between rounded-2xl border p-6 transition ${
                    p.popular
                      ? "border-teal-600 bg-white ring-2 ring-teal-600/20 dark:bg-slate-900"
                      : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-base font-extrabold text-slate-900 dark:text-white">{p.name}</h3>
                      {p.popular ? (
                        <span className="rounded-full bg-teal-600 px-2.5 py-0.5 text-[10px] font-bold uppercase text-white">
                          Populer
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{p.tagline}</p>

                    <div className="mt-5">
                      <div className="tabular-nums text-2xl font-extrabold text-slate-900 dark:text-white">
                        {fmtIdr(displayPrice)}
                      </div>
                      <div className="text-xs text-slate-500">
                        {cycle === "YEARLY" ? "per tahun (hemat 2 bulan)" : "per bulan"}
                      </div>
                    </div>

                    <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl bg-slate-50 p-2.5 text-center dark:bg-slate-950">
                      <div>
                        <div className="tabular-nums text-xs font-extrabold">{p.maxCustomers}</div>
                        <div className="text-[10px] text-slate-500">PPPoE</div>
                      </div>
                      <div>
                        <div className="tabular-nums text-xs font-extrabold">
                          {(p.maxVouchers / 1000).toFixed(0)}rb
                        </div>
                        <div className="text-[10px] text-slate-500">Voucher</div>
                      </div>
                      <div>
                        <div className="tabular-nums text-xs font-extrabold">{p.activeSessions}</div>
                        <div className="text-[10px] text-slate-500">Sesi</div>
                      </div>
                    </div>

                    <ul className="mt-5 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                      {p.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <Link
                    href={`/daftar?plan=${p.slug}&cycle=${cycle}`}
                    className={`mt-6 block rounded-xl py-2.5 text-center text-xs font-bold transition ${
                      p.popular
                        ? "bg-teal-600 text-white hover:bg-teal-700"
                        : "bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700"
                    }`}
                  >
                    Pilih Paket &amp; Daftar
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="border-t border-slate-200 bg-white py-16 dark:border-slate-800 dark:bg-slate-900 sm:py-20">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <div className="text-xs font-bold uppercase tracking-widest text-teal-600 dark:text-teal-400">
              Pertanyaan Umum
            </div>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">
              Tanya Jawab Seputar Layanan
            </h2>
          </div>

          <div className="mt-8 space-y-3">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div
                  key={item.q}
                  className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-bold text-slate-900 dark:text-white"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 transition-transform ${isOpen ? "rotate-180" : ""}`}
                    />
                  </button>
                  {isOpen ? (
                    <div className="border-t border-slate-200 px-5 py-4 text-sm leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-300">
                      {item.a}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* CTA BANNER & FOOTER */}
      <section className="bg-teal-700 py-14 text-white">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-6 px-4 text-center sm:px-6 lg:flex-row lg:text-left">
          <div>
            <h2 className="text-2xl font-extrabold">Siap Mengotomasi Billing &amp; RADIUS ISP Anda?</h2>
            <p className="mt-1 text-sm text-teal-100">
              Buat subdomain khusus bisnis Anda dan mulai kelola MikroTik secara terpusat hari ini.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/daftar"
              className="rounded-xl bg-white px-6 py-3 text-sm font-bold text-teal-800 shadow-sm transition hover:bg-teal-50"
            >
              Daftar Sekarang
            </Link>
            <Link
              href={waHref}
              className="rounded-xl border border-teal-400 px-6 py-3 text-sm font-bold text-white transition hover:bg-teal-600"
            >
              Konsultasi WhatsApp
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-white py-10 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6 lg:px-8">
          <div className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
            <Activity className="h-4 w-4 text-teal-600" />
            <span>Billing RADIUS Cloud • {config.baseDomain}</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/panduan" className="hover:text-teal-600">
              Panduan Setup
            </Link>
            <Link href="/daftar" className="hover:text-teal-600">
              Pendaftaran ISP
            </Link>
            <Link href="/portal" className="hover:text-teal-600">
              Portal Pelanggan
            </Link>
            <Link href="/login" className="hover:text-teal-600">
              Login Admin
            </Link>
          </div>
          <div className="flex items-center gap-1">
            <Users className="h-3.5 w-3.5" />
            <span>© {new Date().getFullYear()} Billing ISP Automation</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
