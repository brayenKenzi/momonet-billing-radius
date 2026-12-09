"use client";

import React, { useEffect, useState } from "react";
import { CreditCard, LifeBuoy, LogOut, Router, Wifi } from "lucide-react";
import {
  BannerNotice,
  Button,
  Input,
  Select,
  StatusBadge,
  Surface
} from "@/components/ui/primitives";
import { fmtDate, fmtRp } from "@/lib/api";

interface PortalDashboard {
  infoBanner: string;
  companyName: string;
  subscriptions: Array<{
    serviceNumber: string;
    username: string;
    status: string;
    isolateDate: string | null;
    profile: { name: string; price: number };
  }>;
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    totalAmount: number;
    status: string;
    dueDate: string;
  }>;
  tickets: Array<{
    id: string;
    ticketNumber: string;
    title: string;
    status: string;
  }>;
}

export default function PortalPelangganPage() {
  const [token, setToken] = useState<string | null>(null);
  const [identifier, setIdentifier] = useState("");
  const [otp, setOtp] = useState("");
  const [data, setData] = useState<PortalDashboard | null>(null);
  const [wifiDevices, setWifiDevices] = useState<Array<{ serviceNumber: string; ssid24: string | null; ssid5: string | null; online: boolean }>>([]);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const [ticketTitle, setTicketTitle] = useState("");
  const [newSsid, setNewSsid] = useState("");
  const [newWifiPass, setNewWifiPass] = useState("");
  const [channelCode, setChannelCode] = useState("QRIS");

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

  const loadDashboard = async (t: string) => {
    const res = await fetch("/api/rest/v1/client/dashboard", {
      headers: { Authorization: `Bearer ${t}` }
    });
    if (res.ok) {
      setData(await res.json());
      const wRes = await fetch("/api/rest/v1/client/wifi", {
        headers: { Authorization: `Bearer ${t}` }
      });
      if (wRes.ok) {
        const w = await wRes.json();
        setWifiDevices(w.devices || []);
      }
    } else {
      localStorage.removeItem("br_client_token");
      setToken(null);
    }
  };

  useEffect(() => {
    if (token) loadDashboard(token);
  }, [token]);

  const handleRequestOtp = async () => {
    try {
      await clientFetch("/api/rest/v1/client/request-otp", {
        method: "POST",
        body: JSON.stringify({ identifier })
      });
      setNotice({ type: "success", message: "Kode OTP telah dikirim ke WhatsApp Anda." });
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal kirim OTP" });
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await clientFetch<{ token: string }>("/api/rest/v1/client/login", {
        method: "POST",
        body: JSON.stringify({ identifier, otp: otp || undefined })
      });
      localStorage.setItem("br_client_token", res.token);
      setToken(res.token);
      setNotice(null);
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Login gagal" });
    }
  };

  const handlePayTripay = async (invoiceId: string) => {
    try {
      const tx = await clientFetch<{ payCode?: string; checkoutUrl?: string }>(
        `/api/rest/v1/client/tagihan/${invoiceId}/pay`,
        { method: "POST", body: JSON.stringify({ channelCode }) }
      );
      if (tx.checkoutUrl) window.open(tx.checkoutUrl, "_blank");
      setNotice({ type: "success", message: `Kode Bayar Tripay: ${tx.payCode || "Cek tab baru"}` });
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal bayar Tripay" });
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    await clientFetch("/api/rest/v1/client/tiket", {
      method: "POST",
      body: JSON.stringify({ title: ticketTitle })
    });
    setTicketTitle("");
    setNotice({ type: "success", message: "Laporan gangguan dikirim ke tim teknisi." });
    if (token) loadDashboard(token);
  };

  const handleChangeWifi = async (serviceNumber: string) => {
    try {
      await clientFetch(`/api/rest/v1/client/wifi/${serviceNumber}`, {
        method: "POST",
        body: JSON.stringify({ band: "2.4", ssid: newSsid || undefined, password: newWifiPass || undefined })
      });
      setNotice({ type: "success", message: "Perintah ubah SSID/Password Wi-Fi dikirim ke ONT." });
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal update Wi-Fi" });
    }
  };

  if (!token) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] p-4">
        <div className="w-full max-w-md space-y-5">
          <div className="text-center">
            <h1 className="text-2xl font-bold">Portal Pelanggan</h1>
            <p className="mt-1 text-sm text-slate-500">
              Cek tagihan, bayar QRIS/VA, kelola Wi-Fi rumah, dan lapor gangguan.
            </p>
          </div>
          <Surface className="p-6">
            <form onSubmit={handleLogin} className="space-y-4">
              {notice ? <BannerNotice type={notice.type} message={notice.message} /> : null}
              <Input
                label="Nomor WhatsApp atau No. Layanan"
                placeholder="081234567890 atau SVC-..."
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                required
              />
              <div className="flex gap-2">
                <div className="flex-1">
                  <Input
                    label="Kode OTP WhatsApp (jika diminta)"
                    placeholder="6 digit OTP"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                  />
                </div>
                <div className="pt-6">
                  <Button type="button" variant="secondary" onClick={handleRequestOtp}>
                    Minta OTP
                  </Button>
                </div>
              </div>
              <Button type="submit" className="w-full">
                Masuk ke Portal
              </Button>
            </form>
          </Surface>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] p-4 lg:p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">{data?.companyName || "Portal Pelanggan"}</h1>
            {data?.infoBanner ? <p className="text-sm text-teal-600">{data.infoBanner}</p> : null}
          </div>
          <Button
            variant="secondary"
            onClick={() => {
              localStorage.removeItem("br_client_token");
              setToken(null);
            }}
          >
            <LogOut className="h-4 w-4" /> Keluar
          </Button>
        </div>

        {notice ? <BannerNotice type={notice.type} message={notice.message} /> : null}

        {/* Status Layanan */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {data?.subscriptions.map((s) => (
            <Surface key={s.serviceNumber} className="space-y-2 p-5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 font-semibold">
                  <Router className="h-4 w-4 text-teal-600" /> {s.profile.name}
                </span>
                <StatusBadge tone={s.status === "ACTIVE" ? "emerald" : "rose"}>{s.status}</StatusBadge>
              </div>
              <div className="tabular-nums font-mono text-xs text-slate-500">
                No. Layanan: {s.serviceNumber} · Jatuh Tempo: {fmtDate(s.isolateDate)}
              </div>
            </Surface>
          ))}
        </div>

        {/* Tagihan */}
        <Surface className="p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <CreditCard className="h-4 w-4 text-teal-600" /> Tagihan Anda
            </h2>
            <Select value={channelCode} onChange={(e) => setChannelCode(e.target.value)} className="w-44">
              <option value="QRIS">QRIS</option>
              <option value="BRIVA">BRI VA</option>
              <option value="BCAVA">BCA VA</option>
            </Select>
          </div>
          <div className="space-y-2">
            {data?.invoices.map((inv) => (
              <div key={inv.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800">
                <div>
                  <div className="font-mono text-xs font-bold">{inv.invoiceNumber}</div>
                  <div className="tabular-nums text-xs text-slate-500">Tempo: {fmtDate(inv.dueDate)}</div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="tabular-nums font-mono font-bold">{fmtRp(inv.totalAmount)}</span>
                  <StatusBadge tone={inv.status === "PAID" ? "emerald" : "amber"}>{inv.status}</StatusBadge>
                  {inv.status !== "PAID" ? (
                    <Button size="sm" onClick={() => handlePayTripay(inv.id)}>Bayar Sekarang</Button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </Surface>

        {/* Self-Service Wi-Fi GenieACS */}
        {wifiDevices.length > 0 ? (
          <Surface className="space-y-4 p-6">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <Wifi className="h-4 w-4 text-teal-600" /> Pengaturan Wi-Fi Rumah (GenieACS)
            </h2>
            {wifiDevices.map((d) => (
              <div key={d.serviceNumber} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Input label={`SSID Saat Ini: ${d.ssid24 || "-"}`} placeholder="SSID Baru" value={newSsid} onChange={(e) => setNewSsid(e.target.value)} />
                <Input label="Password Wi-Fi Baru" type="password" placeholder="Min 8 karakter" value={newWifiPass} onChange={(e) => setNewWifiPass(e.target.value)} />
                <div className="pt-6">
                  <Button onClick={() => handleChangeWifi(d.serviceNumber)}>Simpan Wi-Fi</Button>
                </div>
              </div>
            ))}
          </Surface>
        ) : null}

        {/* Tiket Gangguan */}
        <Surface className="space-y-4 p-6">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <LifeBuoy className="h-4 w-4 text-teal-600" /> Lapor Gangguan
          </h2>
          <form onSubmit={handleCreateTicket} className="flex gap-3">
            <input
              value={ticketTitle}
              onChange={(e) => setTicketTitle(e.target.value)}
              placeholder="Contoh: Lampu LOS merah / internet lambat..."
              className="h-10 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              required
            />
            <Button type="submit">Kirim Laporan</Button>
          </form>
        </Surface>
      </div>
    </div>
  );
}
