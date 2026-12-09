"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Layers } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Button, StatusBadge, Surface } from "@/components/ui/primitives";

export function ModuleRoadmapView({
  title,
  subtitle,
  phase,
  highlights
}: {
  title: string;
  subtitle: string;
  phase: string;
  highlights: string[];
}) {
  return (
    <AppShell title={title} subtitle={subtitle}>
      <Surface className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-600 dark:bg-teal-500/10 dark:text-teal-400">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold">{title}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Skema database & endpoint kerangka sudah siap di backend
              </p>
            </div>
          </div>
          <StatusBadge tone="sky">{phase}</StatusBadge>
        </div>

        <ul className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {highlights.map((item) => (
            <li
              key={item}
              className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
            >
              {item}
            </li>
          ))}
        </ul>

        <div className="mt-6 flex gap-3">
          <Link href="/home">
            <Button variant="secondary">
              Kembali ke Dashboard <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </Surface>
    </AppShell>
  );
}
