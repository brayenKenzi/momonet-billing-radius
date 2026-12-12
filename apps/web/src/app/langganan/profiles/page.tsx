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

interface ProfileRow {
  id: string;
  name: string;
  color: string;
  serviceCategory: string;
  tierType: string;
  mediaType: string;
  radiusGroup: string;
  rateLimit: string;
  sharedUsers: number;
  activeDays: number;
  hpp: number;
  commission: number;
  price: number;
  isActive: boolean;
  _count?: { subscriptions: number };
}

export default function ProfilesPage() {
  const [rows, setRows] = useState<ProfileRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [radiusGroupManual, setRadiusGroupManual] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [tierFilter, setTierFilter] = useState("ALL");
  const [mediaFilter, setMediaFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");
  const [search, setSearch] = useState("");

  const [form, setForm] = useState({
    name: "",
    color: "#007BFF",
    serviceCategory: "PPP",
    tierType: "RUMAHAN",
    mediaType: "FIBER_OPTIC",
    radiusGroup: "",
    rateLimit: "1500k/2M 0/0 0/0 0/0 8 0/0",
    sharedUsers: "1",
    activeDays: "30",
    commission: "0",
    price: "150000"
  });

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await apiFetch<ProfileRow[]>("/api/profiles"));
      setSelectedIds([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat profile");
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
      name: "",
      color: pickNextDistinctColor(rows),
      serviceCategory: "PPP",
      tierType: "RUMAHAN",
      mediaType: "FIBER_OPTIC",
      radiusGroup: rows[0]?.radiusGroup || "BILLING_ACTIVE",
      rateLimit: "1500k/2M 0/0 0/0 0/0 8 0/0",
      sharedUsers: "1",
      activeDays: "30",
      commission: "0",
      price: "150000"
    });
    setOpen(true);
  };

  const openEdit = (p: ProfileRow) => {
    setEditId(p.id);
    setRadiusGroupManual(true);
    setForm({
      name: p.name,
      color: sanitizeHexColor(p.color, "#007BFF"),
      serviceCategory: p.serviceCategory,
      tierType: p.tierType,
      mediaType: p.mediaType,
      radiusGroup: p.radiusGroup,
      rateLimit: p.rateLimit || "",
      sharedUsers: String(p.sharedUsers),
      activeDays: String(p.activeDays),
      commission: String(p.commission),
      price: String(p.price)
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
      serviceCategory: form.serviceCategory,
      tierType: form.tierType,
      mediaType: form.mediaType,
      radiusGroup: form.radiusGroup,
      rateLimit: form.rateLimit.trim(),
      sharedUsers: Number(form.sharedUsers) || 1,
      activeDays: Math.max(1, Number(form.activeDays) || 30),
      hpp: autoHpp,
      commission: commissionNum,
      price: priceNum
    };
    try {
      if (editId) {
        await apiFetch(`/api/profiles/${editId}`, { method: "PUT", body: JSON.stringify(payload) });
        setNotice({ type: "success", message: "Profile langganan diperbarui & disinkronkan." });
      } else {
        await apiFetch("/api/profiles", { method: "POST", body: JSON.stringify(payload) });
        setNotice({ type: "success", message: "Profile langganan disimpan & disinkronkan." });
      }
      setOpen(false);
      await load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menyimpan profile" });
    }
  };

  const handleBulk = async (action: string) => {
    if (!action || selectedIds.length === 0) return;
    if (action === "DELETE" && !confirm(`Hapus ${selectedIds.length} profile terpilih?`)) return;
    try {
      await apiFetch("/api/profiles/bulk", {
        method: "POST",
        body: JSON.stringify({ ids: selectedIds, action })
      });
      setNotice({ type: "success", message: `Aksi massal ${action} berhasil diterapkan.` });
      await load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal aksi massal" });
    }
  };

  const handleDelete = async (row: ProfileRow) => {
    if (!confirm(`Hapus profile ${row.name}?`)) return;
    try {
      await apiFetch(`/api/profiles/${row.id}`, { method: "DELETE" });
      setNotice({ type: "success", message: `Profile ${row.name} dihapus.` });
      await load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menghapus profile" });
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((p) => {
      if (tierFilter !== "ALL" && p.tierType !== tierFilter) return false;
      if (mediaFilter !== "ALL" && p.mediaType !== mediaFilter) return false;
      if (statusFilter === "ACTIVE" && !p.isActive) return false;
      if (statusFilter === "INACTIVE" && p.isActive) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || p.radiusGroup.toLowerCase().includes(q);
    });
  }, [rows, tierFilter, mediaFilter, statusFilter, search]);

  const allSelected = filtered.length > 0 && filtered.every((p) => selectedIds.includes(p.id));
  const selectedSingle =
    selectedIds.length === 1 ? rows.find((p) => p.id === selectedIds[0]) || null : null;

  return (
    <AppShell
      title="Profile Langganan"
      subtitle="Atur tipe, media koneksi, warna label, Mikrotik group, rate limit, masa aktif, komisi reseller, dan harga bulanan."
      actions={
        <Button onClick={openAdd}>
          <Plus className="h-4 w-4" /> Tambah Profile
        </Button>
      }
    >
      <div className="space-y-4">
        {notice ? <BannerNotice type={notice.type} message={notice.message} /> : null}

        <Surface className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Select value={tierFilter} onChange={(e) => setTierFilter(e.target.value)} className="w-36">
              <option value="ALL">Semua Tipe</option>
              <option value="RUMAHAN">Rumahan</option>
              <option value="BISNIS">Bisnis</option>
              <option value="DEDICATED">Dedicated</option>
            </Select>
            <Select value={mediaFilter} onChange={(e) => setMediaFilter(e.target.value)} className="w-40">
              <option value="ALL">Semua Media</option>
              <option value="FIBER_OPTIC">Fiber Optic</option>
              <option value="WIRELESS">Wireless</option>
              <option value="KOAKSIAL">Koaksial</option>
              <option value="TWISTED_PAIR">Twisted Pair</option>
              <option value="SATELIT">Satelit</option>
            </Select>
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "ALL" | "ACTIVE" | "INACTIVE")}
              className="w-36"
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
              title="Belum Ada Profile Paket"
              description="Buat paket internet (misal 20 Mbps Rumahan) agar pelanggan PPPoE bisa didaftarkan."
              action={
                <Button onClick={openAdd}>
                  <Plus className="h-4 w-4" /> Buat Profile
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
                      onClick={() => void handleDelete(selectedSingle)}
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
                    <th className="px-3 py-3 font-semibold">Tipe / Media</th>
                    <th className="px-3 py-3 font-semibold">Group</th>
                    <th className="px-3 py-3 font-semibold">Rate Limit</th>
                    <th className="px-3 py-3 font-semibold">Shared</th>
                    <th className="px-3 py-3 font-semibold">Aktif</th>
                    <th className="px-3 py-3 font-semibold">HPP</th>
                    <th className="px-3 py-3 font-semibold">Komisi</th>
                    <th className="px-3 py-3 font-semibold">Harga</th>
                    <th className="px-3 py-3 font-semibold">Pelanggan</th>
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
                      <td className="px-3 py-3">
                        {p.tierType} · {p.mediaType.replace("_", " ")}
                      </td>
                      <td className="px-3 py-3 font-mono text-teal-700 dark:text-teal-300">
                        {p.radiusGroup}
                      </td>
                      <td className="tabular-nums px-3 py-3 font-mono">
                        {p.rateLimit || "(Ikut Profile Router)"}
                      </td>
                      <td className="tabular-nums px-3 py-3">{p.sharedUsers}x</td>
                      <td className="tabular-nums px-3 py-3">{p.activeDays} Hari</td>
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
                        <StatusBadge tone="sky">{p._count?.subscriptions ?? 0}</StatusBadge>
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
        title={editId ? "Edit Profile Berlangganan" : "Tambah Profile Berlangganan"}
        onClose={() => setOpen(false)}
        wide
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Nama Profile *"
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

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Select
              label="Kategori"
              value={form.serviceCategory}
              onChange={(e) => setForm({ ...form, serviceCategory: e.target.value })}
            >
              <option value="PPP">PPP / PPPoE</option>
              <option value="DHCP">DHCP</option>
              <option value="HOTSPOT">Hotspot</option>
            </Select>
            <Select
              label="Tipe"
              value={form.tierType}
              onChange={(e) => setForm({ ...form, tierType: e.target.value })}
            >
              <option value="RUMAHAN">Rumahan</option>
              <option value="BISNIS">Bisnis</option>
              <option value="DEDICATED">Dedicated</option>
            </Select>
            <Select
              label="Media Koneksi"
              value={form.mediaType}
              onChange={(e) => setForm({ ...form, mediaType: e.target.value })}
            >
              <option value="FIBER_OPTIC">Fiber Optic</option>
              <option value="KOAKSIAL">Koaksial</option>
              <option value="WIRELESS">Wireless</option>
              <option value="TWISTED_PAIR">Twisted Pair</option>
              <option value="SATELIT">Satelit</option>
            </Select>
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
              label="Mikrotik Rate Limit (Kosong = ikut profile MikroTik)"
              placeholder="1500k/2M 0/0 0/0 0/0 8 0/0"
              value={form.rateLimit}
              onChange={(e) => setForm({ ...form, rateLimit: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Shared (Simultaneous-Use)"
              type="number"
              min={1}
              value={form.sharedUsers}
              onChange={(e) => setForm({ ...form, sharedUsers: e.target.value })}
            />
            <Input
              label="Masa Aktif (Hari) *"
              type="number"
              min={1}
              value={form.activeDays}
              onChange={(e) => setForm({ ...form, activeDays: e.target.value })}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <CurrencyInput
              label="Harga (Diluar PPN) *"
              value={form.price}
              onValueChange={(v) => setForm({ ...form, price: v })}
              required
            />
            <CurrencyInput
              label="Komisi Reseller (0 = pakai %)"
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
