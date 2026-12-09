"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  CreditCard,
  Droplets,
  Eye,
  EyeOff,
  FileText,
  Gamepad2,
  Home,
  Info,
  LifeBuoy,
  LogOut,
  MessageCircle,
  Phone,
  Plus,
  Printer,
  RefreshCw,
  Router,
  ShieldCheck,
  Smartphone,
  User,
  Wallet,
  Wifi,
  Zap
} from "lucide-react";
import { BrandMark, usePublicBranding } from "@/components/BrandMark";
import {
  BannerNotice,
  Button,
  Input,
  Modal,
  Select,
  StatusBadge,
  Surface
} from "@/components/ui/primitives";
import { fmtDate, fmtDateTime, fmtRp } from "@/lib/api";

interface PortalSub {
  id: string;
  serviceNumber: string;
  username: string;
  serviceCategory: string;
  billingType: string;
  status: string;
  installDate: string;
  isolateDate: string | null;
  installAddress: string;
  isOnline: boolean;
  activeIp: string | null;
  nas?: { name: string };
  profile: { name: string; price: number };
}

interface PortalInvoice {
  id: string;
  invoiceNumber: string;
  totalAmount: number;
  status: string;
  dueDate: string;
  paidAt: string | null;
}

interface PortalTicket {
  id: string;
  ticketNumber: string;
  title: string;
  priority: string;
  status: string;
  createdAt: string;
  replies?: Array<{ id: string; senderName: string; senderType: string; message: string; createdAt: string }>;
}

interface PortalTopup {
  id: string;
  merchantRef: string;
  externalRef: string;
  channel: string;
  channelName: string | null;
  payCode: string | null;
  checkoutUrl: string | null;
  amount: number;
  status: string;
  createdAt: string;
  paidAt: string | null;
}

interface PortalLedger {
  id: string;
  type: string;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  reference: string | null;
  description: string;
  createdAt: string;
}

interface PortalDashboard {
  infoBanner: string;
  companyName: string;
  companySlogan: string;
  companyLogoUrl: string | null;
  csWhatsapp: string;
  hasPpobTripay: boolean;
  customer: {
    id: string;
    customerCode: string;
    name: string;
    phone: string;
    email: string | null;
    address: string;
    walletBalance: number;
  };
  subscriptions: PortalSub[];
  invoices: PortalInvoice[];
  tickets: PortalTicket[];
  topups: PortalTopup[];
  walletLedger: PortalLedger[];
}

interface WifiDevice {
  serviceNumber: string;
  deviceId: string;
  manufacturer: string;
  productClass: string;
  rxPower: number | null;
  uptimeSec: number | null;
  ssid24: string | null;
  ssid5: string | null;
  online: boolean;
}

interface PayChannel {
  code: string;
  name: string;
  group: string;
  active: boolean;
}

type PortalTab = "dashboard" | "topup" | "invoices" | "wifi" | "tickets" | "account";

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtUptime(sec: number | null): string {
  if (sec === null || sec < 0) return "-";
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d} hari ${h} jam`;
  if (h > 0) return `${h} jam ${m} menit`;
  return `${m} menit`;
}

function normalizeWaUrl(phone: string): string | null {
  const digits = phone.replace(/[^0-9]/g, "");
  if (!digits) return null;
  const intl = digits.startsWith("0") ? `62${digits.slice(1)}` : digits;
  return `https://wa.me/${intl}`;
}

export default function PortalPelangganPage() {
  const branding = usePublicBranding();
  const [token, setToken] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<PortalTab>("dashboard");
  const [clock, setClock] = useState("");

  // Login states
  const [identifier, setIdentifier] = useState("");
  const [otp, setOtp] = useState("");
  const [loginPass, setLoginPass] = useState("");
  const [showLoginPass, setShowLoginPass] = useState(false);

  // Portal data
  const [data, setData] = useState<PortalDashboard | null>(null);
  const [wifiDevices, setWifiDevices] = useState<WifiDevice[]>([]);
  const [ppobChannels, setPpobChannels] = useState<PayChannel[]>([]);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // Modals & forms
  const [detailSub, setDetailSub] = useState<PortalSub | null>(null);
  const [channelCode, setChannelCode] = useState("QRIS");
  const [topupAmount, setTopupAmount] = useState("50000");
  const [topupChannel, setTopupChannel] = useState("QRIS");
  const [topupLoading, setTopupLoading] = useState(false);

  // Wi-Fi form states
  const [ssid24Map, setSsid24Map] = useState<Record<string, string>>({});
  const [pass24Map, setPass24Map] = useState<Record<string, string>>({});
  const [showPass24Map, setShowPass24Map] = useState<Record<string, boolean>>({});
  const [ssid5Map, setSsid5Map] = useState<Record<string, string>>({});
  const [pass5Map, setPass5Map] = useState<Record<string, string>>({});
  const [showPass5Map, setShowPass5Map] = useState<Record<string, boolean>>({});

  // Ticket modal
  const [ticketModalOpen, setTicketModalOpen] = useState(false);
  const [ticketForm, setTicketForm] = useState({
    serviceNumber: "",
    priority: "MEDIUM",
    title: "",
    description: "",
    address: "",
    phone: ""
  });

  // Profile form
  const [profileForm, setProfileForm] = useState({ phone: "", email: "", address: "" });

  const clientFetch = async <T,>(url: string, init?: RequestInit): Promise<T> => {
    const res = await fetch(url, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      }
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((j as { error?: string }).error || "Request gagal");
    return j as T;
  };

  useEffect(() => {
    const saved = localStorage.getItem("br_client_token");
    if (saved) setToken(saved);
  }, []);

  useEffect(() => {
    const updateClock = () => {
      setClock(
        `${new Date().toLocaleDateString("id-ID", { timeZone: "Asia/Makassar" })} ${new Date().toLocaleTimeString(
          "id-ID",
          { timeZone: "Asia/Makassar", hour12: false }
        )} WITA`
      );
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  const loadDashboard = async (t: string) => {
    const res = await fetch("/api/rest/v1/client/dashboard", {
      headers: { Authorization: `Bearer ${t}` },
      cache: "no-store"
    });
    if (!res.ok) {
      localStorage.removeItem("br_client_token");
      setToken(null);
      return;
    }
    const payload = (await res.json()) as PortalDashboard;
    setData(payload);
    setProfileForm({
      phone: payload.customer.phone,
      email: payload.customer.email || "",
      address: payload.customer.address
    });
    setTicketForm((prev) => ({
      ...prev,
      phone: prev.phone || payload.customer.phone,
      address: prev.address || payload.customer.address,
      serviceNumber: prev.serviceNumber || payload.subscriptions[0]?.serviceNumber || ""
    }));

    const [wRes, chRes] = await Promise.all([
      fetch("/api/rest/v1/client/wifi", { headers: { Authorization: `Bearer ${t}` } }).catch(() => null),
      fetch("/api/rest/v1/client/topup/channels", { headers: { Authorization: `Bearer ${t}` } }).catch(
        () => null
      )
    ]);

    if (wRes?.ok) {
      const w = (await wRes.json()) as { devices?: WifiDevice[] };
      const list = w.devices || [];
      setWifiDevices(list);
      const init24: Record<string, string> = {};
      const init5: Record<string, string> = {};
      for (const dev of list) {
        init24[dev.serviceNumber] = dev.ssid24 || "";
        init5[dev.serviceNumber] = dev.ssid5 || "";
      }
      setSsid24Map((prev) => ({ ...init24, ...prev }));
      setSsid5Map((prev) => ({ ...init5, ...prev }));
    }

    if (chRes?.ok) {
      const ch = (await chRes.json()) as PayChannel[];
      if (Array.isArray(ch) && ch.length > 0) {
        setPpobChannels(ch.filter((c) => c.active !== false));
        if (!ch.some((c) => c.code === topupChannel)) setTopupChannel(ch[0].code);
      }
    }
  };

  useEffect(() => {
    if (token) loadDashboard(token);
  }, [token]);

  const handleRequestOtp = async () => {
    setNotice(null);
    try {
      await clientFetch("/api/rest/v1/client/request-otp", {
        method: "POST",
        body: JSON.stringify({ identifier })
      });
      setNotice({ type: "success", message: "Kode OTP 6 digit telah dikirim ke WhatsApp Anda." });
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal kirim OTP" });
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    try {
      const res = await clientFetch<{ token: string }>("/api/rest/v1/client/login", {
        method: "POST",
        body: JSON.stringify({
          identifier,
          otp: otp || undefined,
          password: loginPass || undefined
        })
      });
      localStorage.setItem("br_client_token", res.token);
      setToken(res.token);
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Login gagal" });
    }
  };

  const handlePayTripay = async (invoiceId: string) => {
    setNotice(null);
    try {
      const tx = await clientFetch<{ payCode?: string; checkoutUrl?: string }>(
        `/api/rest/v1/client/tagihan/${invoiceId}/pay`,
        { method: "POST", body: JSON.stringify({ channelCode }) }
      );
      if (tx.checkoutUrl) window.open(tx.checkoutUrl, "_blank");
      setNotice({
        type: "success",
        message: `Kode Pembayaran Tripay Tagihan: ${tx.payCode || "Buka tab checkout"}`
      });
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal bayar Tripay" });
    }
  };

  const handleTopupTripay = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setTopupLoading(true);
    try {
      const tx = await clientFetch<PortalTopup>("/api/rest/v1/client/topup", {
        method: "POST",
        body: JSON.stringify({
          amount: Number(topupAmount),
          channelCode: topupChannel
        })
      });
      if (tx.checkoutUrl) window.open(tx.checkoutUrl, "_blank");
      setNotice({
        type: "success",
        message: `Invoice Top-Up Saldo ${fmtRp(tx.amount)} dibuat! Kode Bayar: ${tx.payCode || tx.externalRef}`
      });
      if (token) loadDashboard(token);
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal membuat Top-Up" });
    } finally {
      setTopupLoading(false);
    }
  };

  const handleChangeWifi = async (serviceNumber: string, band: "2.4" | "5") => {
    setNotice(null);
    const ssid = band === "2.4" ? ssid24Map[serviceNumber] : ssid5Map[serviceNumber];
    const password = band === "2.4" ? pass24Map[serviceNumber] : pass5Map[serviceNumber];
    try {
      await clientFetch(`/api/rest/v1/client/wifi/${serviceNumber}`, {
        method: "POST",
        body: JSON.stringify({ band, ssid: ssid || undefined, password: password || undefined })
      });
      setNotice({
        type: "success",
        message: `Perubahan Wi-Fi ${band} GHz dikirim ke ONT. Tunggu ±20 detik agar modem menerapkan.`
      });
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal update Wi-Fi" });
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    try {
      await clientFetch("/api/rest/v1/client/tiket", {
        method: "POST",
        body: JSON.stringify(ticketForm)
      });
      setTicketModalOpen(false);
      setTicketForm((prev) => ({ ...prev, title: "", description: "" }));
      setNotice({ type: "success", message: "Laporan gangguan berhasil dikirim ke tim teknisi." });
      if (token) loadDashboard(token);
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal kirim tiket" });
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    try {
      await clientFetch("/api/rest/v1/client/profile", {
        method: "PUT",
        body: JSON.stringify(profileForm)
      });
      setNotice({ type: "success", message: "Data profil akun Anda berhasil diperbarui." });
      if (token) loadDashboard(token);
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal update profil" });
    }
  };

  const handlePrintReceipt = (inv: PortalInvoice) => {
    const w = window.open("", "_blank", "width=480,height=600");
    if (!w) return;
    w.document.write(`<html><body style="font-family:sans-serif;padding:24px;max-width:420px;margin:auto;">
      <h2 style="margin:0;">${escapeHtml(data?.companyName || branding.companyName)}</h2>
      <p style="color:#64748b;font-size:12px;margin-top:4px;">Kuitansi Tagihan Internet Pelanggan</p><hr/>
      <p><b>No. Invoice:</b> ${escapeHtml(inv.invoiceNumber)}</p>
      <p><b>Pelanggan:</b> ${escapeHtml(data?.customer.name || "-")}</p>
      <p><b>Jatuh Tempo:</b> ${escapeHtml(fmtDate(inv.dueDate))}</p>
      <p><b>Status:</b> ${escapeHtml(inv.status)}</p>
      <p style="font-size:18px;"><b>Total:</b> ${escapeHtml(fmtRp(inv.totalAmount))}</p><hr/>
      <p style="font-size:11px;color:#64748b;">Dicetak dari Portal Pelanggan</p>
      <script>window.print();</script></body></html>`);
    w.document.close();
  };

  // === LOGIN PORTAL PELANGGAN ===
  if (!token) {
    const mode = branding.portalLoginMode || "NO_PASS_WEB_OTP";
    const waLink = normalizeWaUrl(branding.csWhatsapp);
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-4 dark:bg-slate-950">
        <div className="animate-dash-in w-full max-w-md space-y-6">
          <div className="flex flex-col items-center text-center">
            <BrandMark branding={branding} size="lg" />
            <h1 className="mt-3 text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              {branding.companyName}
            </h1>
            <p className="mt-1 text-xs font-medium text-teal-600 dark:text-teal-400">
              Portal Pelanggan Self-Service &amp; PPOB
            </p>
            <p className="text-pretty mt-1 text-xs text-slate-500 dark:text-slate-400">
              Cek tagihan, top-up saldo, kelola Wi-Fi rumah, dan lapor gangguan kapan saja.
            </p>
          </div>

          <Surface className="p-6">
            <form onSubmit={handleLogin} className="space-y-4">
              {notice ? <BannerNotice type={notice.type} message={notice.message} /> : null}
              <Input
                label="Nomor WhatsApp atau No. Layanan *"
                placeholder="081234567890 atau 2600..."
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                required
              />

              {mode === "REQUIRE_PASS_ALL" ? (
                <div className="relative">
                  <Input
                    label="Password Internet *"
                    type={showLoginPass ? "text" : "password"}
                    placeholder="Password PPPoE Anda"
                    value={loginPass}
                    onChange={(e) => setLoginPass(e.target.value)}
                    className="pr-11"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPass((s) => !s)}
                    className="absolute right-1 top-[26px] flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:text-slate-700"
                    aria-label="Lihat password"
                  >
                    {showLoginPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              ) : mode === "NO_PASS_WEB_OTP" || mode === "NO_PASS_API_ONLY" ? (
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <Input
                      label="Kode OTP WhatsApp *"
                      placeholder="6 digit OTP"
                      value={otp}
                      onChange={(e) => setOtp(e.target.value)}
                      required
                    />
                  </div>
                  <Button type="button" variant="secondary" onClick={handleRequestOtp}>
                    Minta OTP
                  </Button>
                </div>
              ) : null}

              <Button type="submit" className="w-full">
                Masuk ke Portal Pelanggan
              </Button>
            </form>
          </Surface>

          <div className="flex items-center justify-between text-xs text-slate-500">
            <Link href="/login" className="hover:text-teal-600">
              Login Admin / Operator &rarr;
            </Link>
            {waLink ? (
              <a
                href={waLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-emerald-600 hover:underline"
              >
                <MessageCircle className="h-3.5 w-3.5" /> Hubungi CS WhatsApp
              </a>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  // === PORTAL DASHBOARD PELANGGAN (DESKTOP SIDEBAR + MOBILE BOTTOM BAR) ===
  const portalBranding = {
    companyName: data?.companyName || branding.companyName,
    companyLogoUrl: data?.companyLogoUrl ?? branding.companyLogoUrl
  };
  const waCsUrl = normalizeWaUrl(data?.csWhatsapp || branding.csWhatsapp);
  const unpaidInvoices = (data?.invoices || []).filter((i) => i.status !== "PAID");
  const initialLetter = (data?.customer.name || "P").slice(0, 1).toUpperCase();

  const navTabs: Array<{ id: PortalTab; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "dashboard", label: "Dashboard", shortLabel: "Home", icon: Home },
    { id: "topup", label: "Top-Up & PPOB", shortLabel: "Top-Up", icon: Wallet },
    { id: "invoices", label: "Riwayat Tagihan", shortLabel: "Tagihan", icon: FileText },
    { id: "wifi", label: "Kelola Wi-Fi", shortLabel: "Wi-Fi", icon: Wifi },
    { id: "tickets", label: "Tiket Helpdesk", shortLabel: "Tiket", icon: LifeBuoy },
    { id: "account", label: "Akun Saya", shortLabel: "Akun", icon: User }
  ];

  const handleLogout = () => {
    localStorage.removeItem("br_client_token");
    setToken(null);
    setData(null);
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-20 text-slate-900 md:flex md:pb-0 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white md:flex dark:border-slate-800 dark:bg-slate-900">
        <div className="flex h-16 items-center gap-3 border-b border-slate-200 px-5 dark:border-slate-800">
          <BrandMark branding={portalBranding} size="sm" />
          <div className="min-w-0">
            <div className="truncate text-sm font-bold">{portalBranding.companyName}</div>
            <div className="truncate text-[11px] text-slate-500">Portal Pelanggan</div>
          </div>
        </div>
        <div className="px-4 pt-4 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Main Menu
        </div>
        <nav className="flex-1 space-y-1 p-3">
          {navTabs.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-sm font-medium transition-colors duration-150 ${
                  active
                    ? "bg-blue-600 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="border-t border-slate-200 p-3 dark:border-slate-800">
          <button
            type="button"
            onClick={handleLogout}
            className="flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-rose-600 transition-colors duration-150 hover:bg-rose-50 dark:hover:bg-rose-950/30"
          >
            <LogOut className="h-4 w-4" />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur md:px-8 dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex items-center gap-2.5 md:hidden">
            <BrandMark branding={portalBranding} size="sm" />
            <span className="truncate text-sm font-bold">{portalBranding.companyName}</span>
          </div>
          <div className="tabular-nums hidden items-center gap-2 text-xs text-slate-500 md:flex">
            <Clock className="h-3.5 w-3.5 text-teal-600" />
            <span>{clock || "Memuat jam..."}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("topup")}
              className="tabular-nums inline-flex h-9 items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-bold text-blue-700 transition-colors duration-150 hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-950/40 dark:text-blue-300"
            >
              <Wallet className="h-3.5 w-3.5" />
              {fmtRp(data?.customer.walletBalance ?? 0)}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-rose-600 px-3 text-xs font-semibold text-white transition-colors duration-150 hover:bg-rose-700 md:hidden"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl space-y-5 p-4 md:p-8">
          {notice ? <BannerNotice type={notice.type} message={notice.message} /> : null}

          {/* Header Back Pill untuk sub-halaman (mirip RLRadius) */}
          {activeTab !== "dashboard" ? (
            <button
              type="button"
              onClick={() => setActiveTab("dashboard")}
              className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-bold text-blue-700 transition-colors duration-150 hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-950/40 dark:text-blue-300"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Kembali ke Dashboard</span>
            </button>
          ) : null}

          {/* VIEW 1: DASHBOARD */}
          {activeTab === "dashboard" ? (
            <div className="space-y-6">
              {/* Greeting Hero */}
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-600 text-lg font-bold text-white shadow-sm">
                  {initialLetter}
                </div>
                <div>
                  <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    Halo, {data?.customer.name || "Pelanggan"}
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Pantau perangkat, tagihan, saldo PPOB, tiket, dan layanan Anda di sini.
                  </p>
                </div>
              </div>

              {/* Banner Info ISP */}
              {data?.infoBanner ? (
                <div className="flex items-start gap-3 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-xs text-sky-900 dark:border-sky-500/30 dark:bg-sky-950/30 dark:text-sky-200">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
                  <p className="text-pretty leading-relaxed">{data.infoBanner}</p>
                </div>
              ) : null}

              {/* Kartu Dompet Saldo PPOB (Solid Color, Siap Top-Up Tripay Merchant 2) */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-blue-700 bg-blue-600 p-5 text-white shadow-sm">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-100">
                    <Wallet className="h-4 w-4" />
                    <span>Saldo Dompet PPOB</span>
                  </div>
                  <div className="tabular-nums mt-1.5 text-3xl font-extrabold tracking-tight">
                    {fmtRp(data?.customer.walletBalance ?? 0)}
                  </div>
                  <p className="mt-1 text-xs text-blue-100">
                    Gunakan untuk transaksi Pulsa, Paket Data, Token PLN, dan tagihan digital.
                  </p>
                </div>
                <Button
                  type="button"
                  onClick={() => setActiveTab("topup")}
                  className="bg-white text-blue-700 hover:bg-blue-50 dark:bg-white dark:text-blue-700"
                >
                  <Plus className="h-4 w-4" /> Top Up Saldo
                </Button>
              </div>

              {/* Quick Action Grid (4 Tombol Inti ala RLRadius) */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <button
                  type="button"
                  onClick={() => setActiveTab("invoices")}
                  className="dash-kpi-card flex flex-col items-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-4 text-center hover:-translate-y-0.5 hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white">
                    <FileText className="h-5 w-5" />
                  </div>
                  <span className="text-xs font-semibold">Riwayat Tagihan</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("tickets")}
                  className="dash-kpi-card flex flex-col items-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-4 text-center hover:-translate-y-0.5 hover:border-teal-300 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-600 text-white">
                    <LifeBuoy className="h-5 w-5" />
                  </div>
                  <span className="text-xs font-semibold">Tiket Helpdesk</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("wifi")}
                  className="dash-kpi-card flex flex-col items-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-4 text-center hover:-translate-y-0.5 hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white">
                    <Wifi className="h-5 w-5" />
                  </div>
                  <span className="text-xs font-semibold">Kelola Wi-Fi</span>
                </button>

                {waCsUrl ? (
                  <a
                    href={waCsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="dash-kpi-card flex flex-col items-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-4 text-center hover:-translate-y-0.5 hover:border-emerald-300 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600 text-white">
                      <MessageCircle className="h-5 w-5" />
                    </div>
                    <span className="text-xs font-semibold">Hub CS WhatsApp</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => setActiveTab("topup")}
                    className="dash-kpi-card flex flex-col items-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-4 text-center hover:-translate-y-0.5 hover:border-emerald-300 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600 text-white">
                      <Wallet className="h-5 w-5" />
                    </div>
                    <span className="text-xs font-semibold">Top-Up Saldo</span>
                  </button>
                )}
              </div>

              {/* Menu PPOB & Produk Digital */}
              <Surface className="p-5">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                      Layanan Digital &amp; PPOB
                    </h2>
                    <p className="text-xs text-slate-500">
                      Top-Up Saldo aktif via Tripay; transaksi produk PPOB siap diaktifkan.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  <button
                    type="button"
                    onClick={() => setActiveTab("topup")}
                    className="flex flex-col items-center gap-2 rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-center transition-colors duration-150 hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-950/30"
                  >
                    <Wallet className="h-5 w-5 text-blue-600" />
                    <span className="text-xs font-bold text-blue-800 dark:text-blue-200">
                      Top Up Saldo
                    </span>
                    <StatusBadge tone="emerald">Aktif</StatusBadge>
                  </button>
                  {[
                    { name: "Pulsa & Data", icon: Smartphone, color: "text-teal-600" },
                    { name: "Token PLN", icon: Zap, color: "text-amber-600" },
                    { name: "E-Wallet", icon: CreditCard, color: "text-indigo-600" },
                    { name: "PDAM & Game", icon: Gamepad2, color: "text-rose-600" }
                  ].map((item) => {
                    const PIcon = item.icon;
                    return (
                      <button
                        key={item.name}
                        type="button"
                        onClick={() =>
                          setNotice({
                            type: "success",
                            message: `Modul PPOB ${item.name} siap disambungkan. Anda sudah dapat melakukan Top-Up Saldo di menu Top-Up.`
                          })
                        }
                        className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-center transition-colors duration-150 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950"
                      >
                        <PIcon className={`h-5 w-5 ${item.color}`} />
                        <span className="text-xs font-semibold">{item.name}</span>
                        <StatusBadge tone="slate">Segera Hadir</StatusBadge>
                      </button>
                    );
                  })}
                </div>
              </Surface>

              {/* Layanan Aktif */}
              <div className="space-y-3">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Layanan Aktif ({data?.subscriptions.length ?? 0})
                </h2>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {(data?.subscriptions || []).map((s) => (
                    <Surface key={s.serviceNumber} className="space-y-3 p-5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="tabular-nums font-mono text-base font-bold text-slate-900 dark:text-slate-100">
                            {s.serviceNumber}
                          </div>
                          <div className="text-[11px] text-slate-500">No. Layanan ({s.username})</div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <StatusBadge tone={s.isOnline ? "emerald" : "rose"}>
                            {s.isOnline ? "● Online" : "Offline"}
                          </StatusBadge>
                          <StatusBadge tone={s.status === "ACTIVE" ? "sky" : "rose"}>
                            {s.status}
                          </StatusBadge>
                        </div>
                      </div>

                      <div className="space-y-1.5 rounded-xl bg-slate-50 p-3.5 text-xs dark:bg-slate-950">
                        <div className="flex justify-between">
                          <span className="text-slate-500">Paket</span>
                          <span className="font-semibold">{s.profile.name}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Harga</span>
                          <span className="tabular-nums font-bold text-blue-600 dark:text-blue-400">
                            {fmtRp(s.profile.price)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Tgl Isolir</span>
                          <span className="tabular-nums font-semibold text-rose-600">
                            {fmtDate(s.isolateDate)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-3">
                          <span className="shrink-0 text-slate-500">Alamat</span>
                          <span className="truncate text-right">{s.installAddress}</span>
                        </div>
                      </div>

                      <Button
                        type="button"
                        variant="secondary"
                        className="w-full"
                        onClick={() => setDetailSub(s)}
                      >
                        Lihat Detail Layanan
                      </Button>
                    </Surface>
                  ))}
                </div>
              </div>

              {/* Tagihan Belum Lunas */}
              <Surface className="p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider">
                    <CreditCard className="h-4 w-4 text-blue-600" /> Tagihan Belum Lunas
                  </h2>
                  <Select
                    value={channelCode}
                    onChange={(e) => setChannelCode(e.target.value)}
                    className="w-40"
                  >
                    <option value="QRIS">QRIS</option>
                    <option value="BRIVA">BRI VA</option>
                    <option value="BCAVA">BCA VA</option>
                    <option value="BNIVA">BNI VA</option>
                    <option value="MANDIRIVA">Mandiri VA</option>
                  </Select>
                </div>
                {unpaidInvoices.length === 0 ? (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:text-emerald-200">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    Semua tagihan internet Anda sudah lunas.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {unpaidInvoices.map((inv) => (
                      <div
                        key={inv.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5 dark:border-slate-800"
                      >
                        <div>
                          <div className="font-mono text-xs font-bold">{inv.invoiceNumber}</div>
                          <div className="tabular-nums text-xs text-slate-500">
                            Jatuh Tempo: {fmtDate(inv.dueDate)}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="tabular-nums font-mono text-sm font-bold text-rose-600">
                            {fmtRp(inv.totalAmount)}
                          </span>
                          <Button size="sm" onClick={() => handlePayTripay(inv.id)}>
                            Bayar Sekarang
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Surface>

              {/* Tiket Terbaru */}
              <Surface className="p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider">
                    <LifeBuoy className="h-4 w-4 text-teal-600" /> Tiket Terbaru
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab("tickets")}
                    className="text-xs font-semibold text-blue-600 hover:underline"
                  >
                    Lihat semua
                  </button>
                </div>
                {(data?.tickets || []).length === 0 ? (
                  <p className="text-xs text-slate-500">Belum ada tiket gangguan.</p>
                ) : (
                  <div className="space-y-2">
                    {(data?.tickets || []).slice(0, 3).map((t) => (
                      <div
                        key={t.id}
                        className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs dark:border-slate-800"
                      >
                        <div>
                          <span className="font-mono font-bold">{t.ticketNumber}</span> ·{" "}
                          <span className="font-medium">{t.title}</span>
                        </div>
                        <StatusBadge tone={t.status === "SELESAI" ? "emerald" : "sky"}>
                          {t.status}
                        </StatusBadge>
                      </div>
                    ))}
                  </div>
                )}
              </Surface>
            </div>
          ) : null}

          {/* VIEW 2: TOP-UP SALDO PPOB (MERCHANT 2 TRIPAY TERPISAH) */}
          {activeTab === "topup" ? (
            <div className="space-y-5">
              <div className="rounded-2xl border border-blue-700 bg-blue-600 p-6 text-white">
                <div className="text-xs font-semibold uppercase tracking-wider text-blue-100">
                  Saldo Dompet PPOB Aktif
                </div>
                <div className="tabular-nums mt-1 text-3xl font-extrabold">
                  {fmtRp(data?.customer.walletBalance ?? 0)}
                </div>
                <p className="mt-1 text-xs text-blue-100">
                  Pembayaran diproses melalui Merchant Tripay PPOB terpisah agar mudah diaudit.
                </p>
              </div>

              <Surface className="p-6">
                <h2 className="mb-4 text-base font-bold">Form Top-Up Saldo via Tripay</h2>
                {!data?.hasPpobTripay ? (
                  <BannerNotice
                    type="error"
                    message="Admin belum mengisi kredensial Merchant 2 (Tripay PPOB) di menu Setting > Pembayaran (Tripay)."
                  />
                ) : null}
                <form onSubmit={handleTopupTripay} className="mt-4 space-y-4">
                  <div>
                    <label className="mb-2 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Pilih Nominal Cepat
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {[20000, 50000, 100000, 200000, 500000].map((nom) => (
                        <button
                          key={nom}
                          type="button"
                          onClick={() => setTopupAmount(String(nom))}
                          className={`tabular-nums rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors duration-150 ${
                            Number(topupAmount) === nom
                              ? "border-blue-600 bg-blue-600 text-white"
                              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          }`}
                        >
                          {fmtRp(nom)}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Input
                      label="Nominal Top-Up (Rp 10.000 – 10.000.000)"
                      type="number"
                      min={10000}
                      max={10000000}
                      value={topupAmount}
                      onChange={(e) => setTopupAmount(e.target.value)}
                      required
                    />
                    <Select
                      label="Metode Pembayaran Tripay"
                      value={topupChannel}
                      onChange={(e) => setTopupChannel(e.target.value)}
                    >
                      {(ppobChannels.length > 0
                        ? ppobChannels
                        : [
                            { code: "QRIS", name: "QRIS", group: "E-Wallet", active: true },
                            { code: "BRIVA", name: "BRI Virtual Account", group: "VA", active: true },
                            { code: "BCAVA", name: "BCA Virtual Account", group: "VA", active: true }
                          ]
                      ).map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.name} ({c.code})
                        </option>
                      ))}
                    </Select>
                  </div>
                  <Button type="submit" disabled={topupLoading}>
                    <Wallet className="h-4 w-4" />{" "}
                    {topupLoading ? "Membuat Transaksi..." : "Top Up Saldo Sekarang"}
                  </Button>
                </form>
              </Surface>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <Surface className="p-5">
                  <h3 className="mb-3 text-sm font-bold">Riwayat Top-Up Tripay</h3>
                  {(data?.topups || []).length === 0 ? (
                    <p className="text-xs text-slate-500">Belum ada riwayat top-up.</p>
                  ) : (
                    <div className="space-y-2">
                      {(data?.topups || []).map((tu) => (
                        <div
                          key={tu.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800"
                        >
                          <div>
                            <div className="font-mono font-bold">{tu.merchantRef}</div>
                            <div className="tabular-nums text-[11px] text-slate-500">
                              {tu.channelName || tu.channel} · {fmtDateTime(tu.createdAt)}
                            </div>
                            {tu.payCode ? (
                              <div className="mt-0.5 font-mono text-[11px] text-blue-600">
                                Kode Bayar: {tu.payCode}
                              </div>
                            ) : null}
                          </div>
                          <div className="text-right">
                            <div className="tabular-nums font-bold">{fmtRp(tu.amount)}</div>
                            <StatusBadge tone={tu.status === "PAID" ? "emerald" : "amber"}>
                              {tu.status}
                            </StatusBadge>
                            {tu.status !== "PAID" && tu.checkoutUrl ? (
                              <a
                                href={tu.checkoutUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="mt-1 inline-flex items-center gap-0.5 text-[11px] font-semibold text-blue-600 hover:underline"
                              >
                                Bayar <ArrowUpRight className="h-3 w-3" />
                              </a>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Surface>

                <Surface className="p-5">
                  <h3 className="mb-3 text-sm font-bold">Mutasi Saldo PPOB</h3>
                  {(data?.walletLedger || []).length === 0 ? (
                    <p className="text-xs text-slate-500">Belum ada mutasi saldo.</p>
                  ) : (
                    <div className="space-y-2">
                      {(data?.walletLedger || []).map((lg) => (
                        <div
                          key={lg.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800"
                        >
                          <div>
                            <div className="font-semibold">{lg.description}</div>
                            <div className="tabular-nums text-[11px] text-slate-500">
                              {fmtDateTime(lg.createdAt)}
                            </div>
                          </div>
                          <div className="text-right">
                            <div
                              className={`tabular-nums font-bold ${
                                lg.type === "TOPUP" || lg.type === "REFUND"
                                  ? "text-emerald-600"
                                  : "text-rose-600"
                              }`}
                            >
                              {lg.type === "TOPUP" || lg.type === "REFUND" ? "+" : "-"}
                              {fmtRp(lg.amount)}
                            </div>
                            <div className="tabular-nums text-[11px] text-slate-500">
                              Saldo: {fmtRp(lg.balanceAfter)}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Surface>
              </div>
            </div>
          ) : null}

          {/* VIEW 3: RIWAYAT TAGIHAN */}
          {activeTab === "invoices" ? (
            <Surface className="p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold">Riwayat Tagihan Internet</h2>
                  <p className="text-xs text-slate-500">
                    Daftar tagihan bulanan, pembayaran online Tripay, dan cetak kuitansi.
                  </p>
                </div>
                <Select
                  value={channelCode}
                  onChange={(e) => setChannelCode(e.target.value)}
                  className="w-44"
                >
                  <option value="QRIS">QRIS (Tripay)</option>
                  <option value="BRIVA">BRI Virtual Account</option>
                  <option value="BCAVA">BCA Virtual Account</option>
                  <option value="BNIVA">BNI Virtual Account</option>
                </Select>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {(data?.invoices || []).map((inv) => (
                  <div
                    key={inv.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono text-xs font-bold">{inv.invoiceNumber}</div>
                        <div className="tabular-nums mt-1 text-xs text-slate-500">
                          {inv.status === "PAID"
                            ? `Tgl bayar: ${fmtDate(inv.paidAt)}`
                            : `Jatuh tempo: ${fmtDate(inv.dueDate)}`}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="tabular-nums font-mono text-sm font-bold text-emerald-600">
                          {fmtRp(inv.totalAmount)}
                        </div>
                        <StatusBadge tone={inv.status === "PAID" ? "emerald" : "amber"}>
                          {inv.status}
                        </StatusBadge>
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="secondary" onClick={() => handlePrintReceipt(inv)}>
                        <Printer className="h-3.5 w-3.5" /> Cetak
                      </Button>
                      {inv.status !== "PAID" ? (
                        <Button size="sm" onClick={() => handlePayTripay(inv.id)}>
                          Bayar
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </Surface>
          ) : null}

          {/* VIEW 4: KELOLA WIFI (GENIEACS) */}
          {activeTab === "wifi" ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold">Kelola Wi-Fi Rumah (TR-069 GenieACS)</h2>
                  <p className="text-xs text-slate-500">
                    Pantau status modem ONT dan ubah nama SSID atau password Wi-Fi secara langsung.
                  </p>
                </div>
                <Button variant="secondary" size="sm" onClick={() => token && loadDashboard(token)}>
                  <RefreshCw className="h-4 w-4" /> Refresh
                </Button>
              </div>

              {wifiDevices.length === 0 ? (
                <Surface className="p-6 text-center text-xs text-slate-500">
                  Perangkat ONT belum ditautkan ke akun layanan Anda. Hubungi admin untuk menautkan SN ONT di GenieACS.
                </Surface>
              ) : (
                wifiDevices.map((dev) => (
                  <Surface key={dev.serviceNumber} className="space-y-4 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white">
                          <Router className="h-5 w-5" />
                        </div>
                        <div>
                          <div className="font-mono text-sm font-bold">{dev.serviceNumber}</div>
                          <div className="text-xs text-slate-500">
                            {dev.manufacturer} {dev.productClass}
                          </div>
                        </div>
                      </div>
                      <StatusBadge tone={dev.online ? "emerald" : "rose"}>
                        {dev.online ? "ONU Online" : "ONU Offline"}
                      </StatusBadge>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-950">
                        <div className="text-slate-500">Redaman RX Optical</div>
                        <div className="tabular-nums mt-1 font-mono font-bold">
                          {dev.rxPower !== null ? `${dev.rxPower} dBm` : "-"}
                        </div>
                      </div>
                      <div className="rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-950">
                        <div className="text-slate-500">Uptime Perangkat</div>
                        <div className="tabular-nums mt-1 font-mono font-bold">
                          {fmtUptime(dev.uptimeSec)}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {/* 2.4 GHz */}
                      <div className="space-y-3 rounded-xl border border-t-4 border-slate-200 border-t-blue-600 p-4 dark:border-slate-800">
                        <div className="text-sm font-bold">WiFi 2.4 GHz</div>
                        <Input
                          label="Nama WiFi (SSID)"
                          value={ssid24Map[dev.serviceNumber] ?? ""}
                          onChange={(e) =>
                            setSsid24Map((p) => ({ ...p, [dev.serviceNumber]: e.target.value }))
                          }
                        />
                        <div className="relative">
                          <Input
                            label="Password WiFi Baru"
                            type={showPass24Map[dev.serviceNumber] ? "text" : "password"}
                            placeholder="Kosongkan jika tidak diubah"
                            value={pass24Map[dev.serviceNumber] ?? ""}
                            onChange={(e) =>
                              setPass24Map((p) => ({ ...p, [dev.serviceNumber]: e.target.value }))
                            }
                            className="pr-11"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setShowPass24Map((p) => ({
                                ...p,
                                [dev.serviceNumber]: !p[dev.serviceNumber]
                              }))
                            }
                            className="absolute right-1 top-[26px] flex h-10 w-10 items-center justify-center text-slate-400"
                          >
                            {showPass24Map[dev.serviceNumber] ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                        <Button
                          type="button"
                          className="w-full"
                          onClick={() => handleChangeWifi(dev.serviceNumber, "2.4")}
                        >
                          Simpan WiFi 2.4 GHz
                        </Button>
                      </div>

                      {/* 5 GHz */}
                      <div className="space-y-3 rounded-xl border border-t-4 border-slate-200 border-t-teal-600 p-4 dark:border-slate-800">
                        <div className="text-sm font-bold">WiFi 5 GHz</div>
                        <Input
                          label="Nama WiFi 5 GHz (SSID)"
                          value={ssid5Map[dev.serviceNumber] ?? ""}
                          onChange={(e) =>
                            setSsid5Map((p) => ({ ...p, [dev.serviceNumber]: e.target.value }))
                          }
                        />
                        <div className="relative">
                          <Input
                            label="Password WiFi 5 GHz Baru"
                            type={showPass5Map[dev.serviceNumber] ? "text" : "password"}
                            placeholder="Kosongkan jika tidak diubah"
                            value={pass5Map[dev.serviceNumber] ?? ""}
                            onChange={(e) =>
                              setPass5Map((p) => ({ ...p, [dev.serviceNumber]: e.target.value }))
                            }
                            className="pr-11"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setShowPass5Map((p) => ({
                                ...p,
                                [dev.serviceNumber]: !p[dev.serviceNumber]
                              }))
                            }
                            className="absolute right-1 top-[26px] flex h-10 w-10 items-center justify-center text-slate-400"
                          >
                            {showPass5Map[dev.serviceNumber] ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                        <Button
                          type="button"
                          variant="secondary"
                          className="w-full"
                          onClick={() => handleChangeWifi(dev.serviceNumber, "5")}
                        >
                          Simpan WiFi 5 GHz
                        </Button>
                      </div>
                    </div>
                  </Surface>
                ))
              )}
            </div>
          ) : null}

          {/* VIEW 5: TIKET HELPDESK */}
          {activeTab === "tickets" ? (
            <Surface className="space-y-4 p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold">Riwayat Tiket Gangguan</h2>
                  <p className="text-xs text-slate-500">
                    Buat tiket gangguan baru atau pantau respons penanganan tim teknisi.
                  </p>
                </div>
                <Button variant="danger" onClick={() => setTicketModalOpen(true)}>
                  <Plus className="h-4 w-4" /> Buat Tiket Baru
                </Button>
              </div>
              {(data?.tickets || []).length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  Belum ada tiket. Klik tombol di atas untuk membuat laporan baru.
                </p>
              ) : (
                <div className="space-y-3">
                  {(data?.tickets || []).map((t) => (
                    <div
                      key={t.id}
                      className="space-y-2 rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-mono text-xs font-bold text-blue-600">
                            {t.ticketNumber}
                          </span>{" "}
                          · <span className="text-sm font-semibold">{t.title}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <StatusBadge tone="amber">{t.priority}</StatusBadge>
                          <StatusBadge tone={t.status === "SELESAI" ? "emerald" : "sky"}>
                            {t.status}
                          </StatusBadge>
                        </div>
                      </div>
                      <div className="tabular-nums text-[11px] text-slate-500">
                        Dibuat: {fmtDateTime(t.createdAt)}
                      </div>
                      {(t.replies || []).length > 0 ? (
                        <div className="space-y-1.5 border-t border-slate-200 pt-2 dark:border-slate-800">
                          {(t.replies || []).map((r) => (
                            <div key={r.id} className="rounded-lg bg-slate-50 p-2 text-xs dark:bg-slate-950">
                              <span className="font-semibold">{r.senderName}:</span> {r.message}
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </Surface>
          ) : null}

          {/* VIEW 6: AKUN SAYA */}
          {activeTab === "account" ? (
            <Surface className="p-6">
              <h2 className="mb-4 text-base font-bold">Profil Akun Pelanggan</h2>
              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Input label="Nama Pelanggan" value={data?.customer.name || ""} disabled />
                  <Input label="Kode Pelanggan" value={data?.customer.customerCode || ""} disabled />
                  <Input
                    label="No. WhatsApp / HP *"
                    value={profileForm.phone}
                    onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                    required
                  />
                  <Input
                    label="Email"
                    type="email"
                    value={profileForm.email}
                    onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                  />
                </div>
                <Input
                  label="Alamat Lengkap *"
                  value={profileForm.address}
                  onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                  required
                />
                <div className="flex justify-end">
                  <Button type="submit">
                    <ShieldCheck className="h-4 w-4" /> Simpan Profil
                  </Button>
                </div>
              </form>
            </Surface>
          ) : null}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar (App-Like seperti RLRadius) */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t border-slate-200 bg-white/95 px-1 backdrop-blur md:hidden dark:border-slate-800 dark:bg-slate-900/95">
        {navTabs.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex min-h-[44px] min-w-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-[10px] font-semibold transition-colors duration-150 ${
                active ? "bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400" : "text-slate-500"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Modal Detail Layanan (9 Parameter seperti RLRadius) */}
      <Modal
        open={!!detailSub}
        title={`Rincian Layanan — ${detailSub?.serviceNumber || ""}`}
        onClose={() => setDetailSub(null)}
      >
        {detailSub ? (
          <div className="space-y-2 text-xs">
            {[
              { label: "Nomor Layanan", value: detailSub.serviceNumber, icon: FileText },
              { label: "Kategori", value: detailSub.serviceCategory, icon: Droplets },
              { label: "Paket Internet", value: detailSub.profile.name, icon: Wifi },
              { label: "Jenis Billing", value: detailSub.billingType, icon: CreditCard },
              { label: "Biaya Perbulan", value: fmtRp(detailSub.profile.price), icon: Wallet },
              { label: "Tanggal Daftar", value: fmtDate(detailSub.installDate), icon: Clock },
              { label: "Tanggal Isolir", value: fmtDate(detailSub.isolateDate), icon: Clock },
              {
                label: "Status Koneksi",
                value: detailSub.isOnline
                  ? `Online (${detailSub.activeIp || "IP Dinamis"})`
                  : "Offline",
                icon: Router
              },
              { label: "Alamat Pemasangan", value: detailSub.installAddress, icon: Home }
            ].map((row) => {
              const RIcon = row.icon;
              return (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5 dark:border-slate-800"
                >
                  <span className="flex items-center gap-2 text-slate-500">
                    <RIcon className="h-3.5 w-3.5 text-blue-600" />
                    {row.label}
                  </span>
                  <span className="tabular-nums text-right font-semibold">{row.value}</span>
                </div>
              );
            })}
          </div>
        ) : null}
      </Modal>

      {/* Modal Buat Tiket Baru */}
      <Modal open={ticketModalOpen} title="Form Tiket Gangguan" onClose={() => setTicketModalOpen(false)}>
        <form onSubmit={handleCreateTicket} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="No. Layanan"
              value={ticketForm.serviceNumber}
              onChange={(e) => setTicketForm({ ...ticketForm, serviceNumber: e.target.value })}
            >
              <option value="">TIDAK ADA</option>
              {(data?.subscriptions || []).map((s) => (
                <option key={s.id} value={s.serviceNumber}>
                  {s.serviceNumber} - {s.profile.name}
                </option>
              ))}
            </Select>
            <Select
              label="Prioritas"
              value={ticketForm.priority}
              onChange={(e) => setTicketForm({ ...ticketForm, priority: e.target.value })}
            >
              <option value="LOW">LOW</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="HIGH">HIGH</option>
              <option value="URGENT">URGENT</option>
            </Select>
          </div>
          <Input
            label="Judul Keluhan *"
            placeholder="Contoh: Lampu LOS merah berkedip"
            value={ticketForm.title}
            onChange={(e) => setTicketForm({ ...ticketForm, title: e.target.value })}
            required
          />
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Deskripsi Gangguan *
            </label>
            <textarea
              rows={3}
              value={ticketForm.description}
              onChange={(e) => setTicketForm({ ...ticketForm, description: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              required
            />
          </div>
          <Input
            label="Alamat Lengkap atau Koordinat *"
            value={ticketForm.address}
            onChange={(e) => setTicketForm({ ...ticketForm, address: e.target.value })}
            required
          />
          <div className="relative">
            <Input
              label="Nomor WhatsApp yang Bisa Dihubungi *"
              value={ticketForm.phone}
              onChange={(e) => setTicketForm({ ...ticketForm, phone: e.target.value })}
              required
            />
            <Phone className="pointer-events-none absolute right-3 top-9 h-4 w-4 text-slate-400" />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setTicketModalOpen(false)}>
              Tutup
            </Button>
            <Button type="submit">Kirim Tiket</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
