"use client";

import React, { useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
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
import { apiFetch, fmtRp } from "@/lib/api";

interface ProfileRow {
  id: string;
  name: string;
  serviceCategory: string;
  tierType: string;
  mediaType: string;
  radiusGroup: string;
  rateLimit: string;
  framedPool: string | null;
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

  const [tierFilter, setTierFilter] = useState("ALL");
  const [mediaFilter, setMediaFilter] = useState("ALL");

  const [form, setForm] = useState({
    name: "",
    serviceCategory: "PPP",
    tierType: "RUMAHAN",
    mediaType: "FIBER_OPTIC",
    radiusGroup: "",
    rateLimit: "10M/10M",
    framedPool: "",
    sharedUsers: "1",
    activeDays: "30",
    hpp: "0",
    commission: "0",
    price: "150000"
  });

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await apiFetch<ProfileRow[]>("/api/profiles"));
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
      serviceCategory: "PPP",
      tierType: "RUMAHAN",
      mediaType: "FIBER_OPTIC",
      radiusGroup: "",
      rateLimit: "10M/10M",
      framedPool: "",
      sharedUsers: "1",
      activeDays: "30",
      hpp: "0",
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
      serviceCategory: p.serviceCategory,
      tierType: p.tierType,
      mediaType: p.mediaType,
      radiusGroup: p.radiusGroup,
      rateLimit: p.rateLimit,
      framedPool: p.framedPool || "",
      sharedUsers: String(p.sharedUsers),
      activeDays: String(p.activeDays),
      hpp: String(p.hpp),
      commission: String(p.commission),
      price: String(p.price)
    });
    setOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const payload = {
      ...form,
      sharedUsers: Number(form.sharedUsers),
      activeDays: Number(form.activeDays),
      hpp: Number(form.hpp),
      commission: Number(form.commission),
      price: Number(form.price)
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
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menyimpan profile" });
    }
  };

  const handleDelete = async (row: ProfileRow) => {
    if (!confirm(`Hapus profile ${row.name}?`)) return;
    try {
      await apiFetch(`/api/profiles/${row.id}`, { method: "DELETE" });
      setNotice({ type: "success", message: `Profile ${row.name} dihapus.` });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menghapus profile" });
    }
  };

  const filtered = rows.filter(
    (p) =>
      (tierFilter === "ALL" || p.tierType === tierFilter) &&
      (mediaFilter === "ALL" || p.mediaType === mediaFilter)
  );

  return (
    <AppShell
      title="Profile Langganan"
      subtitle="Atur paket kecepatan, grup bandwidth, IP Pool, tipe layanan, dan harga bulanan."
      actions={
        <Button onClick={openAdd}>
          <Plus className="h-4 w-4" /> Tambah Profile
        </Button>
      }
    >
      <div className="space-y-4">
        {notice ? <BannerNotice type={notice.type} message={notice.message} /> : null}

        <Surface className="flex flex-wrap gap-3 p-4">
          <Select value={tierFilter} onChange={(e) => setTierFilter(e.target.value)} className="w-44">
            <option value="ALL">Semua Tipe</option>
            <option value="RUMAHAN">Rumahan</option>
            <option value="BISNIS">Bisnis</option>
            <option value="DEDICATED">Dedicated</option>
          </Select>
          <Select value={mediaFilter} onChange={(e) => setMediaFilter(e.target.value)} className="w-48">
            <option value="ALL">Semua Media</option>
            <option value="FIBER_OPTIC">Fiber Optic</option>
            <option value="WIRELESS">Wireless</option>
            <option value="KOAKSIAL">Koaksial</option>
            <option value="TWISTED_PAIR">Twisted Pair</option>
          </Select>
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
              action={<Button onClick={openAdd}><Plus className="h-4 w-4" /> Buat Profile</Button>}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Nama Profile</th>
                    <th className="px-5 py-3 font-semibold">Tipe / Media</th>
                    <th className="px-5 py-3 font-semibold">Grup RADIUS</th>
                    <th className="px-5 py-3 font-semibold">Rate Limit</th>
                    <th className="px-5 py-3 font-semibold">Shared / Masa</th>
                    <th className="px-5 py-3 font-semibold">Harga</th>
                    <th className="px-5 py-3 font-semibold">Pelanggan</th>
                    <th className="px-5 py-3 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filtered.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-5 py-3.5 font-semibold">{p.name}</td>
                      <td className="px-5 py-3.5 text-xs">{p.tierType} · {p.mediaType.replace("_", " ")}</td>
                      <td className="px-5 py-3.5 font-mono text-xs text-teal-700 dark:text-teal-300">{p.radiusGroup}</td>
                      <td className="tabular-nums px-5 py-3.5 font-mono text-xs">{p.rateLimit}</td>
                      <td className="tabular-nums px-5 py-3.5 text-xs">{p.sharedUsers}x · {p.activeDays} hari</td>
                      <td className="tabular-nums px-5 py-3.5 font-mono font-semibold">{fmtRp(p.price)}</td>
                      <td className="tabular-nums px-5 py-3.5"><StatusBadge tone="sky">{p._count?.subscriptions ?? 0}</StatusBadge></td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex gap-1">
                          <Button variant="secondary" size="sm" onClick={() => openEdit(p)} title="Edit">
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => handleDelete(p)} title="Hapus">
                            <Trash2 className="h-4 w-4 text-rose-500" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      </div>

      <Modal open={open} title={editId ? "Edit Profile Langganan" : "Tambah Profile Langganan"} onClose={() => setOpen(false)} wide>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Nama Profile"
              value={form.name}
              onChange={(e) => {
                const nextName = e.target.value;
                const autoGroup = nextName
                  .trim()
                  .toUpperCase()
                  .replace(/[^A-Z0-9]+/g, "_")
                  .replace(/^_+|_+$/g, "");
                setForm({
                  ...form,
                  name: nextName,
                  radiusGroup: editId || radiusGroupManual ? form.radiusGroup : autoGroup
                });
              }}
              required
            />
            <Input
              label="Nama Grup RADIUS"
              value={form.radiusGroup}
              onChange={(e) => {
                setRadiusGroupManual(true);
                setForm({
                  ...form,
                  radiusGroup: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]+/g, "_")
                });
              }}
              required
              disabled={!!editId}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Select label="Kategori" value={form.serviceCategory} onChange={(e) => setForm({ ...form, serviceCategory: e.target.value })}>
              <option value="PPP">PPP / PPPoE</option>
              <option value="DHCP">DHCP</option>
              <option value="HOTSPOT">Hotspot</option>
            </Select>
            <Select label="Tipe" value={form.tierType} onChange={(e) => setForm({ ...form, tierType: e.target.value })}>
              <option value="RUMAHAN">Rumahan</option>
              <option value="BISNIS">Bisnis</option>
              <option value="DEDICATED">Dedicated</option>
            </Select>
            <Select label="Media" value={form.mediaType} onChange={(e) => setForm({ ...form, mediaType: e.target.value })}>
              <option value="FIBER_OPTIC">Fiber Optic</option>
              <option value="WIRELESS">Wireless</option>
              <option value="KOAKSIAL">Koaksial</option>
              <option value="TWISTED_PAIR">Twisted Pair</option>
            </Select>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input label="Mikrotik-Rate-Limit" value={form.rateLimit} onChange={(e) => setForm({ ...form, rateLimit: e.target.value })} required />
            <Input label="Framed-Pool (Opsional)" value={form.framedPool} onChange={(e) => setForm({ ...form, framedPool: e.target.value })} />
            <CurrencyInput label="Harga Jual" value={form.price} onValueChange={(v) => setForm({ ...form, price: v })} required />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input label="Shared (Simultaneous-Use)" type="number" value={form.sharedUsers} onChange={(e) => setForm({ ...form, sharedUsers: e.target.value })} />
            <Input label="Masa Aktif (Hari)" type="number" value={form.activeDays} onChange={(e) => setForm({ ...form, activeDays: e.target.value })} />
            <CurrencyInput label="Komisi Mitra" value={form.commission} onValueChange={(v) => setForm({ ...form, commission: v })} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Batal</Button>
            <Button type="submit">Simpan Profile</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
