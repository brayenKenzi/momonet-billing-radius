"use client";

import React, { useEffect, useState } from "react";

export interface BrandingData {
  companyName: string;
  companySlogan: string;
  companyLogoUrl: string | null;
  logoVersion?: string;
  csWhatsapp: string;
  portalInfoBanner: string;
  portalLoginMode: string;
}

export const DEFAULT_BRANDING: BrandingData = {
  companyName: "Billing ISP",
  companySlogan: "Manajemen Billing Internet",
  companyLogoUrl: null,
  logoVersion: "default",
  csWhatsapp: "",
  portalInfoBanner: "",
  portalLoginMode: "NO_PASS_WEB_OTP"
};

function computeInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0] || ""}${words[1][0] || ""}`.toUpperCase();
  }
  return (words[0] || "BI").slice(0, 2).toUpperCase();
}

function syncDocumentFavicon(version: string) {
  if (typeof document === "undefined") return;
  const href = `/api/public/favicon?v=${encodeURIComponent(version)}`;
  const selectors = ['link[rel="icon"]', 'link[rel="shortcut icon"]', 'link[rel="apple-touch-icon"]'];
  let updatedAny = false;
  for (const sel of selectors) {
    const links = document.querySelectorAll<HTMLLinkElement>(sel);
    links.forEach((link) => {
      link.href = href;
      updatedAny = true;
    });
  }
  if (!updatedAny) {
    const link = document.createElement("link");
    link.rel = "icon";
    link.href = href;
    document.head.appendChild(link);
  }
}

export function usePublicBranding(): BrandingData {
  const [branding, setBranding] = useState<BrandingData>(DEFAULT_BRANDING);

  useEffect(() => {
    let active = true;
    const load = () => {
      fetch("/api/public/branding", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (active && data && typeof data.companyName === "string") {
            const logoVer = data.logoVersion || "default";
            const resolvedName = data.companyName || DEFAULT_BRANDING.companyName;
            setBranding({
              companyName: resolvedName,
              companySlogan: data.companySlogan || DEFAULT_BRANDING.companySlogan,
              companyLogoUrl: data.companyLogoUrl || null,
              logoVersion: logoVer,
              csWhatsapp: data.csWhatsapp || "",
              portalInfoBanner: data.portalInfoBanner || "",
              portalLoginMode: data.portalLoginMode || "NO_PASS_WEB_OTP"
            });
            syncDocumentFavicon(logoVer);
            if (typeof document !== "undefined" && resolvedName) {
              document.title = `${resolvedName} — Billing & Layanan Internet`;
            }
          }
        })
        .catch(() => null);
    };

    load();
    const onUpdated = () => load();
    window.addEventListener("br_branding_updated", onUpdated);
    return () => {
      active = false;
      window.removeEventListener("br_branding_updated", onUpdated);
    };
  }, []);

  return branding;
}

export function BrandMark({
  branding,
  size = "md",
  className = ""
}: {
  branding: Pick<BrandingData, "companyName" | "companyLogoUrl">;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [branding.companyLogoUrl]);

  const sizeClass =
    size === "lg"
      ? "h-14 w-14 rounded-2xl text-lg"
      : size === "sm"
        ? "h-9 w-9 rounded-xl text-xs"
        : "h-11 w-11 rounded-xl text-sm";

  if (branding.companyLogoUrl && !imgError) {
    return (
      <div
        className={`flex shrink-0 items-center justify-center overflow-hidden bg-white p-1 outline-1 outline-black/10 -outline-offset-1 dark:bg-slate-900 dark:outline-white/10 ${sizeClass} ${className}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={branding.companyLogoUrl}
          alt={`Logo ${branding.companyName}`}
          onError={() => setImgError(true)}
          className="h-full w-full object-contain"
        />
      </div>
    );
  }

  return (
    <div
      className={`flex shrink-0 items-center justify-center bg-teal-600 font-mono font-bold text-white shadow-sm dark:bg-teal-500 dark:text-slate-950 ${sizeClass} ${className}`}
    >
      {computeInitials(branding.companyName)}
    </div>
  );
}
