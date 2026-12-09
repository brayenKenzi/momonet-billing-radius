"use client";

import React, { useEffect, useState } from "react";
import { Activity, Code2, Pencil, Plus, Trash2 } from "lucide-react";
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
import { apiFetch } from "@/lib/api";

interface OltRow {
  id: string;
  name: string;
  vendor: string;
  model: string;
  type: string;
  remoteIp: string;
  snmpPort: number;
  communityRead: string;
  communityWrite?: string | null;
}

const emptyOltForm = {
  name: "",
  vendor: "ZTE",
  model: "C320",
  type: "GPON",
  remoteIp: "",
  snmpPort: "161",
  communityRead: "public",
  communityWrite: "private"
};

export default function OltPage() {
  const [rows, setRows] = useState<OltRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [editingOltId, setEditingOltId] = useState<string | null>(null);
  const [scriptText, setScriptText] = useState<string | null>(null);

  const [form, setForm] = useState(emptyOltForm);

  const load = async () => {
    setLoading(true);
    try {
      setRows(await apiFetch<OltRow[]>("/api/olt"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat OLT");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openCreateModal = () => {
    setEditingOltId(null);
    setForm(emptyOltForm);
    setOpen(true);
  };

  const openEditModal = (row: OltRow) => {
    setEditingOltId(row.id);
    setForm({
      name: row.name,
      vendor: row.vendor,
      model: row.model,
      type: row.type,
      remoteIp: row.remoteIp,
      snmpPort: String(row.snmpPort),
      communityRead: row.communityRead,
      communityWrite: row.communityWrite ?? "private"
    });
    setOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    try {
      const payload = { ...form, snmpPort: Number(form.snmpPort) };
      if (editingOltId) {
        await apiFetch(`/api/olt/${editingOltId}`, {
          method: "PUT",
          body: JSON.stringify(payload)
        });
        setNotice({ type: "success", message: "Konfigurasi OLT diperbarui." });
      } else {
        await apiFetch("/api/olt", {
          method: "POST",
          body: JSON.stringify(payload)
        });
        setNotice({ type: "success", message: "OLT ditambahkan." });
      }
      setOpen(false);
      setEditingOltId(null);
      load();
    } catch (err) {
      setNotice({
        type: "error",
        message: err instanceof Error ? err.message : "Gagal menyimpan OLT"
      });
    }
  };

  const handleTestSnmp = async (row: OltRow) => {
    setNotice(null);
    const res = await apiFetch<{ ok: boolean; sysDescr?: string; error?: string }>(
      `/api/olt/${row.id}/test-snmp`,
      { method: "POST" }
    );
    setNotice({
      type: res.ok ? "success" : "error",
      message: res.ok ? `SNMP OK: ${res.sysDescr}` : `SNMP Gagal: ${res.error}`
    });
  };

  const handleShowScript = async (row: OltRow) => {
    const res = await apiFetch<{ script: string }>(`/api/olt/${row.id}/script`);
    setScriptText(res.script);
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/olt/${id}`, { method: "DELETE" });
    load();
  };

  return (
    <AppShell
      title="Monitoring OLT (SNMP)"
      subtitle="Kelola perangkat OLT ZTE/Huawei/FiberHome/EPON melalui jalur manajemen privat dan uji koneksi SNMP."
      actions={
        <Button onClick={openCreateModal}>
          <Plus className="h-4 w-4" /> Tambah OLT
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
            <EmptyState title="Belum Ada OLT Terdaftar" description="Tambahkan OLT Anda untuk pengujian SNMP & script konfigurasi." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Nama OLT</th>
                    <th className="px-5 py-3 font-semibold">Vendor / Model</th>
                    <th className="px-5 py-3 font-semibold">Jenis</th>
                    <th className="px-5 py-3 font-semibold">IP Remote : Port</th>
                    <th className="px-5 py-3 font-semibold">Community</th>
                    <th className="px-5 py-3 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {rows.map((o) => (
                    <tr key={o.id}>
                      <td className="px-5 py-3 font-semibold">{o.name}</td>
                      <td className="px-5 py-3 text-xs">{o.vendor} {o.model}</td>
                      <td className="px-5 py-3"><StatusBadge tone="sky">{o.type}</StatusBadge></td>
                      <td className="tabular-nums px-5 py-3 font-mono text-xs">{o.remoteIp}:{o.snmpPort}</td>
                      <td className="px-5 py-3 font-mono text-xs">{o.communityRead}</td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex gap-1.5">
                          <Button size="sm" variant="secondary" onClick={() => handleTestSnmp(o)}>
                            <Activity className="h-3.5 w-3.5" /> Test SNMP
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => handleShowScript(o)}>
                            <Code2 className="h-3.5 w-3.5" /> Script
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => openEditModal(o)} title="Edit OLT">
                            <Pencil className="h-4 w-4 text-sky-600" />
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => handleDelete(o.id)} title="Hapus OLT">
                            <Trash2 className="h-4 w-4 text-rose-500" />
                          </Button>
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

      <Modal open={open} title={editingOltId ? "Edit OLT" : "Tambah OLT"} onClose={() => { setOpen(false); setEditingOltId(null); }}>
        <form onSubmit={handleSave} className="space-y-4">
          <Input label="Nama OLT" placeholder="OLT-PUSAT-ZTE" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <div className="grid grid-cols-3 gap-3">
            <Input label="Vendor" value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} required />
            <Input label="Model" value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} required />
            <Select label="Jenis" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              <option value="GPON">GPON</option>
              <option value="EPON">EPON</option>
              <option value="XGPON">XGPON</option>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="IP Manajemen OLT" value={form.remoteIp} onChange={(e) => setForm({ ...form, remoteIp: e.target.value })} required />
            <Input label="Port SNMP" type="number" value={form.snmpPort} onChange={(e) => setForm({ ...form, snmpPort: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Community Read" value={form.communityRead} onChange={(e) => setForm({ ...form, communityRead: e.target.value })} />
            <Input label="Community Write" value={form.communityWrite} onChange={(e) => setForm({ ...form, communityWrite: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => { setOpen(false); setEditingOltId(null); }}>Batal</Button>
            <Button type="submit">{editingOltId ? "Perbarui OLT" : "Simpan OLT"}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!scriptText} title="Panduan Script SNMP OLT" onClose={() => setScriptText(null)}>
        <pre className="overflow-x-auto rounded-xl bg-slate-950 p-4 font-mono text-xs text-emerald-300">
          {scriptText}
        </pre>
      </Modal>
    </AppShell>
  );
}
