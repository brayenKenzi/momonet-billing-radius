"use client";

import React, { useEffect, useState } from "react";
import { Lock, Plus, Printer, Router, Search, Settings2, Trash2, Unlock } from "lucide-react";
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
  profile: { name: string; price: number };
  nas: { name: string } | null;
  mitra: { name: string } | null;
}

export default function VoucherStokPage() {
  const [rows, setRows] = useState<VoucherRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [profiles, setProfiles] = useState<Array<{ id: string; name: string; price: number }>>([]);
  const [mitras, setMitras] = useState<Array<{ id: string; name: string; balance: number }>>([]);
  const [routers, setRouters] = useState<Array<{ id: string; name: string }>>([]);
  const [templates, setTemplates] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const [search, setSearch] = useState("");
  const [genOpen, setGenOpen] = useState(false);
  const [hsOpen, setHsOpen] = useState(false);
  const [routerSwapOpen, setRouterSwapOpen] = useState(false);
  const [swapRouterId, setSwapRouterId] = useState("");
  const [templateId, setTemplateId] = useState("");

  const [hsCfg, setHsCfg] = useState({ hotspotName: "MOMO HOTSPOT", hotspotDnsName: "hotspot.momonet.id", csWhatsapp: "" });

  const [genForm, setGenForm] = useState({
    profileId: "",
    mitraId: "",
    nasId: "",
    outletName: "",
    quantity: "10",
    prefix: "MN",
    codeLength: "6",
    authMode: "KODE_SAMA",
    deductMitraBalance: false
  });

  const load = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ status: "UNUSED", search });
      const [vs, profs, mts, rts, tpls, sys] = await Promise.all([
        apiFetch<VoucherRow[]>(`/api/vouchers?${qs.toString()}`),
        apiFetch<Array<{ id: string; name: string; price: number }>>("/api/voucher-profiles"),
        apiFetch<Array<{ id: string; name: string; balance: number }>>("/api/mitra"),
        apiFetch<Array<{ id: string; name: string }>>("/api/routers"),
        apiFetch<Array<{ id: string; name: string }>>("/api/voucher-templates"),
        apiFetch<{ hotspotName: string; hotspotDnsName: string; csWhatsapp: string }>("/api/settings").catch(() => null)
      ]);
      setRows(vs);
      setProfiles(profs);
      setMitras(mts);
      setRouters(rts);
      setTemplates(tpls);
      if (sys) setHsCfg({ hotspotName: sys.hotspotName, hotspotDnsName: sys.hotspotDnsName, csWhatsapp: sys.csWhatsapp });
      if (!genForm.profileId && profs[0]) setGenForm((f) => ({ ...f, profileId: profs[0].id }));
      if (!templateId && tpls[0]) setTemplateId(tpls[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat stok voucher");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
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
      setNotice({ type: "success", message: `Berhasil generate ${res.count} voucher (${res.batch.batchCode}) & sync FreeRADIUS.` });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Generate gagal" });
    }
  };

  const handleSaveHotspotCfg = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch("/api/settings", { method: "PUT", body: JSON.stringify(hsCfg) });
    setHsOpen(false);
    setNotice({ type: "success", message: "Pengaturan Hotspot disimpan." });
  };

  const handleSwapRouter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0) return;
    await apiFetch("/api/vouchers/change-router", {
      method: "POST",
      body: JSON.stringify({ voucherIds: selectedIds, nasId: swapRouterId || null })
    });
    setRouterSwapOpen(false);
    setNotice({ type: "success", message: `${selectedIds.length} voucher dipindahkan routernya.` });
    load();
  };

  const handlePrint = async () => {
    const ids = selectedIds.length > 0 ? selectedIds : rows.slice(0, 40).map((r) => r.id);
    if (ids.length === 0) return;
    const res = await apiFetch<{ html: string }>("/api/vouchers/render-print", {
      method: "POST",
      body: JSON.stringify({ voucherIds: ids, templateId: templateId || undefined })
    });
    const w = window.open("", "_blank", "width=900,height=700");
    if (w) {
      w.document.write(`<html><head><title>Cetak Voucher</title></head><body>${res.html}<script>window.print();</script></body></html>`);
      w.document.close();
    }
  };

  const handleToggleLock = async (row: VoucherRow) => {
    await apiFetch(`/api/vouchers/${row.id}/lock-mac`, {
      method: "POST",
      body: JSON.stringify({ lock: !row.macLocked })
    });
    load();
  };

  const handleDelete = async (row: VoucherRow) => {
    await apiFetch(`/api/vouchers/${row.id}`, { method: "DELETE" });
    load();
  };

  return (
    <AppShell
      title="Stok Voucher Hotspot"
      subtitle="Generate batch voucher otomatis ke FreeRADIUS, kelola setting Hotspot, ganti router, dan cetak."
      actions={
        <>
          <Select value={templateId} onChange={(e) => setTemplateId(e.target.value)} className="w-44">
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
          <Button variant="secondary" onClick={() => setHsOpen(true)}><Settings2 className="h-4 w-4" /> Setting</Button>
          {selectedIds.length > 0 ? (
            <Button variant="secondary" onClick={() => setRouterSwapOpen(true)}><Router className="h-4 w-4" /> Ganti Router</Button>
          ) : null}
          <Button variant="secondary" onClick={handlePrint}><Printer className="h-4 w-4" /> Print ({selectedIds.length || Math.min(rows.length, 40)})</Button>
          <Button onClick={() => setGenOpen(true)}><Plus className="h-4 w-4" /> Buat VC</Button>
        </>
      }
    >
      <div className="space-y-4">
        {notice ? <BannerNotice type={notice.type} message={notice.message} /> : null}
        <Surface className="p-4">
          <div className="flex gap-3">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.key === "Enter" && load()} placeholder="Cari kode voucher atau nama outlet..." className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
            </div>
            <Button variant="secondary" onClick={load}>Cari</Button>
          </div>
        </Surface>
        <Surface className="overflow-hidden">
          {loading ? (
            <LoadingRows />
          ) : error ? (
            <ErrorState message={error} onRetry={load} />
          ) : rows.length === 0 ? (
            <EmptyState title="Stok Voucher Kosong" description="Klik Buat VC untuk generate batch voucher baru." action={<Button onClick={() => setGenOpen(true)}><Plus className="h-4 w-4" /> Buat VC</Button>} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3"><input type="checkbox" checked={selectedIds.length === rows.length && rows.length > 0} onChange={(e) => setSelectedIds(e.target.checked ? rows.map((r) => r.id) : [])} /></th>
                    <th className="px-4 py-3 font-semibold">Kode / Username</th>
                    <th className="px-4 py-3 font-semibold">Password</th>
                    <th className="px-4 py-3 font-semibold">Profile</th>
                    <th className="px-4 py-3 font-semibold">Mitra / Outlet</th>
                    <th className="px-4 py-3 font-semibold">Router</th>
                    <th className="px-4 py-3 font-semibold">Tgl Buat</th>
                    <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {rows.map((v) => (
                    <tr key={v.id}>
                      <td className="px-4 py-3"><input type="checkbox" checked={selectedIds.includes(v.id)} onChange={(e) => setSelectedIds((prev) => e.target.checked ? [...prev, v.id] : prev.filter((x) => x !== v.id))} /></td>
                      <td className="px-4 py-3 font-mono text-xs font-bold text-teal-700 dark:text-teal-300">{v.username}</td>
                      <td className="px-4 py-3 font-mono text-xs">{v.password}</td>
                      <td className="px-4 py-3 text-xs">{v.profile.name} ({fmtRp(v.profile.price)})</td>
                      <td className="px-4 py-3 text-xs">{v.mitra?.name || "Pusat"} {v.outletName ? `· ${v.outletName}` : ""}</td>
                      <td className="px-4 py-3 text-xs">{v.nas?.name || "Semua NAS"}</td>
                      <td className="tabular-nums px-4 py-3 text-xs text-slate-500">{fmtDateTime(v.createdAt)}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-1">
                          <Button size="sm" variant="secondary" onClick={() => handleToggleLock(v)}>{v.macLocked ? <Lock className="h-3.5 w-3.5 text-amber-500" /> : <Unlock className="h-3.5 w-3.5" />}</Button>
                          <Button size="sm" variant="ghost" onClick={() => handleDelete(v)}><Trash2 className="h-4 w-4 text-rose-500" /></Button>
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

      <Modal open={genOpen} title="Generate Batch Voucher Hotspot" onClose={() => setGenOpen(false)} wide>
        <form onSubmit={handleGenerate} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select label="Profile Voucher" value={genForm.profileId} onChange={(e) => setGenForm({ ...genForm, profileId: e.target.value })} required>
              {profiles.map((p) => <option key={p.id} value={p.id}>{p.name} ({fmtRp(p.price)})</option>)}
            </Select>
            <Input label="Jumlah Voucher (1–500)" type="number" min={1} max={500} value={genForm.quantity} onChange={(e) => setGenForm({ ...genForm, quantity: e.target.value })} required />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input label="Prefix Kode" value={genForm.prefix} onChange={(e) => setGenForm({ ...genForm, prefix: e.target.value })} />
            <Input label="Panjang Kode" type="number" min={4} max={16} value={genForm.codeLength} onChange={(e) => setGenForm({ ...genForm, codeLength: e.target.value })} />
            <Select label="Mode Login" value={genForm.authMode} onChange={(e) => setGenForm({ ...genForm, authMode: e.target.value })}>
              <option value="KODE_SAMA">Username = Password</option>
              <option value="USER_PASS">Username & Password Terpisah</option>
            </Select>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Select label="Mitra (Opsional)" value={genForm.mitraId} onChange={(e) => setGenForm({ ...genForm, mitraId: e.target.value })}>
              <option value="">-- Stok Pusat --</option>
              {mitras.map((m) => <option key={m.id} value={m.id}>{m.name} ({fmtRp(m.balance)})</option>)}
            </Select>
            <Select label="Router NAS" value={genForm.nasId} onChange={(e) => setGenForm({ ...genForm, nasId: e.target.value })}>
              <option value="">-- Semua Router --</option>
              {routers.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
            <Input label="Nama Outlet" value={genForm.outletName} onChange={(e) => setGenForm({ ...genForm, outletName: e.target.value })} />
          </div>
          {genForm.mitraId ? (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={genForm.deductMitraBalance} onChange={(e) => setGenForm({ ...genForm, deductMitraBalance: e.target.checked })} />
              Potong saldo deposit / limit hutang Mitra otomatis
            </label>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setGenOpen(false)}>Batal</Button>
            <Button type="submit">Generate & Sync FreeRADIUS</Button>
          </div>
        </form>
      </Modal>

      <Modal open={hsOpen} title="Setting Hotspot (Template Cetak)" onClose={() => setHsOpen(false)}>
        <form onSubmit={handleSaveHotspotCfg} className="space-y-4">
          <Input label="Nama Hotspot" value={hsCfg.hotspotName} onChange={(e) => setHsCfg({ ...hsCfg, hotspotName: e.target.value })} required />
          <Input label="DNS Name Hotspot MikroTik" value={hsCfg.hotspotDnsName} onChange={(e) => setHsCfg({ ...hsCfg, hotspotDnsName: e.target.value })} required />
          <Input label="Nomor CS Hotspot" value={hsCfg.csWhatsapp} onChange={(e) => setHsCfg({ ...hsCfg, csWhatsapp: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setHsOpen(false)}>Batal</Button>
            <Button type="submit">Simpan Setting</Button>
          </div>
        </form>
      </Modal>

      <Modal open={routerSwapOpen} title={`Ganti Router (${selectedIds.length} Voucher)`} onClose={() => setRouterSwapOpen(false)}>
        <form onSubmit={handleSwapRouter} className="space-y-4">
          <Select label="Router NAS Tujuan" value={swapRouterId} onChange={(e) => setSwapRouterId(e.target.value)}>
            <option value="">-- Semua Router --</option>
            {routers.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </Select>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRouterSwapOpen(false)}>Batal</Button>
            <Button type="submit">Pindahkan Router</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
