"use client";

import React, { useEffect, useState } from "react";
import { Megaphone, RotateCcw, Send, Settings2, Trash2 } from "lucide-react";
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
import { apiFetch, fmtDateTime } from "@/lib/api";

interface WaLogRow {
  id: string;
  gateway: string;
  phone: string;
  message: string;
  status: string;
  errorMsg: string | null;
  createdAt: string;
}

interface WaTemplateRow {
  id: string;
  triggerType: string;
  title: string;
  body: string;
  isActive: boolean;
}

export default function WhatsappPage() {
  const [logs, setLogs] = useState<WaLogRow[]>([]);
  const [templates, setTemplates] = useState<WaTemplateRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const [tab, setTab] = useState<"logs" | "templates">("logs");
  const [cfgOpen, setCfgOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [blastOpen, setBlastOpen] = useState(false);
  const [token, setToken] = useState("");
  const [delaySeconds, setDelaySeconds] = useState("3");

  const [sendPhone, setSendPhone] = useState("");
  const [sendMessage, setSendMessage] = useState("");
  const [blastTarget, setBlastTarget] = useState<"ALL_ACTIVE" | "UNPAID">("UNPAID");
  const [blastMessage, setBlastMessage] = useState("Halo {nama}, mohon selesaikan tagihan layanan {id_pelanggan} Anda. Terima kasih.");

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [l, t] = await Promise.all([
        apiFetch<WaLogRow[]>("/api/whatsapp/logs"),
        apiFetch<WaTemplateRow[]>("/api/whatsapp/templates")
      ]);
      setLogs(l);
      setTemplates(t);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat WhatsApp");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/whatsapp/config", {
        method: "PUT",
        body: JSON.stringify({ fonnteToken: token, delaySeconds: Number(delaySeconds) })
      });
      setCfgOpen(false);
      setNotice({ type: "success", message: "Konfigurasi Fonnte berhasil disimpan." });
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal simpan" });
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ deduplicated?: boolean }>("/api/whatsapp/send", {
        method: "POST",
        body: JSON.stringify({ phone: sendPhone, message: sendMessage })
      });
      setSendOpen(false);
      setSendPhone("");
      setSendMessage("");
      setNotice({
        type: "success",
        message: res.deduplicated
          ? "Pesan identik baru saja dikirim dalam 60 detik terakhir (diblokir agar tidak kirim ganda)."
          : "Pesan WhatsApp dimasukkan ke antrean tunggal Fonnte."
      });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal kirim" });
    }
  };

  const handleBlast = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch<{ queued: number }>("/api/whatsapp/blast", {
      method: "POST",
      body: JSON.stringify({ target: blastTarget, message: blastMessage })
    });
    setBlastOpen(false);
    setNotice({ type: "success", message: `Blast WA dijadwalkan untuk ${res.queued} nomor dengan jeda bertahap.` });
    load();
  };

  const handleTemplateSave = async (tpl: WaTemplateRow, resetDefault = false) => {
    await apiFetch(`/api/whatsapp/templates/${tpl.id}`, {
      method: "PUT",
      body: JSON.stringify({ body: tpl.body, resetDefault })
    });
    setNotice({ type: "success", message: `Template ${tpl.triggerType} diperbarui.` });
    load();
  };

  const handleRetry = async (id: string) => {
    try {
      await apiFetch(`/api/whatsapp/logs/${id}/retry`, { method: "POST" });
      setNotice({ type: "success", message: "Pesan dijadwalkan ulang." });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal retry" });
    }
  };

  const handleClearLogs = async () => {
    if (!confirm("Kosongkan seluruh riwayat log WhatsApp?")) return;
    await apiFetch("/api/whatsapp/logs", { method: "DELETE" });
    setNotice({ type: "success", message: "Log WhatsApp dikosongkan." });
    load();
  };

  return (
    <AppShell
      title="WhatsApp Gateway (Fonnte)"
      subtitle="Antrean pesan tunggal anti-duplikasi & anti-ban, blast terjadwal, dan 8 template event."
      actions={
        <>
          <Button variant="secondary" onClick={() => setCfgOpen(true)}><Settings2 className="h-4 w-4" /> Set Perangkat</Button>
          <Button variant="secondary" onClick={() => setBlastOpen(true)}><Megaphone className="h-4 w-4" /> Blast</Button>
          <Button onClick={() => setSendOpen(true)}><Send className="h-4 w-4" /> Pesan Baru</Button>
        </>
      }
    >
      <div className="space-y-4">
        {notice ? <BannerNotice type={notice.type} message={notice.message} /> : null}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-2">
            <Button variant={tab === "logs" ? "primary" : "secondary"} onClick={() => setTab("logs")}>Log Pengiriman ({logs.length})</Button>
            <Button variant={tab === "templates" ? "primary" : "secondary"} onClick={() => setTab("templates")}>8 Template Event</Button>
          </div>
          {tab === "logs" && logs.length > 0 ? (
            <Button size="sm" variant="danger" onClick={handleClearLogs}><Trash2 className="h-3.5 w-3.5" /> Kosongkan Log</Button>
          ) : null}
        </div>

        {loading ? (
          <Surface><LoadingRows /></Surface>
        ) : error ? (
          <Surface><ErrorState message={error} onRetry={load} /></Surface>
        ) : tab === "logs" ? (
          <Surface className="overflow-hidden">
            {logs.length === 0 ? (
              <EmptyState title="Belum Ada Log WhatsApp" description="Kirim pesan uji atau terbitkan invoice untuk melihat riwayat antrean Fonnte." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Nomor WA</th>
                      <th className="px-5 py-3 font-semibold">Pesan</th>
                      <th className="px-5 py-3 font-semibold">Waktu</th>
                      <th className="px-5 py-3 font-semibold">Status</th>
                      <th className="px-5 py-3 text-right font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {logs.map((l) => (
                      <tr key={l.id}>
                        <td className="tabular-nums px-5 py-3.5 font-mono text-xs">{l.phone}</td>
                        <td className="max-w-md px-5 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                          <div className="line-clamp-2">{l.message}</div>
                          {l.errorMsg ? <div className="mt-1 text-[11px] text-rose-500">{l.errorMsg}</div> : null}
                        </td>
                        <td className="tabular-nums px-5 py-3.5 text-xs">{fmtDateTime(l.createdAt)}</td>
                        <td className="px-5 py-3.5">
                          <StatusBadge tone={l.status === "SENT" ? "emerald" : l.status === "FAILED" ? "rose" : "amber"}>
                            {l.status}
                          </StatusBadge>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex gap-1">
                            {l.status === "FAILED" ? (
                              <Button size="sm" variant="secondary" onClick={() => handleRetry(l.id)}><RotateCcw className="h-3.5 w-3.5" /></Button>
                            ) : null}
                            <Button size="sm" variant="ghost" onClick={async () => { await apiFetch(`/api/whatsapp/logs/${l.id}`, { method: "DELETE" }); load(); }}>
                              <Trash2 className="h-3.5 w-3.5 text-rose-500" />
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
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {templates.map((tpl) => (
              <Surface key={tpl.id} className="p-5">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-sm font-semibold">{tpl.title}</h3>
                  <StatusBadge tone="sky">{tpl.triggerType}</StatusBadge>
                </div>
                <textarea rows={4} value={tpl.body} onChange={(e) => setTemplates((prev) => prev.map((x) => (x.id === tpl.id ? { ...x, body: e.target.value } : x)))} className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
                <div className="mt-3 flex justify-end gap-2">
                  <Button size="sm" variant="secondary" onClick={() => handleTemplateSave(tpl, true)}>Reset Default</Button>
                  <Button size="sm" onClick={() => handleTemplateSave(tpl, false)}>Simpan Template</Button>
                </div>
              </Surface>
            ))}
          </div>
        )}
      </div>

      <Modal open={cfgOpen} title="Konfigurasi Fonnte Gateway" onClose={() => setCfgOpen(false)}>
        <form onSubmit={handleSaveConfig} className="space-y-4">
          <Input label="Token Fonnte (kosongkan jika tidak mengubah)" type="password" value={token} onChange={(e) => setToken(e.target.value)} />
          <Input label="Delay Pengiriman Antar Pesan (Detik)" type="number" min={1} max={60} value={delaySeconds} onChange={(e) => setDelaySeconds(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCfgOpen(false)}>Batal</Button>
            <Button type="submit">Simpan Fonnte</Button>
          </div>
        </form>
      </Modal>

      <Modal open={sendOpen} title="Kirim Pesan WhatsApp Manual" onClose={() => setSendOpen(false)}>
        <form onSubmit={handleSend} className="space-y-4">
          <Input label="Nomor WhatsApp Tujuan" placeholder="081234567890" value={sendPhone} onChange={(e) => setSendPhone(e.target.value)} required />
          <textarea rows={4} value={sendMessage} onChange={(e) => setSendMessage(e.target.value)} placeholder="Isi pesan..." className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-950" required />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setSendOpen(false)}>Batal</Button>
            <Button type="submit">Kirim</Button>
          </div>
        </form>
      </Modal>

      <Modal open={blastOpen} title="Blast WhatsApp Terjadwal" onClose={() => setBlastOpen(false)}>
        <form onSubmit={handleBlast} className="space-y-4">
          <Select label="Target Penerima" value={blastTarget} onChange={(e) => setBlastTarget(e.target.value as "ALL_ACTIVE" | "UNPAID")}>
            <option value="UNPAID">Pelanggan dengan Invoice Unpaid</option>
            <option value="ALL_ACTIVE">Semua Pelanggan Aktif & Terisolir</option>
          </Select>
          <textarea rows={4} value={blastMessage} onChange={(e) => setBlastMessage(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-950" required />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setBlastOpen(false)}>Batal</Button>
            <Button type="submit">Mulai Blast Antrean</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
