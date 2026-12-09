"use client";

import React, { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import {
  Button,
  EmptyState,
  ErrorState,
  LoadingRows,
  StatusBadge,
  Surface
} from "@/components/ui/primitives";
import { apiFetch, fmtDateTime, fmtRp } from "@/lib/api";

interface SoldVoucher {
  id: string;
  username: string;
  status: string;
  macAddress: string | null;
  activatedAt: string | null;
  expiredAt: string | null;
  outletName: string | null;
  profile: { name: string; price: number; hpp: number; commission: number };
  mitra: { name: string } | null;
}

export default function VoucherTerjualPage() {
  const [rows, setRows] = useState<SoldVoucher[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setRows(await apiFetch<SoldVoucher[]>("/api/vouchers?status=SOLD"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat voucher terjual");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const totalRevenue = rows.reduce((s, r) => s + r.profile.price, 0);

  return (
    <AppShell
      title="Voucher Terjual"
      subtitle="Rekap kode voucher aktif/kadaluarsa beserta harga, HPP, komisi mitra, dan MAC Address."
      actions={
        <Button variant="secondary" onClick={load}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      }
    >
      <div className="space-y-4">
        <Surface className="flex items-center justify-between p-4">
          <div className="text-sm text-slate-600 dark:text-slate-300">
            Total Voucher Terjual: <strong className="tabular-nums font-mono">{rows.length}</strong>
          </div>
          <div className="text-sm font-semibold">
            Omzet: <span className="tabular-nums font-mono text-emerald-600">{fmtRp(totalRevenue)}</span>
          </div>
        </Surface>
        <Surface className="overflow-hidden">
          {loading ? (
            <LoadingRows />
          ) : error ? (
            <ErrorState message={error} onRetry={load} />
          ) : rows.length === 0 ? (
            <EmptyState
              title="Belum Ada Voucher Terjual"
              description="Voucher yang telah digunakan login pertama oleh user Hotspot akan muncul di sini."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Username</th>
                    <th className="px-5 py-3 font-semibold">Profile</th>
                    <th className="px-5 py-3 font-semibold">Mitra / Outlet</th>
                    <th className="px-5 py-3 font-semibold">Harga</th>
                    <th className="px-5 py-3 font-semibold">Tgl Aktif</th>
                    <th className="px-5 py-3 font-semibold">MAC</th>
                    <th className="px-5 py-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {rows.map((v) => (
                    <tr key={v.id}>
                      <td className="px-5 py-3 font-mono text-xs font-semibold">{v.username}</td>
                      <td className="px-5 py-3 text-xs">{v.profile.name}</td>
                      <td className="px-5 py-3 text-xs">{v.mitra?.name || "Pusat"}</td>
                      <td className="tabular-nums px-5 py-3 font-mono text-xs">{fmtRp(v.profile.price)}</td>
                      <td className="tabular-nums px-5 py-3 text-xs">{fmtDateTime(v.activatedAt)}</td>
                      <td className="tabular-nums px-5 py-3 font-mono text-xs">{v.macAddress || "-"}</td>
                      <td className="px-5 py-3">
                        <StatusBadge tone={v.status === "ACTIVE" ? "emerald" : "amber"}>
                          {v.status}
                        </StatusBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      </div>
    </AppShell>
  );
}
