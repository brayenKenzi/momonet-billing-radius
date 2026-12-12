"use client";

import React, { useEffect, useState } from "react";
import { Bot, MessageSquare, Plus, Search, Send } from "lucide-react";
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
import { apiFetch, fmtDateTime } from "@/lib/api";

interface TicketReplyRow {
  id: string;
  senderName: string;
  senderType: string;
  message: string;
  createdAt: string;
}

interface TicketRow {
  id: string;
  ticketNumber: string;
  title: string;
  description: string | null;
  priority: string;
  status: string;
  technician: string | null;
  createdAt: string;
  customer: { name: string; phone: string };
  sla: { responseMinutes: number | null; resolutionMinutes: number | null };
  replies?: TicketReplyRow[];
}

export default function TiketPage() {
  const [rows, setRows] = useState<TicketRow[]>([]);
  const [customers, setCustomers] = useState<Array<{ id: string; name: string; phone: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [detailTicket, setDetailTicket] = useState<TicketRow | null>(null);
  const [replyText, setReplyText] = useState("");
  const [replySaving, setReplySaving] = useState(false);

  const [open, setOpen] = useState(false);
  const [tgOpen, setTgOpen] = useState(false);
  const [tgGroup, setTgGroup] = useState("");
  const [tgToken, setTgToken] = useState("");

  const [form, setForm] = useState({
    customerId: "",
    title: "",
    description: "",
    priority: "MEDIUM",
    technician: ""
  });

  const load = async () => {
    setLoading(true);
    try {
      const [ts, cs] = await Promise.all([
        apiFetch<TicketRow[]>("/api/tickets"),
        apiFetch<Array<{ id: string; name: string; phone: string }>>("/api/customers")
      ]);
      setRows(ts);
      setCustomers(cs);
      if (!form.customerId && cs[0]) setForm((f) => ({ ...f, customerId: cs[0].id }));
      setDetailTicket((prev) => (prev ? ts.find((x) => x.id === prev.id) ?? null : null));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat tiket");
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
      await apiFetch("/api/tickets", { method: "POST", body: JSON.stringify(form) });
      setOpen(false);
      setForm((f) => ({ ...f, title: "", description: "", technician: "" }));
      setNotice({ type: "success", message: "Tiket gangguan dibuat & alert dikirim." });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal buat tiket" });
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailTicket || !replyText.trim()) return;
    setReplySaving(true);
    try {
      await apiFetch(`/api/tickets/${detailTicket.id}/reply`, {
        method: "POST",
        body: JSON.stringify({ message: replyText.trim() })
      });
      setReplyText("");
      setNotice({ type: "success", message: "Balasan tiket ditambahkan." });
      await load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal kirim balasan" });
    } finally {
      setReplySaving(false);
    }
  };

  const filteredRows = rows.filter((t) => {
    const matchStatus = statusFilter === "ALL" || t.status === statusFilter;
    const q = search.trim().toLowerCase();
    const matchSearch =
      !q ||
      t.ticketNumber.toLowerCase().includes(q) ||
      t.title.toLowerCase().includes(q) ||
      t.customer.name.toLowerCase().includes(q);
    return matchStatus && matchSearch;
  });

  const handleStatusChange = async (id: string, status: string) => {
    await apiFetch(`/api/tickets/${id}/status`, {
      method: "PUT",
      body: JSON.stringify({ status })
    });
    load();
  };

  const handleTestTelegram = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/tickets/telegram-test", {
        method: "POST",
        body: JSON.stringify({ telegramGroupId: tgGroup, telegramBotToken: tgToken })
      });
      setTgOpen(false);
      setNotice({ type: "success", message: "Pesan tes berhasil dikirim ke grup Telegram teknisi." });
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal kirim Telegram" });
    }
  };

  return (
    <AppShell
      title="Tiket Gangguan & Bot Telegram"
      subtitle="Kelola laporan gangguan pelanggan, SLA Response/Resolution time, dan notifikasi grup teknisi."
      actions={
        <>
          <Button variant="secondary" onClick={() => setTgOpen(true)}>
            <Bot className="h-4 w-4" /> Bot Telegram
          </Button>
          <Button onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> Buat Tiket
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {notice ? <BannerNotice type={notice.type} message={notice.message} /> : null}
        <Surface className="p-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nomor tiket, pelanggan, atau judul keluhan..."
                className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="sm:w-44">
              <option value="ALL">Semua Status</option>
              <option value="BARU">BARU</option>
              <option value="OPEN">OPEN</option>
              <option value="IN_PROGRESS">IN_PROGRESS</option>
              <option value="PENDING">PENDING</option>
              <option value="SELESAI">SELESAI</option>
            </Select>
          </div>
        </Surface>
        <Surface className="overflow-hidden">
          {loading ? (
            <LoadingRows />
          ) : error ? (
            <ErrorState message={error} onRetry={load} />
          ) : filteredRows.length === 0 ? (
            <EmptyState title="Tidak Ada Tiket Cocok" description="Semua koneksi aman atau buat tiket baru jika ada keluhan pelanggan." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-3 font-semibold">No. Tiket</th>
                    <th className="px-5 py-3 font-semibold">Pelanggan</th>
                    <th className="px-5 py-3 font-semibold">Judul</th>
                    <th className="px-5 py-3 font-semibold">Prioritas</th>
                    <th className="px-5 py-3 font-semibold">SLA (Resp / Res)</th>
                    <th className="px-5 py-3 font-semibold">Status</th>
                    <th className="px-5 py-3 text-right font-semibold">Aksi &amp; Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredRows.map((t) => (
                    <tr key={t.id}>
                      <td className="tabular-nums px-5 py-3 font-mono text-xs font-bold">{t.ticketNumber}</td>
                      <td className="px-5 py-3">
                        <div className="font-medium">{t.customer.name}</div>
                        <div className="tabular-nums text-xs text-slate-500">{fmtDateTime(t.createdAt)}</div>
                      </td>
                      <td className="px-5 py-3 text-xs">{t.title}</td>
                      <td className="px-5 py-3">
                        <StatusBadge tone={t.priority === "URGENT" || t.priority === "HIGH" ? "rose" : "amber"}>
                          {t.priority}
                        </StatusBadge>
                      </td>
                      <td className="tabular-nums px-5 py-3 font-mono text-xs">
                        {t.sla.responseMinutes ?? "-"}m / {t.sla.resolutionMinutes ?? "-"}m
                      </td>
                      <td className="px-5 py-3">
                        <StatusBadge tone={t.status === "SELESAI" ? "emerald" : "sky"}>
                          {t.status}
                        </StatusBadge>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Button size="sm" variant="secondary" onClick={() => setDetailTicket(t)}>
                            <MessageSquare className="h-3.5 w-3.5" />
                            <span>Detail ({t.replies?.length ?? 0})</span>
                          </Button>
                          <select
                            value={t.status}
                            onChange={(e) => handleStatusChange(t.id, e.target.value)}
                            className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                          >
                            <option value="BARU">BARU</option>
                            <option value="OPEN">OPEN</option>
                            <option value="IN_PROGRESS">IN_PROGRESS</option>
                            <option value="PENDING">PENDING</option>
                            <option value="SELESAI">SELESAI</option>
                          </select>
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

      <Modal open={open} title="Buat Tiket Gangguan" onClose={() => setOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <Select label="Pelanggan" value={form.customerId} onChange={(e) => setForm({ ...form, customerId: e.target.value })} required>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.phone})</option>)}
          </Select>
          <Input label="Judul Keluhan" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">Detail Keluhan</label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Contoh: LOS merah sejak pagi, indikasi kabel dropcore putus..."
              className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Select label="Prioritas" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
              <option value="LOW">LOW</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="HIGH">HIGH</option>
              <option value="URGENT">URGENT</option>
            </Select>
            <Input label="Teknisi" value={form.technician} onChange={(e) => setForm({ ...form, technician: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Batal</Button>
            <Button type="submit">Buat Tiket</Button>
          </div>
        </form>
      </Modal>

      <Modal open={tgOpen} title="Konfigurasi Bot Telegram Teknisi" onClose={() => setTgOpen(false)}>
        <form onSubmit={handleTestTelegram} className="space-y-4">
          <Input label="Bot Token Telegram" type="password" value={tgToken} onChange={(e) => setTgToken(e.target.value)} placeholder="123456:ABC-DEF..." />
          <Input label="ID Group Telegram" value={tgGroup} onChange={(e) => setTgGroup(e.target.value)} placeholder="-100123456789" />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setTgOpen(false)}>Batal</Button>
            <Button type="submit">Simpan &amp; Test Kirim</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!detailTicket}
        title={`Detail Tiket ${detailTicket?.ticketNumber || ""}`}
        onClose={() => { setDetailTicket(null); setReplyText(""); }}
      >
        {detailTicket ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 dark:text-white">{detailTicket.customer.name} ({detailTicket.customer.phone})</span>
                <StatusBadge tone={detailTicket.status === "SELESAI" ? "emerald" : "sky"}>{detailTicket.status}</StatusBadge>
              </div>
              <p className="mt-1 font-medium text-slate-800 dark:text-slate-200">{detailTicket.title}</p>
              {detailTicket.description ? (
                <p className="mt-1 whitespace-pre-wrap text-slate-600 dark:text-slate-400">{detailTicket.description}</p>
              ) : null}
              <p className="tabular-nums mt-2 text-[11px] text-slate-500">
                Teknisi: {detailTicket.technician || "-"} · SLA Resp {detailTicket.sla.responseMinutes ?? "-"}m / Res {detailTicket.sla.resolutionMinutes ?? "-"}m
              </p>
            </div>

            <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
              {(detailTicket.replies ?? []).length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">Belum ada balasan atau catatan teknisi.</p>
              ) : (
                (detailTicket.replies ?? []).map((r) => (
                  <div
                    key={r.id}
                    className={`rounded-xl border p-3 text-xs ${
                      r.senderType === "ADMIN"
                        ? "border-teal-200 bg-teal-50/70 dark:border-teal-900/50 dark:bg-teal-950/30"
                        : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {r.senderName} ({r.senderType})
                      </span>
                      <span className="tabular-nums">{fmtDateTime(r.createdAt)}</span>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-slate-800 dark:text-slate-100">{r.message}</p>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleSendReply} className="space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800">
              <textarea
                rows={2}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Tulis balasan admin / catatan penanganan teknisi..."
                className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                required
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={() => { setDetailTicket(null); setReplyText(""); }}>Tutup</Button>
                <Button type="submit" disabled={replySaving}>
                  <Send className="h-3.5 w-3.5" /> {replySaving ? "Mengirim..." : "Kirim Balasan"}
                </Button>
              </div>
            </form>
          </div>
        ) : null}
      </Modal>
    </AppShell>
  );
}
