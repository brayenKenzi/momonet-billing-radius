import crypto from "crypto";
import { prisma } from "../lib/db";
import { decryptSecret } from "../lib/crypto";
import { settleInvoicePayment } from "./billing.service";

interface TripayRuntimeConfig {
  env: "sandbox" | "production";
  merchantCode: string;
  apiKey: string;
  privateKey: string;
  baseUrl: string;
}

export async function getTripayConfig(): Promise<TripayRuntimeConfig> {
  const sys = await prisma.systemSetting.findUnique({ where: { id: "default" } });
  const env = ((sys?.tripayEnv || process.env.TRIPAY_ENV || "sandbox") === "production"
    ? "production"
    : "sandbox") as "sandbox" | "production";

  const merchantCode = sys?.tripayMerchantCode || process.env.TRIPAY_MERCHANT_CODE || "";
  const apiKey = sys?.tripayApiKeyEnc
    ? decryptSecret(sys.tripayApiKeyEnc)
    : process.env.TRIPAY_API_KEY || "";
  const privateKey = sys?.tripayPrivateKeyEnc
    ? decryptSecret(sys.tripayPrivateKeyEnc)
    : process.env.TRIPAY_PRIVATE_KEY || "";

  return {
    env,
    merchantCode,
    apiKey,
    privateKey,
    baseUrl:
      env === "production" ? "https://tripay.co.id/api" : "https://tripay.co.id/api-sandbox"
  };
}

export function createTripaySignature(params: {
  merchantCode: string;
  merchantRef: string;
  amount: number;
  privateKey: string;
}): string {
  return crypto
    .createHmac("sha256", params.privateKey)
    .update(`${params.merchantCode}${params.merchantRef}${params.amount}`)
    .digest("hex");
}

export function verifyTripayCallbackSignature(
  rawBody: string,
  receivedSignature: string,
  privateKey: string
): boolean {
  if (!receivedSignature || !privateKey) return false;
  const expected = crypto.createHmac("sha256", privateKey).update(rawBody).digest("hex");
  const sigBuf = Buffer.from(receivedSignature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export async function getTripayChannels() {
  const cfg = await getTripayConfig();
  if (!cfg.apiKey) {
    return [
      { code: "QRIS", name: "QRIS (Tripay)", group: "E-Wallet", active: true, configured: false },
      { code: "BRIVA", name: "BRI Virtual Account", group: "Virtual Account", active: true, configured: false },
      { code: "BCAVA", name: "BCA Virtual Account", group: "Virtual Account", active: true, configured: false },
      { code: "BNIVA", name: "BNI Virtual Account", group: "Virtual Account", active: true, configured: false },
      { code: "MANDIRIVA", name: "Mandiri Virtual Account", group: "Virtual Account", active: true, configured: false }
    ];
  }

  const resp = await fetch(`${cfg.baseUrl}/merchant/payment-channel`, {
    headers: { Authorization: `Bearer ${cfg.apiKey}` }
  });
  const json = (await resp.json()) as {
    success?: boolean;
    data?: Array<{ code: string; name: string; group: string; active: boolean }>;
  };
  return json.data || [];
}

export async function createTripayTransaction(invoiceId: string, channelCode: string) {
  const cfg = await getTripayConfig();
  if (!cfg.apiKey || !cfg.privateKey || !cfg.merchantCode) {
    throw new Error("Kredensial Tripay (Merchant Code, API Key, Private Key) belum dikonfigurasi");
  }

  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    include: {
      items: true,
      subscription: { include: { customer: true, profile: true } }
    }
  });
  if (!invoice) throw new Error("Invoice tidak ditemukan");
  if (invoice.status === "PAID") throw new Error("Invoice sudah lunas");

  const merchantRef = `${invoice.invoiceNumber}-${Date.now()}`;
  const amount = invoice.totalAmount;
  const signature = createTripaySignature({
    merchantCode: cfg.merchantCode,
    merchantRef,
    amount,
    privateKey: cfg.privateKey
  });

  const publicUrl = process.env.PUBLIC_APP_URL || "http://10.10.10.7:4100";
  const payload = {
    method: channelCode,
    merchant_ref: merchantRef,
    amount,
    customer_name: invoice.subscription.customer.name,
    customer_email: invoice.subscription.customer.email || `${invoice.subscription.username}@momonet.local`,
    customer_phone: invoice.subscription.customer.phone,
    order_items: [
      {
        sku: invoice.subscription.profile.radiusGroup,
        name: `Internet ${invoice.subscription.profile.name} (${invoice.invoiceNumber})`,
        price: amount,
        quantity: 1
      }
    ],
    callback_url: `${publicUrl}/api/webhooks/tripay`,
    return_url: `${publicUrl}/billing/paid`,
    expired_time: Math.floor(Date.now() / 1000) + 24 * 3600,
    signature
  };

  const resp = await fetch(`${cfg.baseUrl}/transaction/create`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });

  const result = (await resp.json()) as {
    success?: boolean;
    message?: string;
    data?: {
      reference: string;
      merchant_ref: string;
      payment_method: string;
      payment_name: string;
      pay_code?: string;
      checkout_url?: string;
      amount: number;
      fee_merchant: number;
      fee_customer: number;
      amount_received: number;
      status: string;
      expired_time?: number;
    };
  };

  if (!resp.ok || !result.success || !result.data) {
    throw new Error(result.message || "Gagal membuat transaksi Tripay");
  }

  const d = result.data;
  const pgTx = await prisma.pgTransaction.create({
    data: {
      provider: "TRIPAY",
      invoiceId: invoice.id,
      merchantRef: d.merchant_ref,
      externalRef: d.reference,
      channel: d.payment_method,
      channelName: d.payment_name,
      payCode: d.pay_code || null,
      checkoutUrl: d.checkout_url || null,
      amount: d.amount,
      feeMerchant: d.fee_merchant || 0,
      feeCustomer: d.fee_customer || 0,
      netAmount: d.amount_received || d.amount,
      status: d.status || "UNPAID",
      expiredAt: d.expired_time ? new Date(d.expired_time * 1000) : null,
      rawPayload: result as unknown as object
    }
  });

  return pgTx;
}

export async function processTripayWebhook(rawBody: string, signatureHeader: string) {
  const cfg = await getTripayConfig();
  if (!verifyTripayCallbackSignature(rawBody, signatureHeader, cfg.privateKey)) {
    throw new Error("Signature webhook Tripay tidak valid");
  }

  const payload = JSON.parse(rawBody) as {
    reference: string;
    merchant_ref: string;
    payment_method: string;
    payment_method_code?: string;
    total_amount: number;
    fee_merchant?: number;
    fee_customer?: number;
    amount_received?: number;
    status: string;
    paid_at?: number;
  };

  const pgTx = await prisma.pgTransaction.findUnique({
    where: { externalRef: payload.reference }
  });
  if (!pgTx) {
    throw new Error(`Referensi transaksi Tripay tidak ditemukan: ${payload.reference}`);
  }

  // Idempotency guard: sudah diproses PAID sebelumnya
  if (pgTx.status === "PAID") {
    return { success: true, idempotent: true, unisolated: false };
  }

  await prisma.pgTransaction.update({
    where: { id: pgTx.id },
    data: {
      status: payload.status,
      paidAt: payload.status === "PAID" ? new Date((payload.paid_at || Date.now() / 1000) * 1000) : null,
      rawPayload: payload as unknown as object
    }
  });

  if (payload.status === "PAID") {
    const settled = await settleInvoicePayment({
      invoiceId: pgTx.invoiceId,
      amount: payload.total_amount || pgTx.amount,
      feeAmount: (payload.fee_merchant || 0) + (payload.fee_customer || 0),
      method: "PAYMENT_GATEWAY",
      channel: `Tripay - ${payload.payment_method}`,
      reference: payload.reference,
      recordedBy: "Tripay Webhook",
      note: `Ref: ${payload.reference}`
    });
    return { success: true, idempotent: false, unisolated: settled.unisolated };
  }

  return { success: true, idempotent: false, unisolated: false };
}
