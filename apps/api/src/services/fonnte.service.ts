import { normalizePhone, formatRupiah } from "@momonet/shared";
import { getCurrentTenantContext, isMasterContext, prisma } from "../lib/db";
import { decryptSecret } from "../lib/crypto";
import { enqueueWhatsappMessage } from "../lib/queues";
import type { WaTriggerTypeKey } from "./wa-templates";

export function formatIdDate(date: Date): string {
  return date.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric"
  });
}

export function formatIdDateTime(date: Date): string {
  return date.toLocaleString("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

export function renderTemplate(body: string, variables: Record<string, string>): string {
  return body.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string) => {
    return key in variables ? variables[key] : match;
  });
}

export async function createAndEnqueueWaLog(params: {
  phone: string;
  message: string;
  extraDelayMs?: number;
  dedupWindowMs?: number;
}): Promise<{ id: string; deduplicated: boolean }> {
  const normalizedPhone = normalizePhone(params.phone);
  const windowMs = params.dedupWindowMs ?? 60_000;
  const since = new Date(Date.now() - windowMs);

  const existing = await prisma.waLog.findFirst({
    where: {
      phone: normalizedPhone,
      message: params.message,
      status: { in: ["QUEUED", "SENDING", "SENT"] },
      createdAt: { gte: since }
    },
    orderBy: { createdAt: "desc" }
  });

  if (existing) {
    return { id: existing.id, deduplicated: true };
  }

  const log = await prisma.waLog.create({
    data: {
      gateway: "FONNTE",
      phone: normalizedPhone,
      message: params.message,
      status: "QUEUED"
    }
  });

  const setting = await prisma.systemSetting.findUnique({ where: { id: "default" } });
  const baseDelayMs = (setting?.fonnteDelaySeconds ?? 3) * 1000;
  await enqueueWhatsappMessage(
    {
      waLogId: log.id,
      phone: normalizedPhone,
      message: params.message,
      tenantDbName: getCurrentTenantContext()?.dbName || null
    },
    baseDelayMs + (params.extraDelayMs ?? 0)
  );
  return { id: log.id, deduplicated: false };
}

export async function queueTriggerNotification(params: {
  triggerType: WaTriggerTypeKey;
  phone: string;
  variables: Record<string, string>;
}): Promise<string | null> {
  const template = await prisma.waTemplate.findUnique({
    where: { triggerType: params.triggerType }
  });
  if (!template || !template.isActive) return null;

  const message = renderTemplate(template.body, params.variables);
  const res = await createAndEnqueueWaLog({
    phone: params.phone,
    message
  });
  return res.id;
}

export async function sendViaFonnte(params: {
  phone: string;
  message: string;
}): Promise<{ ok: boolean; externalId?: string; error?: string }> {
  const setting = await prisma.systemSetting.findUnique({ where: { id: "default" } });
  const token = setting?.fonnteTokenEnc
    ? decryptSecret(setting.fonnteTokenEnc)
    : isMasterContext()
      ? process.env.FONNTE_TOKEN || ""
      : "";

  if (!token) {
    return {
      ok: false,
      error: "Token Fonnte belum dikonfigurasi pada menu WhatsApp / Setting"
    };
  }

  const body = new URLSearchParams({
    target: normalizePhone(params.phone),
    message: params.message,
    countryCode: "62"
  });

  const resp = await fetch("https://api.fonnte.com/send", {
    method: "POST",
    headers: {
      Authorization: token
    },
    body
  });

  const json = (await resp.json().catch(() => ({}))) as {
    status?: boolean;
    id?: Array<string | number>;
    reason?: string;
    detail?: string;
  };

  if (!resp.ok || json.status === false) {
    return {
      ok: false,
      error: json.reason || json.detail || `HTTP ${resp.status}`
    };
  }

  return {
    ok: true,
    externalId:
      Array.isArray(json.id) && json.id[0] !== undefined && json.id[0] !== null
        ? String(json.id[0])
        : undefined
  };
}

export function buildInvoiceVariables(params: {
  customerName: string;
  serviceNumber: string;
  invoiceNumber: string;
  totalAmount: number;
  dueDate: Date;
  packageName: string;
  payLink: string;
  channel?: string | null;
  paidAt?: Date | null;
  isolateDate?: Date | null;
}): Record<string, string> {
  const formattedTotal = formatRupiah(params.totalAmount);
  const formattedDue = formatIdDate(params.dueDate);
  const formattedPaidAt = formatIdDateTime(params.paidAt || new Date());
  const formattedIsolate = formatIdDate(params.isolateDate || params.dueDate);
  const channelLabel = params.channel || "Pembayaran Online";

  return {
    // Placeholder standar notifikasi WhatsApp
    invoice: params.invoiceNumber,
    nama_pelanggan: params.customerName,
    nolayanan: params.serviceNumber,
    profile: params.packageName,
    jatuh_tempo: formattedDue,
    total: formattedTotal,
    link_invoice: params.payLink,
    channel: channelLabel,
    tgl_lunas: formattedPaidAt,
    tgl_isolir: formattedIsolate,
    // Legacy aliases for custom templates
    nama: params.customerName,
    id_pelanggan: params.serviceNumber,
    no_invoice: params.invoiceNumber,
    nominal: formattedTotal,
    paket: params.packageName,
    link_bayar: params.payLink
  };
}

export function buildRegistrationVariables(params: {
  customerName: string;
  serviceNumber: string;
  phone: string;
  installAddress: string;
  packageName: string;
  price: number;
  billingType: string;
  activeDate?: Date | null;
  isolateDate?: Date | null;
  clientAreaUrl: string;
}): Record<string, string> {
  const formattedPrice = formatRupiah(params.price);
  const formattedActive = params.activeDate ? formatIdDate(params.activeDate) : "-";
  const formattedIsolate = params.isolateDate ? formatIdDate(params.isolateDate) : "-";
  return {
    nama_pelanggan: params.customerName,
    nolayanan: params.serviceNumber,
    phone: params.phone,
    alamat_pasang: params.installAddress || "-",
    alamat: params.installAddress || "-",
    profile: params.packageName,
    harga: formattedPrice,
    jenis_tagihan: params.billingType,
    tgl_aktif: formattedActive,
    tgl_isolir: formattedIsolate,
    link_client_area: params.clientAreaUrl,
    // Legacy aliases
    nama: params.customerName,
    id_pelanggan: params.serviceNumber,
    paket: params.packageName,
    link_bayar: params.clientAreaUrl
  };
}

export function buildTicketVariables(params: {
  ticketNumber: string;
  serviceNumber?: string | null;
  title?: string | null;
  description?: string | null;
  customerName: string;
  phone: string;
  address?: string | null;
  status?: string | null;
  createdAt?: Date | null;
  updatedAt?: Date | null;
  scheduledAt?: Date | string | null;
}): Record<string, string> {
  const now = new Date();
  const tglMasuk = formatIdDateTime(params.createdAt || now);
  const tglUpdate = formatIdDateTime(params.updatedAt || now);
  const tglPengerjaan =
    params.scheduledAt instanceof Date
      ? formatIdDateTime(params.scheduledAt)
      : params.scheduledAt
        ? String(params.scheduledAt)
        : tglUpdate;
  const desc = params.description?.trim() || "-";

  return {
    no_tiket: params.ticketNumber,
    nolayanan: params.serviceNumber || "-",
    judul: params.title || "-",
    deskripsi: desc,
    nama_pelanggan: params.customerName,
    phone: params.phone,
    alamat: params.address || "-",
    status: params.status || "BARU",
    tgl_masuk: tglMasuk,
    tgl_update: tglUpdate,
    tgl_pengerjaan: tglPengerjaan,
    // Legacy aliases
    nama: params.customerName,
    catatan: desc,
    jadwal: tglPengerjaan
  };
}

export function buildVoucherVariables(params: {
  voucherCode: string;
  packageName: string;
  price: number;
  validityLabel: string;
  quotaLimit?: string | null;
  durationLimit?: string | null;
  activeAt?: Date | string | null;
  expiredAt?: Date | string | null;
  outletName?: string | null;
  loginUrl?: string | null;
}): Record<string, string> {
  const formattedPrice = formatRupiah(params.price);
  const tglAktif =
    params.activeAt instanceof Date ? formatIdDateTime(params.activeAt) : params.activeAt || "-";
  const tglExpired =
    params.expiredAt instanceof Date ? formatIdDateTime(params.expiredAt) : params.expiredAt || "-";

  return {
    kode_voucher: params.voucherCode,
    profile: params.packageName,
    porfile: params.packageName, // Alias kompatibilitas template lama
    paket: params.packageName,
    harga_jual: formattedPrice,
    masa_aktif: params.validityLabel,
    durasi: params.validityLabel,
    limit_quota: params.quotaLimit || "Unlimited",
    limit_durasi: params.durationLimit || params.validityLabel,
    tgl_aktif: tglAktif,
    tgl_expired: tglExpired,
    outlet: params.outletName || "Pusat",
    url_login: params.loginUrl || "-"
  };
}
