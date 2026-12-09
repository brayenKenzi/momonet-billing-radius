"use client";

import React, { useEffect, useState } from "react";
import { Copy, ImagePlus, Plus, Save, Trash2 } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { BrandMark } from "@/components/BrandMark";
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
  companyLogoUrl: string | null;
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
  tripayPpobEnv: string;
  tripayPpobMerchantCode: string | null;
  hasTripayPpobKeys: boolean;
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
  const [tripayPpobApiKey, setTripayPpobApiKey] = useState("");
  const [tripayPpobPrivateKey, setTripayPpobPrivateKey] = useState("");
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
          companyLogoUrl: form.companyLogoUrl || "",
          tripayApiKey: tripayApiKey || undefined,
          tripayPrivateKey: tripayPrivateKey || undefined,
          tripayPpobApiKey: tripayPpobApiKey || undefined,
          tripayPpobPrivateKey: tripayPpobPrivateKey || undefined
        })
      });
      setTripayApiKey("");
      setTripayPrivateKey("");
      setTripayPpobApiKey("");
      setTripayPpobPrivateKey("");
      window.dispatchEvent(new Event("br_branding_updated"));
      setNotice({ type: "success", message: "Pengaturan sistem & branding ISP berhasil disimpan." });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menyimpan" });
    }
  };

  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !form) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setNotice({ type: "error", message: "Format logo harus PNG, JPG/JPEG, atau WEBP." });
      return;
    }
    if (file.size > 500 * 1024) {
      setNotice({ type: "error", message: "Ukuran file logo maksimal 500 KB." });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setForm({ ...form, companyLogoUrl: reader.result });
        setNotice({
          type: "success",
          message: "Pratinjau logo diperbarui. Klik Simpan Pengaturan untuk menerapkan."
        });
      }
    };
    reader.readAsDataURL(file);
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
                <div className="space-y-6">
                  {/* Branding Nama & Logo ISP */}
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-950/60">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          Identitas &amp; Logo ISP
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Ditampilkan di Halaman Login Admin, Sidebar Dashboard, Portal Pelanggan, dan Cetak Invoice.
                        </p>
                      </div>
                      <BrandMark
                        branding={{
                          companyName: form.companyName,
                          companyLogoUrl: form.companyLogoUrl
                        }}
                        size="lg"
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <Input
                        label="Nama ISP / Perusahaan *"
                        value={form.companyName}
                        onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                        required
                      />
                      <Input
                        label="Slogan ISP"
                        value={form.companySlogan}
                        onChange={(e) => setForm({ ...form, companySlogan: e.target.value })}
                      />
                      <div className="sm:col-span-2">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                          <div className="flex-1">
                            <Input
                              label="URL Logo ISP (atau upload gambar di sebelah)"
                              placeholder="https://domain.com/logo.png"
                              value={form.companyLogoUrl?.startsWith("data:") ? "" : form.companyLogoUrl || ""}
                              onChange={(e) => setForm({ ...form, companyLogoUrl: e.target.value || null })}
                            />
                          </div>
                          <label className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition-colors duration-150 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
                            <ImagePlus className="h-4 w-4 text-teal-600" />
                            <span>Upload Logo (PNG/JPG/WEBP ≤500KB)</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              onChange={handleLogoFileChange}
                              className="hidden"
                            />
                          </label>
                          {form.companyLogoUrl ? (
                            <Button
                              type="button"
                              variant="danger"
                              onClick={() => setForm({ ...form, companyLogoUrl: null })}
                            >
                              <Trash2 className="h-4 w-4" /> Hapus Logo
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                <div className="space-y-6">
                  {/* Merchant 1: Billing Tagihan Internet */}
                  <div className="space-y-4 rounded-2xl border border-slate-200 p-5 dark:border-slate-800">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        Merchant 1 — Pembayaran Tagihan Internet (Billing ISP)
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Digunakan untuk pelunasan invoice tagihan internet bulanan pelanggan &amp; mutasi PG billing.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <Select
                        label="Environment Tripay Billing"
                        value={form.tripayEnv}
                        onChange={(e) => setForm({ ...form, tripayEnv: e.target.value })}
                      >
                        <option value="sandbox">SANDBOX (Uji Coba)</option>
                        <option value="production">PRODUKSI (Live)</option>
                      </Select>
                      <Input
                        label="Kode Merchant Billing"
                        placeholder="T12345"
                        value={form.tripayMerchantCode || ""}
                        onChange={(e) => setForm({ ...form, tripayMerchantCode: e.target.value })}
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <Input
                        label={`API Key Merchant 1 ${form.hasTripayKeys ? "(Sudah tersimpan)" : ""}`}
                        type="password"
                        placeholder="Kosongkan jika tidak mengubah"
                        value={tripayApiKey}
                        onChange={(e) => setTripayApiKey(e.target.value)}
                      />
                      <Input
                        label={`Private Key Merchant 1 ${form.hasTripayKeys ? "(Sudah tersimpan)" : ""}`}
                        type="password"
                        placeholder="Kosongkan jika tidak mengubah"
                        value={tripayPrivateKey}
                        onChange={(e) => setTripayPrivateKey(e.target.value)}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950">
                      <span>
                        Callback URL Merchant 1:{" "}
                        <code className="font-mono font-semibold text-teal-600 dark:text-teal-400">
                          /api/webhooks/tripay
                        </code>
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => navigator.clipboard.writeText(`${window.location.origin}/api/webhooks/tripay`)}
                      >
                        <Copy className="h-3.5 w-3.5" /> Salin URL
                      </Button>
                    </div>
                  </div>

                  {/* Merchant 2: Khusus Top-Up Saldo & PPOB Pelanggan */}
                  <div className="space-y-4 rounded-2xl border border-sky-200 bg-sky-50/40 p-5 dark:border-sky-500/30 dark:bg-sky-950/20">
                    <div>
                      <h3 className="text-sm font-bold text-sky-900 dark:text-sky-200">
                        Merchant 2 — Top-Up Saldo &amp; PPOB Pelanggan (Audit Terpisah)
                      </h3>
                      <p className="text-xs text-sky-700/80 dark:text-sky-300/80">
                        Akun merchant Tripay terpisah khusus untuk top-up saldo dompet pelanggan di Portal Pelanggan agar pembukuan PPOB terpisah dari tagihan ISP.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <Select
                        label="Environment Tripay PPOB"
                        value={form.tripayPpobEnv || "sandbox"}
                        onChange={(e) => setForm({ ...form, tripayPpobEnv: e.target.value })}
                      >
                        <option value="sandbox">SANDBOX (Uji Coba)</option>
                        <option value="production">PRODUKSI (Live)</option>
                      </Select>
                      <Input
                        label="Kode Merchant PPOB"
                        placeholder="T67890"
                        value={form.tripayPpobMerchantCode || ""}
                        onChange={(e) => setForm({ ...form, tripayPpobMerchantCode: e.target.value })}
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <Input
                        label={`API Key Merchant 2 ${form.hasTripayPpobKeys ? "(Sudah tersimpan)" : ""}`}
                        type="password"
                        placeholder="Kosongkan jika tidak mengubah"
                        value={tripayPpobApiKey}
                        onChange={(e) => setTripayPpobApiKey(e.target.value)}
                      />
                      <Input
                        label={`Private Key Merchant 2 ${form.hasTripayPpobKeys ? "(Sudah tersimpan)" : ""}`}
                        type="password"
                        placeholder="Kosongkan jika tidak mengubah"
                        value={tripayPpobPrivateKey}
                        onChange={(e) => setTripayPpobPrivateKey(e.target.value)}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-white p-3 text-xs dark:border-sky-500/30 dark:bg-slate-950">
                      <span>
                        Callback URL Merchant 2 (PPOB):{" "}
                        <code className="font-mono font-semibold text-sky-600 dark:text-sky-400">
                          /api/webhooks/tripay-ppob
                        </code>
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => navigator.clipboard.writeText(`${window.location.origin}/api/webhooks/tripay-ppob`)}
                      >
                        <Copy className="h-3.5 w-3.5" /> Salin URL
                      </Button>
                    </div>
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
