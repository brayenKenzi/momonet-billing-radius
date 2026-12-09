"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  Globe,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
  User
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { BrandMark, usePublicBranding } from "@/components/BrandMark";
import { BannerNotice, Button, Input } from "@/components/ui/primitives";

interface HealthState {
  status: string;
  services: { billingDb: boolean; radiusDb: boolean; redis: boolean };
}

export default function LoginPage() {
  const router = useRouter();
  const branding = usePublicBranding();
  const [username, setUsername] = useState("superadmin");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [dark, setDark] = useState(false);
  const [health, setHealth] = useState<HealthState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem("br_theme");
    if (saved === "dark") {
      document.documentElement.classList.add("dark");
      setDark(true);
    }
    fetch("/api/health", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((h) => {
        if (h) setHealth(h);
      })
      .catch(() => null);
  }, []);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("br_theme", next ? "dark" : "light");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password })
      });
      localStorage.setItem("br_token", res.token);
      router.push("/home");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login gagal");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] lg:grid lg:grid-cols-12">
      {/* Panel Kiri: Identitas ISP & Telemetri Engine (Desktop) */}
      <aside className="hidden flex-col justify-between bg-slate-900 p-10 text-slate-100 lg:col-span-5 lg:flex">
        <div className="space-y-8">
          <div className="flex items-center gap-3.5">
            <BrandMark branding={branding} size="lg" />
            <div className="min-w-0">
              <h2 className="truncate text-xl font-bold tracking-tight text-white">
                {branding.companyName}
              </h2>
              <p className="truncate text-xs font-medium text-teal-300">
                {branding.companySlogan}
              </p>
            </div>
          </div>

          <div className="space-y-3 border-t border-slate-800 pt-8">
            <div className="inline-flex items-center gap-2 rounded-full border border-teal-500/30 bg-teal-500/10 px-3 py-1 text-xs font-semibold text-teal-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Billing ISP &amp; FreeRADIUS Control Center
            </div>
            <h1 className="text-balance text-2xl font-bold leading-snug text-white">
              Kendali penuh pelanggan PPPoE, Hotspot Voucher, FTTH, dan Penagihan Otomatis.
            </h1>
            <p className="text-pretty text-sm leading-relaxed text-slate-400">
              Terintegrasi langsung dengan MikroTik CoA/PoD, WhatsApp Fonnte, Payment Gateway
              Tripay, GenieACS TR-069, dan LibreQoS.
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="mb-3 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
              <span className="flex items-center gap-1.5">
                <Activity className="h-3.5 w-3.5 text-teal-400" />
                Status Engine Server
              </span>
              <span className="text-emerald-400">
                {health?.status === "ok" ? "Online" : "Memeriksa..."}
              </span>
            </div>
            <div className="space-y-2 text-xs">
              {[
                { label: "Billing PostgreSQL", ok: health?.services.billingDb },
                { label: "FreeRADIUS SQL Core", ok: health?.services.radiusDb },
                { label: "BullMQ Queue Redis", ok: health?.services.redis }
              ].map((item) => (
                <div key={item.label} className="flex items-center justify-between text-slate-300">
                  <span className="flex items-center gap-2">
                    <Database className="h-3.5 w-3.5 text-slate-500" />
                    {item.label}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 font-medium ${
                      item.ok ? "text-emerald-400" : "text-slate-500"
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {item.ok ? "Siap" : "—"}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <Link
            href="/portal"
            className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-800/60 px-4 py-3 text-xs font-medium text-slate-200 transition-colors duration-150 hover:border-teal-500/50 hover:bg-slate-800"
          >
            <span className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-teal-400" />
              Masuk sebagai Pelanggan? Buka Portal Pelanggan
            </span>
            <ArrowRight className="h-4 w-4 text-slate-400" />
          </Link>
        </div>
      </aside>

      {/* Panel Kanan: Form Login Terfokus */}
      <main className="relative flex min-h-screen flex-col items-center justify-center p-6 sm:p-10 lg:col-span-7">
        <div className="absolute right-4 top-4 flex items-center gap-2 sm:right-6 sm:top-6">
          <Link
            href="/portal"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors duration-150 hover:bg-slate-50 lg:hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Globe className="h-3.5 w-3.5 text-teal-600" />
            Portal Pelanggan
          </Link>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Ubah Tema Terang/Gelap"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors duration-150 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>

        <div className="animate-dash-in w-full max-w-md space-y-6">
          {/* Header Branding Dinamis (terlihat jelas di mobile maupun desktop) */}
          <div className="flex items-center gap-3.5">
            <BrandMark branding={branding} size="md" />
            <div className="min-w-0">
              <div className="truncate text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
                {branding.companyName}
              </div>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {branding.companySlogan}
              </p>
            </div>
          </div>

          {/* Concentric Card Surface */}
          <div className="rounded-2xl border border-slate-200 bg-white p-2 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="rounded-xl border border-slate-100 bg-white p-6 dark:border-slate-800/80 dark:bg-slate-900">
              <div className="mb-5">
                <h2 className="text-balance text-lg font-bold text-slate-900 dark:text-slate-100">
                  Masuk Panel Administrator
                </h2>
                <p className="text-pretty mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Masukkan kredensial akun operator atau administrator terdaftar.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {error ? <BannerNotice type="error" message={error} /> : null}

                <div className="relative">
                  <Input
                    label="Username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Username admin"
                    autoComplete="username"
                    required
                  />
                  <User className="pointer-events-none absolute right-3 top-9 h-4 w-4 text-slate-400" />
                </div>

                <div className="relative">
                  <Input
                    label="Password"
                    type={showPass ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete="current-password"
                    className="pr-11"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((s) => !s)}
                    aria-label={showPass ? "Sembunyikan password" : "Lihat password"}
                    className="absolute right-1 top-[26px] flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 transition-colors duration-150 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                  </button>
                </div>

                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? "Memverifikasi..." : "Masuk ke Dashboard"}
                </Button>
              </form>
            </div>
          </div>

          <p className="text-center text-xs text-slate-500 dark:text-slate-400">
            &copy; {new Date().getFullYear()} {branding.companyName} · Billing ISP &amp; RADIUS
          </p>
        </div>
      </main>
    </div>
  );
}
