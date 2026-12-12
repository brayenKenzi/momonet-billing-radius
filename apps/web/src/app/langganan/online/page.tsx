"use client";

import React, { useEffect, useState } from "react";
import { RefreshCw, Trash2, ZapOff } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { SelectionActionBar } from "@/components/ui/SelectionActionBar";
import {
  BannerNotice,
  Button,
  EmptyState,
  ErrorState,
  LoadingRows,
  StatusBadge,
  Surface
} from "@/components/ui/primitives";
import { apiFetch, fmtDateTime } from "@/lib/api";

interface SessionRow {
  radacctid: number;
  acctsessionid: string;
  username: string;
  nas_ip: string;
  nasportid: string | null;
  framed_ip: string | null;
  mac_address: string | null;
  acctstarttime: string;
  acctsessiontime: number | null;
  acctinputoctets: string | number | null;
  acctoutputoctets: string | number | null;
}

function fmtBytes(val: string | number | null): string {
  const n = Number(val || 0);
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export default function LanggananOnlinePage() {
  const [rows, setRows] = useState<SessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await apiFetch<SessionRow[]>("/api/subscriptions/online"));
      setSelectedIds([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat sesi online");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleKick = async (username: string) => {
    try {
      const res = await apiFetch<{ message: string }>(`/api/subscriptions/sessions/${encodeURIComponent(username)}/kick`, {
        method: "POST"
      });
      setNotice({ type: "success", message: res.message });
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Kick gagal" });
    }
  };

  const handleCloseStale = async (radacctId: number) => {
    await apiFetch(`/api/subscriptions/sessions/${radacctId}`, { method: "DELETE" });
    setNotice({ type: "success", message: "Sesi stale dihapus dari daftar online." });
    load();
  };

  const selectedRows = rows.filter((r) => selectedIds.includes(r.radacctid));
  const selectedSingle = selectedRows.length === 1 ? selectedRows[0] : null;
  const allSelected = rows.length > 0 && rows.every((r) => selectedIds.includes(r.radacctid));

  const handleBulkKick = async () => {
    if (selectedRows.length === 0) return;
    let ok = 0;
    for (const r of selectedRows) {
      try {
        await apiFetch(`/api/subscriptions/sessions/${encodeURIComponent(r.username)}/kick`, {
          method: "POST"
        });
        ok += 1;
      } catch {
        // lanjut baris berikutnya
      }
    }
    setNotice({ type: "success", message: `Disconnect CoA dikirim ke ${ok}/${selectedRows.length} sesi.` });
  };

  const handleBulkCloseStale = async () => {
    if (selectedRows.length === 0) return;
    for (const r of selectedRows) {
      await apiFetch(`/api/subscriptions/sessions/${r.radacctid}`, { method: "DELETE" });
    }
    setNotice({ type: "success", message: `${selectedRows.length} sesi stale dihapus dari daftar online.` });
    await load();
  };

  return (
    <AppShell
      title="Langganan Online"
      subtitle="Pemantauan sesi koneksi PPPoE & DHCP pelanggan yang sedang aktif secara real-time."
      actions={
        <Button variant="secondary" onClick={load}>
          <RefreshCw className="h-4 w-4" /> Sinkronkan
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
              title="Belum Ada Sesi Online"
              description="Sesi akan muncul otomatis setelah MikroTik NAS mengirim Accounting-Request ke port UDP 1813."
            />
          ) : (
            <>
              <SelectionActionBar
                count={selectedIds.length}
                label="sesi dipilih"
                singleName={selectedSingle?.username}
                onClear={() => setSelectedIds([])}
              >
                {selectedSingle ? (
                  <>
                    <Button size="sm" variant="danger" onClick={() => void handleKick(selectedSingle.username)}>
                      <ZapOff className="h-3.5 w-3.5" /> Kick CoA
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void handleCloseStale(selectedSingle.radacctid)}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Hapus Stale
                    </Button>
                  </>
                ) : (
                  <>
                    <Button size="sm" variant="danger" onClick={() => void handleBulkKick()}>
                      <ZapOff className="h-3.5 w-3.5" /> Kick CoA ({selectedIds.length})
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => void handleBulkCloseStale()}>
                      <Trash2 className="h-3.5 w-3.5" /> Hapus Stale ({selectedIds.length})
                    </Button>
                  </>
                )}
              </SelectionActionBar>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={allSelected}
                          onChange={() => setSelectedIds(allSelected ? [] : rows.map((r) => r.radacctid))}
                        />
                      </th>
                      <th className="px-5 py-3 font-semibold">Username</th>
                      <th className="px-5 py-3 font-semibold">IP Pelanggan</th>
                      <th className="px-5 py-3 font-semibold">MAC Address</th>
                      <th className="px-5 py-3 font-semibold">Router NAS</th>
                      <th className="px-5 py-3 font-semibold">Upload / Download</th>
                      <th className="px-5 py-3 font-semibold">Mulai Koneksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {rows.map((r) => (
                      <tr key={r.radacctid} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3.5">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(r.radacctid)}
                            onChange={() =>
                              setSelectedIds((prev) =>
                                prev.includes(r.radacctid)
                                  ? prev.filter((x) => x !== r.radacctid)
                                  : [...prev, r.radacctid]
                              )
                            }
                          />
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs font-semibold text-teal-700 dark:text-teal-300">
                          {r.username}
                        </td>
                        <td className="tabular-nums px-5 py-3.5 font-mono text-xs">
                          {r.framed_ip || "-"}
                        </td>
                        <td className="tabular-nums px-5 py-3.5 font-mono text-xs text-slate-500">
                          {r.mac_address || "-"}
                        </td>
                        <td className="tabular-nums px-5 py-3.5 font-mono text-xs">
                          <StatusBadge tone="sky">{r.nas_ip}</StatusBadge>
                        </td>
                        <td className="tabular-nums px-5 py-3.5 text-xs">
                          {fmtBytes(r.acctinputoctets)} / {fmtBytes(r.acctoutputoctets)}
                        </td>
                        <td className="tabular-nums px-5 py-3.5 text-xs text-slate-500">
                          {fmtDateTime(r.acctstarttime)}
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
    </AppShell>
  );
}
