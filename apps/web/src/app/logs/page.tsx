"use client";

import React, { useEffect, useState } from "react";
import { RefreshCw, Search, Trash2 } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import {
  BannerNotice,
  Button,
  EmptyState,
  ErrorState,
  LoadingRows,
  Modal,
  StatusBadge,
  Surface
} from "@/components/ui/primitives";
import { apiFetch, fmtDateTime } from "@/lib/api";

interface AuditRow {
  id: string;
  actorName: string;
  ipAddress: string | null;
  action: string;
  detail: string;
  createdAt: string;
}

export default function LogsPage() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [search, setSearch] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      setRows(await apiFetch<AuditRow[]>("/api/logs"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat log");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleClearLogs = async () => {
    try {
      await apiFetch("/api/logs", { method: "DELETE" });
      setConfirmClear(false);
      setNotice({ type: "success", message: "Seluruh log audit aplikasi berhasil dikosongkan." });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal mengosongkan log" });
      setConfirmClear(false);
    }
  };

  const filtered = rows.filter((r) => {
    const q = search.trim().toLowerCase();
    return (
      !q ||
      r.actorName.toLowerCase().includes(q) ||
      r.action.toLowerCase().includes(q) ||
      r.detail.toLowerCase().includes(q)
    );
  });

  return (
    <AppShell
      title="Audit Logs Aplikasi"
      subtitle="Rekam jejak seluruh perubahan data sensitif, isolir CoA, pembayaran, dan login admin."
      actions={
        <div className="flex gap-2">
          <Button variant="secondary" onClick={load}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
          <Button variant="danger" onClick={() => setConfirmClear(true)} disabled={rows.length === 0}>
            <Trash2 className="h-4 w-4" /> Kosongkan Log
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {notice ? <BannerNotice type={notice.type} message={notice.message} /> : null}
        <Surface className="p-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama admin, aksi (LOGIN, ISOLIR, PAYMENT), atau detail..."
              className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </Surface>
        <Surface className="overflow-hidden">
          {loading ? (
            <LoadingRows />
          ) : error ? (
            <ErrorState message={error} onRetry={load} />
          ) : filtered.length === 0 ? (
            <EmptyState title="Log Kosong" description="Belum ada aktivitas tercatat." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Waktu</th>
                    <th className="px-5 py-3 font-semibold">Nama Admin / Worker</th>
                    <th className="px-5 py-3 font-semibold">Aksi</th>
                    <th className="px-5 py-3 font-semibold">Keterangan</th>
                    <th className="px-5 py-3 font-semibold">IP Address</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filtered.map((r) => (
                    <tr key={r.id}>
                      <td className="tabular-nums px-5 py-3 text-xs">{fmtDateTime(r.createdAt)}</td>
                      <td className="px-5 py-3 font-medium">{r.actorName}</td>
                      <td className="px-5 py-3">
                        <StatusBadge tone="sky">{r.action}</StatusBadge>
                      </td>
                      <td className="px-5 py-3 text-xs">{r.detail}</td>
                      <td className="tabular-nums px-5 py-3 font-mono text-xs">{r.ipAddress || "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      </div>

      <Modal open={confirmClear} title="Kosongkan Audit Logs" onClose={() => setConfirmClear(false)}>
        <div className="space-y-4">
          <BannerNotice
            type="error"
            message="Semua rekaman audit log aplikasi akan dihapus permanen. Tindakan ini akan dicatat sebagai log baru."
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setConfirmClear(false)}>Batal</Button>
            <Button type="button" variant="danger" onClick={handleClearLogs}>Ya, Kosongkan</Button>
          </div>
        </div>
      </Modal>
    </AppShell>
  );
}
