"use client";

import React, { useEffect, useState } from "react";
import { RefreshCw, ZapOff } from "lucide-react";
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

interface VoucherOnlineRow {
  radacctid: number;
  username: string;
  nas_ip: string;
  framed_ip: string | null;
  mac_address: string | null;
  acctstarttime: string;
  voucher?: { profile?: { name: string }; outletName?: string | null };
}

export default function VoucherOnlinePage() {
  const [rows, setRows] = useState<VoucherOnlineRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const load = async () => {
    setLoading(true);
    try {
      setRows(await apiFetch<VoucherOnlineRow[]>("/api/vouchers/online"));
      setSelectedIds([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat voucher online");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleKick = async (username: string) => {
    await apiFetch(`/api/vouchers/kick/${encodeURIComponent(username)}`, { method: "POST" });
    setNotice(`Disconnect CoA/PoD dikirim untuk voucher ${username}.`);
  };

  const selectedRows = rows.filter((r) => selectedIds.includes(r.radacctid));
  const selectedSingle = selectedRows.length === 1 ? selectedRows[0] : null;
  const allSelected = rows.length > 0 && rows.every((r) => selectedIds.includes(r.radacctid));

  const handleBulkKick = async () => {
    for (const r of selectedRows) {
      await apiFetch(`/api/vouchers/kick/${encodeURIComponent(r.username)}`, { method: "POST" });
    }
    setNotice(`Disconnect CoA/PoD dikirim untuk ${selectedRows.length} voucher.`);
  };

  return (
    <AppShell
      title="Voucher Online"
      subtitle="Pemantauan sesi voucher Hotspot yang sedang aktif secara real-time."
      actions={
        <Button variant="secondary" onClick={load}>
          <RefreshCw className="h-4 w-4" /> Refresh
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
              title="Belum Ada Voucher Online"
              description="Sesi Hotspot voucher aktif akan tampil otomatis di sini."
            />
          ) : (
            <>
              <SelectionActionBar
                count={selectedIds.length}
                label="voucher dipilih"
                singleName={selectedSingle?.username}
                onClear={() => setSelectedIds([])}
              >
                {selectedSingle ? (
                  <Button size="sm" variant="danger" onClick={() => void handleKick(selectedSingle.username)}>
                    <ZapOff className="h-3.5 w-3.5" /> Kick
                  </Button>
                ) : (
                  <Button size="sm" variant="danger" onClick={() => void handleBulkKick()}>
                    <ZapOff className="h-3.5 w-3.5" /> Kick ({selectedIds.length})
                  </Button>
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
                      <th className="px-5 py-3 font-semibold">Kode Voucher</th>
                      <th className="px-5 py-3 font-semibold">Profile</th>
                      <th className="px-5 py-3 font-semibold">IP / MAC</th>
                      <th className="px-5 py-3 font-semibold">NAS Router</th>
                      <th className="px-5 py-3 font-semibold">Mulai</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {rows.map((r) => (
                      <tr key={r.radacctid} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3">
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
                        <td className="px-5 py-3 font-mono text-xs font-semibold text-teal-700 dark:text-teal-300">
                          {r.username}
                        </td>
                        <td className="px-5 py-3 text-xs">{r.voucher?.profile?.name || "-"}</td>
                        <td className="tabular-nums px-5 py-3 font-mono text-xs">
                          {r.framed_ip || "-"} / {r.mac_address || "-"}
                        </td>
                        <td className="px-5 py-3">
                          <StatusBadge tone="sky">{r.nas_ip}</StatusBadge>
                        </td>
                        <td className="tabular-nums px-5 py-3 text-xs">{fmtDateTime(r.acctstarttime)}</td>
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
