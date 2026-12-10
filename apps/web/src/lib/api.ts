export async function apiFetch<T>(
  path: string,
  init?: RequestInit
): Promise<T> {
  const token =
    typeof window !== "undefined" ? localStorage.getItem("br_token") : null;
  const activeTenant =
    typeof window !== "undefined" ? localStorage.getItem("br_active_tenant") : null;

  const headers = new Headers(init?.headers || {});
  if (!headers.has("Content-Type") && init?.body && typeof init.body === "string") {
    headers.set("Content-Type", "application/json");
  }
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (activeTenant && !headers.has("x-tenant-id")) {
    headers.set("x-tenant-id", activeTenant);
  }

  const res = await fetch(path, {
    ...init,
    headers,
    credentials: "include"
  });

  if (res.status === 401 && typeof window !== "undefined" && !path.includes("/auth/login")) {
    localStorage.removeItem("br_token");
    window.location.href = "/login";
    throw new Error("Sesi berakhir, silakan login ulang");
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string; message?: string }).error || (data as { message?: string }).message || `HTTP ${res.status}`);
  }
  return data as T;
}

export function formatDotNumber(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  const raw = typeof value === "number" ? Math.round(value).toString() : value.replace(/\D/g, "");
  if (!raw) return "";
  const cleaned = raw.replace(/^0+(?=\d)/, "");
  return cleaned.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function parseDotNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  return digits.replace(/^0+(?=\d)/, "");
}

export function fmtRp(value: number | null | undefined): string {
  const num = Math.round(Number(value ?? 0));
  if (!Number.isFinite(num)) return "Rp 0";
  const abs = Math.abs(num)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return num < 0 ? `-Rp ${abs}` : `Rp ${abs}`;
}

export function fmtDate(iso: string | Date | null | undefined): string {
  if (!iso) return "-";
  return new Date(iso).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
}

export function escapeHtml(raw: string | null | undefined): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function sanitizeHexColor(raw: string | null | undefined, fallback = "#007BFF"): string {
  if (!raw) return fallback;
  return /^#[0-9a-fA-F]{6}$/.test(raw.trim()) ? raw.trim() : fallback;
}

export function fmtDateTime(iso: string | Date | null | undefined): string {
  if (!iso) return "-";
  return new Date(iso).toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}
