"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Ban, CheckCircle2, Info, Pencil, Plus, Search, Trash2, Users } from "lucide-react";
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
import { apiFetch, fmtDate, fmtDateTime, fmtRp } from "@/lib/api";

interface MitraRow {
  id: string;
  name: string;
  category: string;
  identityNumber: string | null;
  phone: string;
  email: string | null;
  address: string | null;
  username: string | null;
  joinedAt: string;
  balance: number;
  debtLimit: number;
  uniqueCode: string | null;
  billerCommission: number;
  commissionPct: number;
  otpEnabled: boolean;
  allowedRouters: string[];
  allowedServers: string[];
  allowedProfiles: string[];
  lastLoginAt: string | null;
  lastLoginIp: string | null;
  lastDevice: string | null;
  isActive: boolean;
  unusedVouchers?: number;
  _count?: { vouchers: number; subscriptions: number };
}

interface RouterOpt {
  id: string;
  name: string;
}

interface ProfileOpt {
  id: string;
  name: string;
  kind: "LANGGANAN" | "VOUCHER";
}

export default function MitraPage() {
  const [rows, setRows] = useState<MitraRow[]>([]);
  const [routers, setRouters] = useState<RouterOpt[]>([]);
  const [profiles, setProfiles] = useState<ProfileOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState("");
  const [search, setSearch] = useState("");
  const [pageSize, setPageSize] = useState(10);

  const [form, setForm] = useState({
    name: "",
    category: "RESELLER",
    identityNumber: "",
    phone: "",
    email: "",
    address: "",
    username: "",
    password: "",
    joinedAt: new Date().toISOString().slice(0, 10),
    debtLimit: "0",
    uniqueCode: "0",
    billerCommission: "0",
    commissionPct: "0",
    allowedRouters: ["ALL"] as string[],
    allowedServers: ["ALL"] as string[],
    allowedProfiles: ["ALL"] as string[],
    isActive: true
  });

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [mts, rts, subProfs, vcProfs] = await Promise.all([
        apiFetch<MitraRow[]>("/api/mitra"),
        apiFetch<RouterOpt[]>("/api/routers").catch(() => []),
        apiFetch<Array<{ id: string; name: string }>>("/api/profiles").catch(() => []),
        apiFetch<Array<{ id: string; name: string }>>("/api/voucher-profiles").catch(() => [])
      ]);
      setRows(mts);
      setRouters(rts);
      setProfiles([
        ...subProfs.map((p) => ({ id: p.id, name: `${p.name} (Langganan)`, kind: "LANGGANAN" as const })),
        ...vcProfs.map((p) => ({ id: p.id, name: `${p.name} (Voucher)`, kind: "VOUCHER" as const }))
      ]);
      setSelectedIds([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat data mitra");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openAdd = () => {
    setEditId(null);
    setForm({
      name: "",
      category: "RESELLER",
      identityNumber: "",
      phone: "",
      email: "",
      address: "",
      username: "",
      password: "",
      joinedAt: new Date().toISOString().slice(0, 10),
      debtLimit: "0",
      uniqueCode: "0",
      billerCommission: "0",
      commissionPct: "0",
      allowedRouters: ["ALL"],
      allowedServers: ["ALL"],
      allowedProfiles: ["ALL"],
      isActive: true
    });
    setOpen(true);
  };

  const openEdit = (m: MitraRow) => {
    setEditId(m.id);
    setForm({
      name: m.name,
      category: m.category || "RESELLER",
      identityNumber: m.identityNumber || "",
      phone: m.phone,
      email: m.email || "",
      address: m.address || "",
      username: m.username || "",
      password: "",
      joinedAt: (m.joinedAt || new Date().toISOString()).slice(0, 10),
      debtLimit: String(m.debtLimit || 0),
      uniqueCode: m.uniqueCode || "0",
      billerCommission: String(m.billerCommission || 0),
      commissionPct: String(m.commissionPct || 0),
      allowedRouters: m.allowedRouters?.length ? m.allowedRouters : ["ALL"],
      allowedServers: m.allowedServers?.length ? m.allowedServers : ["ALL"],
      allowedProfiles: m.allowedProfiles?.length ? m.allowedProfiles : ["ALL"],
      isActive: m.isActive
    });
    setOpen(true);
  };

  const toggleAcl = (key: "allowedRouters" | "allowedServers" | "allowedProfiles", value: string) => {
    setForm((prev) => {
      const current = prev[key];
      if (value === "ALL" || value === "NONE") {
        return { ...prev, [key]: [value] };
      }
      const cleaned = current.filter((x) => x !== "ALL" && x !== "NONE");
      const exists = cleaned.includes(value);
      const next = exists ? cleaned.filter((x) => x !== value) : [...cleaned, value];
      return { ...prev, [key]: next.length === 0 ? ["NONE"] : next };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    const payload = {
      name: form.name,
      category: form.category,
      identityNumber: form.identityNumber || null,
      phone: form.phone,
      email: form.email || null,
      address: form.address || null,
      username: form.username || null,
      ...(form.password.trim() ? { password: form.password.trim() } : {}),
      joinedAt: form.joinedAt || null,
      debtLimit: form.category === "SALES" ? 0 : Number(form.debtLimit) || 0,
      uniqueCode: form.category === "SALES" ? null : form.uniqueCode || null,
      billerCommission: form.category === "BILLER" ? Number(form.billerCommission) || 0 : 0,
      commissionPct: Number(form.commissionPct) || 0,
      allowedRouters: form.category === "RESELLER" ? form.allowedRouters : ["NONE"],
      allowedServers: form.category === "RESELLER" ? form.allowedServers : ["NONE"],
      allowedProfiles: form.category === "RESELLER" ? form.allowedProfiles : ["NONE"],
      isActive: form.isActive
    };
    try {
      if (editId) {
        await apiFetch(`/api/mitra/${editId}`, { method: "PUT", body: JSON.stringify(payload) });
        setNotice({ type: "success", message: `Data mitra "${form.name}" berhasil diperbarui.` });
      } else {
        await apiFetch("/api/mitra", { method: "POST", body: JSON.stringify(payload) });
        setNotice({ type: "success", message: `Mitra ${form.category} "${form.name}" berhasil ditambahkan.` });
      }
      setOpen(false);
      await load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menyimpan mitra" });
    } finally {
      setSaving(false);
    }
  };

  const handleBulk = async (action: string) => {
    if (!action || selectedIds.length === 0) return;
    if (action === "DELETE" && !confirm(`Hapus permanen ${selectedIds.length} mitra terpilih?`)) {
      setBulkAction("");
      return;
    }
    try {
      await apiFetch("/api/mitra/bulk", {
        method: "POST",
        body: JSON.stringify({ ids: selectedIds, action })
      });
      setNotice({ type: "success", message: `Aksi massal ${action} berhasil diterapkan ke ${selectedIds.length} mitra.` });
      setBulkAction("");
      await load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Aksi massal gagal" });
      setBulkAction("");
    }
  };

  const handleDelete = async (m: MitraRow) => {
    if (!confirm(`Hapus mitra "${m.name}"?`)) return;
    try {
      await apiFetch(`/api/mitra/${m.id}`, { method: "DELETE" });
      setNotice({ type: "success", message: `Mitra "${m.name}" dihapus.` });
      await load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menghapus mitra" });
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (!q) return true;
        return (
          r.name.toLowerCase().includes(q) ||
          r.phone.toLowerCase().includes(q) ||
          (r.username || "").toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q)
        );
      })
      .slice(0, pageSize);
  }, [rows, search, pageSize]);

  const allSelected = filtered.length > 0 && filtered.every((r) => selectedIds.includes(r.id));
  const selectedSingle =
    selectedIds.length === 1 ? rows.find((r) => r.id === selectedIds[0]) || null : null;

  return (
    <AppShell
      title="Data Mitra"
      subtitle="Kelola mitra Reseller (voucher & pelanggan), Biller (loket tagihan), dan Sales beserta limit hutang, komisi, dan hak akses."
      actions={
        <Button onClick={openAdd}>
          <Plus className="h-4 w-4" /> Tambah Mitra
        </Button>
      }
    >
      <div className="space-y-4">
        {notice ? <BannerNotice type={notice.type} message={notice.message} /> : null}

        <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
          <div className="mb-1 flex items-center gap-1.5 font-bold">
            <Info className="h-4 w-4" /> Aturan Bisnis Mitra
          </div>
          <ul className="list-disc space-y-0.5 pl-5">
            <li>
              Saldo bertanda minus (<strong>-</strong>) menandakan mitra berhutang; mitra tetap bisa bertransaksi pada saldo <strong>0/minus</strong> sampai batas <strong>Limit Hutang</strong>.
            </li>
            <li>
              <strong>Reseller</strong>: mengelola voucher &amp; pelanggan sendiri dan mendapat komisi tiap transaksi.{" "}
              <strong>Biller</strong>: menerima pembayaran tagihan langganan (loket/kolektor) dengan komisi biller.{" "}
              <strong>Sales</strong>: akun penginput calon pelanggan.
            </li>
          </ul>
        </div>

        <Surface className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={String(pageSize)}
              onChange={(e) => setPageSize(Number(e.target.value))}
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="10">Tampil 10</option>
              <option value="30">Tampil 30</option>
              <option value="50">Tampil 50</option>
              <option value="100">Tampil 100</option>
            </select>
          </div>

          <div className="relative min-w-[220px] flex-1 max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari mitra, username, atau HP..."
              className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </Surface>

        <Surface className="overflow-hidden">
          {loading ? (
            <LoadingRows />
          ) : error ? (
            <ErrorState message={error} onRetry={load} />
          ) : filtered.length === 0 ? (
            <EmptyState
              title="Belum Ada Data Mitra"
              description="Daftarkan mitra Reseller, Biller, atau Sales untuk memperluas penjualan voucher & penagihan."
              action={
                <Button onClick={openAdd}>
                  <Plus className="h-4 w-4" /> Tambah Mitra Pertama
                </Button>
              }
            />
          ) : (
            <>
              <SelectionActionBar
                count={selectedIds.length}
                label="mitra dipilih"
                singleName={selectedSingle?.name}
                onClear={() => setSelectedIds([])}
              >
                {selectedSingle ? (
                  <>
                    <Button size="sm" variant="secondary" onClick={() => openEdit(selectedSingle)}>
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </Button>
                    <Button
                      size="sm"
                      variant={selectedSingle.isActive ? "secondary" : "primary"}
                      onClick={() =>
                        void handleBulk(selectedSingle.isActive ? "SET_INACTIVE" : "SET_ACTIVE")
                      }
                    >
                      {selectedSingle.isActive ? (
                        <>
                          <Ban className="h-3.5 w-3.5 text-amber-500" /> Nonaktifkan
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" /> Aktifkan
                        </>
                      )}
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => void handleDelete(selectedSingle)}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Hapus
                    </Button>
                  </>
                ) : (
                  <>
                    <Button size="sm" variant="primary" onClick={() => void handleBulk("SET_ACTIVE")}>
                      <CheckCircle2 className="h-3.5 w-3.5" /> Aktifkan ({selectedIds.length})
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void handleBulk("SET_INACTIVE")}
                    >
                      <Ban className="h-3.5 w-3.5 text-amber-500" /> Nonaktifkan ({selectedIds.length})
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => void handleBulk("DELETE")}>
                      <Trash2 className="h-3.5 w-3.5" /> Hapus ({selectedIds.length})
                    </Button>
                  </>
                )}
              </SelectionActionBar>
              <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-3">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={() =>
                          setSelectedIds(allSelected ? [] : filtered.map((r) => r.id))
                        }
                      />
                    </th>
                    <th className="px-3 py-3 font-semibold">Status</th>
                    <th className="px-3 py-3 font-semibold">OTP</th>
                    <th className="px-3 py-3 font-semibold">Nama</th>
                    <th className="px-3 py-3 font-semibold">Kategori</th>
                    <th className="px-3 py-3 font-semibold">Stok VC</th>
                    <th className="px-3 py-3 font-semibold">Phone / Email</th>
                    <th className="px-3 py-3 font-semibold">Alamat</th>
                    <th className="px-3 py-3 font-semibold">Saldo</th>
                    <th className="px-3 py-3 font-semibold">Limit Hutang</th>
                    <th className="px-3 py-3 font-semibold">Kode Unik</th>
                    <th className="px-3 py-3 font-semibold">Komisi</th>
                    <th className="px-3 py-3 font-semibold">Last Login</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filtered.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-3 py-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(m.id)}
                          onChange={() =>
                            setSelectedIds((prev) =>
                              prev.includes(m.id) ? prev.filter((x) => x !== m.id) : [...prev, m.id]
                            )
                          }
                        />
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge tone={m.isActive ? "emerald" : "rose"}>
                          {m.isActive ? "Aktif" : "Nonaktif"}
                        </StatusBadge>
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge tone={m.otpEnabled ? "sky" : "slate"}>
                          {m.otpEnabled ? "Aktif" : "Belum Aktif"}
                        </StatusBadge>
                      </td>
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => openEdit(m)}
                          className="text-left font-bold text-teal-700 hover:underline dark:text-teal-300"
                          title="Klik untuk edit data mitra"
                        >
                          {m.name}
                        </button>
                        <div className="font-mono text-[11px] text-slate-500">
                          {m.username ? `@${m.username}` : "-"} · Gabung {fmtDate(m.joinedAt)}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge tone={m.category === "BILLER" ? "amber" : m.category === "SALES" ? "sky" : "emerald"}>
                          {m.category}
                        </StatusBadge>
                      </td>
                      <td className="tabular-nums px-3 py-3">
                        <StatusBadge tone="sky">{m.unusedVouchers ?? 0}</StatusBadge>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-mono">{m.phone}</div>
                        <div className="text-[11px] text-slate-500">{m.email || "-"}</div>
                      </td>
                      <td className="max-w-[180px] truncate px-3 py-3 text-slate-500" title={m.address || ""}>
                        {m.address || "-"}
                      </td>
                      <td
                        className={`tabular-nums whitespace-nowrap px-3 py-3 font-mono font-bold ${
                          m.balance < 0 ? "text-rose-600" : "text-emerald-600"
                        }`}
                      >
                        {fmtRp(m.balance)}
                      </td>
                      <td className="tabular-nums whitespace-nowrap px-3 py-3 font-mono">
                        {fmtRp(m.debtLimit)}
                      </td>
                      <td className="px-3 py-3 font-mono">{m.uniqueCode || "0"}</td>
                      <td className="tabular-nums whitespace-nowrap px-3 py-3 font-mono">
                        {m.category === "BILLER"
                          ? fmtRp(m.billerCommission)
                          : `${m.commissionPct || 0}%`}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-[11px] text-slate-500">
                        <div>{m.lastLoginAt ? fmtDateTime(m.lastLoginAt) : "Belum login"}</div>
                        {m.lastLoginIp ? <div className="font-mono">{m.lastLoginIp}</div> : null}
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

      <Modal
        open={open}
        wide
        title={editId ? "Edit Data Mitra" : "Tambah Mitra Baru"}
        onClose={() => setOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Jenis Mitra *"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            >
              <option value="RESELLER">RESELLER (Kelola Voucher &amp; Pelanggan)</option>
              <option value="BILLER">BILLER (Loket Terima Pembayaran)</option>
              <option value="SALES">SALES (Input Calon Pelanggan)</option>
            </Select>
            <Input
              label="Nama Lengkap *"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input
              label="No. Identitas (KTP/SIM)"
              placeholder="No. KTP / SIM"
              value={form.identityNumber}
              onChange={(e) => setForm({ ...form, identityNumber: e.target.value })}
            />
            <Input
              label="No. WhatsApp / Phone *"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              required
            />
            <Input
              label="Email"
              type="email"
              placeholder="nama@gmail.com"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>

          <Input
            label="Alamat Lengkap *"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input
              label="Username Login"
              placeholder="username_mitra"
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
            />
            <Input
              label={editId ? "Password Login (kosong = tetap)" : "Password Login"}
              type="password"
              placeholder="Default / isi password baru"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
            <Input
              label="Tanggal Bergabung"
              type="date"
              value={form.joinedAt}
              onChange={(e) => setForm({ ...form, joinedAt: e.target.value })}
            />
          </div>

          {form.category !== "SALES" ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <CurrencyInput
                label="Limit Hutang"
                value={form.debtLimit}
                onValueChange={(v) => setForm({ ...form, debtLimit: v })}
              />
              <Input
                label="Kode Unik (Untuk TopUp Saldo)"
                type="number"
                min={0}
                value={form.uniqueCode}
                onChange={(e) => setForm({ ...form, uniqueCode: e.target.value })}
              />
              {form.category === "BILLER" ? (
                <CurrencyInput
                  label="Komisi Biller (Per Tagihan)"
                  value={form.billerCommission}
                  onValueChange={(v) => setForm({ ...form, billerCommission: v })}
                />
              ) : (
                <div className="flex items-end pb-2 text-xs text-slate-500">
                  Komisi reseller mengikuti pengaturan di masing-masing Profile Paket/Voucher.
                </div>
              )}
            </div>
          ) : null}

          {form.category === "RESELLER" ? (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-700 dark:text-slate-200">
                <Users className="h-3.5 w-3.5 text-teal-600" /> Hak Akses Reseller
              </div>

              <div className="space-y-2 text-xs">
                <div>
                  <div className="mb-1 font-semibold text-slate-600 dark:text-slate-400">Akses Router NAS:</div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => toggleAcl("allowedRouters", "ALL")}
                      className={`rounded-lg border px-2.5 py-1 font-semibold ${
                        form.allowedRouters.includes("ALL")
                          ? "border-teal-600 bg-teal-600 text-white"
                          : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
                      }`}
                    >
                      SEMUA ROUTER
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleAcl("allowedRouters", "NONE")}
                      className={`rounded-lg border px-2.5 py-1 font-semibold ${
                        form.allowedRouters.includes("NONE")
                          ? "border-rose-600 bg-rose-600 text-white"
                          : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
                      }`}
                    >
                      TIDAK ADA
                    </button>
                    {routers.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => toggleAcl("allowedRouters", r.id)}
                        className={`rounded-lg border px-2.5 py-1 font-medium ${
                          form.allowedRouters.includes(r.id)
                            ? "border-sky-600 bg-sky-600 text-white"
                            : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
                        }`}
                      >
                        {r.name}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1 font-semibold text-slate-600 dark:text-slate-400">Akses Profile Paket &amp; Voucher:</div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => toggleAcl("allowedProfiles", "ALL")}
                      className={`rounded-lg border px-2.5 py-1 font-semibold ${
                        form.allowedProfiles.includes("ALL")
                          ? "border-teal-600 bg-teal-600 text-white"
                          : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
                      }`}
                    >
                      SEMUA PROFILE
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleAcl("allowedProfiles", "NONE")}
                      className={`rounded-lg border px-2.5 py-1 font-semibold ${
                        form.allowedProfiles.includes("NONE")
                          ? "border-rose-600 bg-rose-600 text-white"
                          : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
                      }`}
                    >
                      TIDAK ADA
                    </button>
                    {profiles.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => toggleAcl("allowedProfiles", p.id)}
                        className={`rounded-lg border px-2.5 py-1 font-medium ${
                          form.allowedProfiles.includes(p.id)
                            ? "border-sky-600 bg-sky-600 text-white"
                            : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
                        }`}
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Menyimpan..." : "Simpan Mitra"}
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
