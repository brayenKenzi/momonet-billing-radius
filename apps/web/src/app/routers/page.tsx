"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Code2,
  Copy,
  HelpCircle,
  Network,
  Pencil,
  Plus,
  RefreshCw,
  Route,
  Router as RouterIcon,
  ShieldAlert,
  Sparkles,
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
import { apiFetch } from "@/lib/api";

interface RouterIpPlan {
  inputCidr: string;
  activeNetworkCidr: string;
  activeNetmask: string;
  activeBroadcast: string;
  activeHostCount: number;
  activeGateway: string;
  activeRange: string;
  isolirNetworkCidr: string;
  isolirNetmask: string;
  isolirBroadcast: string;
  isolirGateway: string;
  isolirRange: string;
}

interface NasRow {
  id: string;
  name: string;
  connectionType: string;
  ipAddress: string;
  coaPort: number;
  routerOsVersion: string;
  snmpCommunity: string | null;
  snmpPort: number;
  snmpStatus: string | null;
  snmpIdentity: string | null;
  snmpModel: string | null;
  snmpRosVersion: string | null;
  snmpCpuLoad: number | null;
  snmpMemUsedPct: number | null;
  snmpUptime: string | null;
  snmpActivePppoe: number | null;
  snmpLastCheckedAt: string | null;
  vpnUsername: string | null;
  vpnProtocol: string | null;
  hasVpnCredentials: boolean;
  activeCidr: string;
  isolirAction: string;
  natMode: string;
  onlineCount: number;
  ipPlan: RouterIpPlan;
  isActive: boolean;
  description: string | null;
}

interface SnmpDetailModalState {
  router: NasRow;
  detail: {
    ok: boolean;
    identity: string | null;
    model: string | null;
    rosVersion: string | null;
    uptime: string | null;
    cpuLoad: number | null;
    memUsedPct: number | null;
    activePppoe: number | null;
    interfaces: Array<{
      index: string;
      name: string;
      type: string;
      operStatus: "UP" | "DOWN";
      inBytes: number;
      outBytes: number;
    }>;
    error?: string;
  } | null;
}

function isExternalType(conn: string): boolean {
  return ["VPN_RADIUS", "VPN_WIREGUARD", "L2TP", "SSTP", "OVPN"].includes(conn);
}

function formatBytesShort(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

export default function RoutersPage() {
  const [rows, setRows] = useState<NasRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncingSnmp, setSyncingSnmp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [livePlan, setLivePlan] = useState<RouterIpPlan | null>(null);

  // Script Generator Modal
  const [scriptOpen, setScriptOpen] = useState(false);
  const [scriptRouter, setScriptRouter] = useState<NasRow | null>(null);
  const [scriptOpts, setScriptOpts] = useState({
    routeros: "v7",
    nat: "MASQUERADE",
    service: "PPPOE_HOTSPOT",
    vpn: "OVPN",
    isolir: "WEBPROXY",
    cidr: "10.200.192.1/20"
  });
  const [scriptText, setScriptText] = useState("");
  const [scriptPlan, setScriptPlan] = useState<RouterIpPlan | null>(null);
  const [scriptLoading, setScriptLoading] = useState(false);

  // SNMP Detail Modal
  const [snmpModal, setSnmpModal] = useState<SnmpDetailModalState | null>(null);
  const [snmpDetailLoading, setSnmpDetailLoading] = useState(false);

  // Static Routing, Remote ONT Routes & Tips Modals
  const [sRoutingOpen, setSRoutingOpen] = useState(false);
  const [gatewayIp, setGatewayIp] = useState("192.168.1.1");
  const [sRoutingScript, setSRoutingScript] = useState("");
  const [ontRoutesOpen, setOntRoutesOpen] = useState(false);
  const [ontRoutesScript, setOntRoutesScript] = useState("");
  const [ontSites, setOntSites] = useState<Array<RouterIpPlan & { name: string; ipAddress: string; isActive: boolean }>>([]);
  const [subnetPrefix, setSubnetPrefix] = useState("20");
  const [autoSegmentBusy, setAutoSegmentBusy] = useState(false);
  const [triedCidrs, setTriedCidrs] = useState<string[]>([]);
  const [tipsOpen, setTipsOpen] = useState(false);

  const [form, setForm] = useState({
    name: "",
    connectionType: "VPN_RADIUS",
    ipAddress: "",
    secret: "",
    coaPort: "3799",
    routerOsVersion: "v7",
    snmpCommunity: "public",
    snmpPort: "161",
    vpnProtocol: "OVPN",
    activeCidr: "10.200.192.1/20",
    isolirAction: "WEBPROXY",
    natMode: "MASQUERADE",
    isActive: true,
    description: ""
  });

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await apiFetch<NasRow[]>("/api/routers"));
      setSelectedIds([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat router");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  // Kalkulator IP Active vs Isolir live saat mengetik CIDR di modal Tambah/Edit
  useEffect(() => {
    if (!modalOpen) return;
    const t = setTimeout(() => {
      apiFetch<RouterIpPlan>(`/api/routers/ip-plan?cidr=${encodeURIComponent(form.activeCidr || "10.200.192.1/20")}`)
        .then(setLivePlan)
        .catch(() => null);
    }, 200);
    return () => clearTimeout(t);
  }, [modalOpen, form.activeCidr]);

  const handlePickNextCidr = async (prefix = subnetPrefix, resetTried = false) => {
    setAutoSegmentBusy(true);
    try {
      const nextExclude = resetTried
        ? []
        : Array.from(new Set([...triedCidrs, ...(form.activeCidr.trim() ? [form.activeCidr.trim()] : [])]));
      const qs = new URLSearchParams({ prefix });
      if (nextExclude.length > 0) qs.set("exclude", nextExclude.join(","));
      const next = await apiFetch<{ cidr: string; ipPlan: RouterIpPlan }>(
        `/api/routers/next-cidr?${qs.toString()}`
      );
      setForm((prev) => ({ ...prev, activeCidr: next.cidr }));
      setLivePlan(next.ipPlan);
      setTriedCidrs(resetTried ? [next.cidr] : [...nextExclude, next.cidr]);
    } catch (err) {
      setNotice({
        type: "error",
        message: err instanceof Error ? err.message : "Gagal mencari segment IP bebas"
      });
    } finally {
      setAutoSegmentBusy(false);
    }
  };

  const openAdd = () => {
    setEditId(null);
    setSubnetPrefix("20");
    setTriedCidrs([]);
    setForm({
      name: "",
      connectionType: "VPN_RADIUS",
      ipAddress: "",
      secret: "",
      coaPort: "3799",
      routerOsVersion: "v7",
      snmpCommunity: "public",
      snmpPort: "161",
      vpnProtocol: "OVPN",
      activeCidr: "",
      isolirAction: "WEBPROXY",
      natMode: "MASQUERADE",
      isActive: true,
      description: ""
    });
    setModalOpen(true);
    apiFetch<{ cidr: string; ipPlan: RouterIpPlan }>("/api/routers/next-cidr?prefix=20")
      .then((res) => {
        setForm((prev) => ({ ...prev, activeCidr: res.cidr }));
        setLivePlan(res.ipPlan);
      })
      .catch(() => null);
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
      snmpPort: String(r.snmpPort || 161),
      vpnProtocol: r.vpnProtocol || "OVPN",
      activeCidr: r.activeCidr || "10.200.192.1/20",
      isolirAction: r.isolirAction || "WEBPROXY",
      natMode: r.natMode || "MASQUERADE",
      isActive: r.isActive,
      description: r.description || ""
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    try {
      const external = isExternalType(form.connectionType);
      const payload = {
        ...form,
        ipAddress: external && !form.ipAddress.trim() ? undefined : form.ipAddress.trim(),
        coaPort: Number(form.coaPort),
        snmpPort: Number(form.snmpPort || 161),
        secret: form.secret.trim() ? form.secret : undefined
      };
      if (editId) {
        await apiFetch(`/api/routers/${editId}`, { method: "PUT", body: JSON.stringify(payload) });
        setNotice({ type: "success", message: "Router MikroTik diperbarui & disinkronkan ke RADIUS." });
      } else {
        const res = await apiFetch<NasRow>("/api/routers", { method: "POST", body: JSON.stringify(payload) });
        setNotice({
          type: "success",
          message: external
            ? `Router luar LAN ditambahkan. IP Tunnel otomatis: ${res.ipAddress} (Pool Active ${res.ipPlan.activeNetworkCidr} · Isolir ${res.ipPlan.isolirNetworkCidr}).`
            : `Router ${res.name} (${res.ipAddress}) ditambahkan & disinkronkan ke RADIUS.`
        });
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

  const fetchScriptForOptions = async (router: NasRow, opts: typeof scriptOpts) => {
    setScriptLoading(true);
    try {
      const qs = new URLSearchParams(opts).toString();
      const res = await apiFetch<{ router: string; script: string; ipPlan: RouterIpPlan }>(
        `/api/routers/${router.id}/script?${qs}`
      );
      setScriptText(res.script);
      setScriptPlan(res.ipPlan);
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal memuat script" });
    } finally {
      setScriptLoading(false);
    }
  };

  const handleShowScript = async (row: NasRow) => {
    const initialOpts = {
      routeros: row.routerOsVersion || "v7",
      nat: row.natMode || "MASQUERADE",
      service: "PPPOE_HOTSPOT",
      vpn: row.vpnProtocol || "OVPN",
      isolir: row.isolirAction || "WEBPROXY",
      cidr: row.activeCidr || "10.200.192.1/20"
    };
    setScriptRouter(row);
    setScriptOpts(initialOpts);
    setScriptOpen(true);
    await fetchScriptForOptions(row, initialOpts);
  };

  const handleOpenSnmpModal = async (row: NasRow) => {
    setSnmpModal({ router: row, detail: null });
    setSnmpDetailLoading(true);
    try {
      const res = await apiFetch<{
        router: NasRow;
        detail: NonNullable<SnmpDetailModalState["detail"]>;
      }>(`/api/routers/${row.id}/snmp?detail=1`, { method: "POST" });
      setSnmpModal({ router: { ...row, ...res.router }, detail: res.detail });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal memeriksa SNMP router" });
    } finally {
      setSnmpDetailLoading(false);
    }
  };

  const handleSyncAllSnmp = async () => {
    setSyncingSnmp(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ total: number; connected: number; disconnected: number }>(
        "/api/routers/snmp-sync-all",
        { method: "POST" }
      );
      setNotice({
        type: "success",
        message: `Sinkronisasi SNMP selesai: ${res.connected}/${res.total} router terhubung.`
      });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal sinkron SNMP" });
    } finally {
      setSyncingSnmp(false);
    }
  };

  const handleOpenStaticRouting = async () => {
    setSRoutingOpen(true);
    const res = await apiFetch<{ script: string }>(
      `/api/routers/static-routing-script?gateway=${encodeURIComponent(gatewayIp)}`
    );
    setSRoutingScript(res.script);
  };

  const handleOpenOntRoutes = async () => {
    setOntRoutesOpen(true);
    try {
      const res = await apiFetch<{
        script: string;
        sites: Array<RouterIpPlan & { name: string; ipAddress: string; isActive: boolean }>;
      }>("/api/routers/remote-ont-routes");
      setOntRoutesScript(res.script);
      setOntSites(res.sites);
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal memuat rute ONT" });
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

  const externalMode = useMemo(() => isExternalType(form.connectionType), [form.connectionType]);

  return (
    <AppShell
      title="Router & Server NAS"
      subtitle="Kelola router LAN & luar jaringan LAN otomatis, pembagian IP Active vs Isolir, auto-redirect halaman isolir, serta sinkronisasi SNMP MikroTik."
      actions={
        <>
          <Button variant="secondary" onClick={handleSyncAllSnmp} disabled={syncingSnmp}>
            <RefreshCw className={`h-4 w-4 ${syncingSnmp ? "animate-spin" : ""}`} /> Sync SNMP
          </Button>
          <Button variant="secondary" onClick={handleOpenOntRoutes}>
            <Network className="h-4 w-4" /> Route Remote ONT
          </Button>
          <Button variant="secondary" onClick={handleOpenStaticRouting}>
            <Route className="h-4 w-4" /> S.Routing
          </Button>
          <Link
            href="/isolir"
            target="_blank"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <ShieldAlert className="h-3.5 w-3.5 text-rose-500" /> Halaman Isolir
          </Link>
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
              description="Tambahkan router LAN atau router luar jaringan LAN (VPN otomatis) agar autentikasi, CoA isolir, dan SNMP berjalan terpadu."
              action={<Button onClick={openAdd}><Plus className="h-4 w-4" /> Tambah Router</Button>}
            />
          ) : (
            <>
              {(() => {
                const selectedRows = rows.filter((r) => selectedIds.includes(r.id));
                const selectedSingle = selectedRows.length === 1 ? selectedRows[0] : null;
                return (
                  <SelectionActionBar
                    count={selectedIds.length}
                    label="router dipilih"
                    singleName={selectedSingle ? `${selectedSingle.name} (${selectedSingle.ipAddress})` : null}
                    onClear={() => setSelectedIds([])}
                  >
                    {selectedSingle ? (
                      <>
                        <Button size="sm" variant="secondary" onClick={() => openEdit(selectedSingle)}>
                          <Pencil className="h-3.5 w-3.5" /> Edit
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => void handleShowScript(selectedSingle)}>
                          <Code2 className="h-3.5 w-3.5" /> Script
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => void handleDelete(selectedSingle)}>
                          <Trash2 className="h-3.5 w-3.5" /> Hapus
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={async () => {
                          if (!confirm(`Hapus ${selectedRows.length} router terpilih?`)) return;
                          for (const rt of selectedRows) {
                            await apiFetch(`/api/routers/${rt.id}`, { method: "DELETE" });
                          }
                          setNotice({ type: "success", message: `${selectedRows.length} router dihapus.` });
                          await load();
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Hapus ({selectedIds.length})
                      </Button>
                    )}
                  </SelectionActionBar>
                );
              })()}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-3">
                        <input
                          type="checkbox"
                          checked={rows.length > 0 && rows.every((r) => selectedIds.includes(r.id))}
                          onChange={() =>
                            setSelectedIds(
                              rows.length > 0 && rows.every((r) => selectedIds.includes(r.id))
                                ? []
                                : rows.map((r) => r.id)
                            )
                          }
                        />
                      </th>
                      <th className="px-4 py-3 font-semibold">Nama Router</th>
                      <th className="px-4 py-3 font-semibold">Tipe Koneksi</th>
                      <th className="px-4 py-3 font-semibold">IP NAS &amp; Pembagian IP</th>
                      <th className="px-4 py-3 font-semibold">Online</th>
                      <th className="px-4 py-3 font-semibold">Script</th>
                      <th className="px-4 py-3 font-semibold">SNMP MikroTik</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {rows.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-3 py-3.5">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(r.id)}
                            onChange={() =>
                              setSelectedIds((prev) =>
                                prev.includes(r.id) ? prev.filter((x) => x !== r.id) : [...prev, r.id]
                              )
                            }
                          />
                        </td>
                        <td className="px-4 py-3.5 font-semibold">
                          <div className="flex items-center gap-2">
                            <RouterIcon className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                            <div>
                              <button
                                type="button"
                                onClick={() => openEdit(r)}
                                className="text-left text-teal-700 hover:underline dark:text-teal-300"
                                title="Klik untuk edit router"
                              >
                                {r.name}
                              </button>
                              <div className="text-[11px] font-normal text-slate-400">
                                ROS {r.routerOsVersion.toUpperCase()} · {r.isolirAction}
                              </div>
                            </div>
                          </div>
                        </td>
                      <td className="px-4 py-3.5 text-xs">
                        <StatusBadge tone={isExternalType(r.connectionType) ? "sky" : "slate"}>
                          {r.connectionType}
                        </StatusBadge>
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">{r.ipAddress}</div>
                        <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
                          Active: {r.ipPlan.activeNetworkCidr}
                        </div>
                        <div className="text-[10px] text-rose-600 dark:text-rose-400">
                          Isolir: {r.ipPlan.isolirNetworkCidr}
                        </div>
                      </td>
                      <td className="tabular-nums px-4 py-3.5 text-xs">
                        <StatusBadge tone={r.onlineCount > 0 ? "emerald" : "slate"}>
                          {r.onlineCount} Sesi
                        </StatusBadge>
                      </td>
                      <td className="px-4 py-3.5">
                        <Button variant="secondary" size="sm" onClick={() => handleShowScript(r)}>
                          <Code2 className="h-3.5 w-3.5" /> Script
                        </Button>
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        <button
                          type="button"
                          onClick={() => handleOpenSnmpModal(r)}
                          className="text-left transition hover:opacity-80"
                          title="Klik untuk cek & lihat Dashboard SNMP MikroTik"
                        >
                          <StatusBadge
                            tone={
                              r.snmpStatus === "CONNECTED"
                                ? "emerald"
                                : r.snmpStatus === "DISCONNECTED"
                                  ? "rose"
                                  : "amber"
                            }
                          >
                            <Activity className="mr-1 inline h-3 w-3" />
                            {r.snmpStatus || "CEK SNMP"}
                          </StatusBadge>
                          {r.snmpStatus === "CONNECTED" ? (
                            <div className="mt-1 text-[10px] text-slate-500">
                              CPU {r.snmpCpuLoad ?? "-"}% · RAM {r.snmpMemUsedPct ?? "-"}% · PPP {r.snmpActivePppoe ?? "-"}
                            </div>
                          ) : null}
                        </button>
                      </td>
                      <td className="px-4 py-3.5">
                        <button type="button" onClick={() => toggleActive(r)} className="cursor-pointer">
                          <StatusBadge tone={r.isActive ? "emerald" : "slate"}>
                            {r.isActive ? "Aktif" : "Nonaktif"}
                          </StatusBadge>
                        </button>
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

      {/* Modal Tambah / Edit Router */}
      <Modal
        open={modalOpen}
        title={editId ? "Edit Router MikroTik" : "Tambah Router MikroTik"}
        onClose={() => setModalOpen(false)}
        wide
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Nama Router"
              placeholder="Contoh: CCR-PUSAT-01"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
            <Select
              label="Tipe Koneksi"
              value={form.connectionType}
              onChange={(e) => setForm({ ...form, connectionType: e.target.value })}
            >
              <option value="VPN_RADIUS">VPN RADIUS (Luar Jaringan LAN — IP Otomatis)</option>
              <option value="LAN_MGMT">LAN / VLAN Lokal</option>
              <option value="IP_PUBLIC">IP Public (Recommended jika ada IP Public)</option>
              <option value="OVPN">OpenVPN Tunnel (Luar LAN — IP Otomatis)</option>
              <option value="SSTP">SSTP Tunnel (Luar LAN — IP Otomatis)</option>
              <option value="L2TP">L2TP Tunnel (Luar LAN — IP Otomatis)</option>
            </Select>
          </div>

          {externalMode ? (
            <div className="rounded-xl border border-sky-200 bg-sky-50 p-3.5 text-xs text-sky-900 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-200">
              <strong>Mode Otomatis Luar Jaringan LAN Aktif:</strong> IP Tunnel VPN (<code>172.31.192.x</code>),
              username/password VPN, serta RADIUS Secret akan dibuat otomatis oleh sistem jika dikosongkan.
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {!externalMode || editId ? (
              <Input
                label={externalMode ? "IP Tunnel NAS (Otomatis)" : "IP Address NAS"}
                placeholder={externalMode ? "Terisi otomatis 172.31.192.x" : "Contoh: 10.0.1.2 atau IP Public"}
                value={form.ipAddress}
                onChange={(e) => setForm({ ...form, ipAddress: e.target.value })}
                required={!externalMode}
              />
            ) : null}
            <Input
              label={editId ? "RADIUS Secret (kosong = tetap)" : "RADIUS Secret (kosong = otomatis)"}
              placeholder="Generate acak otomatis jika kosong"
              value={form.secret}
              onChange={(e) => setForm({ ...form, secret: e.target.value })}
            />
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Segment IP Client Active (Unik Per Site — Anti Konflik Remote ONT)
                </label>
                <div className="flex gap-2">
                  <input
                    value={form.activeCidr}
                    onChange={(e) => setForm({ ...form, activeCidr: e.target.value })}
                    placeholder="Otomatis dialokasikan (misal 10.201.0.1/20)"
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={autoSegmentBusy}
                    onClick={() => void handlePickNextCidr(subnetPrefix)}
                  >
                    <Sparkles className={`h-3.5 w-3.5 text-teal-600 ${autoSegmentBusy ? "animate-spin" : ""}`} />{" "}
                    {autoSegmentBusy ? "Mencari..." : "Auto Segment"}
                  </Button>
                </div>
              </div>
              <Select
                label="Kapasitas IP Active"
                value={subnetPrefix}
                onChange={(e) => {
                  setSubnetPrefix(e.target.value);
                  void handlePickNextCidr(e.target.value, true);
                }}
              >
                <option value="20">/20 (4.094 IP/Site)</option>
                <option value="21">/21 (2.046 IP/Site)</option>
                <option value="22">/22 (1.022 IP/Site)</option>
                <option value="23">/23 (510 IP/Site)</option>
                <option value="24">/24 (254 IP/Site)</option>
              </Select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Select
                label="Isolir Action"
                value={form.isolirAction}
                onChange={(e) => setForm({ ...form, isolirAction: e.target.value })}
              >
                <option value="WEBPROXY">WEBPROXY (Auto-Redirect /isolir)</option>
                <option value="RAW_DROP">RAW-DROP (Blokir Total)</option>
              </Select>
              <Select
                label="Mode NAT"
                value={form.natMode}
                onChange={(e) => setForm({ ...form, natMode: e.target.value })}
              >
                <option value="MASQUERADE">MASQUERADE</option>
                <option value="SRC_NAT">SRC-NAT / SAME</option>
              </Select>
            </div>
          </div>

          {livePlan ? (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-emerald-200 bg-white p-3 dark:border-emerald-900/50 dark:bg-slate-900">
                  <div className="font-bold text-emerald-700 dark:text-emerald-400">
                    IP Client Active (POOL_ACTIVE)
                  </div>
                  <div className="mt-1 font-mono">Network: {livePlan.activeNetworkCidr} ({livePlan.activeHostCount} IP)</div>
                  <div className="font-mono">Gateway: {livePlan.activeGateway}</div>
                  <div className="font-mono">Range: {livePlan.activeRange}</div>
                </div>
                <div className="rounded-lg border border-rose-200 bg-white p-3 dark:border-rose-900/50 dark:bg-slate-900">
                  <div className="font-bold text-rose-700 dark:text-rose-400">
                    IP Client Isolir (POOL_ISOLIR — Auto /23)
                  </div>
                  <div className="mt-1 font-mono">Network: {livePlan.isolirNetworkCidr}</div>
                  <div className="font-mono">Gateway: {livePlan.isolirGateway}</div>
                  <div className="font-mono">Range: {livePlan.isolirRange}</div>
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                Setiap site memakai segment IP unik agar seluruh ONT dari semua site dapat diremote dari Core Router / GenieACS tanpa konflik IP.
              </p>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Select
              label="Versi RouterOS"
              value={form.routerOsVersion}
              onChange={(e) => setForm({ ...form, routerOsVersion: e.target.value })}
            >
              <option value="v7">RouterOS v7</option>
              <option value="v6">RouterOS v6</option>
            </Select>
            <Input
              label="SNMP Community"
              value={form.snmpCommunity}
              onChange={(e) => setForm({ ...form, snmpCommunity: e.target.value })}
            />
            <Input
              label="SNMP Port"
              type="number"
              value={form.snmpPort}
              onChange={(e) => setForm({ ...form, snmpPort: e.target.value })}
            />
            <Input
              label="CoA Port"
              type="number"
              value={form.coaPort}
              onChange={(e) => setForm({ ...form, coaPort: e.target.value })}
            />
          </div>

          {externalMode ? (
            <Select
              label="Protokol VPN Luar LAN"
              value={form.vpnProtocol}
              onChange={(e) => setForm({ ...form, vpnProtocol: e.target.value })}
            >
              <option value="OVPN">OVPN (OpenVPN)</option>
              <option value="SSTP">SSTP</option>
              <option value="L2TP">L2TP/IPsec</option>
            </Select>
          ) : null}

          <Input
            label="Catatan"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Batal</Button>
            <Button type="submit">Simpan &amp; Sync RADIUS</Button>
          </div>
        </form>
      </Modal>

      {/* Modal Generator Script MikroTik 2 Kolom */}
      <Modal
        open={scriptOpen}
        title={`Script RouterOS — ${scriptRouter?.name || ""}`}
        onClose={() => setScriptOpen(false)}
        wide
      >
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-5">
            <div className="grid grid-cols-2 gap-2.5">
              <Select
                label="RouterOS"
                value={scriptOpts.routeros}
                onChange={(e) => {
                  const next = { ...scriptOpts, routeros: e.target.value };
                  setScriptOpts(next);
                  if (scriptRouter) fetchScriptForOptions(scriptRouter, next);
                }}
              >
                <option value="v7">RouterOS v7</option>
                <option value="v6">RouterOS v6</option>
              </Select>
              <Select
                label="NAT"
                value={scriptOpts.nat}
                onChange={(e) => {
                  const next = { ...scriptOpts, nat: e.target.value };
                  setScriptOpts(next);
                  if (scriptRouter) fetchScriptForOptions(scriptRouter, next);
                }}
              >
                <option value="MASQUERADE">MASQUERADE</option>
                <option value="SRC_NAT">SRC-NAT / SAME</option>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <Select
                label="Service"
                value={scriptOpts.service}
                onChange={(e) => {
                  const next = { ...scriptOpts, service: e.target.value };
                  setScriptOpts(next);
                  if (scriptRouter) fetchScriptForOptions(scriptRouter, next);
                }}
              >
                <option value="PPPOE_HOTSPOT">PPPoE &amp; Hotspot</option>
                <option value="PPPOE">PPPoE Saja</option>
                <option value="HOTSPOT">Hotspot Saja</option>
                <option value="VPN_ONLY">Script VPN Saja</option>
              </Select>
              <Select
                label="Isolir Action"
                value={scriptOpts.isolir}
                onChange={(e) => {
                  const next = { ...scriptOpts, isolir: e.target.value };
                  setScriptOpts(next);
                  if (scriptRouter) fetchScriptForOptions(scriptRouter, next);
                }}
              >
                <option value="WEBPROXY">WEBPROXY (Auto-Redirect)</option>
                <option value="RAW_DROP">RAW-DROP</option>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <Input
                label="Local Address PPPoE (CIDR)"
                value={scriptOpts.cidr}
                onChange={(e) => setScriptOpts({ ...scriptOpts, cidr: e.target.value })}
              />
              {scriptRouter && isExternalType(scriptRouter.connectionType) ? (
                <Select
                  label="Jenis VPN"
                  value={scriptOpts.vpn}
                  onChange={(e) => {
                    const next = { ...scriptOpts, vpn: e.target.value };
                    setScriptOpts(next);
                    if (scriptRouter) fetchScriptForOptions(scriptRouter, next);
                  }}
                >
                  <option value="OVPN">OVPN</option>
                  <option value="SSTP">SSTP</option>
                  <option value="L2TP">L2TP</option>
                </Select>
              ) : null}
            </div>

            <Button
              size="sm"
              variant="secondary"
              onClick={() => scriptRouter && fetchScriptForOptions(scriptRouter, scriptOpts)}
              disabled={scriptLoading}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${scriptLoading ? "animate-spin" : ""}`} /> Terapkan CIDR ke Script
            </Button>

            {scriptPlan ? (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] dark:border-slate-800 dark:bg-slate-950">
                <div>
                  <span className="font-bold text-emerald-700 dark:text-emerald-400">Active (POOL_ACTIVE):</span>{" "}
                  <code>{scriptPlan.activeRange}</code>
                </div>
                <div>
                  <span className="font-bold text-rose-700 dark:text-rose-400">Isolir (POOL_ISOLIR):</span>{" "}
                  <code>{scriptPlan.isolirRange}</code> ({scriptPlan.isolirNetworkCidr})
                </div>
                <div className="text-slate-500">
                  Pelanggan terisolir otomatis mendapat IP <code>POOL_ISOLIR</code> dan diarahkan proxy port 3125 ke halaman{" "}
                  <code>/isolir</code>.
                </div>
              </div>
            ) : null}
          </div>

          <div className="space-y-3 lg:col-span-7">
            <pre className="max-h-[420px] overflow-auto rounded-xl border border-slate-200 bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-emerald-300 dark:border-slate-800">
              {scriptLoading ? "Menghasilkan script RouterOS..." : scriptText}
            </pre>
            <div className="flex justify-end">
              <Button
                variant="secondary"
                onClick={() => {
                  navigator.clipboard.writeText(scriptText);
                  setNotice({ type: "success", message: "Script RouterOS disalin ke clipboard." });
                }}
              >
                <Copy className="h-4 w-4" /> Salin Script
              </Button>
            </div>
          </div>
        </div>
      </Modal>

      {/* Modal Dashboard SNMP MikroTik */}
      <Modal
        open={Boolean(snmpModal)}
        title={`Dashboard SNMP MikroTik — ${snmpModal?.router.name || ""}`}
        onClose={() => setSnmpModal(null)}
        wide
      >
        {snmpDetailLoading ? (
          <LoadingRows />
        ) : snmpModal?.detail ? (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <StatusBadge tone={snmpModal.detail.ok ? "emerald" : "rose"}>
                {snmpModal.detail.ok ? "SNMP CONNECTED" : `SNMP DISCONNECTED: ${snmpModal.detail.error || "Timeout"}`}
              </StatusBadge>
              <Button size="sm" variant="secondary" onClick={() => handleOpenSnmpModal(snmpModal.router)}>
                <RefreshCw className="h-3.5 w-3.5" /> Muat Ulang SNMP
              </Button>
            </div>

            {snmpModal.detail.ok ? (
              <>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-xl bg-blue-600 p-3 text-white">
                    <div className="text-blue-100">CPU Load</div>
                    <div className="mt-1 text-xl font-bold">{snmpModal.detail.cpuLoad ?? "-"}%</div>
                  </div>
                  <div className="rounded-xl bg-emerald-600 p-3 text-white">
                    <div className="text-emerald-100">Memori Terpakai</div>
                    <div className="mt-1 text-xl font-bold">{snmpModal.detail.memUsedPct ?? "-"}%</div>
                  </div>
                  <div className="rounded-xl bg-amber-600 p-3 text-white">
                    <div className="text-amber-100">PPPoE Aktif</div>
                    <div className="mt-1 text-xl font-bold">{snmpModal.detail.activePppoe ?? 0}</div>
                  </div>
                  <div className="rounded-xl bg-slate-800 p-3 text-white">
                    <div className="text-slate-300">RouterOS</div>
                    <div className="mt-1 text-lg font-bold">{snmpModal.detail.rosVersion || "-"}</div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 rounded-xl bg-slate-50 p-3.5 dark:bg-slate-950 sm:grid-cols-3">
                  <div><span className="text-slate-500">Identity:</span> <strong>{snmpModal.detail.identity || "-"}</strong></div>
                  <div><span className="text-slate-500">Model:</span> <strong>{snmpModal.detail.model || "-"}</strong></div>
                  <div><span className="text-slate-500">Uptime:</span> <strong>{snmpModal.detail.uptime || "-"}</strong></div>
                </div>

                {snmpModal.detail.interfaces.length > 0 ? (
                  <div className="max-h-60 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-950">
                        <tr>
                          <th className="px-3 py-2">Interface</th>
                          <th className="px-3 py-2">Tipe</th>
                          <th className="px-3 py-2">Status</th>
                          <th className="px-3 py-2 text-right">RX</th>
                          <th className="px-3 py-2 text-right">TX</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {snmpModal.detail.interfaces.map((iface) => (
                          <tr key={iface.index}>
                            <td className="px-3 py-2 font-mono font-semibold">{iface.name}</td>
                            <td className="px-3 py-2">{iface.type}</td>
                            <td className="px-3 py-2">
                              <StatusBadge tone={iface.operStatus === "UP" ? "emerald" : "rose"}>
                                {iface.operStatus}
                              </StatusBadge>
                            </td>
                            <td className="tabular-nums px-3 py-2 text-right">{formatBytesShort(iface.inBytes)}</td>
                            <td className="tabular-nums px-3 py-2 text-right">{formatBytesShort(iface.outBytes)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200">
                Pastikan SNMPv2c aktif pada MikroTik dengan community <code>{snmpModal.router.snmpCommunity || "public"}</code> dan UDP port{" "}
                <code>{snmpModal.router.snmpPort || 161}</code> diizinkan dari server billing.
              </div>
            )}
          </div>
        ) : null}
      </Modal>

      {/* Modal Route Remote ONT Lintas Site */}
      <Modal open={ontRoutesOpen} title="Rute Remote ONT Lintas Site (Bebas Konflik IP)" onClose={() => setOntRoutesOpen(false)} wide>
        <div className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Setiap site/router dialokasikan segment IP Active dan IP Isolir yang berbeda agar ONT di seluruh lokasi bisa diremote langsung dari Core Router tanpa bentrok IP.
          </p>
          {ontSites.length > 0 ? (
            <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-950">
                  <tr>
                    <th className="px-3 py-2">Site / Router</th>
                    <th className="px-3 py-2">Gateway NAS</th>
                    <th className="px-3 py-2">Segment Active</th>
                    <th className="px-3 py-2">Segment Isolir</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {ontSites.map((s) => (
                    <tr key={`${s.name}-${s.ipAddress}`}>
                      <td className="px-3 py-2 font-semibold">{s.name}</td>
                      <td className="px-3 py-2 font-mono">{s.ipAddress}</td>
                      <td className="px-3 py-2 font-mono text-emerald-700 dark:text-emerald-400">{s.activeNetworkCidr}</td>
                      <td className="px-3 py-2 font-mono text-rose-600 dark:text-rose-400">{s.isolirNetworkCidr}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          <pre className="max-h-60 overflow-auto rounded-xl bg-slate-950 p-4 font-mono text-xs text-emerald-300">
            {ontRoutesScript}
          </pre>
          <div className="flex justify-end">
            <Button
              variant="secondary"
              onClick={() => {
                navigator.clipboard.writeText(ontRoutesScript);
                setNotice({ type: "success", message: "Script Route Remote ONT disalin." });
              }}
            >
              <Copy className="h-4 w-4" /> Salin Script Route ONT
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal S.Routing (Static Routing Load Balance) */}
      <Modal open={sRoutingOpen} title="Static Routing VPN (Router Load Balance)" onClose={() => setSRoutingOpen(false)} wide>
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex-1">
              <Input
                label="IP Gateway Jalur Khusus VPN RADIUS"
                value={gatewayIp}
                onChange={(e) => setGatewayIp(e.target.value)}
                placeholder="192.168.1.1"
              />
            </div>
            <Button onClick={handleOpenStaticRouting}>Perbarui Script</Button>
          </div>
          <pre className="max-h-72 overflow-auto rounded-xl bg-slate-950 p-4 font-mono text-xs text-emerald-300">
            {sRoutingScript}
          </pre>
          <div className="flex justify-end">
            <Button
              variant="secondary"
              onClick={() => {
                navigator.clipboard.writeText(sRoutingScript);
                setNotice({ type: "success", message: "Script Static Routing disalin." });
              }}
            >
              <Copy className="h-4 w-4" /> Salin Script
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={tipsOpen} title="Tips Konektivitas Router Luar LAN & SNMP" onClose={() => setTipsOpen(false)}>
        <ul className="list-disc space-y-2 pl-5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          <li><strong>Router Luar LAN (VPN RADIUS):</strong> Pilih tipe <code>VPN RADIUS</code> agar sistem otomatis mengalokasikan IP tunnel <code>172.31.192.x</code>, RADIUS Secret, dan akun VPN.</li>
          <li><strong>Pembagian IP Client:</strong> Pool aktif (<code>POOL_ACTIVE</code>) otomatis memakai CIDR pilihan Anda (default <code>10.200.192.0/20</code>), sementara pool isolir (<code>POOL_ISOLIR</code>) otomatis ditempatkan tepat setelahnya di blok <code>/23</code> (<code>10.200.208.0/23</code>).</li>
          <li><strong>Auto-Redirect Halaman Isolir:</strong> Pilih Isolir Action <code>WEBPROXY</code> di script agar klien terisolir otomatis diarahkan ke halaman pembayaran <code>/isolir</code>.</li>
          <li><strong>SNMP MikroTik:</strong> Tempel blok <code>/snmp</code> dari script agar billing selalu memantau CPU, RAM, PPPoE aktif, dan status koneksi MikroTik secara berkala.</li>
        </ul>
      </Modal>
    </AppShell>
  );
}
