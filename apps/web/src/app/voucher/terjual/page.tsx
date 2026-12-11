"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, RefreshCw, Search } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import {
  Button,
  EmptyState,
  ErrorState,
  LoadingRows,
  Select,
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
  nas?: { name: string } | null;
}

interface PaginatedVoucherResponse {
  items: SoldVoucher[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  stats: {
    totalCount: number;
    totalPrice: number;
    totalHpp: number;
  };
}

export default function VoucherTerjualPage() {
  const [rows, setRows] = useState<SoldVoucher[]>([]);
  const [profiles, setProfiles] = useState<Array<{ id: string; name: string }>>([]);
  const [mitras, setMitras] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [stats, setStats] = useState({ totalCount: 0, totalPrice: 0, totalHpp: 0 });

  const [profileFilter, setProfileFilter] = useState("ALL");
  const [mitraFilter, setMitraFilter] = useState("ALL");
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    Promise.all([
      apiFetch<Array<{ id: string; name: string }>>("/api/voucher-profiles").catch(() => []),
      apiFetch<Array<{ id: string; name: string }>>("/api/mitra").catch(() => [])
    ]).then(([profs, mts]) => {
      setProfiles(profs);
      setMitras(mts);
    });
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        status: "SOLD",
        paginated: "1",
        page: String(page),
        pageSize: String(pageSize)
      });
      if (profileFilter !== "ALL") qs.set("profileId", profileFilter);
      if (mitraFilter !== "ALL") qs.set("mitraId", mitraFilter);
      if (searchQuery.trim()) qs.set("search", searchQuery.trim());

      const res = await apiFetch<PaginatedVoucherResponse>(`/api/vouchers?${qs.toString()}`);
      setRows(res.items);
      setTotal(res.total);
      setTotalPages(Math.max(1, res.totalPages));
      setStats(res.stats || { totalCount: res.total, totalPrice: 0, totalHpp: 0 });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat voucher terjual");
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, profileFilter, mitraFilter, searchQuery]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <AppShell
      title="Voucher Terjual"
      subtitle="Rekap kode voucher aktif/kadaluarsa beserta harga, HPP, komisi mitra, dan MAC Address."
      actions={
        <Button variant="secondary" onClick={() => void load()}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-emerald-700 bg-emerald-600 p-4 text-white">
            <div className="text-xs font-bold uppercase opacity-85">Total Voucher Terjual</div>
            <div className="tabular-nums mt-1 text-2xl font-extrabold">
              {stats.totalCount.toLocaleString("id-ID")} VC
            </div>
          </div>
          <div className="rounded-2xl border border-blue-700 bg-blue-600 p-4 text-white">
            <div className="text-xs font-bold uppercase opacity-85">Total Omzet</div>
            <div className="tabular-nums mt-1 text-2xl font-extrabold">{fmtRp(stats.totalPrice)}</div>
          </div>
          <div className="rounded-2xl border border-slate-700 bg-slate-800 p-4 text-white">
            <div className="text-xs font-bold uppercase opacity-85">Estimasi Laba Bersih / HPP</div>
            <div className="tabular-nums mt-1 text-2xl font-extrabold">
              {fmtRp(Math.max(0, stats.totalPrice - stats.totalHpp))}
            </div>
          </div>
        </div>

        <Surface className="p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Select
              value={profileFilter}
              onChange={(e) => {
                setProfileFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="ALL">Semua Profile</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
            <Select
              value={mitraFilter}
              onChange={(e) => {
                setMitraFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="ALL">Semua Mitra</option>
              <option value="PUSAT">Pusat</option>
              {mitras.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
            <Select
              value={String(pageSize)}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
            >
              <option value="10">Tampil 10 / hal</option>
              <option value="25">Tampil 25 / hal</option>
              <option value="50">Tampil 50 / hal</option>
              <option value="100">Tampil 100 / hal</option>
              <option value="250">Tampil 250 / hal</option>
            </Select>
            <div className="flex gap-2 sm:col-span-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      setPage(1);
                      setSearchQuery(searchInput);
                    }
                  }}
                  placeholder="Cari kode voucher atau outlet..."
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <Button
                variant="secondary"
                onClick={() => {
                  setPage(1);
                  setSearchQuery(searchInput);
                }}
              >
                Cari
              </Button>
            </div>
          </div>
        </Surface>

        <Surface className="overflow-hidden">
          {loading ? (
            <LoadingRows />
          ) : error ? (
            <ErrorState message={error} onRetry={() => void load()} />
          ) : rows.length === 0 ? (
            <EmptyState
              title="Belum Ada Voucher Terjual"
              description="Voucher yang telah digunakan login pertama oleh user Hotspot akan muncul di sini."
            />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Username</th>
                      <th className="px-4 py-3 font-semibold">Profile</th>
                      <th className="px-4 py-3 font-semibold">Mitra / Outlet</th>
                      <th className="px-4 py-3 font-semibold">Harga</th>
                      <th className="px-4 py-3 font-semibold">Komisi</th>
                      <th className="px-4 py-3 font-semibold">Tgl Aktif</th>
                      <th className="px-4 py-3 font-semibold">Expired</th>
                      <th className="px-4 py-3 font-semibold">MAC</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {rows.map((v) => (
                      <tr key={v.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-mono font-semibold text-teal-700 dark:text-teal-300">
                          {v.username}
                        </td>
                        <td className="px-4 py-3">{v.profile.name}</td>
                        <td className="px-4 py-3">
                          {v.mitra?.name || "Pusat"} {v.outletName ? `· ${v.outletName}` : ""}
                        </td>
                        <td className="tabular-nums px-4 py-3 font-mono">{fmtRp(v.profile.price)}</td>
                        <td className="tabular-nums px-4 py-3 font-mono">{fmtRp(v.profile.commission)}</td>
                        <td className="tabular-nums whitespace-nowrap px-4 py-3">{fmtDateTime(v.activatedAt)}</td>
                        <td className="tabular-nums whitespace-nowrap px-4 py-3">{fmtDateTime(v.expiredAt)}</td>
                        <td className="tabular-nums px-4 py-3 font-mono">{v.macAddress || "-"}</td>
                        <td className="px-4 py-3">
                          <StatusBadge tone={v.status === "ACTIVE" ? "emerald" : "amber"}>
                            {v.status}
                          </StatusBadge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-xs text-slate-500 dark:border-slate-800">
                <div>
                  Menampilkan <strong className="text-slate-900 dark:text-slate-100">{rows.length}</strong> dari{" "}
                  <strong className="text-slate-900 dark:text-slate-100">{total.toLocaleString("id-ID")}</strong>{" "}
                  voucher terjual (Hal {page} / {totalPages})
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="h-4 w-4" /> Prev
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </Surface>
      </div>
    </AppShell>
  );
}
