"use client";

import React, { useEffect, useState } from "react";
import { Code2, Copy, HelpCircle, Pencil, Plus, Router as RouterIcon, Trash2 } from "lucide-react";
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

interface NasRow {
  id: string;
  name: string;
  connectionType: string;
  ipAddress: string;
  coaPort: number;
  routerOsVersion: string;
  snmpCommunity: string | null;
  isActive: boolean;
  description: string | null;
}

export default function RoutersPage() {
  const [rows, setRows] = useState<NasRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [scriptOpen, setScriptOpen] = useState(false);
  const [tipsOpen, setTipsOpen] = useState(false);
  const [scriptText, setScriptText] = useState("");
  const [scriptTitle, setScriptTitle] = useState("");

  const [form, setForm] = useState({
    name: "",
    connectionType: "LAN_MGMT",
    ipAddress: "",
    secret: "",
    coaPort: "3799",
    routerOsVersion: "v7",
    snmpCommunity: "public",
    isActive: true,
    description: ""
  });

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await apiFetch<NasRow[]>("/api/routers"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat router");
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
      connectionType: "LAN_MGMT",
      ipAddress: "",
      secret: "",
      coaPort: "3799",
      routerOsVersion: "v7",
      snmpCommunity: "public",
      isActive: true,
      description: ""
    });
    setModalOpen(true);
  };

  const openEdit = (r: NasRow) => {
    setEditId(r.id);
    setForm({
      name: r.name,
      connectionType: r.connectionType,
      ipAddress: r.ipAddress,
      secret: "",
      coaPort: String(r.coaPort),
      routerOsVersion: r.routerOsVersion,
      snmpCommunity: r.snmpCommunity || "public",
      isActive: r.isActive,
      description: r.description || ""
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    try {
      const payload = {
        ...form,
        coaPort: Number(form.coaPort),
        secret: form.secret.trim() ? form.secret : undefined
      };
      if (editId) {
        await apiFetch(`/api/routers/${editId}`, { method: "PUT", body: JSON.stringify(payload) });
        setNotice({ type: "success", message: "Router MikroTik diperbarui & disinkronkan ke FreeRADIUS." });
      } else {
        await apiFetch("/api/routers", { method: "POST", body: JSON.stringify(payload) });
        setNotice({ type: "success", message: "Router MikroTik ditambahkan & disinkronkan ke FreeRADIUS." });
      }
      setModalOpen(false);
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menyimpan router" });
    }
  };

  const toggleActive = async (row: NasRow) => {
    await apiFetch(`/api/routers/${row.id}`, {
      method: "PUT",
      body: JSON.stringify({ isActive: !row.isActive })
    });
    load();
  };

  const handleShowScript = async (row: NasRow) => {
    try {
      const res = await apiFetch<{ router: string; script: string }>(`/api/routers/${row.id}/script`);
      setScriptTitle(`Script RouterOS — ${res.router}`);
      setScriptText(res.script);
      setScriptOpen(true);
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal memuat script" });
    }
  };

  const handleDelete = async (row: NasRow) => {
    if (!confirm(`Hapus router ${row.name} (${row.ipAddress})?`)) return;
    try {
      await apiFetch(`/api/routers/${row.id}`, { method: "DELETE" });
      setNotice({ type: "success", message: `Router ${row.name} dihapus.` });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menghapus router" });
    }
  };

  return (
    <AppShell
      title="Router & Server NAS"
      subtitle="Kelola perangkat NAS MikroTik RouterOS v6/v7 beserta secret RADIUS, CoA/PoD (UDP 3799), & SNMP."
      actions={
        <>
          <Button variant="secondary" onClick={() => setTipsOpen(true)}>
            <HelpCircle className="h-4 w-4" /> Tips VPN
          </Button>
          <Button onClick={openAdd}>
            <Plus className="h-4 w-4" /> Tambah Router
          </Button>
        </>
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
              title="Belum Ada Router MikroTik"
              description="Tambahkan NAS MikroTik pertama Anda agar FreeRADIUS dapat mengautentikasi PPPoE/Hotspot dan mengirim CoA isolir."
              action={<Button onClick={openAdd}><Plus className="h-4 w-4" /> Tambah Router</Button>}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Nama Router</th>
                    <th className="px-5 py-3 font-semibold">Tipe Koneksi</th>
                    <th className="px-5 py-3 font-semibold">IP Address NAS</th>
                    <th className="px-5 py-3 font-semibold">CoA / SNMP</th>
                    <th className="px-5 py-3 font-semibold">RouterOS</th>
                    <th className="px-5 py-3 font-semibold">Status</th>
                    <th className="px-5 py-3 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {rows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-5 py-3.5 font-semibold">
                        <div className="flex items-center gap-2">
                          <RouterIcon className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                          <span>{r.name}</span>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-xs">{r.connectionType}</td>
                      <td className="tabular-nums px-5 py-3.5 font-mono text-xs">{r.ipAddress}</td>
                      <td className="tabular-nums px-5 py-3.5 font-mono text-xs">
                        {r.coaPort} / {r.snmpCommunity || "-"}
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusBadge tone="sky">{r.routerOsVersion.toUpperCase()}</StatusBadge>
                      </td>
                      <td className="px-5 py-3.5">
                        <button type="button" onClick={() => toggleActive(r)} className="cursor-pointer">
                          <StatusBadge tone={r.isActive ? "emerald" : "slate"}>
                            {r.isActive ? "Aktif" : "Nonaktif"}
                          </StatusBadge>
                        </button>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button variant="secondary" size="sm" onClick={() => handleShowScript(r)}>
                            <Code2 className="h-3.5 w-3.5" /> Script
                          </Button>
                          <Button variant="secondary" size="sm" onClick={() => openEdit(r)} title="Edit">
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => handleDelete(r)} title="Hapus">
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

      <Modal open={modalOpen} title={editId ? "Edit NAS MikroTik" : "Tambah NAS MikroTik"} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label="Nama Router" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            <Select label="Tipe Koneksi" value={form.connectionType} onChange={(e) => setForm({ ...form, connectionType: e.target.value })}>
              <option value="LAN_MGMT">LAN / MGMT VLAN</option>
              <option value="VPN_WIREGUARD">VPN WireGuard</option>
              <option value="L2TP">L2TP Tunnel</option>
              <option value="IP_PUBLIC">IP Public (Whitelisted)</option>
            </Select>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label="IP Address NAS" value={form.ipAddress} onChange={(e) => setForm({ ...form, ipAddress: e.target.value })} required />
            <Input label={editId ? "RADIUS Secret (kosong = tetap)" : "RADIUS Secret"} value={form.secret} onChange={(e) => setForm({ ...form, secret: e.target.value })} required={!editId} />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input label="CoA Port" type="number" value={form.coaPort} onChange={(e) => setForm({ ...form, coaPort: e.target.value })} />
            <Select label="Versi RouterOS" value={form.routerOsVersion} onChange={(e) => setForm({ ...form, routerOsVersion: e.target.value })}>
              <option value="v7">RouterOS v7</option>
              <option value="v6">RouterOS v6</option>
            </Select>
            <Input label="SNMP Community" value={form.snmpCommunity} onChange={(e) => setForm({ ...form, snmpCommunity: e.target.value })} />
          </div>
          <Input label="Catatan" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Batal</Button>
            <Button type="submit">Simpan & Sync RADIUS</Button>
          </div>
        </form>
      </Modal>

      <Modal open={scriptOpen} title={scriptTitle} onClose={() => setScriptOpen(false)} wide>
        <div className="space-y-4">
          <pre className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-emerald-300 dark:border-slate-800">
            {scriptText}
          </pre>
          <div className="flex justify-end">
            <Button
              variant="secondary"
              onClick={() => {
                navigator.clipboard.writeText(scriptText);
                setNotice({ type: "success", message: "Script disalin ke clipboard." });
              }}
            >
              <Copy className="h-4 w-4" /> Salin Script
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={tipsOpen} title="Tips VPN & Konektivitas MikroTik ↔ RADIUS" onClose={() => setTipsOpen(false)}>
        <ul className="list-disc space-y-2 pl-5 text-sm text-slate-600 dark:text-slate-300">
          <li>Jika MikroTik berada di lokasi terpisah/remote, hubungkan melalui <strong>WireGuard / L2TP / VLAN Manajemen</strong> ke server <code>10.10.10.7</code> agar trafik RADIUS (UDP 1812/1813) dan CoA (UDP 3799) tidak melewati internet publik tanpa enkripsi.</li>
          <li>Pastikan IP yang didaftarkan pada kolom <strong>IP Address NAS</strong> sama persis dengan <code>src-address</code> paket RADIUS yang keluar dari MikroTik (atau IP tunnel WireGuard/L2TP).</li>
          <li>Aktifkan <code>/radius incoming set accept=yes port=3799</code> di MikroTik dan izinkan UDP 3799 dari IP server Billing pada firewall input MikroTik.</li>
        </ul>
      </Modal>
    </AppShell>
  );
}
