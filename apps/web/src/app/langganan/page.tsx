"use client";

import React, { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Ban,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  MapPin,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Sliders,
  Sparkles,
  StopCircle,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX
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
import { apiFetch, escapeHtml, fmtDate, fmtRp } from "@/lib/api";
import { usePublicBranding } from "@/components/BrandMark";

const MapPickerModal = dynamic(
  () => import("@/components/map/MapPickerModal").then((m) => m.MapPickerModal),
  { ssr: false }
);

interface SubRow {
  id: string;
  serviceNumber: string;
  username: string;
  passwordMasked?: string;
  serviceCategory: string;
  billingCycle: string;
  billingType: string;
  status: string;
  manualIsolated: boolean;
  activeDate: string;
  installDate: string;
  isolateDate: string | null;
  installAddress: string;
  coordinates: string | null;
  staticIp: string | null;
  macAddress: string | null;
  activeIp?: string | null;
  activeMac?: string | null;
  isOnline?: boolean;
  addressList: string | null;
  applyPpn: boolean;
  uniqueCode: number | null;
  note: string | null;
  customer: { name: string; phone: string };
  nas: { id: string; name: string };
  profile: { id: string; name: string; price: number; tierType?: string; mediaType?: string };
  region: { id: string; name: string } | null;
  mitra: { id: string; name: string } | null;
}

interface SubSummary {
  total: number;
  psbThisMonth: number;
  inactive: number;
  isolated: number;
  online: number;
}

interface BillingSettingPayload {
  defaultBillingType: string;
  defaultCycle: string;
  monthlyIsolateDay: number;
  invoiceDaysBefore: number;
  enableProrata: boolean;
  ppnMode: string;
  ppnRate: number;
  suspendedExtensionMode: string;
  isolateHour: string;
  usernameSuffix: string;
  autoDeductMitraRecurring: boolean;
  autoDeductMitraOneTime: boolean;
}

interface PlanChangePreviewPayload {
  oldProfile: { id: string; name: string; price: number; rateLimit: string };
  newProfile: { id: string; name: string; price: number; rateLimit: string };
  hasOpenInvoice: boolean;
  openInvoice: { id: string; invoiceNumber: string; totalAmount: number; dueDate: string } | null;
  ppnRate: number;
  prorata: {
    changeType: "UPGRADE" | "DOWNGRADE" | "SAME_PRICE";
    oldPrice: number;
    newPrice: number;
    priceDiff: number;
    cycleStart: string;
    cycleEnd: string;
    totalDays: number;
    usedDays: number;
    remainingDays: number;
    oldRemainingValue: number;
    newRemainingValue: number;
    prorataSubtotal: number;
    ppnAmount: number;
    prorataTotal: number;
  };
}

type BulkActionType =
  | "SET_ACTIVE"
  | "SET_INACTIVE"
  | "ISOLIR_MANUAL"
  | "BUKA_ISOLIR"
  | "CHANGE_REGION"
  | "CHANGE_ROUTER"
  | "SET_ADDRESS_LIST"
  | "CHANGE_CYCLE"
  | "CHANGE_BILLING_TYPE"
  | "DELETE";

type SortField =
  | "inet"
  | "serviceNumber"
  | "customerName"
  | "serviceCategory"
  | "mediaTier"
  | "profile"
  | "billingType"
  | "billingCycle"
  | "activeDate"
  | "isolateDate"
  | "username"
  | "activeIp"
  | "router"
  | "region"
  | "status";

type InetFilter = "ALL" | "ONLINE" | "OFFLINE";

function compareStrings(a: string | null | undefined, b: string | null | undefined): number {
  return (a || "").localeCompare(b || "", "id", { numeric: true, sensitivity: "base" });
}

function compareDates(a: string | null | undefined, b: string | null | undefined): number {
  const ta = a ? new Date(a).getTime() : 0;
  const tb = b ? new Date(b).getTime() : 0;
  return (Number.isNaN(ta) ? 0 : ta) - (Number.isNaN(tb) ? 0 : tb);
}

function generateStrongSecret(len = 10): string {
  const chars = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function sanitizeHttpUrl(ip: string | null | undefined): string | null {
  if (!ip) return null;
  const clean = ip.trim();
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(clean)) return `http://${clean}/`;
  return null;
}

export default function LanggananPage() {
  const branding = usePublicBranding();
  const [rows, setRows] = useState<SubRow[]>([]);
  const [summary, setSummary] = useState<SubSummary>({
    total: 0,
    psbThisMonth: 0,
    inactive: 0,
    isolated: 0,
    online: 0
  });
  const [routers, setRouters] = useState<Array<{ id: string; name: string }>>([]);
  const [profiles, setProfiles] = useState<Array<{ id: string; name: string; price: number }>>([]);
  const [regions, setRegions] = useState<Array<{ id: string; name: string }>>([]);
  const [mitras, setMitras] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // 8 Filter Pelanggan
  const [search, setSearch] = useState("");
  const [profileFilter, setProfileFilter] = useState("ALL");
  const [tierFilter, setTierFilter] = useState("ALL");
  const [nasFilter, setNasFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [regionFilter, setRegionFilter] = useState("ALL");
  const [mitraFilter, setMitraFilter] = useState("ALL");
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);
  const [inetFilter, setInetFilter] = useState<InetFilter>("ALL");
  const [sortField, setSortField] = useState<SortField | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  // Seleksi massal & visibility password per baris
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, string>>({});
  const [revealingId, setRevealingId] = useState<string | null>(null);

  // Modals
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [originalProfileId, setOriginalProfileId] = useState<string | null>(null);
  const [planChangeMode, setPlanChangeMode] = useState<"PRORATA_NOW" | "NEXT_CYCLE_ONLY" | "FULL_NEW_INVOICE">("PRORATA_NOW");
  const [sendCoaOnProfileChange, setSendCoaOnProfileChange] = useState(true);
  const [sendWaOnProfileChange, setSendWaOnProfileChange] = useState(true);
  const [planPreview, setPlanPreview] = useState<PlanChangePreviewPayload | null>(null);
  const [planPreviewLoading, setPlanPreviewLoading] = useState(false);
  const [showFormPass, setShowFormPass] = useState(false);
  const [billingOpen, setBillingOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [secretModal, setSecretModal] = useState<{ count: number; script: string } | null>(null);
  const [stopTarget, setStopTarget] = useState<SubRow | null>(null);
  const [stopReason, setStopReason] = useState("Berhenti atas permintaan");
  const [deleteTarget, setDeleteTarget] = useState<SubRow | null>(null);
  const [quickRegionOpen, setQuickRegionOpen] = useState(false);
  const [quickRegionName, setQuickRegionName] = useState("");
  const [quickRegionBusy, setQuickRegionBusy] = useState(false);
  const [bulkModal, setBulkModal] = useState<{
    action: BulkActionType;
    title: string;
    value: string;
  } | null>(null);

  const [form, setForm] = useState({
    customerName: "",
    phone: "",
    regionId: "",
    mitraId: "",
    coordinates: "",
    installAddress: "",
    nasId: "",
    profileId: "",
    serviceCategory: "PPP",
    username: "",
    password: "",
    staticIp: "",
    macAddress: "",
    addressList: "",
    billingCycle: "SIKLUS_TETAP",
    billingType: "PASCABAYAR",
    activeDate: new Date().toISOString().slice(0, 10),
    uniqueCode: "0",
    applyProrata: false,
    applyPpn: false,
    generateFirstInvoice: true,
    note: ""
  });

  const [billingCfg, setBillingCfg] = useState<BillingSettingPayload>({
    defaultBillingType: "PASCABAYAR",
    defaultCycle: "SIKLUS_TETAP",
    monthlyIsolateDay: 20,
    invoiceDaysBefore: 5,
    enableProrata: true,
    ppnMode: "OPTIONAL",
    ppnRate: 11,
    suspendedExtensionMode: "FROM_PAYMENT_DATE",
    isolateHour: "00:01",
    usernameSuffix: "",
    autoDeductMitraRecurring: false,
    autoDeductMitraOneTime: false
  });

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        status: statusFilter,
        search,
        profileId: profileFilter,
        tierType: tierFilter,
        nasId: nasFilter,
        regionId: regionFilter,
        mitraId: mitraFilter
      });
      const [subs, sum, rts, profs, bCfg, regs, mts] = await Promise.all([
        apiFetch<SubRow[]>(`/api/subscriptions?${qs.toString()}`),
        apiFetch<SubSummary>("/api/subscriptions/summary"),
        apiFetch<Array<{ id: string; name: string }>>("/api/routers"),
        apiFetch<Array<{ id: string; name: string; price: number }>>("/api/profiles"),
        apiFetch<BillingSettingPayload>("/api/billing-settings"),
        apiFetch<Array<{ id: string; name: string }>>("/api/regions"),
        apiFetch<Array<{ id: string; name: string }>>("/api/mitra").catch(() => [])
      ]);
      setRows(subs);
      setSummary(sum);
      setRouters(rts);
      setProfiles(profs);
      setBillingCfg(bCfg);
      setRegions(regs);
      setMitras(mts);
      setPage(1);
      setSelectedIds([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat data langganan");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [statusFilter, profileFilter, tierFilter, nasFilter, regionFilter, mitraFilter]);

  const resetFilters = () => {
    setSearch("");
    setProfileFilter("ALL");
    setTierFilter("ALL");
    setNasFilter("ALL");
    setStatusFilter("ALL");
    setRegionFilter("ALL");
    setMitraFilter("ALL");
    setInetFilter("ALL");
    setSortField(null);
    setSortDir("asc");
    setPage(1);
  };

  const toggleSort = (field: SortField) => {
    setPage(1);
    if (sortField === field) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir("asc");
    }
  };

  const cycleInetFilter = () => {
    setPage(1);
    setInetFilter((prev) => (prev === "ALL" ? "ONLINE" : prev === "ONLINE" ? "OFFLINE" : "ALL"));
  };

  const copyText = async (label: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setNotice({ type: "success", message: `${label} disalin ke clipboard.` });
    } catch {
      setNotice({ type: "error", message: "Gagal menyalin ke clipboard." });
    }
  };

  const toggleRevealPassword = async (row: SubRow) => {
    if (revealedPasswords[row.id] !== undefined) {
      setRevealedPasswords((prev) => {
        const copy = { ...prev };
        delete copy[row.id];
        return copy;
      });
      return;
    }
    setRevealingId(row.id);
    try {
      const res = await apiFetch<{ id: string; username: string; password: string }>(
        `/api/subscriptions/${row.id}/secret`
      );
      setRevealedPasswords((prev) => ({ ...prev, [row.id]: res.password }));
    } catch (err) {
      setNotice({
        type: "error",
        message: err instanceof Error ? err.message : "Gagal mengambil password"
      });
    } finally {
      setRevealingId(null);
    }
  };

  const openAdd = () => {
    setEditId(null);
    setOriginalProfileId(null);
    setPlanChangeMode("PRORATA_NOW");
    setSendCoaOnProfileChange(true);
    setSendWaOnProfileChange(true);
    setPlanPreview(null);
    setShowFormPass(true);
    setForm({
      customerName: "",
      phone: "",
      regionId: regions[0]?.id || "",
      mitraId: "",
      coordinates: "",
      installAddress: "",
      nasId: routers[0]?.id || "",
      profileId: profiles[0]?.id || "",
      serviceCategory: "PPP",
      username: billingCfg.usernameSuffix ? billingCfg.usernameSuffix : "",
      password: generateStrongSecret(8),
      staticIp: "",
      macAddress: "",
      addressList: "",
      billingCycle: billingCfg.defaultCycle,
      billingType: billingCfg.defaultBillingType,
      activeDate: new Date().toISOString().slice(0, 10),
      uniqueCode: "0",
      applyProrata: false,
      applyPpn: false,
      generateFirstInvoice: true,
      note: ""
    });
    setFormOpen(true);
  };

  const openEdit = async (s: SubRow) => {
    setEditId(s.id);
    setOriginalProfileId(s.profile.id);
    setPlanChangeMode("PRORATA_NOW");
    setSendCoaOnProfileChange(true);
    setSendWaOnProfileChange(true);
    setPlanPreview(null);
    setShowFormPass(true);
    setForm({
      customerName: s.customer.name,
      phone: s.customer.phone,
      regionId: s.region?.id || "",
      mitraId: s.mitra?.id || "",
      coordinates: s.coordinates || "",
      installAddress: s.installAddress,
      nasId: s.nas.id,
      profileId: s.profile.id,
      serviceCategory: s.serviceCategory,
      username: s.username,
      password: revealedPasswords[s.id] || "",
      staticIp: s.staticIp || "",
      macAddress: s.macAddress || "",
      addressList: s.addressList || "",
      billingCycle: s.billingCycle,
      billingType: s.billingType,
      activeDate: s.activeDate ? s.activeDate.slice(0, 10) : new Date().toISOString().slice(0, 10),
      uniqueCode: String(s.uniqueCode ?? 0),
      applyProrata: false,
      applyPpn: s.applyPpn,
      generateFirstInvoice: false,
      note: s.note || ""
    });
    setFormOpen(true);
    try {
      const sec = await apiFetch<{ password: string }>(`/api/subscriptions/${s.id}/secret`);
      setForm((prev) => ({ ...prev, password: sec.password }));
      setRevealedPasswords((prev) => ({ ...prev, [s.id]: sec.password }));
    } catch {
      // tetap izinkan edit walau secret gagal diambil
    }
  };

  useEffect(() => {
    if (!formOpen || !editId || !originalProfileId || !form.profileId || form.profileId === originalProfileId) {
      setPlanPreview(null);
      return;
    }
    let active = true;
    setPlanPreviewLoading(true);
    apiFetch<PlanChangePreviewPayload>(
      `/api/subscriptions/${editId}/plan-change-preview?profileId=${encodeURIComponent(form.profileId)}&applyPpn=${form.applyPpn ? "true" : "false"}`
    )
      .then((res) => {
        if (active) setPlanPreview(res);
      })
      .catch(() => {
        if (active) setPlanPreview(null);
      })
      .finally(() => {
        if (active) setPlanPreviewLoading(false);
      });
    return () => {
      active = false;
    };
  }, [formOpen, editId, originalProfileId, form.profileId, form.applyPpn]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const parsedCode = Number(form.uniqueCode || 0);
    const isPlanChanged = Boolean(editId && originalProfileId && form.profileId !== originalProfileId);
    try {
      if (editId) {
        const res = await apiFetch<{
          planChangeSummary?: {
            changeType: "UPGRADE" | "DOWNGRADE" | "SAME_PRICE";
            createdInvoice?: { invoiceNumber: string; totalAmount: number } | null;
            walletCredited?: number;
            invoiceDiscounted?: { invoiceNumber: string; discountAdded: number } | null;
            coaSent?: boolean;
          } | null;
        }>(`/api/subscriptions/${editId}`, {
          method: "PUT",
          body: JSON.stringify({
            customerName: form.customerName,
            phone: form.phone,
            regionId: form.regionId || null,
            mitraId: form.mitraId || null,
            coordinates: form.coordinates || null,
            installAddress: form.installAddress,
            nasId: form.nasId,
            profileId: form.profileId,
            serviceCategory: form.serviceCategory,
            username: form.username,
            password: form.password || undefined,
            staticIp: form.staticIp || null,
            macAddress: form.macAddress || null,
            addressList: form.addressList || null,
            billingCycle: form.billingCycle,
            billingType: form.billingType,
            activeDate: form.activeDate,
            uniqueCode: parsedCode > 0 ? parsedCode : null,
            applyPpn: form.applyPpn,
            note: form.note || null,
            ...(isPlanChanged
              ? {
                  planChangeMode,
                  sendCoaOnProfileChange,
                  sendWaOnProfileChange
                }
              : {})
          })
        });
        const pcs = res?.planChangeSummary;
        let msg = "Data langganan, username, & password diperbarui ke sistem autentikasi.";
        if (pcs) {
          const notes: string[] = [
            pcs.changeType === "UPGRADE"
              ? "Upgrade paket berhasil."
              : pcs.changeType === "DOWNGRADE"
                ? "Downgrade paket berhasil."
                : "Perubahan paket berhasil."
          ];
          if (pcs.createdInvoice) {
            notes.push(`Invoice prorata ${pcs.createdInvoice.invoiceNumber} (${fmtRp(pcs.createdInvoice.totalAmount)}) diterbitkan.`);
          }
          if (pcs.invoiceDiscounted) {
            notes.push(`Diskon ${fmtRp(pcs.invoiceDiscounted.discountAdded)} diterapkan ke ${pcs.invoiceDiscounted.invoiceNumber}.`);
          }
          if (pcs.walletCredited && pcs.walletCredited > 0) {
            notes.push(`Kredit ${fmtRp(pcs.walletCredited)} masuk ke saldo dompet pelanggan.`);
          }
          if (pcs.coaSent) {
            notes.push("CoA Disconnect dikirim agar bandwidth baru langsung aktif.");
          }
          msg = notes.join(" ");
        }
        setNotice({
          type: "success",
          message: msg
        });
      } else {
        await apiFetch("/api/subscriptions", {
          method: "POST",
          body: JSON.stringify({
            customerName: form.customerName,
            phone: form.phone,
            regionId: form.regionId || null,
            mitraId: form.mitraId || null,
            coordinates: form.coordinates || null,
            installAddress: form.installAddress,
            nasId: form.nasId,
            profileId: form.profileId,
            serviceCategory: form.serviceCategory,
            username: form.username,
            password: form.password,
            staticIp: form.staticIp || null,
            macAddress: form.macAddress || null,
            addressList: form.addressList || null,
            billingCycle: form.billingCycle,
            billingType: form.billingType,
            activeDate: form.activeDate,
            uniqueCode: parsedCode > 0 ? parsedCode : null,
            applyProrata: form.applyProrata,
            applyPpn: form.applyPpn,
            generateFirstInvoice: form.generateFirstInvoice,
            note: form.note || null
          })
        });
        setNotice({ type: "success", message: "Pelanggan didaftarkan & disinkronkan ke sistem autentikasi." });
      }
      setFormOpen(false);
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menyimpan" });
    }
  };

  const handleIsolateToggle = async (row: SubRow) => {
    setNotice(null);
    const isIsolated = row.status === "ISOLATED";
    const endpoint = isIsolated
      ? `/api/subscriptions/${row.id}/unisolate`
      : `/api/subscriptions/${row.id}/isolate`;
    try {
      await apiFetch(endpoint, { method: "POST" });
      setNotice({
        type: "success",
        message: isIsolated
          ? `Layanan ${row.username} dibuka & CoA/PoD dikirim.`
          : `Layanan ${row.username} diisolir & CoA/PoD dikirim.`
      });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Aksi gagal" });
    }
  };

  const confirmStop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stopTarget) return;
    try {
      await apiFetch(`/api/subscriptions/${stopTarget.id}/stop`, {
        method: "POST",
        body: JSON.stringify({ reason: stopReason })
      });
      setNotice({ type: "success", message: `Langganan ${stopTarget.username} dihentikan.` });
      setStopTarget(null);
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menghentikan" });
    }
  };

  const confirmDeleteSingle = async () => {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/subscriptions/${deleteTarget.id}`, { method: "DELETE" });
      setNotice({ type: "success", message: `Pelanggan ${deleteTarget.username} dihapus.` });
      setDeleteTarget(null);
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menghapus" });
    }
  };

  const handlePrintStickers = (list: SubRow[]) => {
    if (list.length === 0) return;
    const w = window.open("", "_blank", "width=520,height=640");
    if (!w) return;
    const cardsHtml = list
      .map(
        (row) => `<div style="border:2px dashed #0f172a;padding:12px;margin-bottom:12px;width:320px;font-family:monospace;">
          <div style="font-size:13px;font-weight:bold;">${escapeHtml(branding.companyName)} — STIKER ONT</div><hr/>
          <div>ID Layanan : <b>${escapeHtml(row.serviceNumber)}</b></div>
          <div>Pelanggan  : <b>${escapeHtml(row.customer.name)}</b></div>
          <div>Username   : <b>${escapeHtml(row.username)}</b></div>
          <div>Paket      : ${escapeHtml(row.profile.name)}</div>
          <div>No. CS     : ${escapeHtml(row.customer.phone)}</div>
        </div>`
      )
      .join("");
    w.document.write(`<html><body>${cardsHtml}<script>window.print();</script></body></html>`);
    w.document.close();
  };

  const handleExportSecret = async () => {
    try {
      const qs = nasFilter !== "ALL" ? `?nasId=${encodeURIComponent(nasFilter)}` : "";
      const res = await apiFetch<{ count: number; script: string }>(
        `/api/subscriptions/export-secret${qs}`
      );
      setSecretModal(res);
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal export secret" });
    }
  };

  const executeBulkAction = async (action: BulkActionType, value: string | null = null) => {
    if (selectedIds.length === 0) return;
    try {
      const res = await apiFetch<{ ok: boolean; affected: number }>("/api/subscriptions/bulk", {
        method: "POST",
        body: JSON.stringify({ ids: selectedIds, action, value })
      });
      setBulkModal(null);
      setMenuOpen(false);
      setNotice({
        type: "success",
        message: `Aksi massal ${action} berhasil diterapkan ke ${res.affected} pelanggan.`
      });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Aksi massal gagal" });
    }
  };

  const handleSaveBillingSetting = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/billing-settings", { method: "PUT", body: JSON.stringify(billingCfg) });
      setBillingOpen(false);
      setNotice({ type: "success", message: "Pengaturan SET BILLING global disimpan." });
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal simpan" });
    }
  };

  const onlineCount = useMemo(() => rows.filter((r) => Boolean(r.isOnline)).length, [rows]);
  const offlineCount = rows.length - onlineCount;

  const processedRows = useMemo(() => {
    const filtered = rows.filter((r) => {
      if (inetFilter === "ONLINE") return Boolean(r.isOnline);
      if (inetFilter === "OFFLINE") return !r.isOnline;
      return true;
    });

    if (!sortField) return filtered;

    const dir = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case "inet":
          cmp = Number(Boolean(a.isOnline)) - Number(Boolean(b.isOnline));
          break;
        case "serviceNumber":
          cmp = compareStrings(a.serviceNumber, b.serviceNumber);
          break;
        case "customerName":
          cmp = compareStrings(a.customer.name, b.customer.name);
          break;
        case "serviceCategory":
          cmp = compareStrings(a.serviceCategory, b.serviceCategory);
          break;
        case "mediaTier":
          cmp = compareStrings(
            `${a.profile.mediaType || ""} ${a.profile.tierType || ""}`,
            `${b.profile.mediaType || ""} ${b.profile.tierType || ""}`
          );
          break;
        case "profile":
          cmp = compareStrings(a.profile.name, b.profile.name);
          break;
        case "billingType":
          cmp = compareStrings(a.billingType, b.billingType);
          break;
        case "billingCycle":
          cmp = compareStrings(a.billingCycle, b.billingCycle);
          break;
        case "activeDate":
          cmp = compareDates(a.activeDate, b.activeDate);
          break;
        case "isolateDate":
          cmp = compareDates(a.isolateDate, b.isolateDate);
          break;
        case "username":
          cmp = compareStrings(a.username, b.username);
          break;
        case "activeIp":
          cmp = compareStrings(a.activeIp || a.staticIp, b.activeIp || b.staticIp);
          break;
        case "router":
          cmp = compareStrings(a.nas.name, b.nas.name);
          break;
        case "region":
          cmp = compareStrings(a.region?.name || "Pusat", b.region?.name || "Pusat");
          break;
        case "status":
          cmp = compareStrings(a.status, b.status);
          break;
      }
      return cmp * dir;
    });
  }, [rows, inetFilter, sortField, sortDir]);

  // Pagination slice
  const totalPages = Math.max(1, Math.ceil(processedRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = processedRows.slice((safePage - 1) * pageSize, safePage * pageSize);
  const selectedSingle =
    selectedIds.length === 1 ? rows.find((r) => r.id === selectedIds[0]) || null : null;

  const allOnPageSelected =
    pagedRows.length > 0 && pagedRows.every((r) => selectedIds.includes(r.id));

  const toggleSelectAllPage = () => {
    if (allOnPageSelected) {
      const pageSet = new Set(pagedRows.map((r) => r.id));
      setSelectedIds((prev) => prev.filter((id) => !pageSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pagedRows.map((r) => r.id)])));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const statusTone = (status: string) => {
    if (status === "ACTIVE") return "emerald";
    if (status === "ISOLATED") return "rose";
    if (status === "SUSPENDED") return "amber";
    return "slate";
  };

  const summaryCards = [
    {
      label: "TOTAL",
      value: summary.total,
      sub: `${summary.online} sedang online sekarang`,
      filter: "ALL",
      icon: Users,
      cardClass: "border-blue-700 bg-blue-600 text-white hover:bg-blue-700",
      valClass: "text-white",
      iconClass: "bg-white/20 text-white"
    },
    {
      label: "PSB BULAN INI",
      value: summary.psbThisMonth,
      sub: "Pasang baru bulan berjalan",
      filter: "PSB_THIS_MONTH",
      icon: UserPlus,
      cardClass: "border-emerald-700 bg-emerald-600 text-white hover:bg-emerald-700",
      valClass: "text-white",
      iconClass: "bg-white/20 text-white"
    },
    {
      label: "NON AKTIF",
      value: summary.inactive,
      sub: "Suspended & berhenti",
      filter: "NON_AKTIF",
      icon: UserX,
      cardClass: "border-amber-700 bg-amber-600 text-white hover:bg-amber-700",
      valClass: "text-white",
      iconClass: "bg-white/20 text-white"
    },
    {
      label: "TERISOLIR",
      value: summary.isolated,
      sub: "Isolir sistem & manual",
      filter: "ISOLATED",
      icon: UserCheck,
      cardClass: "border-rose-700 bg-rose-600 text-white hover:bg-rose-700",
      valClass: "text-white",
      iconClass: "bg-white/20 text-white"
    }
  ];

  return (
    <AppShell
      title="Data Pelanggan (PPPoE / DHCP / Hotspot)"
      subtitle="Kelola kredensial PPPoE (Username & Password), filter terperinci, aksi massal, export secret MikroTik, dan isolir CoA."
      actions={
        <div className="flex flex-wrap gap-2">
          <div className="relative">
            <Button
              variant="secondary"
              disabled={selectedIds.length === 0}
              onClick={() => setMenuOpen((o) => !o)}
            >
              Menu ({selectedIds.length}) <ChevronDown className="h-4 w-4" />
            </Button>
            {menuOpen && selectedIds.length > 0 ? (
              <div className="absolute right-0 z-30 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    handlePrintStickers(rows.filter((r) => selectedIds.includes(r.id)));
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Printer className="h-3.5 w-3.5" /> Print Stiker ONT Massal
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setBulkModal({ action: "CHANGE_REGION", title: "Ganti Wilayah Massal", value: regions[0]?.id || "" })
                  }
                  className="flex w-full rounded-lg px-3 py-2 text-left text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Ganti Wilayah
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setBulkModal({ action: "CHANGE_ROUTER", title: "Ganti Router Massal", value: routers[0]?.id || "" })
                  }
                  className="flex w-full rounded-lg px-3 py-2 text-left text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Ganti Router
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setBulkModal({ action: "SET_ADDRESS_LIST", title: "Set Address-List Massal", value: "" })
                  }
                  className="flex w-full rounded-lg px-3 py-2 text-left text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Set Address List
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setBulkModal({ action: "CHANGE_CYCLE", title: "Ubah Siklus Tagihan Massal", value: "SIKLUS_TETAP" })
                  }
                  className="flex w-full rounded-lg px-3 py-2 text-left text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Ubah Siklus
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setBulkModal({ action: "CHANGE_BILLING_TYPE", title: "Ubah Jenis Tagihan Massal", value: "PASCABAYAR" })
                  }
                  className="flex w-full rounded-lg px-3 py-2 text-left text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Ubah Jns Tagihan
                </button>
                <hr className="my-1 border-slate-200 dark:border-slate-800" />
                <button
                  type="button"
                  onClick={() => executeBulkAction("SET_ACTIVE")}
                  className="flex w-full rounded-lg px-3 py-2 text-left text-xs font-medium text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                >
                  Set Aktif
                </button>
                <button
                  type="button"
                  onClick={() => executeBulkAction("SET_INACTIVE")}
                  className="flex w-full rounded-lg px-3 py-2 text-left text-xs font-medium text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                >
                  Non Aktif (Suspend)
                </button>
                <button
                  type="button"
                  onClick={() => executeBulkAction("ISOLIR_MANUAL")}
                  className="flex w-full rounded-lg px-3 py-2 text-left text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                >
                  Set Isolir Manual
                </button>
                <button
                  type="button"
                  onClick={() => executeBulkAction("BUKA_ISOLIR")}
                  className="flex w-full rounded-lg px-3 py-2 text-left text-xs font-medium text-teal-600 hover:bg-teal-50 dark:hover:bg-teal-950/30"
                >
                  Buka Isolir Manual
                </button>
              </div>
            ) : null}
          </div>

          {selectedIds.length > 0 ? (
            <Button
              variant="danger"
              onClick={() =>
                setBulkModal({
                  action: "DELETE",
                  title: `Hapus Permanen ${selectedIds.length} Pelanggan`,
                  value: ""
                })
              }
            >
              <Trash2 className="h-4 w-4" /> Hapus ({selectedIds.length})
            </Button>
          ) : null}

          <Button variant="secondary" onClick={handleExportSecret}>
            <KeyRound className="h-4 w-4" /> Secret
          </Button>
          <Button variant="secondary" onClick={() => setBillingOpen(true)}>
            <Sliders className="h-4 w-4" /> Set Billing
          </Button>
          <Button onClick={openAdd}>
            <Plus className="h-4 w-4" /> Tambah
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {notice ? <BannerNotice type={notice.type} message={notice.message} /> : null}

        {/* 4 Summary Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {summaryCards.map((card, idx) => {
            const Icon = card.icon;
            const active = statusFilter === card.filter;
            return (
              <button
                key={card.label}
                type="button"
                onClick={() => setStatusFilter(card.filter)}
                style={{ animationDelay: `${idx * 50}ms` }}
                className={`animate-dash-in dash-kpi-card flex items-center justify-between rounded-2xl border p-4 text-left hover:-translate-y-0.5 ${card.cardClass} ${
                  active ? "ring-2 ring-slate-900 ring-offset-2 dark:ring-white dark:ring-offset-slate-950" : ""
                }`}
              >
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-white/85">
                    {card.label}
                  </p>
                  <p className={`tabular-nums mt-1.5 text-2xl font-extrabold ${card.valClass}`}>
                    {card.value}
                  </p>
                  <p className="mt-1 text-xs text-white/80">{card.sub}</p>
                </div>
                <div className={`flex h-11 w-11 items-center justify-center rounded-xl shadow-sm ${card.iconClass}`}>
                  <Icon className="h-5 w-5" />
                </div>
              </button>
            );
          })}
        </div>

        {/* 8 Kontrol Filter */}
        <Surface className="p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Select value={profileFilter} onChange={(e) => setProfileFilter(e.target.value)}>
              <option value="ALL">ALL PROFILE</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({fmtRp(p.price)})
                </option>
              ))}
            </Select>

            <Select value={tierFilter} onChange={(e) => setTierFilter(e.target.value)}>
              <option value="ALL">Semua Tipe</option>
              <option value="RUMAHAN">Rumahan</option>
              <option value="BISNIS">Bisnis</option>
              <option value="DEDICATED">Dedicated</option>
            </Select>

            <Select value={nasFilter} onChange={(e) => setNasFilter(e.target.value)}>
              <option value="ALL">ALL ROUTER</option>
              {routers.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>

            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="ALL">All Data</option>
              <option value="PPP">User PPP</option>
              <option value="DHCP">User DHCP</option>
              <option value="HOTSPOT">User Hotspot</option>
              <option value="PSB_THIS_MONTH">PSB Bulan Ini</option>
              <option value="ACTIVE">User Aktif</option>
              <option value="NON_AKTIF">Non Aktif</option>
              <option value="ISOLATED">Semua Terisolir</option>
              <option value="ISOLIR_SYSTEM">Isolir System</option>
              <option value="ISOLIR_MANUAL">Isolir Manual</option>
              <option value="PRABAYAR">Prabayar</option>
              <option value="PASCABAYAR">Pascabayar</option>
              <option value="SIKLUS_PROFILE">Siklus Profil</option>
              <option value="SIKLUS_TETAP">Siklus Tetap</option>
              <option value="SIKLUS_BULAN">Siklus Bulan</option>
            </Select>

            <Select value={regionFilter} onChange={(e) => setRegionFilter(e.target.value)}>
              <option value="ALL">Semua Wilayah</option>
              {regions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>

            <Select value={mitraFilter} onChange={(e) => setMitraFilter(e.target.value)}>
              <option value="ALL">Semua Mitra</option>
              <option value="SYSTEM">SYSTEM (Pusat)</option>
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
              <option value="10">Tampil 10 baris</option>
              <option value="30">Tampil 30 baris</option>
              <option value="50">Tampil 50 baris</option>
              <option value="100">Tampil 100 baris</option>
            </Select>

            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && load()}
                  placeholder="Cari nama, username, IP, HP..."
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <Button variant="secondary" onClick={load} title="Cari / Refresh">
                <RefreshCw className="h-4 w-4" />
              </Button>
              <Button variant="ghost" onClick={resetFilters} title="Reset semua filter">
                <RotateCcw className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="mr-1 font-semibold text-slate-500 dark:text-slate-400">Filter INET:</span>
              <button
                type="button"
                onClick={() => {
                  setInetFilter("ALL");
                  setPage(1);
                }}
                className={`rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                  inetFilter === "ALL"
                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                Semua ({rows.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setInetFilter("ONLINE");
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                  inetFilter === "ONLINE"
                    ? "bg-emerald-600 text-white"
                    : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300"
                }`}
              >
                <span className="h-2 w-2 rounded-full bg-current" />
                Online ({onlineCount})
              </button>
              <button
                type="button"
                onClick={() => {
                  setInetFilter("OFFLINE");
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                  inetFilter === "OFFLINE"
                    ? "bg-rose-600 text-white"
                    : "bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-950/50 dark:text-rose-300"
                }`}
              >
                <span className="h-2 w-2 rounded-full bg-current" />
                Offline ({offlineCount})
              </button>
            </div>
            {sortField ? (
              <button
                type="button"
                onClick={() => {
                  setSortField(null);
                  setSortDir("asc");
                }}
                className="text-xs font-medium text-teal-600 hover:underline dark:text-teal-400"
              >
                Reset urutan kolom
              </button>
            ) : null}
          </div>
        </Surface>

        {/* Tabel Data Pelanggan Lengkap */}
        <Surface className="overflow-hidden">
          {loading ? (
            <LoadingRows />
          ) : error ? (
            <ErrorState message={error} onRetry={load} />
          ) : processedRows.length === 0 ? (
            <EmptyState
              title="Belum Ada Pelanggan Cocok"
              description={
                inetFilter !== "ALL"
                  ? `Tidak ada pelanggan dengan status INET ${inetFilter} pada filter saat ini.`
                  : "Tambahkan pelanggan baru atau ubah filter pencarian Anda."
              }
              action={
                inetFilter !== "ALL" ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setInetFilter("ALL");
                      setPage(1);
                    }}
                  >
                    <RotateCcw className="h-4 w-4" /> Tampilkan Semua INET
                  </Button>
                ) : (
                  <Button onClick={openAdd}>
                    <Plus className="h-4 w-4" /> Tambah Pelanggan
                  </Button>
                )
              }
            />
          ) : (
            <>
              {/* Bar Aksi Cepat di Atas Tabel (Responsif Mobile, tanpa menutupi data) */}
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
                      ? `${selectedIds.length} pelanggan dipilih`
                      : "Centang pelanggan untuk edit / isolir / hapus cepat"}
                  </span>
                  {selectedSingle ? (
                    <span className="truncate font-semibold text-slate-700 dark:text-slate-200">
                      {selectedSingle.customer.name} ({selectedSingle.username})
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {selectedSingle ? (
                    <>
                      <Button size="sm" variant="secondary" onClick={() => openEdit(selectedSingle)}>
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </Button>
                      <Button
                        size="sm"
                        variant={selectedSingle.status === "ISOLATED" ? "primary" : "danger"}
                        onClick={() => handleIsolateToggle(selectedSingle)}
                      >
                        {selectedSingle.status === "ISOLATED" ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" /> Buka Isolir
                          </>
                        ) : (
                          <>
                            <Ban className="h-3.5 w-3.5" /> Isolir
                          </>
                        )}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => handlePrintStickers([selectedSingle])}
                      >
                        <Printer className="h-3.5 w-3.5" /> Print Stiker
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setStopTarget(selectedSingle);
                          setStopReason("Berhenti atas permintaan");
                        }}
                      >
                        <StopCircle className="h-3.5 w-3.5 text-amber-500" /> Stop
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => setDeleteTarget(selectedSingle)}>
                        <Trash2 className="h-3.5 w-3.5" /> Hapus
                      </Button>
                    </>
                  ) : selectedIds.length > 1 ? (
                    <>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          handlePrintStickers(rows.filter((r) => selectedIds.includes(r.id)))
                        }
                      >
                        <Printer className="h-3.5 w-3.5" /> Print Stiker ({selectedIds.length})
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => executeBulkAction("ISOLIR_MANUAL")}
                      >
                        <Ban className="h-3.5 w-3.5" /> Isolir Manual ({selectedIds.length})
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => executeBulkAction("BUKA_ISOLIR")}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Buka Isolir ({selectedIds.length})
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() =>
                          setBulkModal({
                            action: "DELETE",
                            title: `Hapus Permanen ${selectedIds.length} Pelanggan`,
                            value: ""
                          })
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Hapus ({selectedIds.length})
                      </Button>
                    </>
                  ) : null}

                  {selectedIds.length > 0 ? (
                    <Button size="sm" variant="ghost" onClick={() => setSelectedIds([])}>
                      Batal Pilih
                    </Button>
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
                          checked={allOnPageSelected}
                          onChange={toggleSelectAllPage}
                          aria-label="Pilih semua di halaman ini"
                        />
                      </th>
                      <th className="whitespace-nowrap px-3 py-3 font-semibold">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={cycleInetFilter}
                            title="Klik untuk filter cepat: Semua / Online / Offline"
                            className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold tracking-wide transition-colors ${
                              inetFilter === "ONLINE"
                                ? "bg-emerald-600 text-white"
                                : inetFilter === "OFFLINE"
                                  ? "bg-rose-600 text-white"
                                  : "bg-slate-200/80 text-slate-700 hover:bg-slate-300/80 dark:bg-slate-800 dark:text-slate-200"
                            }`}
                          >
                            <span>INET</span>
                            {inetFilter !== "ALL" ? (
                              <span>{inetFilter === "ONLINE" ? "ON" : "OFF"}</span>
                            ) : null}
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleSort("inet")}
                            title="Urutkan Online / Offline"
                            className="inline-flex items-center rounded p-0.5 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                          >
                            {sortField === "inet" ? (
                              sortDir === "asc" ? (
                                <ArrowUp className="h-3 w-3 text-teal-600" />
                              ) : (
                                <ArrowDown className="h-3 w-3 text-teal-600" />
                              )
                            ) : (
                              <ArrowUpDown className="h-3 w-3 opacity-60" />
                            )}
                          </button>
                        </div>
                      </th>
                      {(
                        [
                          { field: "serviceNumber", label: "No. Layanan" },
                          { field: "customerName", label: "Pelanggan" },
                          { field: "serviceCategory", label: "Ktg" },
                          { field: "mediaTier", label: "Media / Tipe" },
                          { field: "profile", label: "Profile" }
                        ] as const
                      ).map((col) => (
                        <th key={col.field} className="whitespace-nowrap px-3 py-3 font-semibold">
                          <button
                            type="button"
                            onClick={() => toggleSort(col.field)}
                            className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                          >
                            <span>{col.label}</span>
                            {sortField === col.field ? (
                              sortDir === "asc" ? (
                                <ArrowUp className="h-3 w-3 text-teal-600" />
                              ) : (
                                <ArrowDown className="h-3 w-3 text-teal-600" />
                              )
                            ) : (
                              <ArrowUpDown className="h-3 w-3 opacity-55" />
                            )}
                          </button>
                        </th>
                      ))}
                      <th className="whitespace-nowrap px-3 py-3 font-semibold">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => toggleSort("billingType")}
                            className="inline-flex items-center gap-0.5 hover:text-slate-900 dark:hover:text-white"
                          >
                            <span>Jns Tagihan</span>
                            {sortField === "billingType" ? (
                              sortDir === "asc" ? (
                                <ArrowUp className="h-3 w-3 text-teal-600" />
                              ) : (
                                <ArrowDown className="h-3 w-3 text-teal-600" />
                              )
                            ) : (
                              <ArrowUpDown className="h-3 w-3 opacity-55" />
                            )}
                          </button>
                          <span className="opacity-40">/</span>
                          <button
                            type="button"
                            onClick={() => toggleSort("billingCycle")}
                            className="inline-flex items-center gap-0.5 hover:text-slate-900 dark:hover:text-white"
                          >
                            <span>Siklus</span>
                            {sortField === "billingCycle" ? (
                              sortDir === "asc" ? (
                                <ArrowUp className="h-3 w-3 text-teal-600" />
                              ) : (
                                <ArrowDown className="h-3 w-3 text-teal-600" />
                              )
                            ) : (
                              <ArrowUpDown className="h-3 w-3 opacity-55" />
                            )}
                          </button>
                        </div>
                      </th>
                      <th className="whitespace-nowrap px-3 py-3 font-semibold">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => toggleSort("activeDate")}
                            className="inline-flex items-center gap-0.5 hover:text-slate-900 dark:hover:text-white"
                          >
                            <span>Tgl Aktif</span>
                            {sortField === "activeDate" ? (
                              sortDir === "asc" ? (
                                <ArrowUp className="h-3 w-3 text-teal-600" />
                              ) : (
                                <ArrowDown className="h-3 w-3 text-teal-600" />
                              )
                            ) : (
                              <ArrowUpDown className="h-3 w-3 opacity-55" />
                            )}
                          </button>
                          <span className="opacity-40">/</span>
                          <button
                            type="button"
                            onClick={() => toggleSort("isolateDate")}
                            className="inline-flex items-center gap-0.5 hover:text-slate-900 dark:hover:text-white"
                          >
                            <span>Isolir</span>
                            {sortField === "isolateDate" ? (
                              sortDir === "asc" ? (
                                <ArrowUp className="h-3 w-3 text-teal-600" />
                              ) : (
                                <ArrowDown className="h-3 w-3 text-teal-600" />
                              )
                            ) : (
                              <ArrowUpDown className="h-3 w-3 opacity-55" />
                            )}
                          </button>
                        </div>
                      </th>
                      <th className="whitespace-nowrap px-3 py-3 font-semibold">
                        <button
                          type="button"
                          onClick={() => toggleSort("username")}
                          className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                        >
                          <span>Username</span>
                          {sortField === "username" ? (
                            sortDir === "asc" ? (
                              <ArrowUp className="h-3 w-3 text-teal-600" />
                            ) : (
                              <ArrowDown className="h-3 w-3 text-teal-600" />
                            )
                          ) : (
                            <ArrowUpDown className="h-3 w-3 opacity-55" />
                          )}
                        </button>
                      </th>
                      <th className="whitespace-nowrap px-3 py-3 font-semibold">Password</th>
                      {(
                        [
                          { field: "activeIp", label: "IP / MAC Address" },
                          { field: "router", label: "Router / Addr List" },
                          { field: "region", label: "Wilayah / Mitra" },
                          { field: "status", label: "Status" }
                        ] as const
                      ).map((col) => (
                        <th key={col.field} className="whitespace-nowrap px-3 py-3 font-semibold">
                          <button
                            type="button"
                            onClick={() => toggleSort(col.field)}
                            className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                          >
                            <span>{col.label}</span>
                            {sortField === col.field ? (
                              sortDir === "asc" ? (
                                <ArrowUp className="h-3 w-3 text-teal-600" />
                              ) : (
                                <ArrowDown className="h-3 w-3 text-teal-600" />
                              )
                            ) : (
                              <ArrowUpDown className="h-3 w-3 opacity-55" />
                            )}
                          </button>
                        </th>
                      ))}
                      <th className="whitespace-nowrap bg-slate-50 px-3 py-3 text-right font-semibold lg:sticky lg:right-0 lg:z-10 lg:shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.08)] dark:bg-slate-950">
                        Aksi
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {pagedRows.map((s) => {
                      const revealed = revealedPasswords[s.id];
                      const ipUrl = sanitizeHttpUrl(s.activeIp || s.staticIp);
                      return (
                        <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-3 py-3">
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(s.id)}
                              onChange={() => toggleSelectOne(s.id)}
                              aria-label={`Pilih ${s.customer.name}`}
                            />
                          </td>
                          <td className="px-3 py-3" title={s.isOnline ? "Online di RADIUS" : "Offline"}>
                            {s.isOnline ? (
                              <span className="relative flex h-3 w-3">
                                <span className="animate-live-ring absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
                                <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-500" />
                              </span>
                            ) : (
                              <span className="inline-flex h-3 w-3 rounded-full bg-rose-500" />
                            )}
                          </td>
                          <td className="tabular-nums whitespace-nowrap px-3 py-3 font-mono font-semibold text-slate-600 dark:text-slate-300">
                            {s.serviceNumber}
                          </td>
                          <td className="px-3 py-3">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {s.customer.name}
                            </div>
                            <div className="tabular-nums font-mono text-[11px] text-slate-500">
                              {s.customer.phone}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <StatusBadge tone="sky">{s.serviceCategory}</StatusBadge>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-slate-600 dark:text-slate-300">
                            {s.profile.mediaType?.replace("_", " ") || "Fiber"} ·{" "}
                            {s.profile.tierType || "RUMAHAN"}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3">
                            <span className="font-bold text-slate-900 dark:text-slate-100">
                              {s.profile.name}
                            </span>
                            <span className="tabular-nums ml-1.5 inline-flex rounded bg-sky-600 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                              {fmtRp(s.profile.price)}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3">
                            <div className="font-semibold">{s.billingType}</div>
                            <div className="text-[11px] text-slate-500">
                              {s.billingCycle.replace("SIKLUS_", "")}
                            </div>
                          </td>
                          <td className="tabular-nums whitespace-nowrap px-3 py-3">
                            <div>Aktif: {fmtDate(s.activeDate)}</div>
                            <div className="text-[11px] text-rose-500">
                              Isolir: {fmtDate(s.isolateDate)}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3">
                            <div className="inline-flex items-center gap-1.5 rounded-lg bg-teal-50 px-2 py-1 font-mono font-semibold text-teal-800 dark:bg-teal-950/50 dark:text-teal-300">
                              <span>{s.username}</span>
                              <button
                                type="button"
                                onClick={() => copyText("Username", s.username)}
                                className="text-teal-600 hover:text-teal-800 dark:hover:text-teal-200"
                                title="Salin Username"
                              >
                                <Copy className="h-3 w-3" />
                              </button>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3">
                            <div className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2 py-1 font-mono text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                              <span>{revealed !== undefined ? revealed : s.passwordMasked || "•••••••••••"}</span>
                              <button
                                type="button"
                                disabled={revealingId === s.id}
                                onClick={() => toggleRevealPassword(s)}
                                className="text-slate-500 hover:text-slate-900 dark:hover:text-white"
                                title={revealed !== undefined ? "Sembunyikan Password" : "Lihat Password"}
                              >
                                {revealed !== undefined ? (
                                  <EyeOff className="h-3.5 w-3.5" />
                                ) : (
                                  <Eye className="h-3.5 w-3.5" />
                                )}
                              </button>
                              {revealed !== undefined ? (
                                <button
                                  type="button"
                                  onClick={() => copyText("Password", revealed)}
                                  className="text-teal-600 hover:text-teal-800 dark:hover:text-teal-200"
                                  title="Salin Password"
                                >
                                  <Copy className="h-3 w-3" />
                                </button>
                              ) : null}
                            </div>
                          </td>
                          <td className="tabular-nums whitespace-nowrap px-3 py-3 font-mono">
                            {ipUrl ? (
                              <a
                                href={ipUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-700 hover:bg-sky-200 dark:bg-sky-500/20 dark:text-sky-300"
                              >
                                {s.activeIp || s.staticIp}
                                <ExternalLink className="h-2.5 w-2.5" />
                              </a>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                            <div className="mt-0.5 text-[11px] text-slate-500">
                              {s.activeMac || s.macAddress || "-"}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3">
                            <div className="font-medium">{s.nas.name}</div>
                            <div className="text-[11px] text-slate-500">{s.addressList || "-"}</div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3">
                            <div>{s.region?.name || "Pusat"}</div>
                            <div className="text-[11px] text-slate-500">
                              {s.mitra?.name || "SYSTEM"}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <StatusBadge tone={statusTone(s.status)}>{s.status}</StatusBadge>
                          </td>
                          <td className="whitespace-nowrap bg-white px-3 py-3 text-right lg:sticky lg:right-0 lg:shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.08)] dark:bg-slate-900">
                            <div className="inline-flex justify-end gap-1">
                              <Button
                                size="sm"
                                variant={s.status === "ISOLATED" ? "primary" : "danger"}
                                onClick={() => handleIsolateToggle(s)}
                                title={s.status === "ISOLATED" ? "Buka Isolir" : "Isolir"}
                              >
                                {s.status === "ISOLATED" ? (
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                ) : (
                                  <Ban className="h-3.5 w-3.5" />
                                )}
                              </Button>
                              <Button size="sm" variant="secondary" onClick={() => openEdit(s)} title="Edit">
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => handlePrintStickers([s])}
                                title="Print Stiker ONT"
                              >
                                <Printer className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  setStopTarget(s);
                                  setStopReason("Berhenti atas permintaan");
                                }}
                                title="Stop Langganan"
                              >
                                <StopCircle className="h-3.5 w-3.5 text-amber-500" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setDeleteTarget(s)}
                                title="Hapus"
                              >
                                <Trash2 className="h-4 w-4 text-rose-500" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <span className="tabular-nums">
                  Menampilkan {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, processedRows.length)}{" "}
                  dari {processedRows.length} pelanggan
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Sebelumnya
                  </Button>
                  <span className="tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                    Hal {safePage} / {totalPages}
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Berikutnya
                  </Button>
                </div>
              </div>
            </>
          )}
        </Surface>
      </div>

      {/* Modal Tambah / Edit Langganan Lengkap */}
      <Modal
        open={formOpen}
        title={editId ? "Edit Data Pelanggan & Kredensial RADIUS" : "Tambah Pelanggan Langganan"}
        onClose={() => setFormOpen(false)}
        wide
      >
        <form onSubmit={handleSave} className="space-y-5">
          <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <div className="text-xs font-bold uppercase text-teal-600">1. Data Pelanggan &amp; Lokasi</div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label="Nama Pelanggan *"
                value={form.customerName}
                onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                required
              />
              <Input
                label="No. WhatsApp *"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                required
              />
              <div className="space-y-1.5">
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <Select
                      label="Wilayah"
                      value={form.regionId}
                      onChange={(e) => setForm({ ...form, regionId: e.target.value })}
                    >
                      <option value="">-- Pilih Wilayah --</option>
                      {regions.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-10 shrink-0"
                    onClick={() => setQuickRegionOpen((v) => !v)}
                    title="Tambah Wilayah Baru"
                  >
                    <Plus className="h-3.5 w-3.5" /> Wilayah
                  </Button>
                </div>
                {quickRegionOpen ? (
                  <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-700 dark:bg-slate-900">
                    <input
                      type="text"
                      value={quickRegionName}
                      onChange={(e) => setQuickRegionName(e.target.value)}
                      placeholder="Nama wilayah baru..."
                      className="h-8 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={quickRegionBusy}
                      onClick={async () => {
                        const clean = quickRegionName.trim();
                        if (!clean) return;
                        setQuickRegionBusy(true);
                        try {
                          const created = await apiFetch<{ id: string; name: string }>("/api/regions", {
                            method: "POST",
                            body: JSON.stringify({ name: clean })
                          });
                          setRegions((prev) =>
                            [...prev, created].sort((a, b) => a.name.localeCompare(b.name, "id"))
                          );
                          setForm((f) => ({ ...f, regionId: created.id }));
                          setQuickRegionName("");
                          setQuickRegionOpen(false);
                          setNotice({ type: "success", message: `Wilayah "${created.name}" ditambahkan.` });
                        } catch (err) {
                          setNotice({
                            type: "error",
                            message: err instanceof Error ? err.message : "Gagal menambah wilayah"
                          });
                        } finally {
                          setQuickRegionBusy(false);
                        }
                      }}
                    >
                      {quickRegionBusy ? "..." : "Simpan"}
                    </Button>
                  </div>
                ) : null}
              </div>
              <Select
                label="Mitra / Reseller (Opsional)"
                value={form.mitraId}
                onChange={(e) => setForm({ ...form, mitraId: e.target.value })}
              >
                <option value="">-- SYSTEM (Pusat) --</option>
                {mitras.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex gap-2">
              <div className="flex-1">
                <Input
                  label="Titik Koordinat GPS (lat, lng)"
                  placeholder="-5.147665, 119.432732"
                  value={form.coordinates}
                  onChange={(e) => setForm({ ...form, coordinates: e.target.value })}
                />
              </div>
              <div className="pt-6">
                <Button type="button" variant="secondary" onClick={() => setPickerOpen(true)}>
                  <MapPin className="h-4 w-4" /> Pilih di Peta
                </Button>
              </div>
            </div>
            <Input
              label="Alamat Pemasangan *"
              value={form.installAddress}
              onChange={(e) => setForm({ ...form, installAddress: e.target.value })}
              required
            />
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <div className="text-xs font-bold uppercase text-teal-600">
              2. Internet, Kredensial PPPoE &amp; Hardware
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Select
                label="Router NAS *"
                value={form.nasId}
                onChange={(e) => setForm({ ...form, nasId: e.target.value })}
                required
              >
                {routers.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
              <Select
                label="Profile Langganan *"
                value={form.profileId}
                onChange={(e) => setForm({ ...form, profileId: e.target.value })}
                required
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({fmtRp(p.price)})
                  </option>
                ))}
              </Select>
              <Select
                label="Kategori Layanan *"
                value={form.serviceCategory}
                onChange={(e) => setForm({ ...form, serviceCategory: e.target.value })}
              >
                <option value="PPP">PPP / PPPoE</option>
                <option value="DHCP">DHCP</option>
                <option value="HOTSPOT">Hotspot</option>
              </Select>
            </div>

            {editId && originalProfileId && form.profileId !== originalProfileId ? (
              <div className="space-y-3 rounded-xl border border-teal-200 bg-teal-50/60 p-4 text-xs dark:border-teal-800/70 dark:bg-teal-950/30">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                    <span>Simulasi Upgrade / Downgrade Paket (Prorata Pertengahan Bulan)</span>
                  </div>
                  {planPreview ? (
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        planPreview.prorata.changeType === "UPGRADE"
                          ? "bg-emerald-600 text-white"
                          : planPreview.prorata.changeType === "DOWNGRADE"
                            ? "bg-amber-600 text-white"
                            : "bg-slate-600 text-white"
                      }`}
                    >
                      {planPreview.prorata.changeType === "UPGRADE"
                        ? "UPGRADE PAKET"
                        : planPreview.prorata.changeType === "DOWNGRADE"
                          ? "DOWNGRADE PAKET"
                          : "GANTI PAKET (HARGA SAMA)"}
                    </span>
                  ) : null}
                </div>

                {planPreviewLoading ? (
                  <p className="text-slate-500">Menghitung estimasi prorata...</p>
                ) : planPreview ? (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900">
                      <div>
                        <div className="text-[11px] text-slate-500">Paket Lama → Baru</div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {planPreview.oldProfile.name} ({fmtRp(planPreview.oldProfile.price)}) →{" "}
                          {planPreview.newProfile.name} ({fmtRp(planPreview.newProfile.price)})
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">Sisa Masa Aktif Siklus</div>
                        <div className="tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {planPreview.prorata.remainingDays} / {planPreview.prorata.totalDays} hari
                          <span className="ml-1 font-normal text-slate-500">
                            (s/d {fmtDate(planPreview.prorata.cycleEnd)})
                          </span>
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">Nilai Sisa Lama vs Baru</div>
                        <div className="tabular-nums font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {fmtRp(planPreview.prorata.oldRemainingValue)} → {fmtRp(planPreview.prorata.newRemainingValue)}
                        </div>
                      </div>
                    </div>

                    {planPreview.prorata.changeType === "UPGRADE" && planPreview.prorata.prorataSubtotal > 0 ? (
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                        Selisih Prorata Upgrade: <strong className="tabular-nums">+{fmtRp(planPreview.prorata.prorataSubtotal)}</strong>
                        {planPreview.prorata.ppnAmount > 0 ? (
                          <span> + PPN ({planPreview.ppnRate}%): <strong>{fmtRp(planPreview.prorata.ppnAmount)}</strong></span>
                        ) : null}
                        {" "}→ Total Tagihan Prorata: <strong className="tabular-nums">{fmtRp(planPreview.prorata.prorataTotal)}</strong>
                      </div>
                    ) : planPreview.prorata.changeType === "DOWNGRADE" && planPreview.prorata.prorataSubtotal < 0 ? (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                        Kredit Prorata Downgrade: <strong className="tabular-nums">{fmtRp(Math.abs(planPreview.prorata.prorataSubtotal))}</strong>{" "}
                        {planPreview.openInvoice
                          ? `(otomatis memotong tagihan UNPAID ${planPreview.openInvoice.invoiceNumber})`
                          : "(otomatis masuk ke Saldo Dompet Pelanggan)"}
                      </div>
                    ) : (
                      <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                        Tidak ada selisih tagihan prorata untuk sisa masa aktif saat ini.
                      </div>
                    )}
                  </div>
                ) : null}

                <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                  <Select
                    label="Mode Penagihan Perubahan Paket"
                    value={planChangeMode}
                    onChange={(e) =>
                      setPlanChangeMode(e.target.value as "PRORATA_NOW" | "NEXT_CYCLE_ONLY" | "FULL_NEW_INVOICE")
                    }
                  >
                    <option value="PRORATA_NOW">Hitung Prorata Pertengahan Bulan (Rekomendasi)</option>
                    <option value="NEXT_CYCLE_ONLY">Berlaku Siklus Berikutnya (Tanpa Invoice Sekarang)</option>
                    <option value="FULL_NEW_INVOICE">Tagihan Penuh Paket Baru &amp; Reset Masa Aktif</option>
                  </Select>
                  <div className="flex flex-col justify-center gap-2 pt-2">
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={sendCoaOnProfileChange}
                        onChange={(e) => setSendCoaOnProfileChange(e.target.checked)}
                      />
                      Disconnect CoA MikroTik sekarang agar speed baru langsung aktif
                    </label>
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={sendWaOnProfileChange}
                        onChange={(e) => setSendWaOnProfileChange(e.target.checked)}
                      />
                      Kirim notifikasi WhatsApp perubahan paket ke pelanggan
                    </label>
                  </div>
                </div>
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <Input
                    label="Username Internet *"
                    value={form.username}
                    onChange={(e) => setForm({ ...form, username: e.target.value })}
                    required
                  />
                </div>
                {billingCfg.usernameSuffix ? (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        username: prev.username.endsWith(billingCfg.usernameSuffix)
                          ? prev.username
                          : `${prev.username}${billingCfg.usernameSuffix}`
                      }))
                    }
                    title="Tambahkan suffix default"
                  >
                    +Suffix
                  </Button>
                ) : null}
              </div>

              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <Input
                    label={editId ? "Password Internet *" : "Password Internet *"}
                    type={showFormPass ? "text" : "password"}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    required={!editId}
                    placeholder={editId ? "Kosongkan jika tidak diubah" : "Minimal 4 karakter"}
                  />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setShowFormPass((s) => !s)}
                  title={showFormPass ? "Sembunyikan" : "Tampilkan"}
                >
                  {showFormPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setShowFormPass(true);
                    setForm((prev) => ({ ...prev, password: generateStrongSecret(10) }));
                  }}
                  title="Generate password acak"
                >
                  <Sparkles className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Input
                label="IP Statis (Opsional)"
                placeholder="Kosongkan jika dinamis"
                value={form.staticIp}
                onChange={(e) => setForm({ ...form, staticIp: e.target.value })}
              />
              <Input
                label="MAC Address"
                placeholder="AA:BB:CC:DD:EE:FF"
                value={form.macAddress}
                onChange={(e) => setForm({ ...form, macAddress: e.target.value })}
              />
              <Input
                label="Address-List MikroTik"
                value={form.addressList}
                onChange={(e) => setForm({ ...form, addressList: e.target.value })}
              />
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <div className="text-xs font-bold uppercase text-teal-600">3. Aturan Billing</div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <Select
                label="Siklus Tagihan"
                value={form.billingCycle}
                onChange={(e) => setForm({ ...form, billingCycle: e.target.value })}
              >
                <option value="SIKLUS_TETAP">Siklus Tetap</option>
                <option value="SIKLUS_PROFILE">Siklus Profile</option>
                <option value="SIKLUS_BULAN">Siklus Bulan</option>
              </Select>
              <Select
                label="Jenis Tagihan"
                value={form.billingType}
                onChange={(e) => setForm({ ...form, billingType: e.target.value })}
              >
                <option value="PASCABAYAR">Pascabayar</option>
                <option value="PRABAYAR">Prabayar</option>
              </Select>
              <Input
                label="Tanggal Mulai Aktif"
                type="date"
                value={form.activeDate}
                onChange={(e) => setForm({ ...form, activeDate: e.target.value })}
              />
              <Input
                label="Kode Unik (0–5000)"
                type="number"
                min={0}
                max={5000}
                value={form.uniqueCode}
                onChange={(e) => setForm({ ...form, uniqueCode: e.target.value })}
              />
            </div>
            <Input
              label="Catatan"
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
            />
            <div className="flex flex-wrap gap-5 pt-1 text-sm">
              {!editId ? (
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.applyProrata}
                    onChange={(e) => setForm({ ...form, applyProrata: e.target.checked })}
                  />
                  Hitung Prorata
                </label>
              ) : null}
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.applyPpn}
                  onChange={(e) => setForm({ ...form, applyPpn: e.target.checked })}
                />
                Kenakan PPN
              </label>
              {!editId ? (
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.generateFirstInvoice}
                    onChange={(e) =>
                      setForm({ ...form, generateFirstInvoice: e.target.checked })
                    }
                  />
                  Terbitkan Invoice Perdana
                </label>
              ) : null}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button type="submit">
              {editId ? "Simpan Perubahan" : "Daftarkan & Sync RADIUS"}
            </Button>
          </div>
        </form>
      </Modal>

      <MapPickerModal
        open={pickerOpen}
        initialCoords={form.coordinates}
        onClose={() => setPickerOpen(false)}
        onSelect={(coords) => setForm((f) => ({ ...f, coordinates: coords }))}
      />

      {/* Modal Export Secret MikroTik */}
      <Modal
        open={!!secretModal}
        title={`Export Secret MikroTik (${secretModal?.count ?? 0} Akun)`}
        onClose={() => setSecretModal(null)}
        wide
      >
        <div className="space-y-4">
          <pre className="max-h-80 overflow-auto rounded-xl bg-slate-950 p-4 font-mono text-xs text-emerald-300">
            {secretModal?.script}
          </pre>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => secretModal && copyText("Script Secret", secretModal.script)}
            >
              <Copy className="h-4 w-4" /> Salin Script
            </Button>
            <Button
              type="button"
              onClick={() => {
                if (!secretModal) return;
                const blob = new Blob([secretModal.script], { type: "text/plain" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = "ppp-secrets.rsc";
                a.click();
                URL.revokeObjectURL(url);
              }}
            >
              <Download className="h-4 w-4" /> Download .rsc
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal Aksi Massal */}
      <Modal
        open={!!bulkModal}
        title={bulkModal?.title || "Aksi Massal"}
        onClose={() => setBulkModal(null)}
      >
        {bulkModal ? (
          <div className="space-y-4">
            {bulkModal.action === "DELETE" ? (
              <BannerNotice
                type="error"
                message={`Anda akan menghapus permanen ${selectedIds.length} pelanggan terpilih beserta seluruh invoice-nya!`}
              />
            ) : bulkModal.action === "CHANGE_REGION" ? (
              <Select
                label="Pilih Wilayah Baru"
                value={bulkModal.value}
                onChange={(e) => setBulkModal({ ...bulkModal, value: e.target.value })}
              >
                <option value="">-- Pusat --</option>
                {regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
            ) : bulkModal.action === "CHANGE_ROUTER" ? (
              <Select
                label="Pilih Router NAS Tujuan"
                value={bulkModal.value}
                onChange={(e) => setBulkModal({ ...bulkModal, value: e.target.value })}
              >
                {routers.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
            ) : bulkModal.action === "SET_ADDRESS_LIST" ? (
              <Input
                label="Nama Address-List MikroTik (kosongkan untuk hapus)"
                value={bulkModal.value}
                onChange={(e) => setBulkModal({ ...bulkModal, value: e.target.value })}
              />
            ) : bulkModal.action === "CHANGE_CYCLE" ? (
              <Select
                label="Siklus Tagihan Baru"
                value={bulkModal.value}
                onChange={(e) => setBulkModal({ ...bulkModal, value: e.target.value })}
              >
                <option value="SIKLUS_TETAP">Siklus Tetap</option>
                <option value="SIKLUS_PROFILE">Siklus Profile</option>
                <option value="SIKLUS_BULAN">Siklus Bulan</option>
              </Select>
            ) : bulkModal.action === "CHANGE_BILLING_TYPE" ? (
              <Select
                label="Jenis Tagihan Baru"
                value={bulkModal.value}
                onChange={(e) => setBulkModal({ ...bulkModal, value: e.target.value })}
              >
                <option value="PASCABAYAR">Pascabayar</option>
                <option value="PRABAYAR">Prabayar</option>
              </Select>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setBulkModal(null)}>
                Batal
              </Button>
              <Button
                type="button"
                variant={bulkModal.action === "DELETE" ? "danger" : "primary"}
                onClick={() => executeBulkAction(bulkModal.action, bulkModal.value)}
              >
                Terapkan ke {selectedIds.length} Pelanggan
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Modal Stop Langganan */}
      <Modal
        open={!!stopTarget}
        title={`Stop Langganan — ${stopTarget?.customer.name || ""}`}
        onClose={() => setStopTarget(null)}
      >
        <form onSubmit={confirmStop} className="space-y-4">
          <Input
            label="Alasan Berhenti"
            value={stopReason}
            onChange={(e) => setStopReason(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setStopTarget(null)}>
              Batal
            </Button>
            <Button type="submit" variant="danger">
              Konfirmasi Stop
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Hapus Satu Pelanggan */}
      <Modal
        open={!!deleteTarget}
        title="Hapus Pelanggan Permanen"
        onClose={() => setDeleteTarget(null)}
      >
        <div className="space-y-4">
          <BannerNotice
            type="error"
            message={`Hapus permanen pelanggan ${deleteTarget?.customer.name || ""} (${deleteTarget?.username || ""}) beserta seluruh invoicenya?`}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDeleteTarget(null)}>
              Batal
            </Button>
            <Button type="button" variant="danger" onClick={confirmDeleteSingle}>
              Hapus Permanen
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal SET BILLING Global */}
      <Modal
        open={billingOpen}
        title="SET BILLING — Aturan Billing Global"
        onClose={() => setBillingOpen(false)}
        wide
      >
        <form onSubmit={handleSaveBillingSetting} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Jenis Tagihan Default"
              value={billingCfg.defaultBillingType}
              onChange={(e) =>
                setBillingCfg({ ...billingCfg, defaultBillingType: e.target.value })
              }
            >
              <option value="PASCABAYAR">Pascabayar</option>
              <option value="PRABAYAR">Prabayar</option>
            </Select>
            <Select
              label="Siklus Tagihan Default"
              value={billingCfg.defaultCycle}
              onChange={(e) => setBillingCfg({ ...billingCfg, defaultCycle: e.target.value })}
            >
              <option value="SIKLUS_TETAP">Siklus Tetap</option>
              <option value="SIKLUS_PROFILE">Siklus Profile</option>
              <option value="SIKLUS_BULAN">Siklus Bulan</option>
            </Select>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input
              label="Tgl Isolir Siklus Bulan (3–25)"
              type="number"
              min={3}
              max={25}
              value={billingCfg.monthlyIsolateDay}
              onChange={(e) =>
                setBillingCfg({ ...billingCfg, monthlyIsolateDay: Number(e.target.value) })
              }
            />
            <Input
              label="Terbit Invoice (H-berapa)"
              type="number"
              min={1}
              max={30}
              value={billingCfg.invoiceDaysBefore}
              onChange={(e) =>
                setBillingCfg({ ...billingCfg, invoiceDaysBefore: Number(e.target.value) })
              }
            />
            <Input
              label="Jam Isolir (WITA)"
              value={billingCfg.isolateHour}
              onChange={(e) => setBillingCfg({ ...billingCfg, isolateHour: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Perpanjangan Invoice Suspended"
              value={billingCfg.suspendedExtensionMode}
              onChange={(e) =>
                setBillingCfg({ ...billingCfg, suspendedExtensionMode: e.target.value })
              }
            >
              <option value="FROM_PAYMENT_DATE">Sambung dari Tanggal Bayar</option>
              <option value="FROM_ISOLATE_DATE">Sambung dari Tanggal Isolir</option>
            </Select>
            <Select
              label="Pengaturan PPN"
              value={billingCfg.ppnMode}
              onChange={(e) => setBillingCfg({ ...billingCfg, ppnMode: e.target.value })}
            >
              <option value="OPTIONAL">Pilihan Ya/Tidak</option>
              <option value="ALL_TAX">Semua Wajib PPN</option>
              <option value="NO_TAX">Semua Tanpa PPN</option>
            </Select>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Tarif PPN (%)"
              type="number"
              value={billingCfg.ppnRate}
              onChange={(e) => setBillingCfg({ ...billingCfg, ppnRate: Number(e.target.value) })}
            />
            <Input
              label="Suffix Username Internet"
              value={billingCfg.usernameSuffix}
              onChange={(e) =>
                setBillingCfg({ ...billingCfg, usernameSuffix: e.target.value })
              }
            />
          </div>
          <div className="flex flex-wrap gap-5 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={billingCfg.enableProrata}
                onChange={(e) =>
                  setBillingCfg({ ...billingCfg, enableProrata: e.target.checked })
                }
              />
              Aktifkan Prorata Otomatis
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={billingCfg.autoDeductMitraRecurring}
                onChange={(e) =>
                  setBillingCfg({ ...billingCfg, autoDeductMitraRecurring: e.target.checked })
                }
              />
              Potong Saldo Mitra Recurring
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setBillingOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Simpan Aturan Billing</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
