"use client";

import React, { useEffect, useState } from "react";
import { KeyRound } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { BannerNotice, Button, Input, StatusBadge, Surface } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface MePayload {
  user: {
    id: string;
    username: string;
    fullName: string;
    roleName: string;
    permissions: string[];
  };
}

export default function MyAccountPage() {
  const [me, setMe] = useState<MePayload["user"] | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  useEffect(() => {
    apiFetch<MePayload>("/api/auth/me")
      .then((res) => setMe(res.user))
      .catch(() => null);
  }, []);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    try {
      await apiFetch("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword })
      });
      setCurrentPassword("");
      setNewPassword("");
      setNotice({ type: "success", message: "Password berhasil diperbarui." });
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "Gagal ubah password" });
    }
  };

  return (
    <AppShell
      title="MyAccount"
      subtitle="Profil sesi aktif, peran RBAC, dan ganti password akun admin."
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Surface className="space-y-4 p-6 text-sm">
          <h2 className="text-base font-semibold">Profil Sesi</h2>
          {me ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <div className="text-xs text-slate-500">Nama Lengkap</div>
                <div className="mt-1 font-semibold">{me.fullName}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Username</div>
                <div className="mt-1 font-mono">{me.username}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Role Aktif</div>
                <div className="mt-1">
                  <StatusBadge tone="sky">{me.roleName}</StatusBadge>
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Hak Akses</div>
                <div className="mt-1 font-mono">
                  {me.permissions.includes("*") ? "Full Access (*)" : `${me.permissions.length} permissions`}
                </div>
              </div>
            </div>
          ) : (
            <div className="text-slate-500">Memuat informasi akun...</div>
          )}
        </Surface>

        <Surface className="p-6">
          <form onSubmit={handleChangePassword} className="space-y-4">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <KeyRound className="h-4 w-4 text-teal-600" /> Ganti Password
            </h2>
            {notice ? <BannerNotice type={notice.type} message={notice.message} /> : null}
            <Input
              label="Password Saat Ini"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
            <Input
              label="Password Baru (Min 6 karakter)"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
            <Button type="submit">Simpan Password Baru</Button>
          </form>
        </Surface>
      </div>
    </AppShell>
  );
}
