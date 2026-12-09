"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, Server, User } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { BannerNotice, Button, Input, Surface } from "@/components/ui/primitives";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("superadmin");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password })
      });
      localStorage.setItem("br_token", res.token);
      router.push("/home");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login gagal");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-600 font-mono text-base font-bold text-white dark:bg-teal-500 dark:text-slate-950">
            MN
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              MomoNet RADIUS
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Billing ISP & FreeRADIUS Control Center
            </p>
          </div>
        </div>

        <Surface className="p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-teal-600 dark:text-teal-400">
              <Server className="h-4 w-4" />
              <span>Admin Panel Login</span>
            </div>

            {error ? <BannerNotice type="error" message={error} /> : null}

            <div className="space-y-3">
              <div className="relative">
                <Input
                  label="Username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="superadmin"
                  required
                />
                <User className="pointer-events-none absolute right-3 top-9 h-4 w-4 text-slate-400" />
              </div>

              <div className="relative">
                <Input
                  label="Password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                />
                <Lock className="pointer-events-none absolute right-3 top-9 h-4 w-4 text-slate-400" />
              </div>
            </div>

            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Memverifikasi..." : "Masuk ke Dashboard"}
            </Button>
          </form>
        </Surface>

        <p className="text-center text-xs text-slate-500 dark:text-slate-400">
          Gunakan akun administrator atau operator terdaftar untuk masuk ke sistem.
        </p>
      </div>
    </div>
  );
}
