"use client";

import React, { useEffect, useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import {
  BannerNotice,
  Button,
  ErrorState,
  Input,
  LoadingRows,
  Select,
  Surface
} from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface SettingPayload {
  companyName: string;
  companySlogan: string;
  companyAddress: string;
  csWhatsapp: string;
  invoiceSignerName: string;
  invoiceSignerRole: string;
  invoiceFooter: string;
  invoiceWatermark: string;
  portalInfoBanner: string;
  portalLoginMode: string;
  tripayEnv: string;
  tripayMerchantCode: string | null;
  hasTripayKeys: boolean;
  hotspotName: string;
  hotspotDnsName: string;
  genieacsNbiUrl: string;
  adminWhitelistIp: string | null;
}

interface ApiKeyRow {
  id: string;
  name: string;
  apiKey: string;
  whitelistIp: string | null;
  isActive: boolean;
}

export default function SettingPage() {
  const [tab, setTab] = useState<"utama" | "domain" | "portal" | "tripay" | "api">("utama");
  const [form, setForm] = useState<SettingPayload | null>(null);
  const [tripayApiKey, setTripayApiKey] = useState("");
  const [tripayPrivateKey, setTripayPrivateKey] = useState("");
  const [apiKeys, setApiKeys] = useState<ApiKeyRow[]>([]);
  const [newKeyName, setNewKeyName] = useState("");
  const [newKeyIp, setNewKeyIp] = useState("");
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [s, ks] = await Promise.all([
        apiFetch<SettingPayload>("/api/settings"),
        apiFetch<ApiKeyRow[]>("/api/api-keys").catch(() => [])
      ]);
      setForm(s);
      setApiKeys(ks);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat setting");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setNotice(null);
    try {
      await apiFetch("/api/settings", {
        method: "PUT",
        body: JSON.stringify({
          ...form,
          tripayApiKey: tripayApiKey || undefined,
          tripayPrivateKey: tripayPrivateKey || undefined
        })
      });
      setTripayApiKey("");
      setTripayPrivateKey("");
      setNotice({ type: "success", message: "Pengaturan sistem berhasil disimpan." });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menyimpan" });
    }
  };

  return (
    <AppShell
      title="Pengaturan Sistem"
      subtitle="Konfigurasi identitas perusahaan, invoice, portal pelanggan, Tripay Payment Gateway, dan keamanan akses."
    >
      <div className="space-y-4">
        {notice ? <BannerNotice type={notice.type} message={notice.message} /> : null}

        <div className="flex flex-wrap gap-2">
          {[
            { id: "utama", label: "1. Pengaturan Utama" },
            { id: "domain", label: "2. Custom Domain" },
            { id: "portal", label: "3. Portal Pelanggan" },
            { id: "tripay", label: "4. Pembayaran (Tripay)" },
            { id: "api", label: "5. Pengaturan API" }
          ].map((t) => (
            <Button
              key={t.id}
              variant={tab === t.id ? "primary" : "secondary"}
              onClick={() => setTab(t.id as typeof tab)}
            >
              {t.label}
            </Button>
          ))}
        </div>

        <Surface className="p-6">
          {loading ? (
            <LoadingRows />
          ) : error || !form ? (
            <ErrorState message={error || "Data kosong"} onRetry={load} />
          ) : (
            <form onSubmit={handleSave} className="space-y-5">
              {tab === "utama" ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Input
                    label="Nama Perusahaan"
                    value={form.companyName}
                    onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                  />
                  <Input
                    label="Slogan"
                    value={form.companySlogan}
                    onChange={(e) => setForm({ ...form, companySlogan: e.target.value })}
                  />
                  <Input
                    label="Alamat Lengkap"
                    value={form.companyAddress}
                    onChange={(e) => setForm({ ...form, companyAddress: e.target.value })}
                  />
                  <Input
                    label="WhatsApp CS"
                    value={form.csWhatsapp}
                    onChange={(e) => setForm({ ...form, csWhatsapp: e.target.value })}
                  />
                  <Input
                    label="Nama Penanda Tangan Invoice"
                    value={form.invoiceSignerName}
                    onChange={(e) => setForm({ ...form, invoiceSignerName: e.target.value })}
                  />
                  <Input
                    label="Jabatan"
                    value={form.invoiceSignerRole}
                    onChange={(e) => setForm({ ...form, invoiceSignerRole: e.target.value })}
                  />
                  <Input
                    label="Footer Invoice"
                    value={form.invoiceFooter}
                    onChange={(e) => setForm({ ...form, invoiceFooter: e.target.value })}
                  />
                  <Input
                    label="Watermark Invoice"
                    value={form.invoiceWatermark}
                    onChange={(e) => setForm({ ...form, invoiceWatermark: e.target.value })}
                  />
                  <Input
                    label="Nama Hotspot (Template Voucher)"
                    value={form.hotspotName || ""}
                    onChange={(e) => setForm({ ...form, hotspotName: e.target.value })}
                  />
                  <Input
                    label="DNS Name Hotspot MikroTik"
                    value={form.hotspotDnsName || ""}
                    onChange={(e) => setForm({ ...form, hotspotDnsName: e.target.value })}
                  />
                  <Input
                    label="GenieACS NBI URL"
                    value={form.genieacsNbiUrl || ""}
                    onChange={(e) => setForm({ ...form, genieacsNbiUrl: e.target.value })}
                  />
                </div>
              ) : null}

              {tab === "domain" ? (
                <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
                  <p>
                    Server ini menjalankan Nginx & Cloudflare Tunnel (`cloudflared`) secara terpisah.
                    Gunakan template vhost <code>infra/nginx/billing-radius.conf.example</code> untuk
                    mengarahkan subdomain Anda ke <code>127.0.0.1:4100</code> tanpa menyentuh konfigurasi
                    eksisting.
                  </p>
                  <Input
                    label="Whitelist IP Admin Panel (Opsional, pisahkan koma)"
                    placeholder="10.10.10.0/24, 192.168.1.0/24"
                    value={form.adminWhitelistIp || ""}
                    onChange={(e) => setForm({ ...form, adminWhitelistIp: e.target.value })}
                  />
                </div>
              ) : null}

              {tab === "portal" ? (
                <div className="space-y-4">
                  <Input
                    label="Pesan Informasi Portal (Maks 250 karakter)"
                    maxLength={250}
                    value={form.portalInfoBanner}
                    onChange={(e) => setForm({ ...form, portalInfoBanner: e.target.value })}
                  />
                  <Select
                    label="Mode Login Portal Pelanggan"
                    value={form.portalLoginMode}
                    onChange={(e) => setForm({ ...form, portalLoginMode: e.target.value })}
                  >
                    <option value="NO_PASS_WEB_OTP">
                      Tanpa Password di Web (OTP WhatsApp), API wajib password
                    </option>
                    <option value="NO_PASS_API_ONLY">Tanpa Password di API Saja</option>
                    <option value="REQUIRE_PASS_ALL">Wajib Password di Web & API</option>
                    <option value="NO_PASS_ALL">Tanpa Password di Web & API</option>
                  </Select>
                </div>
              ) : null}

              {tab === "tripay" ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Select
                      label="Environment Tripay"
                      value={form.tripayEnv}
                      onChange={(e) => setForm({ ...form, tripayEnv: e.target.value })}
                    >
                      <option value="sandbox">SANDBOX (Uji Coba)</option>
                      <option value="production">PRODUKSI (Live)</option>
                    </Select>
                    <Input
                      label="Kode Merchant Tripay"
                      placeholder="T12345"
                      value={form.tripayMerchantCode || ""}
                      onChange={(e) => setForm({ ...form, tripayMerchantCode: e.target.value })}
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Input
                      label={`API Key Tripay ${form.hasTripayKeys ? "(Sudah tersimpan)" : ""}`}
                      type="password"
                      placeholder="Kosongkan jika tidak mengubah"
                      value={tripayApiKey}
                      onChange={(e) => setTripayApiKey(e.target.value)}
                    />
                    <Input
                      label={`Private Key Tripay ${form.hasTripayKeys ? "(Sudah tersimpan)" : ""}`}
                      type="password"
                      placeholder="Kosongkan jika tidak mengubah"
                      value={tripayPrivateKey}
                      onChange={(e) => setTripayPrivateKey(e.target.value)}
                    />
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950">
                    URL Callback Webhook Tripay:{" "}
                    <code className="font-mono font-semibold text-teal-600 dark:text-teal-400">
                      /api/webhooks/tripay
                    </code>
                  </div>
                </div>
              ) : null}

              {tab === "api" ? (
                <div className="space-y-4">
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <Input
                      label="Nama Aplikasi / Client API"
                      placeholder="Mobile App / External CRM"
                      value={newKeyName}
                      onChange={(e) => setNewKeyName(e.target.value)}
                    />
                    <Input
                      label="Whitelist IP/CIDR (Opsional)"
                      placeholder="10.10.10.0/24"
                      value={newKeyIp}
                      onChange={(e) => setNewKeyIp(e.target.value)}
                    />
                    <div className="pt-6">
                      <Button
                        type="button"
                        onClick={async () => {
                          if (!newKeyName.trim()) return;
                          const created = await apiFetch<{ apiKey: string; plainSecret: string }>("/api/api-keys", {
                            method: "POST",
                            body: JSON.stringify({ name: newKeyName, whitelistIp: newKeyIp || undefined })
                          });
                          setCreatedSecret(`API Key: ${created.apiKey} | Secret: ${created.plainSecret}`);
                          setNewKeyName("");
                          setNewKeyIp("");
                          load();
                        }}
                      >
                        <Plus className="h-4 w-4" /> Buat API Key
                      </Button>
                    </div>
                  </div>
                  {createdSecret ? (
                    <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 font-mono text-xs text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
                      Salin sekarang (secret tidak ditampilkan ulang): <strong>{createdSecret}</strong>
                    </div>
                  ) : null}
                  <div className="space-y-2">
                    {apiKeys.map((k) => (
                      <div key={k.id} className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-2.5 text-xs dark:border-slate-800">
                        <div>
                          <div className="font-semibold">{k.name}</div>
                          <div className="font-mono text-slate-500">{k.apiKey} · IP: {k.whitelistIp || "Semua"}</div>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={async () => {
                            await apiFetch(`/api/api-keys/${k.id}`, { method: "DELETE" });
                            load();
                          }}
                        >
                          <Trash2 className="h-4 w-4 text-rose-500" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="flex justify-end pt-2">
                <Button type="submit">
                  <Save className="h-4 w-4" /> Simpan Pengaturan
                </Button>
              </div>
            </form>
          )}
        </Surface>
      </div>
    </AppShell>
  );
}
