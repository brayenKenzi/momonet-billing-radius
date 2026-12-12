"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eye,
  Megaphone,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings2,
  Smile,
  Trash2
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { SelectionActionBar } from "@/components/ui/SelectionActionBar";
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
  order?: number;
  title: string;
  body: string;
  defaultBody?: string;
  isActive: boolean;
  variables?: string[];
}

interface WaConfigData {
  delaySeconds: number;
  hasFonnteToken: boolean;
}

const WA_EMOJIS = [
  "😊", "😁", "🤩", "😃", "😄", "😅", "😂", "🤣", "🙂", "😉", "😍", "🥰", "😘", "😎", "🤗", "🤔",
  "😐", "😢", "😭", "😡", "🙄", "🙏", "👏", "👍", "👎", "👌", "✌️", "🤝", "👋", "💪", "✅", "❎",
  "✔️", "❌", "☑️", "⚠️", "❗", "❓", "‼️", "💯", "📌", "💰", "💵", "💳", "🧾", "💸", "📱", "📞",
  "☎️", "💬", "📢", "📣", "🔔", "🏠", "📍", "🗺️", "📅", "📆", "⏰", "🕐", "📝", "📄", "📎", "📋",
  "👉", "👈", "⬇️", "➡️", "▶️", "🔽", "❤️", "💚", "💙", "🧡", "💜", "🎉", "🎊", "🥳", "🚀", "✨",
  "🔥", "💡", "⚡", "🆕", "🆓", "🔒", "🔓", "✳️"
];

const SAMPLE_PREVIEW_VALUES: Record<string, string> = {
  nama_pelanggan: "Budi Santoso",
  nama: "Budi Santoso",
  nolayanan: "261209001",
  id_pelanggan: "261209001",
  phone: "6281234567890",
  alamat_pasang: "Jl. Merdeka No. 12, Jakarta",
  alamat: "Jl. Merdeka No. 12, Jakarta",
  profile: "HOME 20M",
  porfile: "HOME 20M",
  paket: "HOME 20M",
  harga: "Rp 150.000",
  harga_jual: "Rp 5.000",
  jenis_tagihan: "Pascabayar",
  tgl_aktif: "09 Desember 2026",
  tgl_isolir: "09 Januari 2027",
  link_client_area: "https://billing.namaisp.id/portal",
  invoice: "INV-20261209-001",
  no_invoice: "INV-20261209-001",
  jatuh_tempo: "20 Desember 2026",
  total: "Rp 150.000",
  nominal: "Rp 150.000",
  link_invoice: "https://billing.namaisp.id/portal",
  link_bayar: "https://billing.namaisp.id/portal",
  channel: "QRIS Tripay",
  tgl_lunas: "09 Desember 2026, 14:30",
  no_tiket: "TKT-908121",
  judul: "Lampu LOS Merah pada Modem",
  deskripsi: "Kabel dropcore putus di tiang depan rumah",
  catatan: "Teknisi sedang menuju lokasi",
  status: "DIKERJAKAN",
  tgl_masuk: "09 Desember 2026, 09:15",
  tgl_update: "09 Desember 2026, 11:00",
  tgl_pengerjaan: "09 Desember 2026, 13:30",
  jadwal: "09 Desember 2026, 13:30",
  kode_voucher: "VCR-882910",
  masa_aktif: "24 Jam",
  durasi: "24 Jam",
  limit_quota: "Unlimited",
  limit_durasi: "24 Jam",
  tgl_expired: "10 Desember 2026, 14:30",
  outlet: "Counter Utama",
  url_login: "http://hotspot.local/login?voucher=VCR-882910"
};

function renderPreviewText(raw: string): string {
  const originPortal =
    typeof window !== "undefined" ? `${window.location.origin}/portal` : SAMPLE_PREVIEW_VALUES.link_client_area;
  return raw.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string) => {
    if (key === "link_client_area" || key === "link_invoice" || key === "link_bayar") {
      return originPortal;
    }
    return key in SAMPLE_PREVIEW_VALUES ? SAMPLE_PREVIEW_VALUES[key] : match;
  });
}

function renderFormattedLine(line: string): React.ReactNode {
  const parts = line.split(/(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <strong key={idx} className="font-semibold text-slate-900 dark:text-slate-100">
          {part.slice(1, -1)}
        </strong>
      );
    }
    if (part.startsWith("_") && part.endsWith("_") && part.length > 2) {
      return (
        <em key={idx} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith("~") && part.endsWith("~") && part.length > 2) {
      return (
        <span key={idx} className="line-through opacity-75">
          {part.slice(1, -1)}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export default function WhatsappPage() {
  const [logs, setLogs] = useState<WaLogRow[]>([]);
  const [templates, setTemplates] = useState<WaTemplateRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const [tab, setTab] = useState<"logs" | "templates">("logs");
  const [logQuery, setLogQuery] = useState("");
  const [logStatus, setLogStatus] = useState("ALL");
  const [selectedLogIds, setSelectedLogIds] = useState<string[]>([]);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showAllEmojis, setShowAllEmojis] = useState(false);
  const [savingAll, setSavingAll] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const textareaRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});

  const [cfgOpen, setCfgOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [blastOpen, setBlastOpen] = useState(false);
  const [token, setToken] = useState("");
  const [hasToken, setHasToken] = useState(false);
  const [delaySeconds, setDelaySeconds] = useState("3");

  const [sendPhone, setSendPhone] = useState("");
  const [sendMessage, setSendMessage] = useState("");
  const [blastTarget, setBlastTarget] = useState<"ALL_ACTIVE" | "UNPAID" | "ALL_CUSTOMERS">("UNPAID");
  const [blastMessage, setBlastMessage] = useState(
    "Halo {nama_pelanggan}, kami informasikan tagihan layanan {nolayanan} Anda. Terima kasih."
  );

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [l, t, cfg] = await Promise.all([
        apiFetch<WaLogRow[]>("/api/whatsapp/logs"),
        apiFetch<WaTemplateRow[]>("/api/whatsapp/templates"),
        apiFetch<WaConfigData>("/api/whatsapp/config")
      ]);
      setLogs(l);
      setSelectedLogIds([]);
      setTemplates(t);
      setDelaySeconds(String(cfg.delaySeconds ?? 3));
      setHasToken(Boolean(cfg.hasFonnteToken));
      if (!expandedId && t.length > 0) {
        setExpandedId(t[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat data WhatsApp");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filteredLogs = useMemo(() => {
    const q = logQuery.trim().toLowerCase();
    return logs.filter((l) => {
      if (logStatus !== "ALL" && l.status !== logStatus) return false;
      if (!q) return true;
      return l.phone.toLowerCase().includes(q) || l.message.toLowerCase().includes(q);
    });
  }, [logs, logQuery, logStatus]);

  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === expandedId) || templates[0] || null,
    [templates, expandedId]
  );

  const insertSnippetIntoActiveTemplate = (snippet: string, wrapWith?: string) => {
    const targetTpl = activeTemplate;
    if (!targetTpl) return;
    setExpandedId(targetTpl.id);

    const el = textareaRefs.current[targetTpl.id];
    const current = targetTpl.body;

    if (!el) {
      const next = wrapWith ? `${current}${wrapWith}teks${wrapWith}` : `${current}${snippet}`;
      setTemplates((prev) => prev.map((x) => (x.id === targetTpl.id ? { ...x, body: next } : x)));
      return;
    }

    const start = el.selectionStart ?? current.length;
    const end = el.selectionEnd ?? current.length;
    const selected = current.slice(start, end);
    const inserted = wrapWith
      ? `${wrapWith}${selected || "teks"}${wrapWith}`
      : snippet;

    const next = current.slice(0, start) + inserted + current.slice(end);
    setTemplates((prev) => prev.map((x) => (x.id === targetTpl.id ? { ...x, body: next } : x)));

    requestAnimationFrame(() => {
      el.focus();
      const caret = start + inserted.length;
      el.setSelectionRange(caret, caret);
    });
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/whatsapp/config", {
        method: "PUT",
        body: JSON.stringify({ fonnteToken: token, delaySeconds: Number(delaySeconds) })
      });
      setCfgOpen(false);
      setToken("");
      setNotice({ type: "success", message: "Konfigurasi Fonnte berhasil disimpan." });
      load();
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
          : "Pesan WhatsApp dimasukkan ke antrean pengiriman."
      });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal kirim" });
    }
  };

  const handleBlast = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ queued: number }>("/api/whatsapp/blast", {
        method: "POST",
        body: JSON.stringify({ target: blastTarget, message: blastMessage })
      });
      setBlastOpen(false);
      setNotice({
        type: "success",
        message: `Blast WhatsApp dijadwalkan untuk ${res.queued} nomor dengan jeda bertahap.`
      });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menjadwalkan blast" });
    }
  };

  const handleTemplateSave = async (tpl: WaTemplateRow, resetDefault = false) => {
    setSavingId(tpl.id);
    try {
      await apiFetch(`/api/whatsapp/templates/${tpl.id}`, {
        method: "PUT",
        body: JSON.stringify({ body: tpl.body, isActive: tpl.isActive, resetDefault })
      });
      setNotice({
        type: "success",
        message: resetDefault
          ? `Template ${tpl.title} dikembalikan ke format default.`
          : `Template ${tpl.title} berhasil disimpan.`
      });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menyimpan template" });
    } finally {
      setSavingId(null);
    }
  };

  const handleToggleActive = async (tpl: WaTemplateRow) => {
    const nextActive = !tpl.isActive;
    setTemplates((prev) => prev.map((x) => (x.id === tpl.id ? { ...x, isActive: nextActive } : x)));
    try {
      await apiFetch(`/api/whatsapp/templates/${tpl.id}`, {
        method: "PUT",
        body: JSON.stringify({ isActive: nextActive })
      });
      setNotice({
        type: "success",
        message: `${tpl.title} ${nextActive ? "diaktifkan" : "dinonaktifkan"}.`
      });
    } catch (err) {
      setTemplates((prev) => prev.map((x) => (x.id === tpl.id ? { ...x, isActive: !nextActive } : x)));
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal ubah status template" });
    }
  };

  const handleSaveAllTemplates = async () => {
    setSavingAll(true);
    try {
      await apiFetch("/api/whatsapp/templates/bulk", {
        method: "PUT",
        body: JSON.stringify({
          templates: templates.map((t) => ({ id: t.id, body: t.body, isActive: t.isActive }))
        })
      });
      setNotice({ type: "success", message: "Seluruh 8 template WhatsApp berhasil disimpan." });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menyimpan semua template" });
    } finally {
      setSavingAll(false);
    }
  };

  const handleResetAllTemplates = async () => {
    if (!confirm("Kembalikan seluruh 8 template WhatsApp ke format default?")) return;
    setSavingAll(true);
    try {
      await apiFetch("/api/whatsapp/templates/reset-all", { method: "POST" });
      setNotice({ type: "success", message: "Seluruh 8 template dikembalikan ke format default." });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal reset template" });
    } finally {
      setSavingAll(false);
    }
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

  const displayedEmojis = showAllEmojis ? WA_EMOJIS : WA_EMOJIS.slice(0, 28);

  return (
    <AppShell
      title="WhatsApp Gateway"
      subtitle="Kelola log pengiriman, 8 template notifikasi otomatis, blast pesan, dan koneksi Fonnte."
      actions={
        <>
          <Button variant="secondary" onClick={() => setCfgOpen(true)}>
            <Settings2 className="h-4 w-4" /> Set Perangkat
          </Button>
          <Button variant="secondary" onClick={() => setBlastOpen(true)}>
            <Megaphone className="h-4 w-4" /> Blast
          </Button>
          <Button onClick={() => setSendOpen(true)}>
            <Send className="h-4 w-4" /> Pesan Baru
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {notice ? <BannerNotice type={notice.type} message={notice.message} /> : null}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <Button variant={tab === "logs" ? "primary" : "secondary"} onClick={() => setTab("logs")}>
              Log Pengiriman ({logs.length})
            </Button>
            <Button variant={tab === "templates" ? "primary" : "secondary"} onClick={() => setTab("templates")}>
              8 Template Pesan Otomatis
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" onClick={load}>
              <RefreshCw className="h-3.5 w-3.5" /> Muat Ulang
            </Button>
            {tab === "logs" && logs.length > 0 ? (
              <Button size="sm" variant="danger" onClick={handleClearLogs}>
                <Trash2 className="h-3.5 w-3.5" /> Kosongkan Log
              </Button>
            ) : null}
          </div>
        </div>

        {loading ? (
          <Surface><LoadingRows /></Surface>
        ) : error ? (
          <Surface><ErrorState message={error} onRetry={load} /></Surface>
        ) : tab === "logs" ? (
          <Surface className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  value={logQuery}
                  onChange={(e) => setLogQuery(e.target.value)}
                  placeholder="Cari nomor WA atau isi pesan..."
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <select
                value={logStatus}
                onChange={(e) => setLogStatus(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="ALL">Semua Status</option>
                <option value="SENT">Terkirim (SENT)</option>
                <option value="QUEUED">Antrean (QUEUED)</option>
                <option value="SENDING">Mengirim (SENDING)</option>
                <option value="FAILED">Gagal (FAILED)</option>
              </select>
            </div>
            {filteredLogs.length === 0 ? (
              <EmptyState
                title="Belum Ada Log WhatsApp"
                description="Kirim pesan uji atau terbitkan tagihan untuk melihat riwayat pengiriman."
              />
            ) : (
              <>
                {(() => {
                  const selectedRows = filteredLogs.filter((l) => selectedLogIds.includes(l.id));
                  const selectedSingle = selectedRows.length === 1 ? selectedRows[0] : null;
                  const failedSelected = selectedRows.filter((l) => l.status === "FAILED");
                  return (
                    <SelectionActionBar
                      count={selectedLogIds.length}
                      label="log dipilih"
                      singleName={selectedSingle?.phone}
                      onClear={() => setSelectedLogIds([])}
                    >
                      {selectedSingle ? (
                        <>
                          {selectedSingle.status === "FAILED" ? (
                            <Button size="sm" variant="secondary" onClick={() => void handleRetry(selectedSingle.id)}>
                              <RotateCcw className="h-3.5 w-3.5" /> Kirim Ulang
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={async () => {
                              await apiFetch(`/api/whatsapp/logs/${selectedSingle.id}`, { method: "DELETE" });
                              await load();
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Hapus
                          </Button>
                        </>
                      ) : (
                        <>
                          {failedSelected.length > 0 ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={async () => {
                                for (const item of failedSelected) {
                                  await handleRetry(item.id);
                                }
                              }}
                            >
                              <RotateCcw className="h-3.5 w-3.5" /> Kirim Ulang ({failedSelected.length})
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={async () => {
                              for (const item of selectedRows) {
                                await apiFetch(`/api/whatsapp/logs/${item.id}`, { method: "DELETE" });
                              }
                              await load();
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Hapus ({selectedLogIds.length})
                          </Button>
                        </>
                      )}
                    </SelectionActionBar>
                  );
                })()}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={filteredLogs.length > 0 && filteredLogs.every((l) => selectedLogIds.includes(l.id))}
                            onChange={() =>
                              setSelectedLogIds(
                                filteredLogs.length > 0 && filteredLogs.every((l) => selectedLogIds.includes(l.id))
                                  ? []
                                  : filteredLogs.map((l) => l.id)
                              )
                            }
                          />
                        </th>
                        <th className="px-5 py-3 font-semibold">Nomor WA</th>
                        <th className="px-5 py-3 font-semibold">Pesan</th>
                        <th className="px-5 py-3 font-semibold">Waktu</th>
                        <th className="px-5 py-3 font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredLogs.map((l) => (
                        <tr key={l.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-3.5">
                            <input
                              type="checkbox"
                              checked={selectedLogIds.includes(l.id)}
                              onChange={() =>
                                setSelectedLogIds((prev) =>
                                  prev.includes(l.id) ? prev.filter((x) => x !== l.id) : [...prev, l.id]
                                )
                              }
                            />
                          </td>
                          <td className="tabular-nums px-5 py-3.5 font-mono text-xs">{l.phone}</td>
                          <td className="max-w-md px-5 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                            <div className="line-clamp-2 whitespace-pre-line">{l.message}</div>
                            {l.errorMsg ? <div className="mt-1 text-[11px] text-rose-500">{l.errorMsg}</div> : null}
                          </td>
                          <td className="tabular-nums px-5 py-3.5 text-xs">{fmtDateTime(l.createdAt)}</td>
                          <td className="px-5 py-3.5">
                            <StatusBadge tone={l.status === "SENT" ? "emerald" : l.status === "FAILED" ? "rose" : "amber"}>
                              {l.status}
                            </StatusBadge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Surface>
        ) : (
          <div className="space-y-4">
            {/* Helper Format & Emoji */}
            <Surface className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Alat Bantu Format &amp; Emoji ({activeTemplate ? activeTemplate.title : "Pilih Template"})
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Klik tombol format, emoji, atau variabel di bawah untuk menyisipkan ke posisi kursor editor template yang terbuka.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => insertSnippetIntoActiveTemplate("_teks_", "_")}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs italic text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    Miring _text_
                  </button>
                  <button
                    type="button"
                    onClick={() => insertSnippetIntoActiveTemplate("*teks*", "*")}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    *text* Tebal
                  </button>
                  <button
                    type="button"
                    onClick={() => insertSnippetIntoActiveTemplate("~teks~", "~")}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs line-through text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    ~teks~ Coret
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAllEmojis((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800 hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-300"
                  >
                    <Smile className="h-3.5 w-3.5" /> {showAllEmojis ? "Ringkas Emoji" : `Semua Emoji (${WA_EMOJIS.length})`}
                  </button>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1 border-t border-slate-100 pt-3 dark:border-slate-800">
                {displayedEmojis.map((emj) => (
                  <button
                    key={emj}
                    type="button"
                    onClick={() => insertSnippetIntoActiveTemplate(emj)}
                    className="rounded-md px-1.5 py-1 text-base leading-none transition hover:bg-slate-100 dark:hover:bg-slate-800"
                    title={`Sisipkan ${emj}`}
                  >
                    {emj}
                  </button>
                ))}
              </div>
            </Surface>

            {/* 8 Accordion Template Pesan */}
            <div className="space-y-3">
              {templates.map((tpl, index) => {
                const isOpen = expandedId === tpl.id;
                const vars = tpl.variables && tpl.variables.length > 0 ? tpl.variables : [];
                return (
                  <Surface key={tpl.id} className="overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isOpen ? null : tpl.id)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white dark:bg-teal-600">
                          {tpl.order ?? index + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {tpl.title}
                            </span>
                            <StatusBadge tone="sky">{tpl.triggerType}</StatusBadge>
                          </div>
                        </div>
                        {isOpen ? (
                          <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-slate-400" />
                        ) : (
                          <ChevronRight className="ml-auto h-4 w-4 shrink-0 text-slate-400" />
                        )}
                      </button>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleActive(tpl)}
                          className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                            tpl.isActive
                              ? "bg-emerald-600 text-white hover:bg-emerald-700"
                              : "bg-slate-200 text-slate-600 hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-300"
                          }`}
                        >
                          {tpl.isActive ? "Aktif" : "Nonaktif"}
                        </button>
                      </div>
                    </div>

                    {isOpen ? (
                      <div className="border-t border-slate-200 bg-slate-50/50 p-5 dark:border-slate-800 dark:bg-slate-950/40">
                        {vars.length > 0 ? (
                          <div className="mb-3">
                            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                              Klik Variabel untuk Disisipkan
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {vars.map((v) => (
                                <button
                                  key={v}
                                  type="button"
                                  onClick={() => insertSnippetIntoActiveTemplate(v)}
                                  className="rounded-lg border border-teal-200 bg-white px-2 py-1 font-mono text-xs font-medium text-teal-700 transition hover:bg-teal-50 dark:border-teal-800 dark:bg-slate-900 dark:text-teal-300 dark:hover:bg-teal-950/40"
                                >
                                  {v}
                                </button>
                              ))}
                            </div>
                          </div>
                        ) : null}

                        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                          <div className="lg:col-span-7">
                            <textarea
                              ref={(el) => {
                                textareaRefs.current[tpl.id] = el;
                              }}
                              rows={12}
                              value={tpl.body}
                              onChange={(e) =>
                                setTemplates((prev) =>
                                  prev.map((x) => (x.id === tpl.id ? { ...x, body: e.target.value } : x))
                                )
                              }
                              className="w-full rounded-xl border border-slate-200 bg-white p-3.5 font-mono text-xs leading-relaxed text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                            />
                          </div>

                          <div className="lg:col-span-5">
                            <div className="flex h-full flex-col rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/20">
                              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                                <Eye className="h-3.5 w-3.5" /> Pratinjau Pesan WhatsApp
                              </div>
                              <div className="flex-1 rounded-lg bg-white p-3 text-xs leading-relaxed text-slate-700 shadow-sm dark:bg-slate-900 dark:text-slate-200">
                                {renderPreviewText(tpl.body)
                                  .split("\n")
                                  .map((line, lineIdx) => (
                                    <div key={lineIdx} className="min-h-[1rem]">
                                      {line ? renderFormattedLine(line) : "\u00A0"}
                                    </div>
                                  ))}
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="mt-4 flex flex-wrap justify-end gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={savingId === tpl.id}
                            onClick={() => handleTemplateSave(tpl, true)}
                          >
                            <RotateCcw className="h-3.5 w-3.5" /> Reset To Default
                          </Button>
                          <Button
                            size="sm"
                            disabled={savingId === tpl.id}
                            onClick={() => handleTemplateSave(tpl, false)}
                          >
                            <Save className="h-3.5 w-3.5" /> {savingId === tpl.id ? "Menyimpan..." : "Simpan Template"}
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </Surface>
                );
              })}
            </div>

            <Surface className="flex flex-wrap items-center justify-between gap-3 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sesuaikan teks notifikasi otomatis atau kembalikan ke format standar sistem.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" disabled={savingAll} onClick={handleResetAllTemplates}>
                  <RotateCcw className="h-4 w-4" /> Reset Semua ke Default
                </Button>
                <Button disabled={savingAll} onClick={handleSaveAllTemplates}>
                  <CheckCircle2 className="h-4 w-4" /> {savingAll ? "Menyimpan..." : "Simpan Semua Template"}
                </Button>
              </div>
            </Surface>
          </div>
        )}
      </div>

      <Modal open={cfgOpen} title="Konfigurasi Fonnte Gateway" onClose={() => setCfgOpen(false)}>
        <form onSubmit={handleSaveConfig} className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
            Status Token Perangkat:{" "}
            <strong className={hasToken ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}>
              {hasToken ? "Sudah terkonfigurasi" : "Belum diatur"}
            </strong>
          </div>
          <Input
            label="Token Fonnte (kosongkan jika tidak mengubah)"
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
          />
          <Input
            label="Delay Pengiriman Antar Pesan (Detik)"
            type="number"
            min={1}
            max={60}
            value={delaySeconds}
            onChange={(e) => setDelaySeconds(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCfgOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Simpan Fonnte</Button>
          </div>
        </form>
      </Modal>

      <Modal open={sendOpen} title="Kirim Pesan WhatsApp Manual" onClose={() => setSendOpen(false)}>
        <form onSubmit={handleSend} className="space-y-4">
          <Input
            label="Nomor WhatsApp Tujuan"
            placeholder="081234567890"
            value={sendPhone}
            onChange={(e) => setSendPhone(e.target.value)}
            required
          />
          <textarea
            rows={4}
            value={sendMessage}
            onChange={(e) => setSendMessage(e.target.value)}
            placeholder="Isi pesan..."
            className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setSendOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Kirim</Button>
          </div>
        </form>
      </Modal>

      <Modal open={blastOpen} title="Blast WhatsApp Terjadwal" onClose={() => setBlastOpen(false)}>
        <form onSubmit={handleBlast} className="space-y-4">
          <Select
            label="Target Penerima"
            value={blastTarget}
            onChange={(e) => setBlastTarget(e.target.value as "ALL_ACTIVE" | "UNPAID" | "ALL_CUSTOMERS")}
          >
            <option value="UNPAID">Pelanggan dengan Tagihan Unpaid</option>
            <option value="ALL_ACTIVE">Langganan Aktif &amp; Terisolir</option>
            <option value="ALL_CUSTOMERS">Semua Pelanggan</option>
          </Select>
          <div>
            <p className="mb-1 text-xs text-slate-500 dark:text-slate-400">
              Variabel tersedia: <code className="font-mono">{`{nama}`}</code>,{" "}
              <code className="font-mono">{`{nama_pelanggan}`}</code>,{" "}
              <code className="font-mono">{`{nolayanan}`}</code>
            </p>
            <textarea
              rows={4}
              value={blastMessage}
              onChange={(e) => setBlastMessage(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setBlastOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Mulai Blast Antrean</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
