"use client";

import React from "react";
import { Button } from "./primitives";

export function SelectionActionBar({
  count,
  label,
  singleName,
  onClear,
  children
}: {
  count: number;
  label: string;
  singleName?: string | null;
  onClear: () => void;
  children: React.ReactNode;
}) {
  if (count <= 0) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950/60">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="inline-flex items-center rounded-lg bg-teal-600 px-2.5 py-1 font-semibold text-white">
          {count} {label}
        </span>
        {singleName ? (
          <span className="truncate font-semibold text-slate-700 dark:text-slate-200">
            {singleName}
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {children}
        <Button size="sm" variant="ghost" onClick={onClear}>
          Batal Pilih
        </Button>
      </div>
    </div>
  );
}
