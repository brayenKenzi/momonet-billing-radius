"use client";

import React, { useEffect, useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import {
  BannerNotice,
  Button,
  ErrorState,
  Input,
  LoadingRows,
  Modal,
  Select,
  Surface
} from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface TemplateRow {
  id: string;
  name: string;
  headerHtml: string;
  rowHtml: string;
  footerHtml: string;
  isDefault: boolean;
}

export default function VoucherTemplatePage() {
  const [rows, setRows] = useState<TemplateRow[]>([]);
  const [activeId, setActiveId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<TemplateRow[]>("/api/voucher-templates");
      setRows(data);
      if (data[0] && (!activeId || !data.some((d) => d.id === activeId))) setActiveId(data[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat template");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const current = rows.find((r) => r.id === activeId) || rows[0];

  const updateField = (field: "headerHtml" | "rowHtml" | "footerHtml", value: string) => {
    if (!current) return;
    setRows((prev) => prev.map((r) => (r.id === current.id ? { ...r, [field]: value } : r)));
  };

  const handleSave = async () => {
    if (!current) return;
    await apiFetch(`/api/voucher-templates/${current.id}`, {
      method: "PUT",
      body: JSON.stringify({ headerHtml: current.headerHtml, rowHtml: current.rowHtml, footerHtml: current.footerHtml })
    });
    setNotice(`Template "${current.name}" berhasil disimpan.`);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const created = await apiFetch<TemplateRow>("/api/voucher-templates", {
      method: "POST",
      body: JSON.stringify({
        name: newName,
        headerHtml: "<div style='display:grid;grid-template-columns:repeat(3,1fr);gap:8px;'>",
        rowHtml: "<div style='border:1px solid #0d9488;padding:8px;border-radius:8px;'><b>#hsname#</b><br/>#profile# - #harga#<br/><code>#username#</code></div>",
        footerHtml: "</div>"
      })
    });
    setNewOpen(false);
    setNewName("");
    setActiveId(created.id);
    setNotice(`Template "${created.name}" dibuat.`);
    load();
  };

  const handleDelete = async () => {
    if (!current || rows.length <= 1) return;
    if (!confirm(`Hapus template "${current.name}"?`)) return;
    await apiFetch(`/api/voucher-templates/${current.id}`, { method: "DELETE" });
    setNotice("Template dihapus.");
    load();
  };

  const sanitizePreview = (html: string) =>
    html
      .replace(/<(script|iframe|object|embed|svg)[\s\S]*?<\/\1>/gi, "")
      .replace(/<(script|iframe|object|embed|svg)[^>]*>/gi, "")
      .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
      .replace(/(javascript:|vbscript:|data:text\/html)/gi, "");

  const previewSample = current
    ? sanitizePreview(
        `<!doctype html><html><body style="margin:0;padding:12px;font-family:sans-serif;background:#f8fafc;color:#0f172a;">${current.headerHtml}${current.rowHtml
          .split("#hsname#").join("WIFI HOTSPOT")
          .split("#harga#").join("Rp 5.000")
          .split("#profile#").join("Voucher 12 Jam")
          .split("#durasi#").join("12 Jam")
          .split("#username#").join("VC94K2")
          .split("#password#").join("VC94K2")
          .split("#kode#").join("VC94K2")
          .split("#mitra#").join("Agen Pusat")
          .split("#outlet#").join("Konter A")
          .split("#printdate#").join("09/12/2026")
          .split("#dns#").join("hotspot.isp.local")}${current.footerHtml}</body></html>`
      )
    : "";

  return (
    <AppShell
      title="Template Cetak Voucher"
      subtitle="Editor HTML/CSS berbasis HEADER, ROW, dan FOOTER dengan placeholder dinamis."
      actions={
        <>
          <Button variant="secondary" onClick={() => setNewOpen(true)}><Plus className="h-4 w-4" /> Tambah</Button>
          {current && rows.length > 1 ? (
            <Button variant="danger" onClick={handleDelete}><Trash2 className="h-4 w-4" /> Hapus</Button>
          ) : null}
          {current ? <Button onClick={handleSave}><Save className="h-4 w-4" /> Update</Button> : null}
        </>
      }
    >
      <div className="space-y-4">
        {notice ? <BannerNotice type="success" message={notice} /> : null}
        {loading ? (
          <Surface><LoadingRows /></Surface>
        ) : error ? (
          <Surface><ErrorState message={error} onRetry={load} /></Surface>
        ) : current ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Surface className="space-y-4 p-5">
              <Select label="Pilih Template" value={current.id} onChange={(e) => setActiveId(e.target.value)}>
                {rows.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </Select>
              <label className="block space-y-1">
                <span className="text-xs font-semibold uppercase text-slate-500">HEADER HTML</span>
                <textarea rows={2} value={current.headerHtml} onChange={(e) => updateField("headerHtml", e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white p-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold uppercase text-slate-500">ROW HTML (Per Voucher)</span>
                <textarea rows={8} value={current.rowHtml} onChange={(e) => updateField("rowHtml", e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white p-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold uppercase text-slate-500">FOOTER HTML</span>
                <textarea rows={2} value={current.footerHtml} onChange={(e) => updateField("footerHtml", e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white p-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
              </label>
            </Surface>

            <Surface className="space-y-3 p-5">
              <h2 className="text-sm font-semibold">Live Preview</h2>
              <iframe
                sandbox=""
                title="Pratinjau Template Voucher"
                srcDoc={previewSample}
                className="min-h-[240px] w-full rounded-xl border border-slate-200 bg-slate-50"
              />
              <div className="rounded-xl bg-slate-50 p-3 font-mono text-[11px] text-slate-600 dark:bg-slate-950 dark:text-slate-400">
                Placeholder: #username#, #password#, #kode#, #profile#, #harga#, #aktif#, #durasi#, #kuota#, #dns#, #hsname#, #mitra#, #outlet#, #printdate#, #csphone#
              </div>
            </Surface>
          </div>
        ) : null}
      </div>

      <Modal open={newOpen} title="Tambah Template Voucher Baru" onClose={() => setNewOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <Input label="Nama Template" placeholder="Thermal 80mm" value={newName} onChange={(e) => setNewName(e.target.value)} required />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setNewOpen(false)}>Batal</Button>
            <Button type="submit">Buat Template</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
