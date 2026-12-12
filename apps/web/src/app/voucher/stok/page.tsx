"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Lock,
  Plus,
  Printer,
  Router,
  Search,
  Settings2,
  Trash2,
  Unlock
} from "lucide-react";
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

interface VoucherRow {
  id: string;
  code: string;
  username: string;
  password: string;
  outletName: string | null;
  status: string;
  macLocked: boolean;
  macAddress: string | null;
  createdAt: string;
  profile: { name: string; price: number; hpp?: number };
  nas: { name: string } | null;
  mitra: { name: string } | null;
}

interface PaginatedVoucherResponse {
  items: VoucherRow[];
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

export default function VoucherStokPage() {
  const [rows, setRows] = useState<VoucherRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selectedSingle =
    selectedIds.length === 1 ? rows.find((r) => r.id === selectedIds[0]) || null : null;
  const [profiles, setProfiles] = useState<Array<{ id: string; name: string; price: number }>>([]);
  const [mitras, setMitras] = useState<Array<{ id: string; name: string; balance: number }>>([]);
  const [routers, setRouters] = useState<Array<{ id: string; name: string }>>([]);
  const [templates, setTemplates] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [stats, setStats] = useState({ totalCount: 0, totalPrice: 0, totalHpp: 0 });

  const [profileFilter, setProfileFilter] = useState("ALL");
  const [mitraFilter, setMitraFilter] = useState("ALL");
  const [nasFilter, setNasFilter] = useState("ALL");
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const [genOpen, setGenOpen] = useState(false);
  const [hsOpen, setHsOpen] = useState(false);
  const [routerSwapOpen, setRouterSwapOpen] = useState(false);
  const [swapRouterId, setSwapRouterId] = useState("");
  const [templateId, setTemplateId] = useState("");

  const [hsCfg, setHsCfg] = useState({
    hotspotName: "HOTSPOT ISP",
    hotspotDnsName: "hotspot.isp.local",
    csWhatsapp: ""
  });

  const [genForm, setGenForm] = useState({
    profileId: "",
    mitraId: "",
    nasId: "",
    outletName: "",
    quantity: "50",
    prefix: "vc",
    codeLength: "6",
    codeCharset: "ALPHANUM_LOWER",
    authMode: "KODE_SAMA",
    deductMitraBalance: false
  });

  const loadMeta = useCallback(async () => {
    try {
      const [profs, mts, rts, tpls, sys] = await Promise.all([
        apiFetch<Array<{ id: string; name: string; price: number }>>("/api/voucher-profiles"),
        apiFetch<Array<{ id: string; name: string; balance: number }>>("/api/mitra"),
        apiFetch<Array<{ id: string; name: string }>>("/api/routers"),
        apiFetch<Array<{ id: string; name: string }>>("/api/voucher-templates"),
        apiFetch<{ hotspotName: string; hotspotDnsName: string; csWhatsapp: string }>("/api/settings").catch(() => null)
      ]);
      setProfiles(profs);
      setMitras(mts);
      setRouters(rts);
      setTemplates(tpls);
      if (sys) {
        setHsCfg({
          hotspotName: sys.hotspotName,
          hotspotDnsName: sys.hotspotDnsName,
          csWhatsapp: sys.csWhatsapp
        });
      }
      if (profs[0]) {
        setGenForm((f) => (f.profileId ? f : { ...f, profileId: profs[0].id }));
      }
      if (tpls[0]) {
        setTemplateId((prev) => prev || tpls[0].id);
      }
    } catch {
      // ignore meta partial failure, loadVouchers will surface error if down
    }
  }, []);

  const loadVouchers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        status: "UNUSED",
        paginated: "1",
        page: String(page),
        pageSize: String(pageSize)
      });
      if (profileFilter !== "ALL") qs.set("profileId", profileFilter);
      if (mitraFilter !== "ALL") qs.set("mitraId", mitraFilter);
      if (nasFilter !== "ALL") qs.set("nasId", nasFilter);
      if (searchQuery.trim()) qs.set("search", searchQuery.trim());

      const res = await apiFetch<PaginatedVoucherResponse>(`/api/vouchers?${qs.toString()}`);
      setRows(res.items);
      setTotal(res.total);
      setTotalPages(Math.max(1, res.totalPages));
      setStats(res.stats || { totalCount: res.total, totalPrice: 0, totalHpp: 0 });
      setSelectedIds([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat stok voucher");
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, profileFilter, mitraFilter, nasFilter, searchQuery]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    void loadVouchers();
  }, [loadVouchers]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ count: number; batch: { batchCode: string } }>("/api/vouchers/generate", {
        method: "POST",
        body: JSON.stringify({
          ...genForm,
          mitraId: genForm.mitraId || null,
          nasId: genForm.nasId || null,
          quantity: Number(genForm.quantity),
          codeLength: Number(genForm.codeLength)
        })
      });
      setGenOpen(false);
      setNotice({ type: "success", message: `Berhasil membuat ${res.count} voucher (${res.batch.batchCode}).` });
      setPage(1);
      await loadVouchers();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Generate gagal" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveHotspotCfg = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    try {
      await apiFetch("/api/settings", { method: "PUT", body: JSON.stringify(hsCfg) });
      setHsOpen(false);
      setNotice({ type: "success", message: "Pengaturan Hotspot disimpan." });
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menyimpan pengaturan" });
    }
  };

  const handleSwapRouter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0) return;
    setNotice(null);
    try {
      await apiFetch("/api/vouchers/change-router", {
        method: "POST",
        body: JSON.stringify({ voucherIds: selectedIds, nasId: swapRouterId || null })
      });
      setRouterSwapOpen(false);
      setNotice({ type: "success", message: `${selectedIds.length} voucher dipindahkan routernya.` });
      await loadVouchers();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal ganti router" });
    }
  };

  const handlePrint = async () => {
    const ids = selectedIds.length > 0 ? selectedIds : rows.slice(0, 40).map((r) => r.id);
    if (ids.length === 0) return;
    setNotice(null);
    try {
      const res = await apiFetch<{ html: string }>("/api/vouchers/render-print", {
        method: "POST",
        body: JSON.stringify({ voucherIds: ids, templateId: templateId || undefined })
      });
      const w = window.open("", "_blank", "width=900,height=700");
      if (w) {
        w.document.write(
          `<html><head><title>Cetak Voucher</title></head><body>${res.html}<script>window.print();</script></body></html>`
        );
        w.document.close();
      }
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal mencetak voucher" });
    }
  };

  const handleToggleLock = async (row: VoucherRow) => {
    setNotice(null);
    try {
      await apiFetch(`/api/vouchers/${row.id}/lock-mac`, {
        method: "POST",
        body: JSON.stringify({ lock: !row.macLocked })
      });
      await loadVouchers();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal ubah kunci MAC" });
    }
  };

  const handleDelete = async (row: VoucherRow) => {
    if (!confirm(`Hapus voucher "${row.username}"?`)) return;
    setNotice(null);
    try {
      await apiFetch(`/api/vouchers/${row.id}`, { method: "DELETE" });
      setNotice({ type: "success", message: `Voucher ${row.username} dihapus.` });
      await loadVouchers();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menghapus voucher" });
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    if (!confirm(`Hapus permanen ${selectedIds.length} voucher terpilih?`)) return;
    setNotice(null);
    try {
      const res = await apiFetch<{ deleted: number }>("/api/vouchers/bulk-delete", {
        method: "POST",
        body: JSON.stringify({ ids: selectedIds })
      });
      setNotice({ type: "success", message: `${res.deleted} voucher berhasil dihapus.` });
      await loadVouchers();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal hapus massal" });
    }
  };

  return (
    <AppShell
      title="Stok Voucher Hotspot"
      subtitle="Buat stok voucher cepat (hingga ribuan kode), filter stok, pindah router, dan cetak."
      actions={
        <>
          <Select value={templateId} onChange={(e) => setTemplateId(e.target.value)} className="w-full sm:w-44">
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
          <Button variant="secondary" onClick={() => setHsOpen(true)}>
            <Settings2 className="h-4 w-4" /> Setting
          </Button>
          {selectedIds.length > 0 ? (
            <>
              <Button variant="secondary" onClick={() => setRouterSwapOpen(true)}>
                <Router className="h-4 w-4" /> Ganti Router ({selectedIds.length})
              </Button>
              <Button variant="danger" onClick={handleBulkDelete}>
                <Trash2 className="h-4 w-4" /> Hapus ({selectedIds.length})
              </Button>
            </>
          ) : null}
          <Button variant="secondary" onClick={handlePrint}>
            <Printer className="h-4 w-4" /> Print ({selectedIds.length || Math.min(rows.length, 40)})
          </Button>
          <Button onClick={() => setGenOpen(true)}>
            <Plus className="h-4 w-4" /> Buat VC
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {notice ? <BannerNotice type={notice.type} message={notice.message} /> : null}

        {/* Ringkasan Statistik Cepat */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-teal-700 bg-teal-600 p-4 text-white">
            <div className="text-xs font-bold uppercase opacity-85">Total Stok Sesuai Filter</div>
            <div className="tabular-nums mt-1 text-2xl font-extrabold">{stats.totalCount.toLocaleString("id-ID")} VC</div>
          </div>
          <div className="rounded-2xl border border-blue-700 bg-blue-600 p-4 text-white">
            <div className="text-xs font-bold uppercase opacity-85">Total Nilai Jual Stok</div>
            <div className="tabular-nums mt-1 text-2xl font-extrabold">{fmtRp(stats.totalPrice)}</div>
          </div>
          <div className="rounded-2xl border border-slate-700 bg-slate-800 p-4 text-white">
            <div className="text-xs font-bold uppercase opacity-85">Total Nilai HPP Stok</div>
            <div className="tabular-nums mt-1 text-2xl font-extrabold">{fmtRp(stats.totalHpp)}</div>
          </div>
        </div>

        {/* Bar Filter & Jumlah Tampilan */}
        <Surface className="p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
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
              <option value="PUSAT">Stok Pusat</option>
              {mitras.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
            <Select
              value={nasFilter}
              onChange={(e) => {
                setNasFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="ALL">Semua Router</option>
              {routers.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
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
            <ErrorState message={error} onRetry={() => void loadVouchers()} />
          ) : rows.length === 0 ? (
            <EmptyState
              title="Stok Voucher Kosong"
              description="Klik Buat VC untuk generate batch voucher baru atau ubah filter pencarian."
              action={
                <Button onClick={() => setGenOpen(true)}>
                  <Plus className="h-4 w-4" /> Buat VC
                </Button>
              }
            />
          ) : (
            <>
              {/* Bar Aksi Cepat di Atas Tabel (Responsif Mobile, tanpa menutupi voucher) */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`inline-flex items-center rounded-lg px-2.5 py-1 font-semibold ${
                      selectedIds.length > 0
                        ? "bg-teal-600 text-white"
                        : "bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {selectedIds.length > 0
                      ? `${selectedIds.length} voucher dipilih`
                      : "Centang voucher untuk aksi cepat"}
                  </span>
                  {selectedSingle ? (
                    <span className="font-mono font-semibold text-teal-700 dark:text-teal-300">
                      {selectedSingle.username}
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Button size="sm" variant="secondary" onClick={handlePrint}>
                    <Printer className="h-3.5 w-3.5" /> Print ({selectedIds.length || Math.min(rows.length, 40)})
                  </Button>
                  {selectedSingle ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => handleToggleLock(selectedSingle)}
                    >
                      {selectedSingle.macLocked ? (
                        <>
                          <Lock className="h-3.5 w-3.5 text-amber-500" /> Buka Kunci MAC
                        </>
                      ) : (
                        <>
                          <Unlock className="h-3.5 w-3.5" /> Kunci MAC
                        </>
                      )}
                    </Button>
                  ) : null}
                  {selectedIds.length > 0 ? (
                    <>
                      <Button size="sm" variant="secondary" onClick={() => setRouterSwapOpen(true)}>
                        <Router className="h-3.5 w-3.5" /> Ganti Router ({selectedIds.length})
                      </Button>
                      <Button size="sm" variant="danger" onClick={handleBulkDelete}>
                        <Trash2 className="h-3.5 w-3.5" /> Hapus ({selectedIds.length})
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setSelectedIds([])}>
                        Batal Pilih
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.length === rows.length && rows.length > 0}
                          onChange={(e) => setSelectedIds(e.target.checked ? rows.map((r) => r.id) : [])}
                        />
                      </th>
                      <th className="px-3 py-3 font-semibold">Kode / Username</th>
                      <th className="px-3 py-3 font-semibold">Password</th>
                      <th className="px-3 py-3 font-semibold">Profile</th>
                      <th className="px-3 py-3 font-semibold">Mitra / Outlet</th>
                      <th className="px-3 py-3 font-semibold">Router</th>
                      <th className="px-3 py-3 font-semibold">Kunci MAC</th>
                      <th className="px-3 py-3 font-semibold">Tgl Buat</th>
                      <th className="whitespace-nowrap bg-slate-50 px-3 py-3 text-right font-semibold lg:sticky lg:right-0 lg:z-10 lg:shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.08)] dark:bg-slate-950">
                        Aksi
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {rows.map((v) => (
                      <tr key={v.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-3 py-3">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(v.id)}
                            onChange={(e) =>
                              setSelectedIds((prev) =>
                                e.target.checked ? [...prev, v.id] : prev.filter((x) => x !== v.id)
                              )
                            }
                          />
                        </td>
                        <td className="px-3 py-3 font-mono font-bold text-teal-700 dark:text-teal-300">
                          {v.username}
                        </td>
                        <td className="px-3 py-3 font-mono">{v.password}</td>
                        <td className="px-3 py-3">
                          {v.profile.name} ({fmtRp(v.profile.price)})
                        </td>
                        <td className="px-3 py-3">
                          {v.mitra?.name || "Pusat"} {v.outletName ? `· ${v.outletName}` : ""}
                        </td>
                        <td className="px-3 py-3">{v.nas?.name || "Semua NAS"}</td>
                        <td className="px-3 py-3">
                          <StatusBadge tone={v.macLocked ? "amber" : "slate"}>
                            {v.macLocked ? "Terkunci" : "Bebas"}
                          </StatusBadge>
                        </td>
                        <td className="tabular-nums whitespace-nowrap px-3 py-3 text-slate-500">
                          {fmtDateTime(v.createdAt)}
                        </td>
                        <td className="whitespace-nowrap bg-white px-3 py-3 text-right lg:sticky lg:right-0 lg:shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.08)] dark:bg-slate-900">
                          <div className="inline-flex gap-1">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => handleToggleLock(v)}
                              title={v.macLocked ? "Buka Kunci MAC" : "Kunci MAC Pertama"}
                            >
                              {v.macLocked ? (
                                <Lock className="h-3.5 w-3.5 text-amber-500" />
                              ) : (
                                <Unlock className="h-3.5 w-3.5" />
                              )}
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => handleDelete(v)} title="Hapus">
                              <Trash2 className="h-4 w-4 text-rose-500" />
                            </Button>
                          </div>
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
                  voucher (Hal {page} / {totalPages})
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

      <Modal open={genOpen} title="Generate Batch Voucher Hotspot" onClose={() => setGenOpen(false)} wide>
        <form onSubmit={handleGenerate} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Profile Voucher"
              value={genForm.profileId}
              onChange={(e) => setGenForm({ ...genForm, profileId: e.target.value })}
              required
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({fmtRp(p.price)})
                </option>
              ))}
            </Select>
            <Input
              label="Jumlah Voucher (Maks 10.000 per batch)"
              type="number"
              min={1}
              max={10000}
              value={genForm.quantity}
              onChange={(e) => setGenForm({ ...genForm, quantity: e.target.value })}
              required
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Input
              label="Prefix Kode"
              placeholder="Contoh: vc"
              value={genForm.prefix}
              onChange={(e) => setGenForm({ ...genForm, prefix: e.target.value })}
            />
            <Input
              label="Panjang Kode"
              type="number"
              min={4}
              max={16}
              value={genForm.codeLength}
              onChange={(e) => setGenForm({ ...genForm, codeLength: e.target.value })}
            />
            <Select
              label="Kombinasi Karakter"
              value={genForm.codeCharset}
              onChange={(e) => setGenForm({ ...genForm, codeCharset: e.target.value })}
            >
              <option value="ALPHANUM_LOWER">Huruf Kecil + Angka (abc234)</option>
              <option value="ALPHANUM_UPPER">Huruf Besar + Angka (ABC234)</option>
              <option value="ALPHANUM_MIXED">Besar/Kecil + Angka (AbC234)</option>
              <option value="NUMERIC">Angka Saja (0-9)</option>
              <option value="ALPHA_UPPER">Huruf Besar Saja (A-Z)</option>
              <option value="ALPHA_LOWER">Huruf Kecil Saja (a-z)</option>
            </Select>
            <Select
              label="Mode Login"
              value={genForm.authMode}
              onChange={(e) => setGenForm({ ...genForm, authMode: e.target.value })}
            >
              <option value="KODE_SAMA">Username = Password</option>
              <option value="USER_PASS">Username & Password Terpisah</option>
            </Select>
          </div>
          <div className="rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-2.5 text-xs text-teal-900 dark:border-teal-900/60 dark:bg-teal-950/30 dark:text-teal-200">
            {(() => {
              const sampleMap: Record<string, string> = {
                ALPHANUM_LOWER: "k7m3p9a2b4c6d8e5",
                ALPHANUM_UPPER: "K7M3P9A2B4C6D8E5",
                ALPHANUM_MIXED: "k7M3p9A2b4C6d8E5",
                NUMERIC: "8492037156482910",
                ALPHA_UPPER: "KMNPQRSTVWXYZABC",
                ALPHA_LOWER: "kmnpqrstvwxyzabc"
              };
              const len = Math.min(16, Math.max(4, Number(genForm.codeLength) || 6));
              const sample = (sampleMap[genForm.codeCharset] || sampleMap.ALPHANUM_UPPER).slice(0, len);
              const userEx = `${genForm.prefix}${sample}`;
              const passEx = genForm.authMode === "KODE_SAMA" ? userEx : sample.split("").reverse().join("");
              return (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">Preview Contoh Format Kode:</span>
                  <span className="font-mono">
                    User: <strong>{userEx}</strong> · Pass: <strong>{passEx}</strong>
                  </span>
                </div>
              );
            })()}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Select
              label="Mitra (Opsional)"
              value={genForm.mitraId}
              onChange={(e) => setGenForm({ ...genForm, mitraId: e.target.value })}
            >
              <option value="">-- Stok Pusat --</option>
              {mitras.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({fmtRp(m.balance)})
                </option>
              ))}
            </Select>
            <Select
              label="Router NAS"
              value={genForm.nasId}
              onChange={(e) => setGenForm({ ...genForm, nasId: e.target.value })}
            >
              <option value="">-- Semua Router --</option>
              {routers.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
            <Input
              label="Nama Outlet"
              value={genForm.outletName}
              onChange={(e) => setGenForm({ ...genForm, outletName: e.target.value })}
            />
          </div>
          {genForm.mitraId ? (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={genForm.deductMitraBalance}
                onChange={(e) => setGenForm({ ...genForm, deductMitraBalance: e.target.checked })}
              />
              Potong saldo deposit / limit hutang Mitra otomatis
            </label>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setGenOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Membuat..." : "Buat & Sinkronkan Voucher"}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={hsOpen} title="Setting Hotspot (Template Cetak)" onClose={() => setHsOpen(false)}>
        <form onSubmit={handleSaveHotspotCfg} className="space-y-4">
          <Input
            label="Nama Hotspot"
            value={hsCfg.hotspotName}
            onChange={(e) => setHsCfg({ ...hsCfg, hotspotName: e.target.value })}
            required
          />
          <Input
            label="DNS Name Hotspot MikroTik"
            value={hsCfg.hotspotDnsName}
            onChange={(e) => setHsCfg({ ...hsCfg, hotspotDnsName: e.target.value })}
            required
          />
          <Input
            label="Nomor CS Hotspot"
            value={hsCfg.csWhatsapp}
            onChange={(e) => setHsCfg({ ...hsCfg, csWhatsapp: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setHsOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Simpan Setting</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={routerSwapOpen}
        title={`Ganti Router (${selectedIds.length} Voucher)`}
        onClose={() => setRouterSwapOpen(false)}
      >
        <form onSubmit={handleSwapRouter} className="space-y-4">
          <Select
            label="Router NAS Tujuan"
            value={swapRouterId}
            onChange={(e) => setSwapRouterId(e.target.value)}
          >
            <option value="">-- Semua Router --</option>
            {routers.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRouterSwapOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Simpan Router</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
