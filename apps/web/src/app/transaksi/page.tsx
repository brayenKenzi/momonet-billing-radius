"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowDownRight,
  ArrowUpRight,
  ExternalLink,
  Plus,
  Receipt,
  Search,
  Trash2,
  Wallet
} from "lucide-react";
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
import { apiFetch, fmtDateTime, fmtRp } from "@/lib/api";

interface TrxRow {
  id: string;
  trxDate: string;
  category: string;
  type: string;
  source?: "INVOICE" | "KAS";
  deletable?: boolean;
  adminName: string;
  description: string;
  invoiceNumber?: string | null;
  paymentChannel?: string | null;
  qty: number;
  total: number;
}

export default function TransaksiKasPage() {
  const [rows, setRows] = useState<TrxRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TrxRow | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [sourceFilter, setSourceFilter] = useState("ALL");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [search, setSearch] = useState("");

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
      setSelectedIds([]);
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
    setNotice(null);
    try {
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
      setNotice({ type: "success", message: "Transaksi kas operasional dicatat." });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menyimpan" });
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/transactions/${deleteTarget.id}`, { method: "DELETE" });
      setNotice({ type: "success", message: "Catatan transaksi kas dihapus." });
      setDeleteTarget(null);
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menghapus" });
      setDeleteTarget(null);
    }
  };

  const totalIncome = rows.filter((r) => r.type === "INCOME").reduce((s, r) => s + r.total, 0);
  const totalInvoiceIncome = rows
    .filter((r) => r.source === "INVOICE" && r.type === "INCOME")
    .reduce((s, r) => s + r.total, 0);
  const totalExpense = rows.filter((r) => r.type === "EXPENSE").reduce((s, r) => s + r.total, 0);
  const netBalance = totalIncome - totalExpense;

  const filtered = rows.filter((r) => {
    if (sourceFilter !== "ALL" && (r.source || "KAS") !== sourceFilter) return false;
    if (typeFilter !== "ALL" && r.type !== typeFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      r.description.toLowerCase().includes(q) ||
      r.category.toLowerCase().includes(q) ||
      r.adminName.toLowerCase().includes(q) ||
      (r.invoiceNumber || "").toLowerCase().includes(q)
    );
  });

  const selectedRows = filtered.filter((r) => selectedIds.includes(r.id));
  const selectedSingle = selectedRows.length === 1 ? selectedRows[0] : null;
  const deletableSelected = selectedRows.filter((r) => r.source !== "INVOICE");
  const allSelected = filtered.length > 0 && filtered.every((r) => selectedIds.includes(r.id));

  const handleBulkDeleteKas = async () => {
    if (deletableSelected.length === 0) return;
    if (!confirm(`Hapus ${deletableSelected.length} transaksi kas terpilih?`)) return;
    for (const r of deletableSelected) {
      await apiFetch(`/api/transactions/${r.id}`, { method: "DELETE" });
    }
    setNotice({ type: "success", message: `${deletableSelected.length} catatan transaksi kas dihapus.` });
    await load();
  };

  const summaryCards = [
    {
      label: "TOTAL PEMASUKAN",
      value: fmtRp(totalIncome),
      sub: "Invoice lunas + pemasukan kas",
      icon: ArrowUpRight,
      cardClass: "border-emerald-700 bg-emerald-600 text-white"
    },
    {
      label: "PELUNASAN INVOICE",
      value: fmtRp(totalInvoiceIncome),
      sub: "Otomatis dari invoice paid",
      icon: Receipt,
      cardClass: "border-blue-700 bg-blue-600 text-white"
    },
    {
      label: "TOTAL PENGELUARAN",
      value: fmtRp(totalExpense),
      sub: "Biaya operasional tercatat",
      icon: ArrowDownRight,
      cardClass: "border-rose-700 bg-rose-600 text-white"
    },
    {
      label: "SALDO BERSIH",
      value: fmtRp(netBalance),
      sub: "Selisih pemasukan & pengeluaran",
      icon: Wallet,
      cardClass: "border-slate-900 bg-slate-800 text-white"
    }
  ];

  return (
    <AppShell
      title="Transaksi Keuangan & Kas"
      subtitle="Rekap otomatis seluruh pelunasan invoice pelanggan, pemasukan lain, dan pengeluaran kas operasional."
      actions={
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Tambah Transaksi Kas
        </Button>
      }
    >
      <div className="space-y-4">
        {notice ? <BannerNotice type={notice.type} message={notice.message} /> : null}

        {/* 4 Kartu Ringkasan Warna Solid */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {summaryCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className={`flex items-center justify-between rounded-2xl border p-4 shadow-sm ${card.cardClass}`}
              >
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-white/85">
                    {card.label}
                  </p>
                  <p className="tabular-nums mt-1.5 text-xl font-extrabold text-white">
                    {card.value}
                  </p>
                  <p className="mt-1 text-xs text-white/80">{card.sub}</p>
                </div>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/20 text-white">
                  <Icon className="h-5 w-5" />
                </div>
              </div>
            );
          })}
        </div>

        {/* Bar Filter */}
        <Surface className="p-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nomor invoice, nama pelanggan, deskripsi, atau admin..."
                className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <Select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="sm:w-48"
            >
              <option value="ALL">Semua Sumber</option>
              <option value="INVOICE">Pelunasan Invoice (Paid)</option>
              <option value="KAS">Kas Operasional Manual</option>
            </Select>
            <Select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="sm:w-44"
            >
              <option value="ALL">Semua Jenis</option>
              <option value="INCOME">Pemasukan</option>
              <option value="EXPENSE">Pengeluaran</option>
            </Select>
          </div>
        </Surface>

        {/* Tabel Arus Kas Terpadu */}
        <Surface className="overflow-hidden">
          {loading ? (
            <LoadingRows />
          ) : error ? (
            <ErrorState message={error} onRetry={load} />
          ) : filtered.length === 0 ? (
            <EmptyState
              title="Belum Ada Catatan Transaksi"
              description="Pelunasan invoice pelanggan dan transaksi kas akan muncul otomatis di sini."
            />
          ) : (
            <>
              <SelectionActionBar
                count={selectedIds.length}
                label="transaksi dipilih"
                singleName={selectedSingle?.description}
                onClear={() => setSelectedIds([])}
              >
                {selectedSingle ? (
                  selectedSingle.source === "INVOICE" ? (
                    <Link
                      href="/billing/paid"
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-sky-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-sky-400"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Lihat di Invoice Paid
                    </Link>
                  ) : (
                    <Button size="sm" variant="danger" onClick={() => setDeleteTarget(selectedSingle)}>
                      <Trash2 className="h-3.5 w-3.5" /> Hapus Kas
                    </Button>
                  )
                ) : deletableSelected.length > 0 ? (
                  <Button size="sm" variant="danger" onClick={() => void handleBulkDeleteKas()}>
                    <Trash2 className="h-3.5 w-3.5" /> Hapus Kas ({deletableSelected.length})
                  </Button>
                ) : null}
              </SelectionActionBar>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={allSelected}
                          onChange={() => setSelectedIds(allSelected ? [] : filtered.map((r) => r.id))}
                        />
                      </th>
                      <th className="px-5 py-3 font-semibold">Tanggal</th>
                      <th className="px-5 py-3 font-semibold">Sumber</th>
                      <th className="px-5 py-3 font-semibold">Kategori</th>
                      <th className="px-5 py-3 font-semibold">Jenis</th>
                      <th className="px-5 py-3 font-semibold">Deskripsi</th>
                      <th className="px-5 py-3 font-semibold">Admin / Kasir</th>
                      <th className="px-5 py-3 text-right font-semibold">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {filtered.map((r) => {
                      const isInvoice = r.source === "INVOICE";
                      return (
                        <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-3">
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(r.id)}
                              onChange={() =>
                                setSelectedIds((prev) =>
                                  prev.includes(r.id) ? prev.filter((x) => x !== r.id) : [...prev, r.id]
                                )
                              }
                            />
                          </td>
                          <td className="tabular-nums whitespace-nowrap px-5 py-3 text-xs">
                            {fmtDateTime(r.trxDate)}
                          </td>
                          <td className="px-5 py-3">
                            <StatusBadge tone={isInvoice ? "sky" : "slate"}>
                              {isInvoice ? "INVOICE PAID" : "KAS"}
                            </StatusBadge>
                          </td>
                          <td className="px-5 py-3 text-xs font-medium">{r.category}</td>
                          <td className="px-5 py-3">
                            <StatusBadge tone={r.type === "INCOME" ? "emerald" : "rose"}>
                              {r.type === "INCOME" ? "MASUK" : "KELUAR"}
                            </StatusBadge>
                          </td>
                          <td className="px-5 py-3 text-xs">
                            <div>{r.description}</div>
                            {r.paymentChannel ? (
                              <div className="mt-0.5 text-[11px] text-slate-500">
                                Channel: {r.paymentChannel}
                              </div>
                            ) : null}
                          </td>
                          <td className="px-5 py-3 text-xs">{r.adminName}</td>
                          <td
                            className={`tabular-nums whitespace-nowrap px-5 py-3 text-right font-mono font-bold ${
                              r.type === "INCOME"
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-rose-600 dark:text-rose-400"
                            }`}
                          >
                            {r.type === "INCOME" ? "+" : "-"}
                            {fmtRp(r.total)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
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
            <CurrencyInput
              label="Total"
              value={form.total}
              onValueChange={(v) => setForm({ ...form, total: v })}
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

      <Modal
        open={!!deleteTarget}
        title="Hapus Transaksi Kas"
        onClose={() => setDeleteTarget(null)}
      >
        <div className="space-y-4">
          <BannerNotice
            type="error"
            message={`Hapus transaksi "${deleteTarget?.description || ""}" (${fmtRp(deleteTarget?.total || 0)})?`}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDeleteTarget(null)}>
              Batal
            </Button>
            <Button type="button" variant="danger" onClick={confirmDelete}>
              Hapus
            </Button>
          </div>
        </div>
      </Modal>
    </AppShell>
  );
}
