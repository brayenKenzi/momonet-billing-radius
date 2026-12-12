"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle, Plus } from "lucide-react";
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

interface TopupRow {
  id: string;
  invoiceNumber: string;
  amount: number;
  method: string;
  channel: string | null;
  status: string;
  paidAt: string | null;
  createdAt: string;
  mitra: { name: string; phone: string };
}

export default function TopupPage() {
  const [rows, setRows] = useState<TopupRow[]>([]);
  const [mitras, setMitras] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [form, setForm] = useState({
    mitraId: "",
    amount: "100000",
    method: "TRANSFER_MANUAL",
    channel: "Transfer BCA",
    note: ""
  });

  const load = async () => {
    setLoading(true);
    try {
      const [ts, ms] = await Promise.all([
        apiFetch<TopupRow[]>("/api/topups"),
        apiFetch<Array<{ id: string; name: string }>>("/api/mitra")
      ]);
      setRows(ts);
      setSelectedIds([]);
      setMitras(ms);
      if (!form.mitraId && ms[0]) setForm((f) => ({ ...f, mitraId: ms[0].id }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat topup");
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
      await apiFetch("/api/topups", {
        method: "POST",
        body: JSON.stringify({ ...form, amount: Number(form.amount) })
      });
      setOpen(false);
      setNotice({ type: "success", message: "Invoice TopUp saldo dibuat." });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal buat topup" });
    }
  };

  const handleApprove = async (row: TopupRow) => {
    setNotice(null);
    try {
      await apiFetch(`/api/topups/${row.id}/approve`, { method: "POST" });
      setNotice({ type: "success", message: `TopUp ${row.invoiceNumber} disetujui & saldo mitra bertambah.` });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menyetujui TopUp" });
    }
  };

  const selectedRows = rows.filter((r) => selectedIds.includes(r.id));
  const selectedSingle = selectedRows.length === 1 ? selectedRows[0] : null;
  const pendingSelected = selectedRows.filter((r) => r.status !== "PAID");
  const allSelected = rows.length > 0 && rows.every((r) => selectedIds.includes(r.id));

  const handleBulkApprove = async () => {
    if (pendingSelected.length === 0) return;
    setNotice(null);
    let ok = 0;
    for (const r of pendingSelected) {
      try {
        await apiFetch(`/api/topups/${r.id}/approve`, { method: "POST" });
        ok += 1;
      } catch {
        // lanjut baris berikutnya
      }
    }
    setNotice({ type: "success", message: `${ok}/${pendingSelected.length} TopUp disetujui & saldo mitra bertambah.` });
    await load();
  };

  return (
    <AppShell
      title="TopUp Saldo Mitra"
      subtitle="Buat permintaan pengisian saldo deposit mitra reseller dan konfirmasi pelunasan."
      actions={
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> TopUp Saldo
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
              title="Belum Ada Transaksi TopUp"
              description="Klik TopUp Saldo untuk menambah deposit agen atau reseller voucher."
            />
          ) : (
            <>
              <SelectionActionBar
                count={selectedIds.length}
                label="topup dipilih"
                singleName={selectedSingle ? `${selectedSingle.invoiceNumber} (${selectedSingle.mitra.name})` : null}
                onClear={() => setSelectedIds([])}
              >
                {selectedSingle ? (
                  selectedSingle.status !== "PAID" ? (
                    <Button size="sm" onClick={() => void handleApprove(selectedSingle)}>
                      <CheckCircle className="h-3.5 w-3.5" /> Setujui
                    </Button>
                  ) : null
                ) : pendingSelected.length > 0 ? (
                  <Button size="sm" onClick={() => void handleBulkApprove()}>
                    <CheckCircle className="h-3.5 w-3.5" /> Setujui ({pendingSelected.length})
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
                          onChange={() => setSelectedIds(allSelected ? [] : rows.map((r) => r.id))}
                        />
                      </th>
                      <th className="px-5 py-3 font-semibold">Invoice</th>
                      <th className="px-5 py-3 font-semibold">Mitra</th>
                      <th className="px-5 py-3 font-semibold">Channel</th>
                      <th className="px-5 py-3 font-semibold">Nominal</th>
                      <th className="px-5 py-3 font-semibold">Status</th>
                      <th className="px-5 py-3 font-semibold">Tanggal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {rows.map((r) => (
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
                        <td className="tabular-nums px-5 py-3 font-mono text-xs">{r.invoiceNumber}</td>
                        <td className="px-5 py-3 font-medium">{r.mitra.name}</td>
                        <td className="px-5 py-3 text-xs">{r.channel || r.method}</td>
                        <td className="tabular-nums px-5 py-3 font-mono font-bold">{fmtRp(r.amount)}</td>
                        <td className="px-5 py-3">
                          <StatusBadge tone={r.status === "PAID" ? "emerald" : "amber"}>
                            {r.status}
                          </StatusBadge>
                        </td>
                        <td className="tabular-nums px-5 py-3 text-xs">{fmtDateTime(r.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Surface>
      </div>

      <Modal open={open} title="TopUp Saldo Mitra" onClose={() => setOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <Select
            label="Pilih Mitra"
            value={form.mitraId}
            onChange={(e) => setForm({ ...form, mitraId: e.target.value })}
            required
          >
            {mitras.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </Select>
          <CurrencyInput
            label="Nominal TopUp (min. Rp 1.000)"
            value={form.amount}
            onValueChange={(v) => setForm({ ...form, amount: v })}
            required
          />
          <Select
            label="Metode"
            value={form.method}
            onChange={(e) => setForm({ ...form, method: e.target.value })}
          >
            <option value="TRANSFER_MANUAL">Transfer Manual</option>
            <option value="TUNAI">Tunai Kasir</option>
          </Select>
          <Input
            label="Channel / Keterangan"
            value={form.channel}
            onChange={(e) => setForm({ ...form, channel: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Buat TopUp</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
