"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  ArrowLeftRight,
  BarChart3,
  Building2,
  ChevronDown,
  ChevronRight,
  Cpu,
  FileCode2,
  Gauge,
  Globe,
  Info,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Map as MapIcon,
  Menu,
  MessageSquare,
  Moon,
  Network,
  Receipt,
  Router,
  ScrollText,
  Server,
  Settings,
  ShieldCheck,
  Sun,
  Ticket,
  UserCircle,
  Users,
  Wifi,
  Wrench,
  X
} from "lucide-react";
import { SIDEBAR_MENU } from "./nav-items";
import { apiFetch } from "@/lib/api";
import { BrandMark, usePublicBranding } from "@/components/BrandMark";

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Activity,
  LayoutDashboard,
  Building2,
  Router,
  Users,
  Ticket,
  Wifi,
  Map: MapIcon,
  Network,
  Server,
  Cpu,
  Gauge,
  Globe,
  LifeBuoy,
  Receipt,
  BarChart3,
  ArrowLeftRight,
  MessageSquare,
  Settings,
  Wrench,
  ShieldCheck,
  ScrollText,
  FileCode2,
  Info
};

interface HealthState {
  status: string;
  services: { billingDb: boolean; radiusDb: boolean; redis: boolean };
}

interface SwitchableTenant {
  id: string;
  code: string;
  name: string;
  planName: string;
}

export function AppShell({
  title,
  subtitle,
  actions,
  children
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const branding = usePublicBranding();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const [clock, setClock] = useState("");
  const [health, setHealth] = useState<HealthState | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [sites, setSites] = useState<SwitchableTenant[]>([]);
  const [activeTenantId, setActiveTenantId] = useState("default");
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    voucher: pathname.startsWith("/voucher"),
    langganan: pathname.startsWith("/langganan"),
    map: pathname.startsWith("/map"),
    billing: pathname.startsWith("/billing")
  });

  useEffect(() => {
    const savedTheme = localStorage.getItem("br_theme");
    if (savedTheme === "dark") {
      document.documentElement.classList.add("dark");
      setDark(true);
    }
  }, []);

  useEffect(() => {
    const updateClock = () => {
      setClock(
        new Date().toLocaleTimeString("id-ID", {
          timeZone: "Asia/Makassar",
          hour12: false
        }) + " WITA"
      );
    };
    updateClock();
    const t = setInterval(updateClock, 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    let active = true;
    const savedTenant = typeof window !== "undefined" ? localStorage.getItem("br_active_tenant") : null;
    if (savedTenant) setActiveTenantId(savedTenant);

    apiFetch<HealthState>("/api/health")
      .then((h) => {
        if (active) setHealth(h);
      })
      .catch(() => null);

    apiFetch<{ user?: { isSuperAdmin?: boolean; tenantId?: string } }>("/api/auth/me")
      .then((me) => {
        if (!active || !me.user) return;
        setIsSuperAdmin(Boolean(me.user.isSuperAdmin));
        if (!savedTenant && me.user.tenantId) {
          setActiveTenantId(me.user.tenantId);
        }
        return apiFetch<SwitchableTenant[]>("/api/tenants/switchable");
      })
      .then((list) => {
        if (active && Array.isArray(list)) setSites(list);
      })
      .catch(() => null);

    return () => {
      active = false;
    };
  }, [pathname]);

  const handleSwitchTenant = (nextId: string) => {
    setActiveTenantId(nextId);
    if (typeof window !== "undefined") {
      localStorage.setItem("br_active_tenant", nextId);
      window.location.reload();
    }
  };

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("br_theme", next ? "dark" : "light");
  };

  const handleLogout = async () => {
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    localStorage.removeItem("br_token");
    localStorage.removeItem("br_active_tenant");
    router.push("/login");
  };

  const renderSidebarBody = () => (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5 dark:border-slate-800">
        <Link href="/home" className="flex min-w-0 items-center gap-2.5">
          <BrandMark branding={branding} size="sm" />
          <div className="min-w-0">
            <div className="truncate text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {branding.companyName}
            </div>
            <div className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {branding.companySlogan}
            </div>
          </div>
        </Link>
        <button
          onClick={() => setMobileOpen(false)}
          className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 lg:hidden"
          aria-label="Tutup menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {SIDEBAR_MENU.filter((item) => item.id !== "tenants" || isSuperAdmin).map((item) => {
          const Icon = ICON_MAP[item.icon] || LayoutDashboard;
          if (item.children) {
            const isOpen = !!openGroups[item.id];
            const hasActiveChild = item.children.some((c) => pathname === c.href);
            return (
              <div key={item.id} className="space-y-1">
                <button
                  type="button"
                  onClick={() =>
                    setOpenGroups((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                  }
                  className={`flex h-10 w-full items-center justify-between rounded-xl px-3 text-sm font-medium transition-colors duration-150 ${
                    hasActiveChild
                      ? "bg-teal-50 text-teal-700 dark:bg-teal-500/10 dark:text-teal-300"
                      : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {isOpen ? (
                    <ChevronDown className="h-4 w-4 opacity-70" />
                  ) : (
                    <ChevronRight className="h-4 w-4 opacity-70" />
                  )}
                </button>
                {isOpen ? (
                  <div className="ml-4 space-y-0.5 border-l border-slate-200 pl-3 dark:border-slate-800">
                    {item.children.map((child) => {
                      const active = pathname === child.href;
                      return (
                        <Link
                          key={child.href}
                          href={child.href}
                          onClick={() => setMobileOpen(false)}
                          className={`flex h-9 items-center rounded-lg px-2.5 text-xs font-medium transition-colors duration-150 ${
                            active
                              ? "bg-teal-600 text-white dark:bg-teal-500 dark:text-slate-950"
                              : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                          }`}
                        >
                          {child.label}
                        </Link>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          }

          const active = pathname === item.href;
          return (
            <Link
              key={item.id}
              href={item.href || "/home"}
              onClick={() => setMobileOpen(false)}
              className={`flex h-10 items-center gap-2.5 rounded-xl px-3 text-sm font-medium transition-colors duration-150 ${
                active
                  ? "bg-teal-600 text-white dark:bg-teal-500 dark:text-slate-950"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 p-3 dark:border-slate-800">
        <Link
          href="/myaccount"
          className="flex h-10 items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <UserCircle className="h-4 w-4" />
          <span>MyAccount</span>
        </Link>
        <button
          onClick={handleLogout}
          className="mt-1 flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-rose-600 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
        >
          <LogOut className="h-4 w-4" />
          <span>Keluar</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Sidebar Desktop */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:block">
        {renderSidebarBody()}
      </aside>

      {/* Sidebar Mobile Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-72 border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            {renderSidebarBody()}
          </aside>
        </div>
      ) : null}

      <div className="lg:pl-64">
        {/* Topbar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/90 px-4 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 lg:hidden dark:border-slate-700 dark:text-slate-300"
              aria-label="Buka menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-950 sm:flex">
              <span
                className={`h-2 w-2 rounded-full ${
                  health?.status === "ok" ? "bg-emerald-500" : "bg-amber-500"
                }`}
              />
              <span className="font-medium text-slate-600 dark:text-slate-300">
                Status Sistem: {health?.status === "ok" ? "Online" : "Memeriksa"}
              </span>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <span className="tabular-nums font-mono text-slate-500 dark:text-slate-400">
                {clock || "--:--:-- WITA"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isSuperAdmin && sites.length > 0 ? (
              <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950">
                <Building2 className="h-3.5 w-3.5 text-teal-600" />
                <select
                  aria-label="Pilih Site / Akun RADIUS"
                  value={activeTenantId}
                  onChange={(e) => handleSwitchTenant(e.target.value)}
                  className="bg-transparent font-semibold text-slate-700 focus:outline-none dark:text-slate-200"
                >
                  {sites.map((s) => (
                    <option key={s.id} value={s.id} className="bg-white dark:bg-slate-900">
                      Site: {s.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : sites[0] ? (
              <div className="hidden items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 md:flex">
                <Building2 className="h-3.5 w-3.5 text-teal-600" />
                <span>{sites[0].name}</span>
              </div>
            ) : null}
            <button
              onClick={toggleTheme}
              aria-label="Ubah tema"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Page Content */}
        <main className="mx-auto max-w-[1440px] p-4 lg:p-8">
          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-balance text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                {title}
              </h1>
              {subtitle ? (
                <p className="text-pretty mt-1 text-sm text-slate-500 dark:text-slate-400">
                  {subtitle}
                </p>
              ) : null}
            </div>
            {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
          </div>

          {children}
        </main>
      </div>
    </div>
  );
}
