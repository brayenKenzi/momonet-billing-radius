"use client";

import React, { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import {
  BannerNotice,
  Button,
  EmptyState,
  ErrorState,
  Input,
  LoadingRows,
  Modal,
  StatusBadge,
  Surface
} from "@/components/ui/primitives";
import { apiFetch, fmtRp } from "@/lib/api";

interface VoucherProfileRow {
  id: string;
  name: string;
  radiusGroup: string;
  rateLimit: string;
  sharedUsers: number;
  quotaMb: number | null;
  durationMin: number | null;
  activeDays: number;
  hpp: number;
  commission: number;
  price: number;
  _count?: { vouchers: number };
}

export default function VoucherProfilesPage() {
  const [rows, setRows] = useState<VoucherProfileRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [open, setOpen] = useState(false);

  const [form, setForm] = useState({
    name: "",
    radiusGroup: "",
    rateLimit: "5M/5M",
    sharedUsers: "1",
    quotaMb: "",
    durationMin: "360",
    activeDays: "1",
    hpp: "1500",
    commission: "500",
    price: "2000"
  });

  const load = async () => {
    setLoading(true);
    try {
      setRows(await apiFetch<VoucherProfileRow[]>("/api/voucher-profiles"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat profile voucher");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/voucher-profiles", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          sharedUsers: Number(form.sharedUsers),
          quotaMb: form.quotaMb ? Number(form.quotaMb) : null,
          durationMin: form.durationMin ? Number(form.durationMin) : null,
          activeDays: Number(form.activeDays),
          hpp: Number(form.hpp),
          commission: Number(form.commission),
          price: Number(form.price)
        })
      });
      setOpen(false);
      setNotice({ type: "success", message: "Profile voucher disimpan & disinkronkan ke FreeRADIUS." });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal simpan" });
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Hapus profile voucher ini?")) return;
    try {
      await apiFetch(`/api/voucher-profiles/${id}`, { method: "DELETE" });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal hapus" });
    }
  };

  return (
    <AppShell
      title="Profile Voucher Hotspot"
      subtitle="Atur durasi (`Session-Timeout`), kuota, `Mikrotik-Rate-Limit`, HPP, komisi mitra, dan harga jual voucher."
      actions={
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Tambah Profile Voucher
        </Button>
      }
    >
      <div className="space-y-4">
        {notice ? <BannerNotice type={notice.type} message={notice.message} /> : null}
        <Surface className="overflow-hidden">
          {loading ? (
            <LoadingRows />
          ) : error ? (
            <ErrorState message={error} onRetry={load} />
          ) : rows.length === 0 ? (
            <EmptyState
              title="Belum Ada Profile Voucher"
              description="Buat paket voucher (mis. 6 Jam 2.000 atau 30 Hari 50.000) untuk mulai generate batch voucher."
              action={
                <Button onClick={() => setOpen(true)}>
                  <Plus className="h-4 w-4" /> Buat Profile Voucher
                </Button>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Nama Profile</th>
                    <th className="px-5 py-3 font-semibold">Grup RADIUS</th>
                    <th className="px-5 py-3 font-semibold">Rate Limit</th>
                    <th className="px-5 py-3 font-semibold">Durasi / Kuota</th>
                    <th className="px-5 py-3 font-semibold">HPP / Komisi</th>
                    <th className="px-5 py-3 font-semibold">Harga Jual</th>
                    <th className="px-5 py-3 font-semibold">Jml VC</th>
                    <th className="px-5 py-3 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {rows.map((p) => (
                    <tr key={p.id}>
                      <td className="px-5 py-3.5 font-semibold">{p.name}</td>
                      <td className="px-5 py-3.5 font-mono text-xs text-teal-600 dark:text-teal-400">
                        {p.radiusGroup}
                      </td>
                      <td className="tabular-nums px-5 py-3.5 font-mono text-xs">{p.rateLimit}</td>
                      <td className="tabular-nums px-5 py-3.5 text-xs">
                        {p.durationMin ? `${p.durationMin} menit` : `${p.activeDays} hari`} ·{" "}
                        {p.quotaMb ? `${p.quotaMb} MB` : "Unlimited"}
                      </td>
                      <td className="tabular-nums px-5 py-3.5 font-mono text-xs">
                        {fmtRp(p.hpp)} / {fmtRp(p.commission)}
                      </td>
                      <td className="tabular-nums px-5 py-3.5 font-mono font-bold">
                        {fmtRp(p.price)}
                      </td>
                      <td className="tabular-nums px-5 py-3.5">
                        <StatusBadge tone="sky">{p._count?.vouchers ?? 0}</StatusBadge>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Button variant="ghost" size="sm" onClick={() => handleDelete(p.id)}>
                          <Trash2 className="h-4 w-4 text-rose-500" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      </div>

      <Modal open={open} title="Tambah Profile Voucher" onClose={() => setOpen(false)} wide>
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Nama Profile"
              placeholder="Voucher 6 Jam"
              value={form.name}
              onChange={(e) =>
                setForm({
                  ...form,
                  name: e.target.value,
                  radiusGroup:
                    form.radiusGroup ||
                    "VC_" + e.target.value.toUpperCase().replace(/[^A-Z0-9]+/g, "_")
                })
              }
              required
            />
            <Input
              label="Grup RADIUS"
              value={form.radiusGroup}
              onChange={(e) => setForm({ ...form, radiusGroup: e.target.value })}
              required
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input
              label="Rate Limit"
              value={form.rateLimit}
              onChange={(e) => setForm({ ...form, rateLimit: e.target.value })}
              required
            />
            <Input
              label="Durasi (Menit)"
              type="number"
              value={form.durationMin}
              onChange={(e) => setForm({ ...form, durationMin: e.target.value })}
            />
            <Input
              label="Kuota MB (Kosong = Unlim)"
              type="number"
              value={form.quotaMb}
              onChange={(e) => setForm({ ...form, quotaMb: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <Input
              label="Shared User"
              type="number"
              value={form.sharedUsers}
              onChange={(e) => setForm({ ...form, sharedUsers: e.target.value })}
            />
            <Input
              label="HPP Mitra (Rp)"
              type="number"
              value={form.hpp}
              onChange={(e) => setForm({ ...form, hpp: e.target.value })}
            />
            <Input
              label="Komisi (Rp)"
              type="number"
              value={form.commission}
              onChange={(e) => setForm({ ...form, commission: e.target.value })}
            />
            <Input
              label="Harga Jual (Rp)"
              type="number"
              value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Simpan & Sync RADIUS</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
