"use client";

import React, { useEffect, useState } from "react";
import { KeyRound, Plus, Shield, Trash2, ZapOff } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { SelectionActionBar } from "@/components/ui/SelectionActionBar";
import {
  BannerNotice,
  Button,
  ErrorState,
  Input,
  LoadingRows,
  Modal,
  Select,
  StatusBadge,
  Surface
} from "@/components/ui/primitives";
import { apiFetch, fmtDateTime } from "@/lib/api";

interface AdminUser {
  id: string;
  fullName: string;
  username: string;
  phone: string | null;
  lastLoginAt: string | null;
  lastLoginIp: string | null;
  isOnline: boolean;
  role: { id: string; name: string };
}

interface RoleRow {
  id: string;
  name: string;
  description: string | null;
  isSystem?: boolean;
  permissions: string[];
}

export default function AdminPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [allPermissions, setAllPermissions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [newRoleOpen, setNewRoleOpen] = useState(false);
  const [permRole, setPermRole] = useState<RoleRow | null>(null);
  const [permSelection, setPermSelection] = useState<string[]>([]);
  const [permDesc, setPermDesc] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null);

  const [form, setForm] = useState({
    fullName: "",
    username: "",
    password: "",
    phone: "",
    roleId: ""
  });

  const [roleForm, setRoleForm] = useState({
    name: "",
    description: "",
    permissions: [] as string[]
  });
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);

  const load = async () => {
    setLoading(true);
    try {
      const [u, r, p] = await Promise.all([
        apiFetch<AdminUser[]>("/api/admin/users"),
        apiFetch<RoleRow[]>("/api/admin/roles"),
        apiFetch<string[]>("/api/admin/permissions")
      ]);
      setUsers(u);
      setRoles(r);
      setAllPermissions(p);
      setSelectedUserIds([]);
      if (!form.roleId && r[0]) setForm((f) => ({ ...f, roleId: r[0].id }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat data admin");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/admin/users", {
        method: "POST",
        body: JSON.stringify(form)
      });
      setOpen(false);
      setNotice({ type: "success", message: "Akun admin baru berhasil dibuat." });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal tambah admin" });
    }
  };

  const handleKick = async (id: string, name: string) => {
    try {
      await apiFetch(`/api/admin/users/${id}/kick`, { method: "POST" });
      setNotice({ type: "success", message: `Sesi aktif ${name} telah diputus.` });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal memutus sesi" });
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/admin/users/${deleteTarget.id}`, { method: "DELETE" });
      setNotice({ type: "success", message: `Akun admin ${deleteTarget.fullName} dihapus.` });
      setDeleteTarget(null);
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal hapus admin" });
      setDeleteTarget(null);
    }
  };

  const openPermEditor = (r: RoleRow) => {
    setPermRole(r);
    setPermSelection([...r.permissions]);
    setPermDesc(r.description ?? "");
  };

  const togglePerm = (perm: string, list: string[], setter: (next: string[]) => void) => {
    if (perm === "*") {
      setter(list.includes("*") ? [] : ["*"]);
      return;
    }
    const base = list.filter((x) => x !== "*");
    if (base.includes(perm)) {
      setter(base.filter((x) => x !== perm));
    } else {
      setter([...base, perm]);
    }
  };

  const handleSavePermissions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!permRole) return;
    try {
      await apiFetch(`/api/admin/roles/${permRole.id}`, {
        method: "PUT",
        body: JSON.stringify({ permissions: permSelection, description: permDesc })
      });
      setNotice({ type: "success", message: `Hak akses role ${permRole.name} diperbarui.` });
      setPermRole(null);
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal update hak akses" });
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/admin/roles", {
        method: "POST",
        body: JSON.stringify(roleForm)
      });
      setNewRoleOpen(false);
      setRoleForm({ name: "", description: "", permissions: [] });
      setNotice({ type: "success", message: "Role baru berhasil dibuat." });
      load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal membuat role" });
    }
  };

  const groupedPermissions = allPermissions.reduce<Record<string, string[]>>((acc, perm) => {
    const group = perm.split(".")[0] || "umum";
    acc[group] = acc[group] ? [...acc[group], perm] : [perm];
    return acc;
  }, {});

  return (
    <AppShell
      title="Admin & Hak Akses RBAC"
      subtitle="Kelola operator internal, role permissions granular per modul, serta kontrol sesi aktif."
      actions={
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setNewRoleOpen(true)}>
            <Shield className="h-4 w-4" /> Tambah Role
          </Button>
          <Button onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> Tambah Admin
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        {notice ? <BannerNotice type={notice.type} message={notice.message} /> : null}

        <Surface className="overflow-hidden">
          {loading ? (
            <LoadingRows />
          ) : error ? (
            <ErrorState message={error} onRetry={load} />
          ) : (
            <>
              {(() => {
                const selectedRows = users.filter((u) => selectedUserIds.includes(u.id));
                const selectedSingle = selectedRows.length === 1 ? selectedRows[0] : null;
                return (
                  <SelectionActionBar
                    count={selectedUserIds.length}
                    label="admin dipilih"
                    singleName={selectedSingle ? `${selectedSingle.fullName} (${selectedSingle.username})` : null}
                    onClear={() => setSelectedUserIds([])}
                  >
                    {selectedSingle ? (
                      <>
                        {selectedSingle.isOnline ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => void handleKick(selectedSingle.id, selectedSingle.fullName)}
                          >
                            <ZapOff className="h-3.5 w-3.5" /> Kick Sesi
                          </Button>
                        ) : null}
                        <Button size="sm" variant="danger" onClick={() => setDeleteTarget(selectedSingle)}>
                          <Trash2 className="h-3.5 w-3.5" /> Hapus Admin
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={async () => {
                          if (!confirm(`Hapus ${selectedRows.length} admin terpilih?`)) return;
                          for (const u of selectedRows) {
                            await apiFetch(`/api/admin/users/${u.id}`, { method: "DELETE" });
                          }
                          setNotice({ type: "success", message: `${selectedRows.length} akun admin dihapus.` });
                          await load();
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Hapus ({selectedUserIds.length})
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
                          checked={users.length > 0 && users.every((u) => selectedUserIds.includes(u.id))}
                          onChange={() =>
                            setSelectedUserIds(
                              users.length > 0 && users.every((u) => selectedUserIds.includes(u.id))
                                ? []
                                : users.map((u) => u.id)
                            )
                          }
                        />
                      </th>
                      <th className="px-5 py-3 font-semibold">Nama Lengkap</th>
                      <th className="px-5 py-3 font-semibold">Username</th>
                      <th className="px-5 py-3 font-semibold">Role</th>
                      <th className="px-5 py-3 font-semibold">Status Sesi</th>
                      <th className="px-5 py-3 font-semibold">Login Terakhir</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {users.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3.5">
                          <input
                            type="checkbox"
                            checked={selectedUserIds.includes(u.id)}
                            onChange={() =>
                              setSelectedUserIds((prev) =>
                                prev.includes(u.id) ? prev.filter((x) => x !== u.id) : [...prev, u.id]
                              )
                            }
                          />
                        </td>
                        <td className="px-5 py-3.5 font-semibold">{u.fullName}</td>
                        <td className="px-5 py-3.5 font-mono text-xs">{u.username}</td>
                        <td className="px-5 py-3.5">
                          <StatusBadge tone="sky">{u.role.name}</StatusBadge>
                        </td>
                        <td className="px-5 py-3.5">
                          <StatusBadge tone={u.isOnline ? "emerald" : "slate"}>
                            {u.isOnline ? "Online" : "Offline"}
                          </StatusBadge>
                        </td>
                        <td className="tabular-nums px-5 py-3.5 text-xs text-slate-500">
                          {fmtDateTime(u.lastLoginAt)} ({u.lastLoginIp || "-"})
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Surface>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {roles.map((r) => (
            <Surface key={r.id} className="p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold">
                  <Shield className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                  <span>{r.name}</span>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge tone="sky">
                    {r.permissions.includes("*") ? "Akses Penuh" : `${r.permissions.length} Izin`}
                  </StatusBadge>
                  <Button size="sm" variant="secondary" onClick={() => openPermEditor(r)}>
                    <KeyRound className="h-3.5 w-3.5" /> Hak Akses
                  </Button>
                </div>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {r.description || "-"}
              </p>
            </Surface>
          ))}
        </div>
      </div>

      <Modal open={open} title="Tambah Akun Admin" onClose={() => setOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <Input
            label="Nama Lengkap"
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            required
          />
          <Input
            label="Username"
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })}
            required
          />
          <Input
            label="Password"
            type="password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            required
          />
          <Input
            label="No. WhatsApp / Telepon"
            placeholder="0812..."
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
          <Select
            label="Role RBAC"
            value={form.roleId}
            onChange={(e) => setForm({ ...form, roleId: e.target.value })}
          >
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Simpan Admin</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!permRole} title={`Atur Hak Akses — ${permRole?.name || ""}`} onClose={() => setPermRole(null)}>
        <form onSubmit={handleSavePermissions} className="space-y-4">
          <Input
            label="Deskripsi Role"
            value={permDesc}
            onChange={(e) => setPermDesc(e.target.value)}
          />
          <label className="flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50/70 p-3 text-xs font-semibold text-teal-900 dark:border-teal-900/50 dark:bg-teal-950/30 dark:text-teal-200">
            <input
              type="checkbox"
              checked={permSelection.includes("*")}
              onChange={() => togglePerm("*", permSelection, setPermSelection)}
            />
            <span>Akses Penuh Superadmin (*)</span>
          </label>
          <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
            {Object.entries(groupedPermissions).map(([group, perms]) => (
              <div key={group} className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <div className="mb-2 text-xs font-bold uppercase text-slate-500">{group}</div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {perms.map((p) => (
                    <label key={p} className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        disabled={permSelection.includes("*")}
                        checked={permSelection.includes("*") || permSelection.includes(p)}
                        onChange={() => togglePerm(p, permSelection, setPermSelection)}
                      />
                      <span className="font-mono">{p}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setPermRole(null)}>Batal</Button>
            <Button type="submit">Simpan Hak Akses</Button>
          </div>
        </form>
      </Modal>

      <Modal open={newRoleOpen} title="Tambah Role RBAC Baru" onClose={() => setNewRoleOpen(false)}>
        <form onSubmit={handleCreateRole} className="space-y-4">
          <Input
            label="Nama Role"
            placeholder="Teknisi Lapangan"
            value={roleForm.name}
            onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })}
            required
          />
          <Input
            label="Deskripsi"
            value={roleForm.description}
            onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })}
          />
          <div className="max-h-56 space-y-2 overflow-y-auto rounded-xl border border-slate-200 p-3 dark:border-slate-800">
            {allPermissions.map((p) => (
              <label key={p} className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={roleForm.permissions.includes(p)}
                  onChange={() =>
                    togglePerm(p, roleForm.permissions, (next) =>
                      setRoleForm((prev) => ({ ...prev, permissions: next }))
                    )
                  }
                />
                <span className="font-mono">{p}</span>
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setNewRoleOpen(false)}>Batal</Button>
            <Button type="submit">Simpan Role</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!deleteTarget} title="Hapus Akun Admin" onClose={() => setDeleteTarget(null)}>
        <div className="space-y-4">
          <BannerNotice
            type="error"
            message={`Hapus operator ${deleteTarget?.fullName || ""} (${deleteTarget?.username || ""}) secara permanen?`}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDeleteTarget(null)}>Batal</Button>
            <Button type="button" variant="danger" onClick={handleDeleteUser}>Hapus Permanen</Button>
          </div>
        </div>
      </Modal>
    </AppShell>
  );
}
