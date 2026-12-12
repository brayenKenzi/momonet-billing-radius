"use client";

import React, { useEffect, useState } from "react";
import { Copy, ExternalLink, Globe, ImagePlus, MapPin, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { SelectionActionBar } from "@/components/ui/SelectionActionBar";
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
  radiusRealms: string;
  radiusStripRealm: boolean;
  saasBaseDomain: string;
  adminWhitelistIp: string | null;
}

interface SubdomainSiteRow {
  id: string;
  code: string;
  name: string;
  domain: string | null;
  isActive: boolean;
  stats: {
    users: number;
    routers: number;
    customers: number;
    vouchers: number;
  };
}

interface SaasOrderRow {
  id: string;
  orderCode: string;
  planName: string;
  billingCycle: string;
  amount: number;
  domain: string;
  ispName: string;
  ownerName: string;
  ownerPhone: string;
  status: string;
  createdAt: string;
}

interface ApiKeyRow {
  id: string;
  name: string;
  apiKey: string;
  whitelistIp: string | null;
  isActive: boolean;
}

interface RegionRow {
  id: string;
  name: string;
  description: string | null;
  _count?: {
    subscriptions: number;
    odps: number;
    odcs: number;
  };
}

export default function SettingPage() {
  const [tab, setTab] = useState<"utama" | "domain" | "portal" | "tripay" | "api" | "wilayah">("utama");
  const [form, setForm] = useState<SettingPayload | null>(null);
  const [tripayApiKey, setTripayApiKey] = useState("");
  const [tripayPrivateKey, setTripayPrivateKey] = useState("");
  const [tripayPpobApiKey, setTripayPpobApiKey] = useState("");
  const [tripayPpobPrivateKey, setTripayPpobPrivateKey] = useState("");
  const [apiKeys, setApiKeys] = useState<ApiKeyRow[]>([]);
  const [regions, setRegions] = useState<RegionRow[]>([]);
  const [regionEditId, setRegionEditId] = useState<string | null>(null);
  const [regionName, setRegionName] = useState("");
  const [regionDesc, setRegionDesc] = useState("");
  const [regionBusy, setRegionBusy] = useState(false);
  const [newKeyName, setNewKeyName] = useState("");
  const [newKeyIp, setNewKeyIp] = useState("");
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [sites, setSites] = useState<SubdomainSiteRow[]>([]);
  const [saasOrders, setSaasOrders] = useState<SaasOrderRow[]>([]);
  const [selectedSiteIds, setSelectedSiteIds] = useState<string[]>([]);
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [siteBusy, setSiteBusy] = useState(false);
  const [newSite, setNewSite] = useState({
    code: "",
    name: "",
    adminUsername: "",
    adminPassword: ""
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [s, ks, regs, me] = await Promise.all([
        apiFetch<SettingPayload>("/api/settings"),
        apiFetch<ApiKeyRow[]>("/api/api-keys").catch(() => []),
        apiFetch<RegionRow[]>("/api/regions").catch(() => []),
        apiFetch<{ user?: { isSuperAdmin?: boolean } }>("/api/auth/me").catch(() => ({ user: undefined }))
      ]);
      const superFlag = Boolean(me?.user?.isSuperAdmin);
      setIsSuperAdmin(superFlag);
      if (superFlag) {
        const [tenantList, orderList] = await Promise.all([
          apiFetch<SubdomainSiteRow[]>("/api/tenants").catch(() => []),
          apiFetch<SaasOrderRow[]>("/api/saas/orders").catch(() => [])
        ]);
        setSites(tenantList);
        setSaasOrders(orderList);
        setSelectedSiteIds([]);
        setSelectedOrderIds([]);
      }
      setForm({
        ...s,
        radiusRealms: s.radiusRealms ?? "",
        radiusStripRealm: s.radiusStripRealm ?? true,
        saasBaseDomain: s.saasBaseDomain ?? "adtradius.my.id"
      });
      setApiKeys(ks);
      setRegions(regs);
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

  const handleSaveRegion = async () => {
    const clean = regionName.trim();
    if (!clean) {
      setNotice({ type: "error", message: "Nama wilayah wajib diisi." });
      return;
    }
    setRegionBusy(true);
    setNotice(null);
    try {
      if (regionEditId) {
        await apiFetch(`/api/regions/${regionEditId}`, {
          method: "PUT",
          body: JSON.stringify({ name: clean, description: regionDesc.trim() || null })
        });
        setNotice({ type: "success", message: `Wilayah "${clean}" berhasil diperbarui.` });
      } else {
        await apiFetch("/api/regions", {
          method: "POST",
          body: JSON.stringify({ name: clean, description: regionDesc.trim() || null })
        });
        setNotice({ type: "success", message: `Wilayah "${clean}" berhasil ditambahkan.` });
      }
      setRegionEditId(null);
      setRegionName("");
      setRegionDesc("");
      await load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menyimpan wilayah" });
    } finally {
      setRegionBusy(false);
    }
  };

  const handleDeleteRegion = async (reg: RegionRow) => {
    if (!confirm(`Hapus wilayah "${reg.name}"?`)) return;
    setNotice(null);
    try {
      await apiFetch(`/api/regions/${reg.id}`, { method: "DELETE" });
      setNotice({ type: "success", message: `Wilayah "${reg.name}" berhasil dihapus.` });
      await load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menghapus wilayah" });
    }
  };

  const handleCreateSite = async () => {
    const cleanCode = newSite.code.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
    if (!cleanCode || cleanCode.length < 2 || !newSite.name.trim()) {
      setNotice({ type: "error", message: "Nama subdomain & Nama ISP wajib diisi (min 2 karakter)." });
      return;
    }
    if (newSite.adminUsername.trim().length < 3 || newSite.adminPassword.length < 6) {
      setNotice({ type: "error", message: "Username admin min 3 karakter & password min 6 karakter." });
      return;
    }
    setSiteBusy(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ subdomainUrl?: string }>("/api/tenants", {
        method: "POST",
        body: JSON.stringify({
          code: cleanCode,
          name: newSite.name.trim(),
          adminUsername: newSite.adminUsername.trim(),
          adminPassword: newSite.adminPassword
        })
      });
      setNewSite({ code: "", name: "", adminUsername: "", adminPassword: "" });
      setNotice({
        type: "success",
        message: `Subdomain site ${res.subdomainUrl || cleanCode} berhasil dibuat otomatis.`
      });
      await load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal membuat subdomain site" });
    } finally {
      setSiteBusy(false);
    }
  };

  const handleDeleteSite = async (site: SubdomainSiteRow) => {
    if (!confirm(`Hapus site "${site.name}" (${site.domain || site.code})?`)) return;
    setNotice(null);
    try {
      await apiFetch(`/api/tenants/${site.id}`, { method: "DELETE" });
      setNotice({ type: "success", message: `Site "${site.name}" berhasil dihapus.` });
      await load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menghapus site" });
    }
  };

  const handleConfirmSaasOrder = async (ord: SaasOrderRow) => {
    if (!confirm(`Konfirmasi lunas & aktifkan otomatis subdomain ${ord.domain} untuk ${ord.ispName}?`)) {
      return;
    }
    setNotice(null);
    try {
      await apiFetch(`/api/saas/orders/${ord.id}/confirm`, { method: "POST" });
      setNotice({
        type: "success",
        message: `Order ${ord.orderCode} dikonfirmasi & subdomain https://${ord.domain} aktif.`
      });
      await load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal aktivasi order" });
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
            { id: "domain", label: isSuperAdmin ? "2. Custom Domain" : "2. Domain & Keamanan" },
            { id: "portal", label: "3. Portal Pelanggan" },
            { id: "tripay", label: "4. Pembayaran (Tripay)" },
            ...(isSuperAdmin ? [{ id: "api", label: "5. Pengaturan API" }] : []),
            { id: "wilayah", label: isSuperAdmin ? "6. Wilayah / Area" : "5. Wilayah / Area" }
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
                      placeholder="hotspot.namaisp.net"
                      value={form.hotspotDnsName || ""}
                      onChange={(e) => setForm({ ...form, hotspotDnsName: e.target.value })}
                    />
                    <Input
                      label="GenieACS NBI URL"
                      placeholder="http://ip-server-acs:7557"
                      value={form.genieacsNbiUrl || ""}
                      onChange={(e) => setForm({ ...form, genieacsNbiUrl: e.target.value })}
                    />
                  </div>
                </div>
              ) : null}

              {tab === "domain" ? (
                <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
                  {isSuperAdmin ? (
                    <p>
                      Server ini menjalankan Nginx & Cloudflare Tunnel (`cloudflared`) secara terpisah.
                      Gunakan template vhost <code>infra/nginx/billing-radius.conf.example</code> untuk
                      mengarahkan subdomain Anda ke <code>127.0.0.1:4100</code> tanpa menyentuh konfigurasi
                      eksisting.
                    </p>
                  ) : (
                    <p>
                      Kelola keamanan IP akses admin serta konfigurasi Domain / Realm autentikasi PPPoE dan
                      Hotspot untuk jaringan Anda.
                    </p>
                  )}
                  <Input
                    label="Whitelist IP Admin Panel (Opsional, pisahkan koma)"
                    placeholder="192.168.1.0/24, 10.20.0.0/24"
                    value={form.adminWhitelistIp || ""}
                    onChange={(e) => setForm({ ...form, adminWhitelistIp: e.target.value })}
                  />
                  <div className="mt-4 space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-950/60">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        Konfigurasi Domain / Realm Autentikasi PPPoE &amp; Hotspot
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Aktifkan jika MikroTik menggunakan kolom Domain / Realm (contoh: user{" "}
                        <code>pelanggan@namaisp</code> dicocokkan dengan akun <code>pelanggan</code>). Matikan jika
                        login wajib persis sama dengan username.
                      </p>
                    </div>
                    <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                      <input
                        type="checkbox"
                        checked={form.radiusStripRealm ?? true}
                        onChange={(e) => setForm({ ...form, radiusStripRealm: e.target.checked })}
                        className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                      />
                      <span>Aktifkan Normalisasi Suffix @domain (Strip Realm Fleksibel)</span>
                    </label>
                    <Input
                      label="Daftar Domain / Realm Diizinkan (pisahkan koma)"
                      placeholder="namaisp, isp.net"
                      value={form.radiusRealms || ""}
                      onChange={(e) => setForm({ ...form, radiusRealms: e.target.value })}
                      disabled={!form.radiusStripRealm}
                    />
                  </div>

                  {isSuperAdmin ? (
                    <div className="mt-4 space-y-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-950/60">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                            <Globe className="h-4 w-4 text-teal-600" />
                            Auto-Subdomain Multi-Site &amp; Billing Terpisah
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Setiap site mendapatkan database billing terisolasi &amp; alamat subdomain otomatis
                            (misal: <code>namaisp.{form.saasBaseDomain || "adtradius.my.id"}</code>).
                          </p>
                        </div>
                      </div>

                      <Input
                        label="Domain Induk Auto-Subdomain"
                        placeholder="adtradius.my.id"
                        value={form.saasBaseDomain || "adtradius.my.id"}
                        onChange={(e) => setForm({ ...form, saasBaseDomain: e.target.value })}
                      />

                      <div className="rounded-xl border border-sky-200 bg-sky-50/70 px-4 py-3 text-xs text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-200">
                        <strong>Setup Cloudflare Wildcard (Cukup 1x):</strong> Pada Cloudflare Zero Trust Tunnel
                        tambahkan Public Hostname wildcard{" "}
                        <code>*.{form.saasBaseDomain || "adtradius.my.id"}</code> mengarah ke{" "}
                        <code>http://127.0.0.1:4100</code>. Setelah itu setiap subdomain baru langsung aktif
                        otomatis tanpa konfigurasi ulang server atau tunnel.
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <Input
                          label="Nama Subdomain *"
                          placeholder="namasite"
                          value={newSite.code}
                          onChange={(e) => setNewSite({ ...newSite, code: e.target.value.toLowerCase() })}
                        />
                        <Input
                          label="Nama ISP / Site *"
                          placeholder="Nama ISP"
                          value={newSite.name}
                          onChange={(e) => setNewSite({ ...newSite, name: e.target.value })}
                        />
                        <Input
                          label="Username Admin Site *"
                          placeholder="adminsite"
                          value={newSite.adminUsername}
                          onChange={(e) => setNewSite({ ...newSite, adminUsername: e.target.value })}
                        />
                        <Input
                          label="Password Admin Site *"
                          type="password"
                          placeholder="Min 6 karakter"
                          value={newSite.adminPassword}
                          onChange={(e) => setNewSite({ ...newSite, adminPassword: e.target.value })}
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="text-xs text-slate-500">
                          Preview URL:{" "}
                          <code className="font-mono font-semibold text-teal-700 dark:text-teal-300">
                            https://
                            {(newSite.code || "sitebaru")
                              .trim()
                              .toLowerCase()
                              .replace(/[^a-z0-9-]+/g, "-")}
                            .{form.saasBaseDomain || "adtradius.my.id"}
                          </code>
                        </div>
                        <Button type="button" onClick={handleCreateSite} disabled={siteBusy}>
                          <Plus className="h-4 w-4" />{" "}
                          {siteBusy ? "Membuat..." : "Buat Subdomain Site"}
                        </Button>
                      </div>

                      {sites.length > 0 ? (
                        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                          {(() => {
                            const selectedSites = sites.filter((s) => selectedSiteIds.includes(s.id));
                            const deletableSites = selectedSites.filter((s) => s.id !== "default");
                            const singleSite = selectedSites.length === 1 ? selectedSites[0] : null;
                            return (
                              <SelectionActionBar
                                count={selectedSiteIds.length}
                                label="site dipilih"
                                singleName={singleSite?.name}
                                onClear={() => setSelectedSiteIds([])}
                              >
                                {deletableSites.length > 0 ? (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="danger"
                                    onClick={async () => {
                                      for (const s of deletableSites) {
                                        await handleDeleteSite(s);
                                      }
                                    }}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" /> Hapus Site ({deletableSites.length})
                                  </Button>
                                ) : null}
                              </SelectionActionBar>
                            );
                          })()}
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                              <tr>
                                <th className="px-3 py-2.5">
                                  <input
                                    type="checkbox"
                                    checked={sites.length > 0 && sites.every((s) => selectedSiteIds.includes(s.id))}
                                    onChange={() =>
                                      setSelectedSiteIds(
                                        sites.length > 0 && sites.every((s) => selectedSiteIds.includes(s.id))
                                          ? []
                                          : sites.map((s) => s.id)
                                      )
                                    }
                                  />
                                </th>
                                <th className="px-3 py-2.5 font-semibold">Nama Site</th>
                                <th className="px-3 py-2.5 font-semibold">Subdomain</th>
                                <th className="px-3 py-2.5 font-semibold">Statistik</th>
                                <th className="px-3 py-2.5 font-semibold">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                              {sites.map((site) => {
                                const displayDomain =
                                  site.domain ||
                                  (site.id === "default"
                                    ? `billing.${form.saasBaseDomain || "adtradius.my.id"}`
                                    : `${site.code}.${form.saasBaseDomain || "adtradius.my.id"}`);
                                return (
                                  <tr key={site.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                                    <td className="px-3 py-2.5">
                                      <input
                                        type="checkbox"
                                        checked={selectedSiteIds.includes(site.id)}
                                        onChange={() =>
                                          setSelectedSiteIds((prev) =>
                                            prev.includes(site.id) ? prev.filter((x) => x !== site.id) : [...prev, site.id]
                                          )
                                        }
                                      />
                                    </td>
                                    <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                                      {site.name}
                                    </td>
                                    <td className="px-3 py-2.5 font-mono">
                                      <a
                                        href={`https://${displayDomain}`}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1 text-teal-600 hover:underline dark:text-teal-400"
                                      >
                                        {displayDomain}
                                        <ExternalLink className="h-3 w-3" />
                                      </a>
                                    </td>
                                    <td className="tabular-nums px-3 py-2.5 text-slate-500">
                                      {site.stats.routers} NAS · {site.stats.customers} Plg ·{" "}
                                      {site.stats.vouchers} VC
                                    </td>
                                    <td className="px-3 py-2.5">
                                      <span
                                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                          site.isActive
                                            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                                            : "bg-rose-100 text-rose-700"
                                        }`}
                                      >
                                        {site.isActive ? "AKTIF" : "NONAKTIF"}
                                      </span>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      ) : null}

                      {saasOrders.length > 0 ? (
                        <div className="space-y-2 pt-2">
                          <h4 className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                            Pesanan Pendaftaran Subdomain Otomatis ({saasOrders.length})
                          </h4>
                          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                            {(() => {
                              const selectedOrders = saasOrders.filter((o) => selectedOrderIds.includes(o.id));
                              const pendingOrders = selectedOrders.filter((o) => o.status !== "PAID");
                              const singleOrder = selectedOrders.length === 1 ? selectedOrders[0] : null;
                              return (
                                <SelectionActionBar
                                  count={selectedOrderIds.length}
                                  label="pesanan dipilih"
                                  singleName={singleOrder ? `${singleOrder.orderCode} (${singleOrder.ispName})` : null}
                                  onClear={() => setSelectedOrderIds([])}
                                >
                                  {pendingOrders.length > 0 ? (
                                    <Button
                                      type="button"
                                      size="sm"
                                      onClick={async () => {
                                        for (const ord of pendingOrders) {
                                          await handleConfirmSaasOrder(ord);
                                        }
                                      }}
                                    >
                                      Konfirmasi Lunas &amp; Aktifkan ({pendingOrders.length})
                                    </Button>
                                  ) : null}
                                </SelectionActionBar>
                              );
                            })()}
                            <table className="w-full text-left text-xs">
                              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                                <tr>
                                  <th className="px-3 py-2.5">
                                    <input
                                      type="checkbox"
                                      checked={saasOrders.length > 0 && saasOrders.every((o) => selectedOrderIds.includes(o.id))}
                                      onChange={() =>
                                        setSelectedOrderIds(
                                          saasOrders.length > 0 && saasOrders.every((o) => selectedOrderIds.includes(o.id))
                                            ? []
                                            : saasOrders.map((o) => o.id)
                                        )
                                      }
                                    />
                                  </th>
                                  <th className="px-3 py-2.5 font-semibold">Order</th>
                                  <th className="px-3 py-2.5 font-semibold">ISP &amp; Subdomain</th>
                                  <th className="px-3 py-2.5 font-semibold">Paket / Nominal</th>
                                  <th className="px-3 py-2.5 font-semibold">Status</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                                {saasOrders.map((ord) => (
                                  <tr key={ord.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                                    <td className="px-3 py-2.5">
                                      <input
                                        type="checkbox"
                                        checked={selectedOrderIds.includes(ord.id)}
                                        onChange={() =>
                                          setSelectedOrderIds((prev) =>
                                            prev.includes(ord.id) ? prev.filter((x) => x !== ord.id) : [...prev, ord.id]
                                          )
                                        }
                                      />
                                    </td>
                                    <td className="px-3 py-2.5 font-mono text-[11px] font-semibold">
                                      {ord.orderCode}
                                    </td>
                                    <td className="px-3 py-2.5">
                                      <div className="font-semibold">{ord.ispName}</div>
                                      <div className="font-mono text-[11px] text-teal-600 dark:text-teal-400">
                                        {ord.domain}
                                      </div>
                                    </td>
                                    <td className="tabular-nums px-3 py-2.5">
                                      <div>{ord.planName}</div>
                                      <div className="font-mono font-bold">
                                        Rp {ord.amount.toLocaleString("id-ID")}
                                      </div>
                                    </td>
                                    <td className="px-3 py-2.5">
                                      <span
                                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                          ord.status === "PAID"
                                            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                                            : "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                                        }`}
                                      >
                                        {ord.status}
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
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
                      placeholder="192.168.1.0/24"
                      value={newKeyIp}
                      onChange={(e) => setNewKeyIp(e.target.value)}
                    />
                    <div className="pt-6">
                      <Button
                        type="button"
                        onClick={async () => {
                          if (!newKeyName.trim()) {
                            setNotice({ type: "error", message: "Nama Aplikasi API wajib diisi." });
                            return;
                          }
                          setNotice(null);
                          try {
                            const created = await apiFetch<{ apiKey: string; plainSecret: string }>("/api/api-keys", {
                              method: "POST",
                              body: JSON.stringify({ name: newKeyName, whitelistIp: newKeyIp || undefined })
                            });
                            setCreatedSecret(`API Key: ${created.apiKey} | Secret: ${created.plainSecret}`);
                            setNewKeyName("");
                            setNewKeyIp("");
                            setNotice({ type: "success", message: "API Key berhasil dibuat." });
                            load();
                          } catch (err) {
                            setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal membuat API Key" });
                          }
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
                            if (!confirm(`Hapus API Key "${k.name}"?`)) return;
                            try {
                              await apiFetch(`/api/api-keys/${k.id}`, { method: "DELETE" });
                              setNotice({ type: "success", message: `API Key "${k.name}" dihapus.` });
                              load();
                            } catch (err) {
                              setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menghapus API Key" });
                            }
                          }}
                        >
                          <Trash2 className="h-4 w-4 text-rose-500" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {tab === "wilayah" ? (
                <div className="space-y-5">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                    <h3 className="mb-3 flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                      <MapPin className="h-4 w-4 text-teal-600" />{" "}
                      {regionEditId ? "Edit Wilayah Layanan" : "Tambah Wilayah Layanan Baru"}
                    </h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
                      <Input
                        label="Nama Wilayah *"
                        placeholder="Contoh: Area Pusat / Zona 1"
                        value={regionName}
                        onChange={(e) => setRegionName(e.target.value)}
                      />
                      <Input
                        label="Keterangan / Area (Opsional)"
                        placeholder="Area Timur / POP Utama"
                        value={regionDesc}
                        onChange={(e) => setRegionDesc(e.target.value)}
                      />
                      <div className="flex gap-2">
                        <Button type="button" disabled={regionBusy} onClick={handleSaveRegion}>
                          <Plus className="h-4 w-4" />
                          {regionBusy ? "Menyimpan..." : regionEditId ? "Simpan Perubahan" : "Tambah Wilayah"}
                        </Button>
                        {regionEditId ? (
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => {
                              setRegionEditId(null);
                              setRegionName("");
                              setRegionDesc("");
                            }}
                          >
                            Batal
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {regions.length === 0 ? (
                      <p className="py-4 text-center text-sm text-slate-500">
                        Belum ada wilayah terdaftar. Tambahkan wilayah pertama di atas.
                      </p>
                    ) : (
                      regions.map((reg) => (
                        <div
                          key={reg.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3 text-xs dark:border-slate-800"
                        >
                          <div>
                            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                              {reg.name}
                            </div>
                            <div className="mt-0.5 text-slate-500">
                              {reg.description || "Tanpa keterangan"} · Pelanggan:{" "}
                              <strong>{reg._count?.subscriptions ?? 0}</strong> · ODP:{" "}
                              <strong>{reg._count?.odps ?? 0}</strong> · ODC:{" "}
                              <strong>{reg._count?.odcs ?? 0}</strong>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                setRegionEditId(reg.id);
                                setRegionName(reg.name);
                                setRegionDesc(reg.description || "");
                              }}
                              title="Edit Wilayah"
                            >
                              <Pencil className="h-3.5 w-3.5" /> Edit
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => void handleDeleteRegion(reg)}
                              title="Hapus Wilayah"
                            >
                              <Trash2 className="h-4 w-4 text-rose-500" />
                            </Button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ) : null}

              {tab !== "api" && tab !== "wilayah" ? (
                <div className="flex justify-end pt-2">
                  <Button type="submit">
                    <Save className="h-4 w-4" /> Simpan Pengaturan
                  </Button>
                </div>
              ) : null}
            </form>
          )}
        </Surface>
      </div>
    </AppShell>
  );
}
