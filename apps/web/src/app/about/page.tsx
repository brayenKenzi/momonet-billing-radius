"use client";

import React from "react";
import Link from "next/link";
import {
  BellRing,
  CreditCard,
  Globe,
  MessageCircle,
  ShieldCheck,
  Users
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { BrandMark, usePublicBranding } from "@/components/BrandMark";
import { StatusBadge, Surface } from "@/components/ui/primitives";

function normalizeWaUrl(phone: string): string | null {
  const digits = phone.replace(/[^0-9]/g, "");
  if (!digits) return null;
  const intl = digits.startsWith("0") ? `62${digits.slice(1)}` : digits;
  return `https://wa.me/${intl}`;
}

export default function AboutPage() {
  const branding = usePublicBranding();
  const waUrl = normalizeWaUrl(branding.csWhatsapp);

  const features = [
    {
      title: "Manajemen Pelanggan",
      desc: "Kelola data pelanggan, paket layanan, status koneksi, serta riwayat berlangganan dalam satu tempat.",
      icon: Users,
      tone: "bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400"
    },
    {
      title: "Tagihan & Pembayaran",
      desc: "Penerbitan tagihan otomatis bulanan, pembayaran online QRIS / Virtual Account, serta kuitansi siap cetak.",
      icon: CreditCard,
      tone: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400"
    },
    {
      title: "Portal Pelanggan Mandiri",
      desc: "Pelanggan dapat mengecek tagihan, top-up saldo, mengatur Wi-Fi rumah, dan membuat laporan gangguan kapan saja.",
      icon: Globe,
      tone: "bg-teal-50 text-teal-600 dark:bg-teal-500/10 dark:text-teal-400"
    },
    {
      title: "Notifikasi & Dukungan",
      desc: "Pengingat tagihan otomatis via WhatsApp dan pemantauan tiket penanganan tim lapangan secara terstruktur.",
      icon: BellRing,
      tone: "bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400"
    }
  ];

  return (
    <AppShell
      title="Tentang Layanan"
      subtitle={`Informasi layanan dan portal manajemen pelanggan ${branding.companyName}.`}
    >
      <div className="space-y-6">
        <Surface className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <BrandMark branding={branding} size="lg" />
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {branding.companyName}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {branding.companySlogan}
                </p>
              </div>
            </div>
            <StatusBadge tone="emerald">
              <ShieldCheck className="h-3.5 w-3.5" /> v1.0.0
            </StatusBadge>
          </div>
        </Surface>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {features.map((f) => {
            const Icon = f.icon;
            return (
              <Surface key={f.title} className="flex items-start gap-4 p-5">
                <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${f.tone}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{f.title}</h3>
                  <p className="text-pretty mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {f.desc}
                  </p>
                </div>
              </Surface>
            );
          })}
        </div>

        <Surface className="flex flex-wrap items-center justify-between gap-3 p-5 text-xs">
          <span className="text-slate-600 dark:text-slate-300">
            Butuh bantuan layanan atau akses portal pelanggan?
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/portal"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Globe className="h-3.5 w-3.5 text-teal-600" /> Buka Portal Pelanggan
            </Link>
            {waUrl ? (
              <a
                href={waUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 font-semibold text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-3.5 w-3.5" /> Hubungi CS WhatsApp
              </a>
            ) : null}
          </div>
        </Surface>
      </div>
    </AppShell>
  );
}
