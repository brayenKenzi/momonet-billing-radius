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
  Surface
} from "@/components/ui/primitives";
import { apiFetch, fmtDate, fmtRp } from "@/lib/api";

interface CouponRow {
  id: string;
  name: string;
  code: string;
  discount: number;
  minTrx: number;
  expiredAt: string | null;
  usedCount: number;
}

export default function KuponPage() {
  const [rows, setRows] = useState<CouponRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const [form, setForm] = useState({
    name: "",
    code: "",
    discount: "20000",
    minTrx: "100000",
    expiredAt: ""
  });

  const load = async () => {
    setLoading(true);
    try {
      setRows(await apiFetch<CouponRow[]>("/api/coupons"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat kupon");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch("/api/coupons", {
      method: "POST",
      body: JSON.stringify({
        ...form,
        discount: Number(form.discount),
        minTrx: Number(form.minTrx),
        expiredAt: form.expiredAt || null
      })
    });
    setOpen(false);
    setNotice("Kupon diskon ditambahkan.");
    load();
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/coupons/${id}`, { method: "DELETE" });
    load();
  };

  return (
    <AppShell
      title="Kupon Diskon"
      subtitle="Kelola kode promo potongan tagihan pelanggan."
      actions={
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Tambah Kupon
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
            <EmptyState title="Belum Ada Kupon" description="Buat kode promo untuk diskon pemasangan atau tagihan." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Nama Kupon</th>
                    <th className="px-5 py-3 font-semibold">Kode</th>
                    <th className="px-5 py-3 font-semibold">Diskon</th>
                    <th className="px-5 py-3 font-semibold">Min. Trx</th>
                    <th className="px-5 py-3 font-semibold">Expired</th>
                    <th className="px-5 py-3 font-semibold">Dipakai</th>
                    <th className="px-5 py-3 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {rows.map((c) => (
                    <tr key={c.id}>
                      <td className="px-5 py-3 font-medium">{c.name}</td>
                      <td className="px-5 py-3 font-mono text-xs font-bold text-teal-600">{c.code}</td>
                      <td className="tabular-nums px-5 py-3 font-mono">{fmtRp(c.discount)}</td>
                      <td className="tabular-nums px-5 py-3 font-mono text-xs">{fmtRp(c.minTrx)}</td>
                      <td className="tabular-nums px-5 py-3 text-xs">{fmtDate(c.expiredAt)}</td>
                      <td className="tabular-nums px-5 py-3 font-mono text-xs">{c.usedCount}x</td>
                      <td className="px-5 py-3 text-right">
                        <Button variant="ghost" size="sm" onClick={() => handleDelete(c.id)}>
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

      <Modal open={open} title="Tambah Kupon Diskon" onClose={() => setOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <Input
            label="Nama Kupon"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            required
          />
          <Input
            label="Kode Kupon"
            placeholder="PROMO20"
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value })}
            required
          />
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Nominal Diskon (Rp)"
              type="number"
              value={form.discount}
              onChange={(e) => setForm({ ...form, discount: e.target.value })}
              required
            />
            <Input
              label="Minimal Transaksi (Rp)"
              type="number"
              value={form.minTrx}
              onChange={(e) => setForm({ ...form, minTrx: e.target.value })}
            />
          </div>
          <Input
            label="Tanggal Expired (Opsional)"
            type="date"
            value={form.expiredAt}
            onChange={(e) => setForm({ ...form, expiredAt: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Simpan Kupon</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
