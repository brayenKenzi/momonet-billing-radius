"use client";

import React, { useEffect, useState } from "react";
import { Plus, Trash2, Users } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import {
  BannerNotice,
  Button,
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

interface MitraRow {
  id: string;
  name: string;
  category: string;
  phone: string;
  email: string | null;
  address: string | null;
  balance: number;
  debtLimit: number;
  uniqueCode: string | null;
  commissionPct: number;
  isActive: boolean;
  _count?: { vouchers: number; subscriptions: number };
}

export default function MitraPage() {
  const [rows, setRows] = useState<MitraRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [open, setOpen] = useState(false);

  const [form, setForm] = useState({
    name: "",
    category: "RESELLER",
    phone: "",
    email: "",
    address: "",
    debtLimit: "0",
    uniqueCode: "",
    commissionPct: "0"
  });

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await apiFetch<MitraRow[]>("/api/mitra"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat mitra");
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
      await apiFetch("/api/mitra", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          debtLimit: Number(form.debtLimit),
          commissionPct: Number(form.commissionPct)
        })
      });
      setOpen(false);
      setForm({
        name: "",
        category: "RESELLER",
        phone: "",
        email: "",
        address: "",
        debtLimit: "0",
        uniqueCode: "",
        commissionPct: "0"
      });
      setNotice({ type: "success", message: "Mitra reseller berhasil ditambahkan." });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menyimpan mitra" });
    }
  };

  const toggleStatus = async (row: MitraRow) => {
    await apiFetch(`/api/mitra/${row.id}`, {
      method: "PUT",
      body: JSON.stringify({ isActive: !row.isActive })
    });
    load();
  };

  const handleDelete = async (row: MitraRow) => {
    if (!confirm(`Hapus mitra ${row.name}?`)) return;
    await apiFetch(`/api/mitra/${row.id}`, { method: "DELETE" });
    setNotice({ type: "success", message: `Mitra ${row.name} dihapus.` });
    load();
  };

  return (
    <AppShell
      title="Mitra / Reseller & Biller"
      subtitle="Kelola agen penjual voucher Hotspot & biller tagihan lengkap dengan saldo deposit, limit hutang, dan komisi."
      actions={
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Tambah Mitra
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
              title="Belum Ada Mitra Reseller"
              description="Daftarkan agen reseller voucher atau biller wilayah untuk mulai mendistribusikan stok voucher."
              action={
                <Button onClick={() => setOpen(true)}>
                  <Plus className="h-4 w-4" /> Tambah Mitra Pertama
                </Button>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Nama Mitra</th>
                    <th className="px-5 py-3 font-semibold">Kategori</th>
                    <th className="px-5 py-3 font-semibold">Telepon</th>
                    <th className="px-5 py-3 font-semibold">Saldo Deposit</th>
                    <th className="px-5 py-3 font-semibold">Limit Hutang</th>
                    <th className="px-5 py-3 font-semibold">Stok VC / Plg</th>
                    <th className="px-5 py-3 font-semibold">Status</th>
                    <th className="px-5 py-3 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {rows.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-5 py-3.5 font-semibold">
                        <div className="flex items-center gap-2">
                          <Users className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                          <span>{m.name}</span>
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusBadge tone="sky">{m.category}</StatusBadge>
                      </td>
                      <td className="tabular-nums px-5 py-3.5 font-mono text-xs">{m.phone}</td>
                      <td className="tabular-nums px-5 py-3.5 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {fmtRp(m.balance)}
                      </td>
                      <td className="tabular-nums px-5 py-3.5 font-mono text-xs">
                        {fmtRp(m.debtLimit)}
                      </td>
                      <td className="tabular-nums px-5 py-3.5 text-xs">
                        {m._count?.vouchers ?? 0} VC · {m._count?.subscriptions ?? 0} Plg
                      </td>
                      <td className="px-5 py-3.5">
                        <button onClick={() => toggleStatus(m)} className="cursor-pointer">
                          <StatusBadge tone={m.isActive ? "emerald" : "slate"}>
                            {m.isActive ? "Aktif" : "Nonaktif"}
                          </StatusBadge>
                        </button>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Button variant="ghost" size="sm" onClick={() => handleDelete(m)}>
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

      <Modal open={open} title="Tambah Mitra / Reseller" onClose={() => setOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Nama Mitra"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
            <Select
              label="Kategori"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            >
              <option value="RESELLER">Reseller Voucher</option>
              <option value="BILLER">Biller Tagihan</option>
              <option value="OUTLET">Outlet Resmi</option>
            </Select>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="No. WhatsApp"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              required
            />
            <Input
              label="Email (Opsional)"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          <Input
            label="Alamat"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input
              label="Limit Hutang (Rp)"
              type="number"
              value={form.debtLimit}
              onChange={(e) => setForm({ ...form, debtLimit: e.target.value })}
            />
            <Input
              label="Komisi (%)"
              type="number"
              value={form.commissionPct}
              onChange={(e) => setForm({ ...form, commissionPct: e.target.value })}
            />
            <Input
              label="Kode Unik"
              value={form.uniqueCode}
              onChange={(e) => setForm({ ...form, uniqueCode: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Simpan Mitra</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
