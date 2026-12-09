import { normalizePhone, formatRupiah } from "@momonet/shared";
import { prisma } from "../lib/db";
import { decryptSecret } from "../lib/crypto";
import { enqueueWhatsappMessage } from "../lib/queues";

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
    { waLogId: log.id, phone: normalizedPhone, message: params.message },
    baseDelayMs + (params.extraDelayMs ?? 0)
  );
  return { id: log.id, deduplicated: false };
}

export async function queueTriggerNotification(params: {
  triggerType:
    | "REGISTRASI"
    | "PENAGIHAN"
    | "ISOLIR"
    | "LUNAS"
    | "TIKET_MASUK"
    | "UPDATE_TIKET"
    | "JADWAL_TIKET"
    | "KIRIM_VOUCHER";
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
    : process.env.FONNTE_TOKEN || "";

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
}): Record<string, string> {
  return {
    nama: params.customerName,
    id_pelanggan: params.serviceNumber,
    no_invoice: params.invoiceNumber,
    nominal: formatRupiah(params.totalAmount),
    jatuh_tempo: params.dueDate.toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "long",
      year: "numeric"
    }),
    paket: params.packageName,
    link_bayar: params.payLink
  };
}
