"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { MapPin, Pencil, Plus, Trash2 } from "lucide-react";

const MapPickerModal = dynamic(
  () => import("@/components/map/MapPickerModal").then((m) => m.MapPickerModal),
  { ssr: false }
);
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

interface OdcRow {
  id: string;
  code: string;
  name: string;
  totalPort: number;
  location: string | null;
  _count?: { odps: number };
}

interface OdpRow {
  id: string;
  code: string;
  brand: string | null;
  odcId?: string | null;
  odcPort: string | null;
  totalPort: number;
  usedPort: number;
  freePort: number;
  occupancyPct: number;
  regionId?: string | null;
  location: string | null;
  coordinates: string | null;
}

const emptyOdpForm = {
  code: "",
  brand: "Core-Splitter",
  odcId: "",
  odcPort: "1",
  totalPort: "8",
  usedPort: "0",
  location: "",
  coordinates: ""
};

export default function OdpPage() {
  const [tab, setTab] = useState<"odp" | "odc">("odp");
  const [odps, setOdps] = useState<OdpRow[]>([]);
  const [odcs, setOdcs] = useState<OdcRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [selectedOdpIds, setSelectedOdpIds] = useState<string[]>([]);

  const [odpOpen, setOdpOpen] = useState(false);
  const [editingOdpId, setEditingOdpId] = useState<string | null>(null);
  const [mapPickerTarget, setMapPickerTarget] = useState<"odp" | "odc" | null>(null);
  const [odcOpen, setOdcOpen] = useState(false);

  const [odpForm, setOdpForm] = useState(emptyOdpForm);

  const [odcForm, setOdcForm] = useState({
    code: "",
    name: "",
    totalPort: "24",
    location: "",
    coordinates: ""
  });

  const load = async () => {
    setLoading(true);
    try {
      const [p, c] = await Promise.all([
        apiFetch<OdpRow[]>("/api/odp"),
        apiFetch<OdcRow[]>("/api/odc")
      ]);
      setOdps(p);
      setOdcs(c);
      setSelectedOdpIds([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat ODP/ODC");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openCreateOdp = () => {
    setEditingOdpId(null);
    setOdpForm(emptyOdpForm);
    setOdpOpen(true);
  };

  const openEditOdp = (row: OdpRow) => {
    setEditingOdpId(row.id);
    setOdpForm({
      code: row.code,
      brand: row.brand ?? "Core-Splitter",
      odcId: row.odcId ?? "",
      odcPort: row.odcPort ?? "1",
      totalPort: String(row.totalPort),
      usedPort: String(row.usedPort),
      location: row.location ?? "",
      coordinates: row.coordinates ?? ""
    });
    setOdpOpen(true);
  };

  const handleSaveOdp = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const payload = {
      ...odpForm,
      odcId: odpForm.odcId || null,
      totalPort: Number(odpForm.totalPort),
      usedPort: Number(odpForm.usedPort)
    };
    try {
      if (editingOdpId) {
        await apiFetch(`/api/odp/${editingOdpId}`, {
          method: "PUT",
          body: JSON.stringify(payload)
        });
        setNotice({ type: "success", message: "ODP berhasil diperbarui." });
      } else {
        await apiFetch("/api/odp", {
          method: "POST",
          body: JSON.stringify(payload)
        });
        setNotice({ type: "success", message: "ODP baru berhasil disimpan." });
      }
      setOdpOpen(false);
      setEditingOdpId(null);
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menyimpan ODP" });
    }
  };

  const handleCreateOdc = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    try {
      await apiFetch("/api/odc", {
        method: "POST",
        body: JSON.stringify({ ...odcForm, totalPort: Number(odcForm.totalPort) })
      });
      setOdcOpen(false);
      setNotice({ type: "success", message: "ODC baru berhasil disimpan." });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menyimpan ODC" });
    }
  };

  const handleDeleteOdp = async (id: string) => {
    if (!confirm("Hapus ODP ini?")) return;
    setNotice(null);
    try {
      await apiFetch(`/api/odp/${id}`, { method: "DELETE" });
      setNotice({ type: "success", message: "ODP berhasil dihapus." });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal menghapus ODP" });
    }
  };

  return (
    <AppShell
      title="ODP & ODC FTTH"
      subtitle="Pantau kapasitas port, okupansi ODP, dan distribusi ODC di lapangan."
      actions={
        <>
          <Button variant="secondary" onClick={() => setOdcOpen(true)}>
            <Plus className="h-4 w-4" /> Tambah ODC
          </Button>
          <Button onClick={openCreateOdp}>
            <Plus className="h-4 w-4" /> Tambah ODP
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {notice ? <BannerNotice type={notice.type} message={notice.message} /> : null}
        <div className="flex gap-2">
          <Button variant={tab === "odp" ? "primary" : "secondary"} onClick={() => setTab("odp")}>
            Daftar ODP ({odps.length})
          </Button>
          <Button variant={tab === "odc" ? "primary" : "secondary"} onClick={() => setTab("odc")}>
            Daftar ODC ({odcs.length})
          </Button>
        </div>

        <Surface className="overflow-hidden">
          {loading ? (
            <LoadingRows />
          ) : error ? (
            <ErrorState message={error} onRetry={load} />
          ) : tab === "odp" ? (
            odps.length === 0 ? (
              <EmptyState title="Belum Ada ODP" description="Tambahkan splitter ODP beserta koordinatnya." />
            ) : (
              <>
                {(() => {
                  const selectedRows = odps.filter((o) => selectedOdpIds.includes(o.id));
                  const selectedSingle = selectedRows.length === 1 ? selectedRows[0] : null;
                  return (
                    <SelectionActionBar
                      count={selectedOdpIds.length}
                      label="ODP dipilih"
                      singleName={selectedSingle?.code}
                      onClear={() => setSelectedOdpIds([])}
                    >
                      {selectedSingle ? (
                        <>
                          <Button size="sm" variant="secondary" onClick={() => openEditOdp(selectedSingle)}>
                            <Pencil className="h-3.5 w-3.5" /> Edit ODP
                          </Button>
                          <Button size="sm" variant="danger" onClick={() => void handleDeleteOdp(selectedSingle.id)}>
                            <Trash2 className="h-3.5 w-3.5" /> Hapus
                          </Button>
                        </>
                      ) : (
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={async () => {
                            if (!confirm(`Hapus ${selectedRows.length} ODP terpilih?`)) return;
                            for (const o of selectedRows) {
                              await apiFetch(`/api/odp/${o.id}`, { method: "DELETE" });
                            }
                            setNotice({ type: "success", message: `${selectedRows.length} ODP dihapus.` });
                            await load();
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Hapus ({selectedOdpIds.length})
                        </Button>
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
                            checked={odps.length > 0 && odps.every((o) => selectedOdpIds.includes(o.id))}
                            onChange={() =>
                              setSelectedOdpIds(
                                odps.length > 0 && odps.every((o) => selectedOdpIds.includes(o.id))
                                  ? []
                                  : odps.map((o) => o.id)
                              )
                            }
                          />
                        </th>
                        <th className="px-5 py-3 font-semibold">Kode ODP</th>
                        <th className="px-5 py-3 font-semibold">Port (Terisi/Total)</th>
                        <th className="px-5 py-3 font-semibold">Okupansi</th>
                        <th className="px-5 py-3 font-semibold">Lokasi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {odps.map((o) => (
                        <tr key={o.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-3">
                            <input
                              type="checkbox"
                              checked={selectedOdpIds.includes(o.id)}
                              onChange={() =>
                                setSelectedOdpIds((prev) =>
                                  prev.includes(o.id) ? prev.filter((x) => x !== o.id) : [...prev, o.id]
                                )
                              }
                            />
                          </td>
                          <td className="px-5 py-3 font-mono text-xs font-bold">
                            <button
                              type="button"
                              onClick={() => openEditOdp(o)}
                              className="text-left text-teal-700 hover:underline dark:text-teal-300"
                              title="Klik untuk edit ODP"
                            >
                              {o.code}
                            </button>
                          </td>
                          <td className="tabular-nums px-5 py-3 font-mono text-xs">
                            {o.usedPort} / {o.totalPort} (Kosong: {o.freePort})
                          </td>
                          <td className="px-5 py-3">
                            <StatusBadge tone={o.occupancyPct >= 90 ? "rose" : "emerald"}>
                              {o.occupancyPct}%
                            </StatusBadge>
                          </td>
                          <td className="px-5 py-3 text-xs">{o.location || "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )
          ) : odcs.length === 0 ? (
            <EmptyState title="Belum Ada ODC" description="Tambahkan kabinet ODC utama." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Kode ODC</th>
                    <th className="px-5 py-3 font-semibold">Nama</th>
                    <th className="px-5 py-3 font-semibold">Total Port</th>
                    <th className="px-5 py-3 font-semibold">ODP Terhubung</th>
                    <th className="px-5 py-3 font-semibold">Lokasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {odcs.map((c) => (
                    <tr key={c.id}>
                      <td className="px-5 py-3 font-mono text-xs font-bold">{c.code}</td>
                      <td className="px-5 py-3 font-medium">{c.name}</td>
                      <td className="tabular-nums px-5 py-3 font-mono text-xs">{c.totalPort}</td>
                      <td className="tabular-nums px-5 py-3 font-mono text-xs">{c._count?.odps ?? 0}</td>
                      <td className="px-5 py-3 text-xs">{c.location || "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      </div>

      <Modal open={odpOpen} title={editingOdpId ? "Edit ODP" : "Tambah ODP"} onClose={() => { setOdpOpen(false); setEditingOdpId(null); }}>
        <form onSubmit={handleSaveOdp} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Input label="Kode ODP" placeholder="ODP-PST-01" value={odpForm.code} onChange={(e) => setOdpForm({ ...odpForm, code: e.target.value })} required />
            <Input label="Brand / Tipe" placeholder="Core-Splitter" value={odpForm.brand} onChange={(e) => setOdpForm({ ...odpForm, brand: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Select label="Induk ODC (Opsional)" value={odpForm.odcId} onChange={(e) => setOdpForm({ ...odpForm, odcId: e.target.value })}>
              <option value="">-- Tanpa ODC --</option>
              {odcs.map((c) => <option key={c.id} value={c.id}>{c.code} - {c.name}</option>)}
            </Select>
            <Input label="Port di ODC" placeholder="1" value={odpForm.odcPort} onChange={(e) => setOdpForm({ ...odpForm, odcPort: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Input label="Total Port" type="number" value={odpForm.totalPort} onChange={(e) => setOdpForm({ ...odpForm, totalPort: e.target.value })} />
            <Input label="Port Terisi" type="number" value={odpForm.usedPort} onChange={(e) => setOdpForm({ ...odpForm, usedPort: e.target.value })} />
          </div>
          <Input label="Lokasi" value={odpForm.location} onChange={(e) => setOdpForm({ ...odpForm, location: e.target.value })} />
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Input label="Koordinat GPS (lat, lng)" placeholder="-5.1476, 119.4327" value={odpForm.coordinates} onChange={(e) => setOdpForm({ ...odpForm, coordinates: e.target.value })} />
            </div>
            <Button type="button" variant="secondary" onClick={() => setMapPickerTarget("odp")}>
              <MapPin className="h-4 w-4" /> Pilih di Peta
            </Button>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => { setOdpOpen(false); setEditingOdpId(null); }}>Batal</Button>
            <Button type="submit">{editingOdpId ? "Perbarui ODP" : "Simpan ODP"}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={odcOpen} title="Tambah ODC" onClose={() => setOdcOpen(false)}>
        <form onSubmit={handleCreateOdc} className="space-y-4">
          <Input label="Kode ODC" placeholder="ODC-01" value={odcForm.code} onChange={(e) => setOdcForm({ ...odcForm, code: e.target.value })} required />
          <Input label="Nama ODC" value={odcForm.name} onChange={(e) => setOdcForm({ ...odcForm, name: e.target.value })} required />
          <Input label="Total Port" type="number" value={odcForm.totalPort} onChange={(e) => setOdcForm({ ...odcForm, totalPort: e.target.value })} />
          <Input label="Lokasi" value={odcForm.location} onChange={(e) => setOdcForm({ ...odcForm, location: e.target.value })} />
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Input label="Koordinat GPS (lat, lng)" placeholder="-5.1476, 119.4327" value={odcForm.coordinates} onChange={(e) => setOdcForm({ ...odcForm, coordinates: e.target.value })} />
            </div>
            <Button type="button" variant="secondary" onClick={() => setMapPickerTarget("odc")}>
              <MapPin className="h-4 w-4" /> Pilih di Peta
            </Button>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOdcOpen(false)}>Batal</Button>
            <Button type="submit">Simpan ODC</Button>
          </div>
        </form>
      </Modal>

      <MapPickerModal
        open={mapPickerTarget !== null}
        initialCoords={mapPickerTarget === "odc" ? odcForm.coordinates : odpForm.coordinates}
        onClose={() => setMapPickerTarget(null)}
        onSelect={(coords) => {
          if (mapPickerTarget === "odc") {
            setOdcForm((prev) => ({ ...prev, coordinates: coords }));
          } else if (mapPickerTarget === "odp") {
            setOdpForm((prev) => ({ ...prev, coordinates: coords }));
          }
          setMapPickerTarget(null);
        }}
      />
    </AppShell>
  );
}
