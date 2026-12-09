import { AppShell } from "@/components/layout/AppShell";
import { StatusBadge, Surface } from "@/components/ui/primitives";

export default function AboutPage() {
  return (
    <AppShell
      title="Tentang Sistem"
      subtitle="Informasi versi, arsitektur engine, dan alokasi infrastruktur MomoNet RADIUS."
    >
      <Surface className="space-y-4 p-6 text-sm">
        <div className="flex items-center justify-between">
          <span className="font-semibold">MomoNet Billing & FreeRADIUS</span>
          <StatusBadge tone="emerald">v1.0.0 — Self-Hosted</StatusBadge>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <div className="text-xs text-slate-500">Engine Stack</div>
            <div className="mt-1 font-medium">
              Next.js 15 + Fastify + BullMQ + PostgreSQL 16 + Redis 7 + FreeRADIUS 3.2
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <div className="text-xs text-slate-500">Integrasi Phase 1</div>
            <div className="mt-1 font-medium">
              MikroTik RouterOS v6/v7 (CoA/PoD 3799), Tripay PG, Fonnte WA Gateway
            </div>
          </div>
        </div>
      </Surface>
    </AppShell>
  );
}
