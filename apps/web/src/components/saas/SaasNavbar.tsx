"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ChevronDown, Menu, Radio, X } from "lucide-react";

const FEATURE_SUBMENUS = [
  {
    title: "RADIUS Server & Auto-Isolir",
    desc: "Autentikasi PPPoE/Hotspot real-time + isolir otomatis via CoA 3799.",
    href: "/promo#fitur"
  },
  {
    title: "Billing & Invoice Bulanan",
    desc: "Tagihan otomatis prorata, kupon, PPN/BHP/USO & pengingat jatuh tempo.",
    href: "/promo#fitur"
  },
  {
    title: "Voucher Hotspot & Reseller",
    desc: "Generate 7.500+ voucher dalam hitungan detik, cetak massal & dompet mitra.",
    href: "/promo#fitur"
  },
  {
    title: "Peta ODP, SNMP & NMS",
    desc: "Monitoring redaman ONT, status port OLT, dan performa CPU MikroTik.",
    href: "/promo#fitur"
  }
];

export function SaasNavbar({
  brandName = "Billing RADIUS Cloud",
  onHomeHref = "/"
}: {
  brandName?: string;
  onHomeHref?: string;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [featOpen, setFeatOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/95">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href={onHomeHref} className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-600 text-white shadow-sm">
            <Radio className="h-5 w-5" />
          </span>
          <div>
            <div className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white">
              {brandName}
            </div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-teal-600 dark:text-teal-400">
              ISP Automation &amp; Cloud RADIUS
            </div>
          </div>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300 lg:flex">
          <Link href={`${onHomeHref}#home`} className="hover:text-teal-600 dark:hover:text-teal-400">
            Beranda
          </Link>

          <div
            className="relative"
            onMouseEnter={() => setFeatOpen(true)}
            onMouseLeave={() => setFeatOpen(false)}
          >
            <button
              type="button"
              onClick={() => setFeatOpen((v) => !v)}
              className="inline-flex items-center gap-1 py-2 hover:text-teal-600 dark:hover:text-teal-400"
            >
              <span>Fitur</span>
              <ChevronDown className="h-4 w-4 opacity-70" />
            </button>
            {featOpen ? (
              <div className="absolute left-0 top-full w-80 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-800 dark:bg-slate-900">
                {FEATURE_SUBMENUS.map((item) => (
                  <Link
                    key={item.title}
                    href={item.href}
                    onClick={() => setFeatOpen(false)}
                    className="block rounded-xl p-3 transition hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <div className="text-xs font-bold text-slate-900 dark:text-white">{item.title}</div>
                    <div className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      {item.desc}
                    </div>
                  </Link>
                ))}
              </div>
            ) : null}
          </div>

          <Link href={`${onHomeHref}#cara-kerja`} className="hover:text-teal-600 dark:hover:text-teal-400">
            Cara Kerja
          </Link>
          <Link href={`${onHomeHref}#harga`} className="hover:text-teal-600 dark:hover:text-teal-400">
            Paket &amp; Harga
          </Link>
          <Link href="/panduan" className="hover:text-teal-600 dark:hover:text-teal-400">
            Panduan
          </Link>
          <Link href={`${onHomeHref}#faq`} className="hover:text-teal-600 dark:hover:text-teal-400">
            Tanya Jawab
          </Link>
        </nav>

        <div className="hidden items-center gap-3 lg:flex">
          <Link
            href="/login"
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Login
          </Link>
          <Link
            href="/daftar"
            className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-700"
          >
            Daftar Sekarang
          </Link>
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-200 lg:hidden"
          aria-label="Toggle Menu"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen ? (
        <div className="border-t border-slate-200 bg-white px-4 py-4 dark:border-slate-800 dark:bg-slate-950 lg:hidden">
          <div className="space-y-2 text-sm font-medium">
            <Link href={`${onHomeHref}#home`} onClick={() => setMobileOpen(false)} className="block rounded-lg px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800">
              Beranda
            </Link>
            <div className="rounded-xl border border-slate-200 p-2 dark:border-slate-800">
              <div className="px-2 pb-1 text-xs font-bold uppercase text-slate-400">Sub Menu Fitur</div>
              {FEATURE_SUBMENUS.map((f) => (
                <Link
                  key={f.title}
                  href={f.href}
                  onClick={() => setMobileOpen(false)}
                  className="block rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {f.title}
                </Link>
              ))}
            </div>
            <Link href={`${onHomeHref}#cara-kerja`} onClick={() => setMobileOpen(false)} className="block rounded-lg px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800">
              Cara Kerja
            </Link>
            <Link href={`${onHomeHref}#harga`} onClick={() => setMobileOpen(false)} className="block rounded-lg px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800">
              Paket &amp; Harga
            </Link>
            <Link href="/panduan" onClick={() => setMobileOpen(false)} className="block rounded-lg px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800">
              Panduan Setup
            </Link>
            <Link href={`${onHomeHref}#faq`} onClick={() => setMobileOpen(false)} className="block rounded-lg px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800">
              Tanya Jawab
            </Link>
            <div className="grid grid-cols-2 gap-2 pt-2">
              <Link
                href="/login"
                onClick={() => setMobileOpen(false)}
                className="rounded-xl border border-slate-200 py-2.5 text-center font-semibold dark:border-slate-700"
              >
                Login
              </Link>
              <Link
                href="/daftar"
                onClick={() => setMobileOpen(false)}
                className="rounded-xl bg-teal-600 py-2.5 text-center font-semibold text-white"
              >
                Daftar Sekarang
              </Link>
            </div>
          </div>
        </div>
      ) : null}
    </header>
  );
}
