"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Ban, CheckCircle2, Pencil, Plus, Search, Trash2 } from "lucide-react";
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
  Select,
  StatusBadge,
  Surface
} from "@/components/ui/primitives";
import { apiFetch, fmtRp, sanitizeHexColor } from "@/lib/api";

const COLOR_PRESETS = [
  "#007BFF",
  "#10B981",
  "#8B5CF6",
  "#F59E0B",
  "#EF4444",
  "#EC4899",
  "#06B6D4",
  "#84CC16",
  "#F97316",
  "#6366F1",
  "#14B8A6",
  "#64748B"
];

function pickNextDistinctColor(usedRows: Array<{ color?: string }>): string {
  const used = new Set(usedRows.map((r) => (r.color || "").toUpperCase()));
  const unused = COLOR_PRESETS.find((c) => !used.has(c));
  return unused || COLOR_PRESETS[usedRows.length % COLOR_PRESETS.length];
}

interface VoucherProfileRow {
  id: string;
  name: string;
  color: string;
  radiusGroup: string;
  addressList: string | null;
  rateLimit: string;
  sharedUsers: number;
  quotaUnit: string;
  quotaValue: number;
  quotaMb: number | null;
  durationUnit: string;
  durationValue: number;
  durationMin: number | null;
  activeUnit: string;
  activeValue: number;
  activeDays: number;
  hpp: number;
  commission: number;
  price: number;
  isActive: boolean;
  _count?: { vouchers: number };
}

export default function VoucherProfilesPage() {
  const [rows, setRows] = useState<VoucherProfileRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [radiusGroupManual, setRadiusGroupManual] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");
  const [search, setSearch] = useState("");

  const emptyForm = {
    name: "",
    color: "#007BFF",
    radiusGroup: "",
    addressList: "",
    rateLimit: "1M/1500k 0/0 0/0 0/0 8 0/0",
    sharedUsers: "1",
    quotaUnit: "UNLIMITED",
    quotaValue: "0",
    durationUnit: "UNLIMITED",
    durationValue: "0",
    activeUnit: "HARI",
    activeValue: "1",
    price: "2000",
    commission: "500"
  };

  const [form, setForm] = useState(emptyForm);

  const load = async () => {
    setLoading(true);
    try {
      setRows(await apiFetch<VoucherProfileRow[]>("/api/voucher-profiles"));
      setSelectedIds([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat profile voucher");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openAdd = () => {
    setEditId(null);
    setRadiusGroupManual(false);
    setForm({
      ...emptyForm,
      color: pickNextDistinctColor(rows),
      radiusGroup: rows[0]?.radiusGroup || "DEFAULT"
    });
    setOpen(true);
  };

  const openEdit = (p: VoucherProfileRow) => {
    setEditId(p.id);
    setRadiusGroupManual(true);
    setForm({
      name: p.name,
      color: sanitizeHexColor(p.color, "#007BFF"),
      radiusGroup: p.radiusGroup,
      addressList: p.addressList || "",
      rateLimit: p.rateLimit || "",
      sharedUsers: String(p.sharedUsers || 1),
      quotaUnit: p.quotaUnit || (p.quotaMb ? "MB" : "UNLIMITED"),
      quotaValue: String(p.quotaValue || p.quotaMb || 0),
      durationUnit: p.durationUnit || (p.durationMin ? "MENIT" : "UNLIMITED"),
      durationValue: String(p.durationValue || p.durationMin || 0),
      activeUnit: p.activeUnit || "HARI",
      activeValue: String(p.activeValue || p.activeDays || 1),
      price: String(p.price || 0),
      commission: String(p.commission || 0)
    });
    setOpen(true);
  };

  const priceNum = Number(form.price) || 0;
  const commissionNum = Number(form.commission) || 0;
  const autoHpp = Math.max(0, priceNum - commissionNum);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const payload = {
      name: form.name,
      color: sanitizeHexColor(form.color, "#007BFF"),
      radiusGroup: form.radiusGroup,
      addressList: form.addressList.trim() || null,
      rateLimit: form.rateLimit.trim(),
      sharedUsers: Number(form.sharedUsers) || 1,
      quotaUnit: form.quotaUnit,
      quotaValue: form.quotaUnit === "UNLIMITED" ? 0 : Number(form.quotaValue) || 0,
      durationUnit: form.durationUnit,
      durationValue: form.durationUnit === "UNLIMITED" ? 0 : Number(form.durationValue) || 0,
      activeUnit: form.activeUnit,
      activeValue: Math.max(1, Number(form.activeValue) || 1),
      price: priceNum,
      commission: commissionNum,
      hpp: autoHpp
    };
    try {
      if (editId) {
        await apiFetch(`/api/voucher-profiles/${editId}`, {
          method: "PUT",
          body: JSON.stringify(payload)
        });
        setNotice({ type: "success", message: "Profile voucher diperbarui & disinkronkan." });
      } else {
        await apiFetch("/api/voucher-profiles", {
          method: "POST",
          body: JSON.stringify(payload)
        });
        setNotice({ type: "success", message: "Profile voucher disimpan & disinkronkan." });
      }
      setOpen(false);
      await load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menyimpan profile voucher" });
    }
  };

  const handleBulk = async (action: string) => {
    if (!action || selectedIds.length === 0) return;
    if (action === "DELETE" && !confirm(`Hapus ${selectedIds.length} profile voucher terpilih?`)) return;
    try {
      await apiFetch("/api/voucher-profiles/bulk", {
        method: "POST",
        body: JSON.stringify({ ids: selectedIds, action })
      });
      setNotice({ type: "success", message: `Aksi massal ${action} berhasil diterapkan.` });
      await load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal aksi massal" });
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Hapus profile voucher ini?")) return;
    try {
      await apiFetch(`/api/voucher-profiles/${id}`, { method: "DELETE" });
      setNotice({ type: "success", message: "Profile voucher dihapus." });
      await load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menghapus profile voucher" });
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((p) => {
      if (statusFilter === "ACTIVE" && !p.isActive) return false;
      if (statusFilter === "INACTIVE" && p.isActive) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.radiusGroup.toLowerCase().includes(q)
      );
    });
  }, [rows, statusFilter, search]);

  const allSelected = filtered.length > 0 && filtered.every((p) => selectedIds.includes(p.id));
  const selectedSingle =
    selectedIds.length === 1 ? rows.find((p) => p.id === selectedIds[0]) || null : null;

  return (
    <AppShell
      title="Profile Voucher Hotspot"
      subtitle="Atur warna badge, Mikrotik group, address list, rate limit, kuota, durasi (uptime), masa aktif (validity), serta harga jual & komisi reseller."
      actions={
        <Button onClick={openAdd}>
          <Plus className="h-4 w-4" /> Tambah Profile Voucher
        </Button>
      }
    >
      <div className="space-y-4">
        {notice ? <BannerNotice type={notice.type} message={notice.message} /> : null}

        <Surface className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "ALL" | "ACTIVE" | "INACTIVE")}
              className="w-40"
            >
              <option value="ALL">Semua Status</option>
              <option value="ACTIVE">Aktif</option>
              <option value="INACTIVE">Nonaktif</option>
            </Select>
          </div>
          <div className="relative min-w-[200px] flex-1 max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari profile..."
              className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </Surface>

        <Surface className="overflow-hidden">
          {loading ? (
            <LoadingRows />
          ) : error ? (
            <ErrorState message={error} onRetry={load} />
          ) : filtered.length === 0 ? (
            <EmptyState
              title="Belum Ada Profile Voucher"
              description="Buat paket voucher (misal Voucher 6 Jam Rp 2.000) untuk mulai generate batch voucher."
              action={
                <Button onClick={openAdd}>
                  <Plus className="h-4 w-4" /> Buat Profile Voucher
                </Button>
              }
            />
          ) : (
            <>
              <SelectionActionBar
                count={selectedIds.length}
                label="profile dipilih"
                singleName={selectedSingle?.name}
                onClear={() => setSelectedIds([])}
              >
                {selectedSingle ? (
                  <>
                    <Button size="sm" variant="secondary" onClick={() => openEdit(selectedSingle)}>
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </Button>
                    <Button
                      size="sm"
                      variant={selectedSingle.isActive ? "secondary" : "primary"}
                      onClick={() =>
                        void handleBulk(selectedSingle.isActive ? "SET_INACTIVE" : "SET_ACTIVE")
                      }
                    >
                      {selectedSingle.isActive ? (
                        <>
                          <Ban className="h-3.5 w-3.5 text-amber-500" /> Nonaktifkan
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" /> Aktifkan
                        </>
                      )}
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => void handleDelete(selectedSingle.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Hapus
                    </Button>
                  </>
                ) : (
                  <>
                    <Button size="sm" variant="primary" onClick={() => void handleBulk("SET_ACTIVE")}>
                      <CheckCircle2 className="h-3.5 w-3.5" /> Aktifkan ({selectedIds.length})
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void handleBulk("SET_INACTIVE")}
                    >
                      <Ban className="h-3.5 w-3.5 text-amber-500" /> Nonaktifkan ({selectedIds.length})
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => void handleBulk("DELETE")}>
                      <Trash2 className="h-3.5 w-3.5" /> Hapus ({selectedIds.length})
                    </Button>
                  </>
                )}
              </SelectionActionBar>
              <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-3">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={() => setSelectedIds(allSelected ? [] : filtered.map((p) => p.id))}
                      />
                    </th>
                    <th className="px-3 py-3 font-semibold">Nama Profile</th>
                    <th className="px-3 py-3 font-semibold">Group</th>
                    <th className="px-3 py-3 font-semibold">Address List</th>
                    <th className="px-3 py-3 font-semibold">Rate Limit</th>
                    <th className="px-3 py-3 font-semibold">Shared</th>
                    <th className="px-3 py-3 font-semibold">Kuota</th>
                    <th className="px-3 py-3 font-semibold">Durasi</th>
                    <th className="px-3 py-3 font-semibold">Masa Aktif</th>
                    <th className="px-3 py-3 font-semibold">HPP</th>
                    <th className="px-3 py-3 font-semibold">Komisi</th>
                    <th className="px-3 py-3 font-semibold">Harga</th>
                    <th className="px-3 py-3 font-semibold">Jml.VC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filtered.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-3 py-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(p.id)}
                          onChange={() =>
                            setSelectedIds((prev) =>
                              prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]
                            )
                          }
                        />
                      </td>
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          className="flex items-center gap-2 text-left font-bold text-teal-700 hover:underline dark:text-teal-300"
                          title="Klik untuk edit profile"
                        >
                          <span
                            className="inline-block h-3 w-3 shrink-0 rounded-full"
                            style={{ backgroundColor: sanitizeHexColor(p.color) }}
                          />
                          <span>{p.name}</span>
                        </button>
                        {!p.isActive ? <StatusBadge tone="rose">Nonaktif</StatusBadge> : null}
                      </td>
                      <td className="px-3 py-3 font-mono text-teal-600 dark:text-teal-400">
                        {p.radiusGroup}
                      </td>
                      <td className="px-3 py-3 font-mono">{p.addressList || "-"}</td>
                      <td className="px-3 py-3 font-mono">{p.rateLimit || "(Ikut Profile Router)"}</td>
                      <td className="tabular-nums px-3 py-3">{p.sharedUsers}x</td>
                      <td className="px-3 py-3">
                        {p.quotaUnit === "UNLIMITED" || !p.quotaMb
                          ? "UNLIMITED"
                          : `${p.quotaValue} ${p.quotaUnit}`}
                      </td>
                      <td className="px-3 py-3">
                        {p.durationUnit === "UNLIMITED" || !p.durationMin
                          ? "UNLIMITED"
                          : `${p.durationValue} ${p.durationUnit}`}
                      </td>
                      <td className="px-3 py-3">
                        {p.activeValue || p.activeDays} {p.activeUnit || "HARI"}
                      </td>
                      <td className="tabular-nums whitespace-nowrap px-3 py-3 font-mono">
                        {fmtRp(p.hpp)}
                      </td>
                      <td className="tabular-nums whitespace-nowrap px-3 py-3 font-mono">
                        {fmtRp(p.commission)}
                      </td>
                      <td className="tabular-nums whitespace-nowrap px-3 py-3 font-mono font-bold">
                        {fmtRp(p.price)}
                      </td>
                      <td className="tabular-nums px-3 py-3">
                        <StatusBadge tone="sky">{p._count?.vouchers ?? 0}</StatusBadge>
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
        title={editId ? "Edit Profile Voucher" : "Tambah Profile Voucher"}
        onClose={() => setOpen(false)}
        wide
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Nama Profile *"
              placeholder="Contoh: Voucher 6 Jam"
              value={form.name}
              onChange={(e) => {
                setForm({
                  ...form,
                  name: e.target.value
                });
              }}
              required
            />
            <div>
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Warna Label
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="color"
                  value={sanitizeHexColor(form.color)}
                  onChange={(e) => setForm({ ...form, color: e.target.value.toUpperCase() })}
                  className="h-10 w-12 cursor-pointer rounded-xl border border-slate-200 bg-white p-1"
                />
                {COLOR_PRESETS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setForm({ ...form, color: c })}
                    className={`h-6 w-6 rounded-full border-2 ${
                      form.color.toUpperCase() === c ? "border-slate-900 scale-110" : "border-white"
                    }`}
                    style={{ backgroundColor: c }}
                    title={c}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Mikrotik Group * (Harus sama dgn profile MikroTik)"
              value={form.radiusGroup}
              onChange={(e) => {
                setRadiusGroupManual(true);
                setForm({
                  ...form,
                  radiusGroup: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]+/g, "_")
                });
              }}
              required
            />
            <Input
              label="Address List (Opsional)"
              placeholder="Contoh: HOTSPOT_VIP"
              value={form.addressList}
              onChange={(e) => setForm({ ...form, addressList: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Input
                label="Mikrotik Rate Limit (Kosong = ikut profile MikroTik)"
                placeholder="1M/1500k 0/0 0/0 0/0 8 0/0"
                value={form.rateLimit}
                onChange={(e) => setForm({ ...form, rateLimit: e.target.value })}
              />
            </div>
            <Input
              label="Shared Users *"
              type="number"
              min={1}
              value={form.sharedUsers}
              onChange={(e) => setForm({ ...form, sharedUsers: e.target.value })}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
                Kuota
              </span>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  disabled={form.quotaUnit === "UNLIMITED"}
                  value={form.quotaValue}
                  onChange={(e) => setForm({ ...form, quotaValue: e.target.value })}
                  className="h-10 w-24 rounded-xl border border-slate-200 bg-white px-3 text-sm disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-950"
                />
                <select
                  value={form.quotaUnit}
                  onChange={(e) => setForm({ ...form, quotaUnit: e.target.value })}
                  className="h-10 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="UNLIMITED">UNLIMITED</option>
                  <option value="MB">MB</option>
                  <option value="GB">GB</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
                Durasi (Uptime &le; Masa Aktif)
              </span>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  disabled={form.durationUnit === "UNLIMITED"}
                  value={form.durationValue}
                  onChange={(e) => setForm({ ...form, durationValue: e.target.value })}
                  className="h-10 w-24 rounded-xl border border-slate-200 bg-white px-3 text-sm disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-950"
                />
                <select
                  value={form.durationUnit}
                  onChange={(e) => setForm({ ...form, durationUnit: e.target.value })}
                  className="h-10 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="UNLIMITED">UNLIMITED</option>
                  <option value="HARI">HARI</option>
                  <option value="JAM">JAM</option>
                  <option value="MENIT">MENIT</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
                Masa Aktif (Validity) *
              </span>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  value={form.activeValue}
                  onChange={(e) => setForm({ ...form, activeValue: e.target.value })}
                  className="h-10 w-24 rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  required
                />
                <select
                  value={form.activeUnit}
                  onChange={(e) => setForm({ ...form, activeUnit: e.target.value })}
                  className="h-10 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="HARI">HARI</option>
                  <option value="JAM">JAM</option>
                  <option value="MENIT">MENIT</option>
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <CurrencyInput
              label="Harga Jual *"
              value={form.price}
              onValueChange={(v) => setForm({ ...form, price: v })}
              required
            />
            <CurrencyInput
              label="Komisi Reseller"
              value={form.commission}
              onValueChange={(v) => setForm({ ...form, commission: v })}
            />
            <div className="flex flex-col justify-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-950">
              <span className="text-[11px] font-semibold uppercase text-slate-500">
                HPP Otomatis (Harga - Komisi)
              </span>
              <span className="tabular-nums font-mono text-base font-bold text-slate-900 dark:text-white">
                {fmtRp(autoHpp)}
              </span>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Simpan &amp; Sinkron RADIUS</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
