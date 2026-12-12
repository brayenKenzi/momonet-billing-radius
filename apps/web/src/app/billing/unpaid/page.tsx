"use client";

import React, { useEffect, useState } from "react";
import { CalendarClock, CheckCircle, CreditCard, Layers, MessageCircle, Percent, Plus, Printer, RefreshCw } from "lucide-react";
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
import { apiFetch, escapeHtml, fmtDate, fmtRp } from "@/lib/api";
import { usePublicBranding } from "@/components/BrandMark";

interface InvoiceRow {
  id: string;
  invoiceNumber: string;
  dueDate: string;
  dispensationUntil: string | null;
  subtotal: number;
  discount: number;
  ppnAmount: number;
  totalAmount: number;
  status: string;
  subscription: {
    id: string;
    serviceNumber: string;
    status: string;
    customer: { name: string; phone: string };
    profile: { name: string };
  };
}

interface TripayChannel {
  code: string;
  name: string;
}

export default function InvoiceUnpaidPage() {
  const branding = usePublicBranding();
  const [rows, setRows] = useState<InvoiceRow[]>([]);
  const [subs, setSubs] = useState<Array<{ id: string; username: string; customer: { name: string }; profile: { price: number } }>>([]);
  const [channels, setChannels] = useState<TripayChannel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [payTarget, setPayTarget] = useState<InvoiceRow | null>(null);
  const [payMethod, setPayMethod] = useState("TUNAI");
  const [tripayOpen, setTripayOpen] = useState<InvoiceRow | null>(null);
  const [channelCode, setChannelCode] = useState("QRIS");
  const [tripayResult, setTripayResult] = useState<{ payCode?: string | null; checkoutUrl?: string | null } | null>(null);

  const [dispTarget, setDispTarget] = useState<InvoiceRow | null>(null);
  const [dispDate, setDispDate] = useState("");

  const [discTarget, setDiscTarget] = useState<InvoiceRow | null>(null);
  const [discAmount, setDiscAmount] = useState("0");

  const [rapelOpen, setRapelOpen] = useState(false);
  const [rapelSubId, setRapelSubId] = useState("");
  const [rapelMonths, setRapelMonths] = useState("3");

  const [newInvOpen, setNewInvOpen] = useState(false);
  const [newInvForm, setNewInvForm] = useState({ subscriptionId: "", description: "Biaya Pasang Baru / Tagihan Manual", amount: "150000", dueDate: "" });

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [invs, chs, subList] = await Promise.all([
        apiFetch<InvoiceRow[]>("/api/invoices?status=UNPAID"),
        apiFetch<TripayChannel[]>("/api/tripay/channels").catch(() => []),
        apiFetch<Array<{ id: string; username: string; customer: { name: string }; profile: { price: number } }>>("/api/subscriptions")
      ]);
      setRows(invs);
      setSelectedIds([]);
      setChannels(chs);
      setSubs(subList);
      if (!rapelSubId && subList[0]) setRapelSubId(subList[0].id);
      if (!newInvForm.subscriptionId && subList[0]) setNewInvForm((f) => ({ ...f, subscriptionId: subList[0].id }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat tagihan");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleGenerateBatch = async () => {
    setNotice(null);
    const res = await apiFetch<{ createdCount: number }>("/api/invoices/generate-batch", { method: "POST" });
    setNotice({ type: "success", message: `Generate batch selesai: ${res.createdCount} invoice baru diterbitkan.` });
    load();
  };

  const handleManualPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    const res = await apiFetch<{ unisolated: boolean }>(`/api/invoices/${payTarget.id}/pay`, {
      method: "POST",
      body: JSON.stringify({ paymentMethod: payMethod, channel: payMethod })
    });
    setPayTarget(null);
    setNotice({
      type: "success",
      message: `Invoice ${payTarget.invoiceNumber} lunas.${res.unisolated ? " Isolir otomatis dibuka via CoA/PoD!" : ""}`
    });
    load();
  };

  const handleRapel = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch("/api/invoices/rapel", {
      method: "POST",
      body: JSON.stringify({ subscriptionId: rapelSubId, months: Number(rapelMonths), paymentMethod: "TUNAI" })
    });
    setRapelOpen(false);
    setNotice({ type: "success", message: `Pembayaran rapel ${rapelMonths} bulan dicatat & masa aktif diperpanjang.` });
    load();
  };

  const handleCreateManualInv = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch("/api/invoices", {
      method: "POST",
      body: JSON.stringify({ ...newInvForm, amount: Number(newInvForm.amount) })
    });
    setNewInvOpen(false);
    setNotice({ type: "success", message: "Invoice manual baru diterbitkan." });
    load();
  };

  const handleSaveDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!discTarget) return;
    await apiFetch(`/api/invoices/${discTarget.id}/discount`, {
      method: "PUT",
      body: JSON.stringify({ discount: Number(discAmount) })
    });
    setDiscTarget(null);
    setNotice({ type: "success", message: "Diskon invoice diperbarui." });
    load();
  };

  const handleTripayCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tripayOpen) return;
    try {
      const tx = await apiFetch<{ payCode?: string; checkoutUrl?: string }>(`/api/invoices/${tripayOpen.id}/tripay`, {
        method: "POST",
        body: JSON.stringify({ channelCode })
      });
      setTripayResult(tx);
      setNotice({ type: "success", message: "Kode pembayaran Tripay berhasil dibuat." });
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Tripay error" });
    }
  };

  const handleDispensation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dispTarget) return;
    await apiFetch(`/api/invoices/${dispTarget.id}/dispensation`, {
      method: "POST",
      body: JSON.stringify({ dispensationUntil: dispDate, reason: "Dispensasi admin" })
    });
    setDispTarget(null);
    setNotice({ type: "success", message: "Dispensasi diperpanjang." });
    load();
  };

  const handleRemindWa = async (row: InvoiceRow) => {
    try {
      await apiFetch(`/api/invoices/${row.id}/remind-wa`, { method: "POST" });
      setNotice({ type: "success", message: `Tagihan WA untuk ${row.subscription.customer.name} masuk antrean Fonnte.` });
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal kirim pengingat WhatsApp" });
    }
  };

  const handlePrint = (inv: InvoiceRow) => {
    const w = window.open("", "_blank", "width=600,height=650");
    if (!w) return;
    w.document.write(`<html><body style="font-family:sans-serif;padding:24px;">
      <h2>TAGIHAN INTERNET — ${escapeHtml(branding.companyName)}</h2><hr/>
      <p><b>No. Invoice:</b> ${escapeHtml(inv.invoiceNumber)}</p>
      <p><b>Pelanggan:</b> ${escapeHtml(inv.subscription.customer.name)} (${escapeHtml(inv.subscription.serviceNumber)})</p>
      <p><b>Paket:</b> ${escapeHtml(inv.subscription.profile.name)}</p>
      <p><b>Jatuh Tempo:</b> ${escapeHtml(fmtDate(inv.dueDate))}</p>
      <p><b>Subtotal:</b> ${escapeHtml(fmtRp(inv.subtotal))} | <b>Diskon:</b> ${escapeHtml(fmtRp(inv.discount))} | <b>PPN:</b> ${escapeHtml(fmtRp(inv.ppnAmount))}</p>
      <h3>Total Tagihan: ${escapeHtml(fmtRp(inv.totalAmount))} (${escapeHtml(inv.status)})</h3>
      <script>window.print();</script></body></html>`);
    w.document.close();
  };

  const selectedRows = rows.filter((r) => selectedIds.includes(r.id));
  const selectedSingle = selectedRows.length === 1 ? selectedRows[0] : null;
  const allSelected = rows.length > 0 && rows.every((r) => selectedIds.includes(r.id));

  const handleBulkPrint = (list: InvoiceRow[]) => {
    const w = window.open("", "_blank", "width=650,height=700");
    if (!w) return;
    const bodyHtml = list
      .map(
        (inv) => `<div style="padding:20px;border-bottom:1px dashed #cbd5e1;page-break-inside:avoid;">
          <h3 style="margin:0 0 6px;">TAGIHAN INTERNET — ${escapeHtml(branding.companyName)}</h3>
          <p><b>No. Invoice:</b> ${escapeHtml(inv.invoiceNumber)}</p>
          <p><b>Pelanggan:</b> ${escapeHtml(inv.subscription.customer.name)} (${escapeHtml(inv.subscription.serviceNumber)})</p>
          <p><b>Paket:</b> ${escapeHtml(inv.subscription.profile.name)} | <b>Jatuh Tempo:</b> ${escapeHtml(fmtDate(inv.dueDate))}</p>
          <p><b>Subtotal:</b> ${escapeHtml(fmtRp(inv.subtotal))} | <b>Diskon:</b> ${escapeHtml(fmtRp(inv.discount))} | <b>PPN:</b> ${escapeHtml(fmtRp(inv.ppnAmount))}</p>
          <h4>Total Tagihan: ${escapeHtml(fmtRp(inv.totalAmount))} (${escapeHtml(inv.status)})</h4>
        </div>`
      )
      .join("");
    w.document.write(`<html><body style="font-family:sans-serif;padding:16px;">${bodyHtml}<script>window.print();</script></body></html>`);
    w.document.close();
  };

  const handleBulkRemindWa = async () => {
    if (selectedRows.length === 0) return;
    let ok = 0;
    for (const inv of selectedRows) {
      try {
        await apiFetch(`/api/invoices/${inv.id}/remind-wa`, { method: "POST" });
        ok += 1;
      } catch {
        // lanjut baris berikutnya
      }
    }
    setNotice({ type: "success", message: `Tagihan WA untuk ${ok}/${selectedRows.length} invoice masuk antrean Fonnte.` });
  };

  return (
    <AppShell
      title="Invoice Unpaid"
      subtitle="Tagihan belum lunas dengan fitur Bayar, Tripay, Rapel, Diskon, Dispensasi, Print, & Tagih WA Fonnte."
      actions={
        <>
          <Button variant="secondary" onClick={() => setRapelOpen(true)}>
            <Layers className="h-4 w-4" /> Rapel
          </Button>
          <Button variant="secondary" onClick={() => setNewInvOpen(true)}>
            <Plus className="h-4 w-4" /> Inv Baru
          </Button>
          <Button onClick={handleGenerateBatch}>
            <RefreshCw className="h-4 w-4" /> Generate Massal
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
            <EmptyState title="Tidak Ada Invoice Unpaid" description="Semua tagihan pelanggan sudah lunas." />
          ) : (
            <>
              <SelectionActionBar
                count={selectedIds.length}
                label="invoice dipilih"
                singleName={selectedSingle ? `${selectedSingle.invoiceNumber} (${selectedSingle.subscription.customer.name})` : null}
                onClear={() => setSelectedIds([])}
              >
                {selectedSingle ? (
                  <>
                    <Button size="sm" onClick={() => setPayTarget(selectedSingle)}>
                      <CheckCircle className="h-3.5 w-3.5" /> Bayar
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setTripayResult(null);
                        setTripayOpen(selectedSingle);
                      }}
                    >
                      <CreditCard className="h-3.5 w-3.5" /> Tripay
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setDiscAmount(String(selectedSingle.discount));
                        setDiscTarget(selectedSingle);
                      }}
                    >
                      <Percent className="h-3.5 w-3.5" /> Diskon
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setDispDate(new Date().toISOString().slice(0, 10));
                        setDispTarget(selectedSingle);
                      }}
                    >
                      <CalendarClock className="h-3.5 w-3.5" /> Dispensasi
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => handlePrint(selectedSingle)}>
                      <Printer className="h-3.5 w-3.5" /> Print
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => void handleRemindWa(selectedSingle)}>
                      <MessageCircle className="h-3.5 w-3.5" /> Tagih WA
                    </Button>
                  </>
                ) : (
                  <>
                    <Button size="sm" variant="secondary" onClick={() => handleBulkPrint(selectedRows)}>
                      <Printer className="h-3.5 w-3.5" /> Print ({selectedIds.length})
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => void handleBulkRemindWa()}>
                      <MessageCircle className="h-3.5 w-3.5" /> Tagih WA ({selectedIds.length})
                    </Button>
                  </>
                )}
              </SelectionActionBar>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={allSelected}
                          onChange={() => setSelectedIds(allSelected ? [] : rows.map((r) => r.id))}
                        />
                      </th>
                      <th className="px-4 py-3 font-semibold">No. Invoice</th>
                      <th className="px-4 py-3 font-semibold">Pelanggan</th>
                      <th className="px-4 py-3 font-semibold">Paket</th>
                      <th className="px-4 py-3 font-semibold">Jatuh Tempo</th>
                      <th className="px-4 py-3 font-semibold">Total</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {rows.map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(inv.id)}
                            onChange={() =>
                              setSelectedIds((prev) =>
                                prev.includes(inv.id) ? prev.filter((x) => x !== inv.id) : [...prev, inv.id]
                              )
                            }
                          />
                        </td>
                        <td className="tabular-nums px-4 py-3 font-mono text-xs font-semibold">
                          <button
                            type="button"
                            onClick={() => setPayTarget(inv)}
                            className="text-left text-teal-700 hover:underline dark:text-teal-300"
                            title="Klik untuk bayar invoice"
                          >
                            {inv.invoiceNumber}
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold">{inv.subscription.customer.name}</div>
                          <div className="tabular-nums font-mono text-xs text-slate-500">{inv.subscription.serviceNumber}</div>
                        </td>
                        <td className="px-4 py-3 text-xs">{inv.subscription.profile.name}</td>
                        <td className="tabular-nums px-4 py-3 text-xs">
                          <div>{fmtDate(inv.dueDate)}</div>
                          {inv.dispensationUntil ? <div className="text-[11px] text-amber-600">Disp: {fmtDate(inv.dispensationUntil)}</div> : null}
                        </td>
                        <td className="tabular-nums px-4 py-3 font-mono font-bold">
                          {fmtRp(inv.totalAmount)}
                          {inv.discount > 0 ? <div className="text-[11px] font-normal text-emerald-600">Diskon: {fmtRp(inv.discount)}</div> : null}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge tone={inv.subscription.status === "ISOLATED" ? "rose" : "amber"}>
                            {inv.subscription.status === "ISOLATED" ? "ISOLIR" : inv.status}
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
      </div>

      <Modal open={!!payTarget} title={`Pelunasan ${payTarget?.invoiceNumber || ""}`} onClose={() => setPayTarget(null)}>
        <form onSubmit={handleManualPay} className="space-y-4">
          <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-950">
            <div className="text-xs text-slate-500">Total yang harus dibayar:</div>
            <div className="tabular-nums font-mono text-2xl font-bold text-teal-600">{fmtRp(payTarget?.totalAmount)}</div>
          </div>
          <Select label="Metode Pembayaran" value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
            <option value="TUNAI">Tunai / Kasir</option>
            <option value="TRANSFER_MANUAL">Transfer Bank Manual</option>
          </Select>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setPayTarget(null)}>Batal</Button>
            <Button type="submit">Konfirmasi Lunas & Buka Isolir</Button>
          </div>
        </form>
      </Modal>

      <Modal open={rapelOpen} title="Pembayaran Rapel Multi-Bulan" onClose={() => setRapelOpen(false)}>
        <form onSubmit={handleRapel} className="space-y-4">
          <Select label="Pilih Pelanggan" value={rapelSubId} onChange={(e) => setRapelSubId(e.target.value)} required>
            {subs.map((s) => <option key={s.id} value={s.id}>{s.customer.name} ({s.username}) — {fmtRp(s.profile.price)}/bln</option>)}
          </Select>
          <Input label="Jumlah Bulan Rapel (2–24)" type="number" min={2} max={24} value={rapelMonths} onChange={(e) => setRapelMonths(e.target.value)} required />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRapelOpen(false)}>Batal</Button>
            <Button type="submit">Proses Rapel Lunas</Button>
          </div>
        </form>
      </Modal>

      <Modal open={newInvOpen} title="Buat Invoice Baru (Manual)" onClose={() => setNewInvOpen(false)}>
        <form onSubmit={handleCreateManualInv} className="space-y-4">
          <Select label="Pilih Pelanggan" value={newInvForm.subscriptionId} onChange={(e) => setNewInvForm({ ...newInvForm, subscriptionId: e.target.value })} required>
            {subs.map((s) => <option key={s.id} value={s.id}>{s.customer.name} ({s.username})</option>)}
          </Select>
          <Input label="Keterangan Item" value={newInvForm.description} onChange={(e) => setNewInvForm({ ...newInvForm, description: e.target.value })} required />
          <div className="grid grid-cols-2 gap-4">
            <CurrencyInput label="Nominal" value={newInvForm.amount} onValueChange={(v) => setNewInvForm({ ...newInvForm, amount: v })} required />
            <Input label="Jatuh Tempo" type="date" value={newInvForm.dueDate} onChange={(e) => setNewInvForm({ ...newInvForm, dueDate: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setNewInvOpen(false)}>Batal</Button>
            <Button type="submit">Terbitkan Invoice</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!discTarget} title={`Diskon ${discTarget?.invoiceNumber || ""}`} onClose={() => setDiscTarget(null)}>
        <form onSubmit={handleSaveDiscount} className="space-y-4">
          <CurrencyInput label="Nominal Diskon" value={discAmount} onValueChange={setDiscAmount} required />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDiscTarget(null)}>Batal</Button>
            <Button type="submit">Terapkan Diskon</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!tripayOpen} title={`Bayar via Tripay — ${tripayOpen?.invoiceNumber || ""}`} onClose={() => setTripayOpen(null)}>
        <form onSubmit={handleTripayCheckout} className="space-y-4">
          <Select label="Channel Tripay" value={channelCode} onChange={(e) => setChannelCode(e.target.value)}>
            {(channels.length ? channels : [{ code: "QRIS", name: "QRIS" }, { code: "BRIVA", name: "BRI VA" }, { code: "BCAVA", name: "BCA VA" }]).map((c) => (
              <option key={c.code} value={c.code}>{c.name} ({c.code})</option>
            ))}
          </Select>
          {tripayResult ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm dark:border-emerald-500/30 dark:bg-emerald-500/10">
              <div>Kode Bayar / VA: <strong className="font-mono">{tripayResult.payCode || "-"}</strong></div>
              {tripayResult.checkoutUrl ? <a href={tripayResult.checkoutUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block font-semibold text-teal-700 underline">Buka Halaman Pembayaran Tripay →</a> : null}
            </div>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setTripayOpen(null)}>Tutup</Button>
            <Button type="submit">Buat Kode Bayar</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!dispTarget} title={`Dispensasi ${dispTarget?.invoiceNumber || ""}`} onClose={() => setDispTarget(null)}>
        <form onSubmit={handleDispensation} className="space-y-4">
          <Input label="Perpanjang Batas Isolir Hingga" type="date" value={dispDate} onChange={(e) => setDispDate(e.target.value)} required />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDispTarget(null)}>Batal</Button>
            <Button type="submit">Simpan Dispensasi</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
