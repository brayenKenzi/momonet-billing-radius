"use client";

import React, { useEffect, useState } from "react";
import { Building2, LogIn, Pencil, Plus, Server, Trash2, Users } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { SelectionActionBar } from "@/components/ui/SelectionActionBar";
import {
  BannerNotice,
  Button,
  CurrencyInput,
  EmptyState,
  ErrorState,
  Input,
  LoadingRows,
  Modal,
  StatusBadge,
  Surface
} from "@/components/ui/primitives";
import { apiFetch, fmtDate, fmtRp } from "@/lib/api";

interface TenantRow {
  id: string;
  code: string;
  name: string;
  domain: string | null;
  ownerName: string | null;
  ownerPhone: string | null;
  planName: string;
  maxRouters: number;
  maxCustomers: number;
  maxVouchers: number;
  monthlyFee: number;
  radiusPrefix: string;
  isActive: boolean;
  expiredAt: string | null;
  note: string | null;
  stats: {
    users: number;
    routers: number;
    customers: number;
    vouchers: number;
  };
}

export default function TenantsPage() {
  const [rows, setRows] = useState<TenantRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [form, setForm] = useState({
    code: "",
    name: "",
    domain: "",
    ownerName: "",
    ownerPhone: "",
    planName: "UNLIMITED",
    maxRouters: "0",
    maxCustomers: "0",
    maxVouchers: "0",
    monthlyFee: "0",
    radiusPrefix: "",
    expiredAt: "",
    note: "",
    isActive: true,
    adminFullName: "",
    adminUsername: "",
    adminPassword: ""
  });

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await apiFetch<TenantRow[]>("/api/tenants"));
      setSelectedIds([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat daftar akun RADIUS / Site");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openAdd = () => {
    setEditId(null);
    setForm({
      code: "",
      name: "",
      domain: "",
      ownerName: "",
      ownerPhone: "",
      planName: "UNLIMITED",
      maxRouters: "0",
      maxCustomers: "0",
      maxVouchers: "0",
      monthlyFee: "0",
      radiusPrefix: "",
      expiredAt: "",
      note: "",
      isActive: true,
      adminFullName: "",
      adminUsername: "",
      adminPassword: ""
    });
    setOpen(true);
  };

  const openEdit = (t: TenantRow) => {
    setEditId(t.id);
    setForm({
      code: t.code,
      name: t.name,
      domain: t.domain || "",
      ownerName: t.ownerName || "",
      ownerPhone: t.ownerPhone || "",
      planName: t.planName || "UNLIMITED",
      maxRouters: String(t.maxRouters),
      maxCustomers: String(t.maxCustomers),
      maxVouchers: String(t.maxVouchers),
      monthlyFee: String(t.monthlyFee),
      radiusPrefix: t.radiusPrefix || "",
      expiredAt: t.expiredAt ? t.expiredAt.slice(0, 10) : "",
      note: t.note || "",
      isActive: t.isActive,
      adminFullName: "",
      adminUsername: "",
      adminPassword: ""
    });
    setOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      if (editId) {
        await apiFetch(`/api/tenants/${editId}`, {
          method: "PUT",
          body: JSON.stringify({
            name: form.name,
            domain: form.domain || null,
            ownerName: form.ownerName || null,
            ownerPhone: form.ownerPhone || null,
            planName: form.planName,
            maxRouters: Number(form.maxRouters) || 0,
            maxCustomers: Number(form.maxCustomers) || 0,
            maxVouchers: Number(form.maxVouchers) || 0,
            monthlyFee: Number(form.monthlyFee) || 0,
            radiusPrefix: form.radiusPrefix,
            expiredAt: form.expiredAt || null,
            note: form.note || null,
            isActive: form.isActive
          })
        });
        setNotice({ type: "success", message: `Akun Site "${form.name}" berhasil diperbarui.` });
      } else {
        await apiFetch("/api/tenants", {
          method: "POST",
          body: JSON.stringify({
            code: form.code,
            name: form.name,
            domain: form.domain || undefined,
            ownerName: form.ownerName || undefined,
            ownerPhone: form.ownerPhone || undefined,
            planName: form.planName,
            maxRouters: Number(form.maxRouters) || 0,
            maxCustomers: Number(form.maxCustomers) || 0,
            maxVouchers: Number(form.maxVouchers) || 0,
            monthlyFee: Number(form.monthlyFee) || 0,
            radiusPrefix: form.radiusPrefix || undefined,
            expiredAt: form.expiredAt || null,
            note: form.note || undefined,
            adminFullName: form.adminFullName || undefined,
            adminUsername: form.adminUsername,
            adminPassword: form.adminPassword
          })
        });
        setNotice({
          type: "success",
          message: `Akun Site "${form.name}" & user admin "${form.adminUsername}" berhasil dibuat.`
        });
      }
      setOpen(false);
      await load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menyimpan akun site" });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (t: TenantRow) => {
    if (!confirm(`Hapus Akun Site "${t.name}" (${t.code})?`)) return;
    try {
      await apiFetch(`/api/tenants/${t.id}`, { method: "DELETE" });
      setNotice({ type: "success", message: `Akun Site "${t.name}" dihapus.` });
      await load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menghapus akun site" });
    }
  };

  const enterSite = (tenantId: string) => {
    localStorage.setItem("br_active_tenant", tenantId);
    window.location.href = "/home";
  };

  return (
    <AppShell
      title="Akun RADIUS & Multi-Site"
      subtitle="Kelola billing terpisah untuk masing-masing site ISP Anda maupun akun penyewa server RADIUS mandiri (kuota 0 = Unlimited)."
      actions={
        <Button onClick={openAdd}>
          <Plus className="h-4 w-4" /> Tambah Site / Akun RADIUS
        </Button>
      }
    >
      <div className="space-y-4">
        {notice ? <BannerNotice type={notice.type} message={notice.message} /> : null}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-teal-700 bg-teal-600 p-4 text-white">
            <div className="text-xs font-bold uppercase opacity-85">Total Akun / Site</div>
            <div className="tabular-nums mt-1 text-2xl font-extrabold">{rows.length}</div>
          </div>
          <div className="rounded-2xl border border-blue-700 bg-blue-600 p-4 text-white">
            <div className="text-xs font-bold uppercase opacity-85">Total Pelanggan Seluruh Site</div>
            <div className="tabular-nums mt-1 text-2xl font-extrabold">
              {rows.reduce((s, r) => s + r.stats.customers, 0)}
            </div>
          </div>
          <div className="rounded-2xl border border-emerald-700 bg-emerald-600 p-4 text-white">
            <div className="text-xs font-bold uppercase opacity-85">Estimasi Pendapatan Sewa / Bln</div>
            <div className="tabular-nums mt-1 text-2xl font-extrabold">
              {fmtRp(rows.filter((r) => r.isActive).reduce((s, r) => s + r.monthlyFee, 0))}
            </div>
          </div>
        </div>

        <Surface className="overflow-hidden">
          {loading ? (
            <LoadingRows />
          ) : error ? (
            <ErrorState message={error} onRetry={load} />
          ) : rows.length === 0 ? (
            <EmptyState
              title="Belum Ada Site / Akun RADIUS"
              description="Tambahkan akun billing untuk Site 2, Site 3, atau penyewa server RADIUS baru."
              action={
                <Button onClick={openAdd}>
                  <Plus className="h-4 w-4" /> Buat Akun Site
                </Button>
              }
            />
          ) : (
            <>
              {(() => {
                const selectedRows = rows.filter((t) => selectedIds.includes(t.id));
                const selectedSingle = selectedRows.length === 1 ? selectedRows[0] : null;
                const deletableRows = selectedRows.filter((t) => t.id !== "default");
                return (
                  <SelectionActionBar
                    count={selectedIds.length}
                    label="site dipilih"
                    singleName={selectedSingle?.name}
                    onClear={() => setSelectedIds([])}
                  >
                    {selectedSingle ? (
                      <>
                        <Button size="sm" variant="secondary" onClick={() => enterSite(selectedSingle.id)}>
                          <LogIn className="h-3.5 w-3.5" /> Masuk
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => openEdit(selectedSingle)}>
                          <Pencil className="h-3.5 w-3.5" /> Edit
                        </Button>
                        {selectedSingle.id !== "default" ? (
                          <Button size="sm" variant="danger" onClick={() => void handleDelete(selectedSingle)}>
                            <Trash2 className="h-3.5 w-3.5" /> Hapus
                          </Button>
                        ) : null}
                      </>
                    ) : deletableRows.length > 0 ? (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={async () => {
                          if (!confirm(`Hapus ${deletableRows.length} site terpilih?`)) return;
                          for (const t of deletableRows) {
                            await apiFetch(`/api/tenants/${t.id}`, { method: "DELETE" });
                          }
                          setNotice({ type: "success", message: `${deletableRows.length} site dihapus.` });
                          await load();
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Hapus ({deletableRows.length})
                      </Button>
                    ) : null}
                  </SelectionActionBar>
                );
              })()}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-3">
                        <input
                          type="checkbox"
                          checked={rows.length > 0 && rows.every((t) => selectedIds.includes(t.id))}
                          onChange={() =>
                            setSelectedIds(
                              rows.length > 0 && rows.every((t) => selectedIds.includes(t.id))
                                ? []
                                : rows.map((t) => t.id)
                            )
                          }
                        />
                      </th>
                      <th className="px-4 py-3 font-semibold">Nama Site / ISP</th>
                      <th className="px-4 py-3 font-semibold">Pemilik / Kontak</th>
                      <th className="px-4 py-3 font-semibold">Paket &amp; Kuota</th>
                      <th className="px-4 py-3 font-semibold">Statistik Penggunaan</th>
                      <th className="px-4 py-3 font-semibold">Biaya Sewa / Masa Aktif</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {rows.map((t) => (
                      <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-3 py-3.5">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(t.id)}
                            onChange={() =>
                              setSelectedIds((prev) =>
                                prev.includes(t.id) ? prev.filter((x) => x !== t.id) : [...prev, t.id]
                              )
                            }
                          />
                        </td>
                        <td className="px-4 py-3.5">
                          <button
                            type="button"
                            onClick={() => openEdit(t)}
                            className="flex items-center gap-2 text-left font-bold text-teal-700 hover:underline dark:text-teal-300"
                            title="Klik untuk edit site"
                          >
                            <Building2 className="h-4 w-4 text-teal-600" />
                            <span>{t.name}</span>
                          </button>
                          <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                            Kode: {t.code} {t.domain ? `· ${t.domain}` : ""}
                          </div>
                        </td>
                      <td className="px-4 py-3.5">
                        <div className="font-medium">{t.ownerName || "-"}</div>
                        <div className="font-mono text-[11px] text-slate-500">{t.ownerPhone || "-"}</div>
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge tone="sky">{t.planName}</StatusBadge>
                        <div className="mt-1 text-[11px] text-slate-500">
                          Router: {t.maxRouters === 0 ? "Unlimited" : t.maxRouters} · Plg:{" "}
                          {t.maxCustomers === 0 ? "Unlimited" : t.maxCustomers} · VC:{" "}
                          {t.maxVouchers === 0 ? "Unlimited" : t.maxVouchers}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 dark:bg-slate-800">
                            <Server className="h-3 w-3" /> {t.stats.routers} NAS
                          </span>
                          <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 dark:bg-slate-800">
                            <Users className="h-3 w-3" /> {t.stats.customers} Plg
                          </span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 dark:bg-slate-800">
                            {t.stats.vouchers} VC
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="tabular-nums font-mono font-bold">{fmtRp(t.monthlyFee)}/bln</div>
                        <div className="text-[11px] text-slate-500">
                          Exp: {t.expiredAt ? fmtDate(t.expiredAt) : "Unlimited"}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge tone={t.isActive ? "emerald" : "rose"}>
                          {t.isActive ? "AKTIF" : "SUSPEND"}
                        </StatusBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )}
        </Surface>
      </div>

      <Modal
        open={open}
        wide
        title={editId ? "Edit Akun Site / Penyewa RADIUS" : "Tambah Site Baru / Akun Penyewa RADIUS"}
        onClose={() => setOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Kode Site (Slug Unik) *"
              placeholder="site2"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "") })}
              disabled={!!editId}
              required
            />
            <Input
              label="Nama Site / Nama ISP Penyewa *"
              placeholder="Site 2 - Cabang Timur"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input
              label="Nama Pemilik / PIC"
              value={form.ownerName}
              onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
            />
            <Input
              label="No. WhatsApp PIC"
              value={form.ownerPhone}
              onChange={(e) => setForm({ ...form, ownerPhone: e.target.value })}
            />
            <Input
              label="Domain / Subdomain (Opsional)"
              placeholder="site2.domain.my.id"
              value={form.domain}
              onChange={(e) => setForm({ ...form, domain: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <Input
              label="Paket"
              value={form.planName}
              onChange={(e) => setForm({ ...form, planName: e.target.value })}
            />
            <Input
              label="Max Router (0=Unlim)"
              type="number"
              min={0}
              value={form.maxRouters}
              onChange={(e) => setForm({ ...form, maxRouters: e.target.value })}
            />
            <Input
              label="Max Pelanggan (0=Unlim)"
              type="number"
              min={0}
              value={form.maxCustomers}
              onChange={(e) => setForm({ ...form, maxCustomers: e.target.value })}
            />
            <Input
              label="Max Voucher (0=Unlim)"
              type="number"
              min={0}
              value={form.maxVouchers}
              onChange={(e) => setForm({ ...form, maxVouchers: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <CurrencyInput
              label="Biaya Sewa / Bulan (0=Pemakaian Pribadi)"
              value={form.monthlyFee}
              onValueChange={(v) => setForm({ ...form, monthlyFee: v })}
            />
            <Input
              label="Masa Berlaku (Kosong = Selamanya)"
              type="date"
              value={form.expiredAt}
              onChange={(e) => setForm({ ...form, expiredAt: e.target.value })}
            />
            <Input
              label="Catatan"
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
            />
          </div>

          {!editId ? (
            <div className="space-y-3 rounded-xl border border-teal-200 bg-teal-50/50 p-4 dark:border-teal-500/30 dark:bg-teal-950/30">
              <div className="text-xs font-bold text-teal-800 dark:text-teal-300">
                Akun Login Admin Pertama untuk Site Ini
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Input
                  label="Nama Admin"
                  placeholder="Admin Site 2"
                  value={form.adminFullName}
                  onChange={(e) => setForm({ ...form, adminFullName: e.target.value })}
                />
                <Input
                  label="Username Login *"
                  placeholder="admin_site2"
                  value={form.adminUsername}
                  onChange={(e) => setForm({ ...form, adminUsername: e.target.value })}
                  required
                />
                <Input
                  label="Password Login *"
                  type="password"
                  placeholder="Minimal 6 karakter"
                  value={form.adminPassword}
                  onChange={(e) => setForm({ ...form, adminPassword: e.target.value })}
                  required
                />
              </div>
            </div>
          ) : (
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
              />
              <span>Akun Site / Penyewa Aktif (Jika dicabut centang, admin site ini tidak bisa login)</span>
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Menyimpan..." : editId ? "Simpan Perubahan" : "Buat Akun Site / RADIUS"}
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
