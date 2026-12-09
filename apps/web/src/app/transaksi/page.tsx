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
  Select,
  StatusBadge,
  Surface
} from "@/components/ui/primitives";
import { apiFetch, fmtDateTime, fmtRp } from "@/lib/api";

interface TrxRow {
  id: string;
  trxDate: string;
  category: string;
  type: string;
  adminName: string;
  description: string;
  qty: number;
  total: number;
}

export default function TransaksiKasPage() {
  const [rows, setRows] = useState<TrxRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const [form, setForm] = useState({
    category: "OPERASIONAL",
    type: "EXPENSE",
    description: "",
    qty: "1",
    total: "50000"
  });

  const load = async () => {
    setLoading(true);
    try {
      setRows(await apiFetch<TrxRow[]>("/api/transactions"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat transaksi");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch("/api/transactions", {
      method: "POST",
      body: JSON.stringify({
        ...form,
        qty: Number(form.qty),
        total: Number(form.total)
      })
    });
    setOpen(false);
    setForm({ category: "OPERASIONAL", type: "EXPENSE", description: "", qty: "1", total: "50000" });
    setNotice("Transaksi kas dicatat.");
    load();
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/transactions/${id}`, { method: "DELETE" });
    load();
  };

  return (
    <AppShell
      title="Transaksi Kas Operasional"
      subtitle="Catat pengeluaran operasional (listrik, bandwidth, teknisi, kabel) dan pemasukan non-tagihan."
      actions={
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Tambah Transaksi
        </Button>
      }
    >
      <div className="space-y-4">
        {notice ? <BannerNotice type="success" message={notice} /> : null}
        <Surface className="overflow-hidden">
          {loading ? (
            <LoadingRows />
          ) : error ? (
            <ErrorState message={error} onRetry={load} />
          ) : rows.length === 0 ? (
            <EmptyState
              title="Belum Ada Catatan Kas"
              description="Catat pemasukan lain atau pengeluaran operasional di sini."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Tanggal</th>
                    <th className="px-5 py-3 font-semibold">Kategori</th>
                    <th className="px-5 py-3 font-semibold">Jenis</th>
                    <th className="px-5 py-3 font-semibold">Deskripsi</th>
                    <th className="px-5 py-3 font-semibold">Admin</th>
                    <th className="px-5 py-3 text-right font-semibold">Total</th>
                    <th className="px-5 py-3 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td className="tabular-nums px-5 py-3 text-xs">{fmtDateTime(r.trxDate)}</td>
                      <td className="px-5 py-3 text-xs font-medium">{r.category}</td>
                      <td className="px-5 py-3">
                        <StatusBadge tone={r.type === "INCOME" ? "emerald" : "rose"}>
                          {r.type}
                        </StatusBadge>
                      </td>
                      <td className="px-5 py-3 text-xs">{r.description}</td>
                      <td className="px-5 py-3 text-xs">{r.adminName}</td>
                      <td className="tabular-nums px-5 py-3 text-right font-mono font-bold">
                        {fmtRp(r.total)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <Button variant="ghost" size="sm" onClick={() => handleDelete(r.id)}>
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

      <Modal open={open} title="Tambah Transaksi Kas" onClose={() => setOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Select
              label="Jenis"
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value })}
            >
              <option value="EXPENSE">Pengeluaran (Kas Keluar)</option>
              <option value="INCOME">Pemasukan Lain</option>
            </Select>
            <Input
              label="Kategori"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              required
            />
          </div>
          <Input
            label="Deskripsi"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            required
          />
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Qty"
              type="number"
              value={form.qty}
              onChange={(e) => setForm({ ...form, qty: e.target.value })}
            />
            <Input
              label="Total (Rp)"
              type="number"
              value={form.total}
              onChange={(e) => setForm({ ...form, total: e.target.value })}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Simpan</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
