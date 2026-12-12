import crypto from "crypto";
import { getTenantPublicUrl, isMasterContext, masterPrisma, prisma } from "../lib/db";
import { decryptSecret } from "../lib/crypto";
import { settleInvoicePayment } from "./billing.service";
import { createAndEnqueueWaLog } from "./fonnte.service";
import { provisionTenantFromOrder } from "./saas.service";

interface TripayRuntimeConfig {
  env: "sandbox" | "production";
  merchantCode: string;
  apiKey: string;
  privateKey: string;
  baseUrl: string;
}

export async function getTripayConfig(): Promise<TripayRuntimeConfig> {
  const sys = await prisma.systemSetting.findUnique({ where: { id: "default" } });
  const allowEnv = isMasterContext();
  const env = ((sys?.tripayEnv || (allowEnv ? process.env.TRIPAY_ENV : undefined) || "sandbox") === "production"
    ? "production"
    : "sandbox") as "sandbox" | "production";

  const merchantCode = sys?.tripayMerchantCode || (allowEnv ? process.env.TRIPAY_MERCHANT_CODE || "" : "");
  const apiKey = sys?.tripayApiKeyEnc
    ? decryptSecret(sys.tripayApiKeyEnc)
    : allowEnv
      ? process.env.TRIPAY_API_KEY || ""
      : "";
  const privateKey = sys?.tripayPrivateKeyEnc
    ? decryptSecret(sys.tripayPrivateKeyEnc)
    : allowEnv
      ? process.env.TRIPAY_PRIVATE_KEY || ""
      : "";

  return {
    env,
    merchantCode,
    apiKey,
    privateKey,
    baseUrl:
      env === "production" ? "https://tripay.co.id/api" : "https://tripay.co.id/api-sandbox"
  };
}

async function getMasterTripayConfig(): Promise<TripayRuntimeConfig> {
  const sys = await masterPrisma.systemSetting.findUnique({ where: { id: "default" } });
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

  const publicUrl = getTenantPublicUrl();
  const payload = {
    method: channelCode,
    merchant_ref: merchantRef,
    amount,
    customer_name: invoice.subscription.customer.name,
    customer_email: invoice.subscription.customer.email || `${invoice.subscription.username}@client.local`,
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

export async function createSaasTripayTransaction(
  order: {
    orderCode: string;
    planSlug: string;
    planName: string;
    billingCycle: string;
    amount: number;
    ispName: string;
    ownerName: string;
    ownerPhone: string;
    domain: string;
  },
  channelCode: string
) {
  const cfg = await getMasterTripayConfig();
  if (!cfg.apiKey || !cfg.privateKey || !cfg.merchantCode) {
    throw new Error("Kredensial Tripay (Merchant Code, API Key, Private Key) belum dikonfigurasi");
  }

  const signature = createTripaySignature({
    merchantCode: cfg.merchantCode,
    merchantRef: order.orderCode,
    amount: order.amount,
    privateKey: cfg.privateKey
  });

  const publicUrl = getTenantPublicUrl();
  const payload = {
    method: channelCode,
    merchant_ref: order.orderCode,
    amount: order.amount,
    customer_name: order.ownerName,
    customer_email: `admin@${order.domain}`,
    customer_phone: order.ownerPhone,
    order_items: [
      {
        sku: order.planSlug.toUpperCase(),
        name: `${order.planName} (${order.billingCycle === "YEARLY" ? "Tahunan" : "Bulanan"}) - ${order.domain}`,
        price: order.amount,
        quantity: 1
      }
    ],
    callback_url: `${publicUrl}/api/webhooks/tripay`,
    return_url: `${publicUrl}/daftar?order=${encodeURIComponent(order.orderCode)}`,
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
      status: string;
      expired_time?: number;
    };
  };

  if (!resp.ok || !result.success || !result.data) {
    throw new Error(result.message || "Gagal membuat tagihan Tripay");
  }

  return result.data;
}

export async function processTripayWebhook(rawBody: string, signatureHeader: string) {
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

  if (payload.merchant_ref?.startsWith("SAAS-")) {
    const masterCfg = await getMasterTripayConfig();
    if (!verifyTripayCallbackSignature(rawBody, signatureHeader, masterCfg.privateKey)) {
      throw new Error("Signature webhook Tripay tidak valid");
    }
    const order = await masterPrisma.tenantOrder.findUnique({
      where: { orderCode: payload.merchant_ref }
    });
    if (!order) {
      throw new Error(`Order pendaftaran tidak ditemukan: ${payload.merchant_ref}`);
    }
    if (order.status === "PAID" && order.provisionedAt) {
      return { success: true, idempotent: true, unisolated: false };
    }
    await masterPrisma.tenantOrder.update({
      where: { id: order.id },
      data: {
        status: payload.status,
        paidAt: payload.status === "PAID" ? new Date((payload.paid_at || Date.now() / 1000) * 1000) : null
      }
    });
    if (payload.status === "PAID") {
      await provisionTenantFromOrder(order.id);
    }
    return { success: true, idempotent: false, unisolated: false };
  }

  const cfg = await getTripayConfig();
  if (!verifyTripayCallbackSignature(rawBody, signatureHeader, cfg.privateKey)) {
    throw new Error("Signature webhook Tripay tidak valid");
  }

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

// === Tripay Merchant 2 — Khusus Top-Up Saldo & PPOB Pelanggan (Audit Terpisah) ===
export async function getTripayPpobConfig(): Promise<TripayRuntimeConfig> {
  const sys = await prisma.systemSetting.findUnique({ where: { id: "default" } });
  const allowEnv = isMasterContext();
  const env = ((sys?.tripayPpobEnv || (allowEnv ? process.env.TRIPAY_PPOB_ENV : undefined) || "sandbox") === "production"
    ? "production"
    : "sandbox") as "sandbox" | "production";

  const merchantCode =
    sys?.tripayPpobMerchantCode || (allowEnv ? process.env.TRIPAY_PPOB_MERCHANT_CODE || "" : "");
  const apiKey = sys?.tripayPpobApiKeyEnc
    ? decryptSecret(sys.tripayPpobApiKeyEnc)
    : allowEnv
      ? process.env.TRIPAY_PPOB_API_KEY || ""
      : "";
  const privateKey = sys?.tripayPpobPrivateKeyEnc
    ? decryptSecret(sys.tripayPpobPrivateKeyEnc)
    : allowEnv
      ? process.env.TRIPAY_PPOB_PRIVATE_KEY || ""
      : "";

  return {
    env,
    merchantCode,
    apiKey,
    privateKey,
    baseUrl:
      env === "production" ? "https://tripay.co.id/api" : "https://tripay.co.id/api-sandbox"
  };
}

export async function getTripayPpobChannels() {
  const cfg = await getTripayPpobConfig();
  if (!cfg.apiKey) {
    return [
      { code: "QRIS", name: "QRIS (Tripay PPOB)", group: "E-Wallet", active: true, configured: false },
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

export async function createTripayClientTopup(customerId: string, amount: number, channelCode: string) {
  const cleanAmount = Math.round(Number(amount));
  if (!Number.isFinite(cleanAmount) || cleanAmount < 10_000 || cleanAmount > 10_000_000) {
    throw new Error("Nominal Top-Up harus antara Rp 10.000 sampai Rp 10.000.000");
  }

  const cfg = await getTripayPpobConfig();
  if (!cfg.apiKey || !cfg.privateKey || !cfg.merchantCode) {
    throw new Error(
      "Kredensial Tripay Merchant 2 (Top-Up PPOB) belum diatur. Silakan isi di Setting > Pembayaran (Tripay)."
    );
  }

  const customer = await prisma.customer.findUnique({ where: { id: customerId } });
  if (!customer) throw new Error("Data pelanggan tidak ditemukan");

  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  const merchantRef = `TOPUP-${Date.now()}-${rand}`;
  const signature = createTripaySignature({
    merchantCode: cfg.merchantCode,
    merchantRef,
    amount: cleanAmount,
    privateKey: cfg.privateKey
  });

  const publicUrl = getTenantPublicUrl();
  const payload = {
    method: channelCode,
    merchant_ref: merchantRef,
    amount: cleanAmount,
    customer_name: customer.name,
    customer_email: customer.email || `${customer.customerCode.toLowerCase()}@client.local`,
    customer_phone: customer.phone,
    order_items: [
      {
        sku: "WALLET-TOPUP",
        name: `Top-Up Saldo PPOB (${customer.name})`,
        price: cleanAmount,
        quantity: 1
      }
    ],
    callback_url: `${publicUrl}/api/webhooks/tripay-ppob`,
    return_url: `${publicUrl}/portal`,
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
    throw new Error(result.message || "Gagal membuat transaksi Top-Up Tripay");
  }

  const d = result.data;
  return prisma.clientWalletTopup.create({
    data: {
      customerId: customer.id,
      merchantRef: d.merchant_ref,
      externalRef: d.reference,
      provider: "TRIPAY_PPOB",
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
}

export async function processTripayPpobWebhook(rawBody: string, signatureHeader: string) {
  const cfg = await getTripayPpobConfig();
  if (!verifyTripayCallbackSignature(rawBody, signatureHeader, cfg.privateKey)) {
    throw new Error("Signature webhook Tripay PPOB tidak valid");
  }

  const payload = JSON.parse(rawBody) as {
    reference: string;
    merchant_ref: string;
    payment_method: string;
    total_amount: number;
    status: string;
    paid_at?: number;
  };

  const topup = await prisma.clientWalletTopup.findUnique({
    where: { externalRef: payload.reference },
    include: { customer: true }
  });
  if (!topup) {
    throw new Error(`Referensi Top-Up Tripay PPOB tidak ditemukan: ${payload.reference}`);
  }

  if (topup.status === "PAID") {
    return { success: true, idempotent: true };
  }

  if (payload.status !== "PAID") {
    await prisma.clientWalletTopup.update({
      where: { id: topup.id },
      data: {
        status: payload.status || topup.status,
        rawPayload: payload as unknown as object
      }
    });
    return { success: true, idempotent: false };
  }

  const creditResult = await prisma.$transaction(async (tx) => {
    const claimed = await tx.clientWalletTopup.updateMany({
      where: { id: topup.id, status: { not: "PAID" } },
      data: {
        status: "PAID",
        paidAt: new Date((payload.paid_at || Date.now() / 1000) * 1000),
        rawPayload: payload as unknown as object
      }
    });
    if (claimed.count === 0) {
      return { idempotent: true, balanceAfter: topup.customer.walletBalance };
    }

    const cust = await tx.customer.findUniqueOrThrow({ where: { id: topup.customerId } });
    const balanceBefore = cust.walletBalance;
    const creditAmount = topup.amount;
    const balanceAfter = balanceBefore + creditAmount;

    await tx.customer.update({
      where: { id: cust.id },
      data: { walletBalance: balanceAfter }
    });

    await tx.clientWalletLedger.create({
      data: {
        customerId: cust.id,
        type: "TOPUP",
        amount: creditAmount,
        balanceBefore,
        balanceAfter,
        reference: payload.reference,
        description: `Top-Up Saldo via Tripay (${payload.payment_method})`
      }
    });

    return { idempotent: false, balanceAfter };
  });

  if (!creditResult.idempotent && topup.customer.phone) {
    await createAndEnqueueWaLog({
      phone: topup.customer.phone,
      message: `Top-Up Saldo sebesar Rp ${topup.amount.toLocaleString("id-ID")} berhasil masuk. Saldo aktif Anda sekarang: Rp ${creditResult.balanceAfter.toLocaleString("id-ID")}.`
    }).catch(() => null);
  }

  return { success: true, idempotent: creditResult.idempotent };
}
