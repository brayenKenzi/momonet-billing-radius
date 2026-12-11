import crypto from "crypto";
import { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/db";
import { hashPassword } from "../lib/crypto";
import { requireSuperAdmin } from "../lib/auth";
import { createRateLimiter } from "../lib/rate-limit";
import {
  computeSaasOrderAmount,
  getSaasBaseDomain,
  getSaasPlanBySlug,
  isSubdomainAvailable,
  provisionTenantFromOrder,
  SAAS_PLANS
} from "../services/saas.service";
import { createSaasTripayTransaction, getTripayChannels } from "../services/tripay.service";

const createSaasOrderSchema = z.object({
  planSlug: z.enum(["starter", "basic", "premium", "gold", "corporate"]),
  billingCycle: z.enum(["MONTHLY", "YEARLY"]).default("MONTHLY"),
  subdomainCode: z.string().min(3).max(32),
  ispName: z.string().min(2).max(80),
  ownerName: z.string().min(2).max(80),
  ownerPhone: z.string().min(8).max(24),
  adminUsername: z
    .string()
    .min(3)
    .max(32)
    .regex(/^[a-zA-Z0-9._-]+$/, "Username hanya boleh huruf, angka, titik, garis bawah, atau strip"),
  adminPassword: z.string().min(6).max(64),
  channel: z.string().min(2).max(32).default("MANUAL")
});

function sanitizeOrderResponse(order: {
  id: string;
  orderCode: string;
  planSlug: string;
  planName: string;
  billingCycle: string;
  amount: number;
  subdomainCode: string;
  domain: string;
  ispName: string;
  ownerName: string;
  ownerPhone: string;
  adminUsername: string;
  channel: string;
  channelName: string | null;
  externalRef: string | null;
  payCode: string | null;
  checkoutUrl: string | null;
  status: string;
  tenantId: string | null;
  paidAt: Date | null;
  provisionedAt: Date | null;
  expiredAt: Date | null;
  createdAt: Date;
}) {
  return {
    id: order.id,
    orderCode: order.orderCode,
    planSlug: order.planSlug,
    planName: order.planName,
    billingCycle: order.billingCycle,
    amount: order.amount,
    subdomainCode: order.subdomainCode,
    domain: order.domain,
    ispName: order.ispName,
    ownerName: order.ownerName,
    ownerPhone: order.ownerPhone,
    adminUsername: order.adminUsername,
    channel: order.channel,
    channelName: order.channelName,
    externalRef: order.externalRef,
    payCode: order.payCode,
    checkoutUrl: order.checkoutUrl,
    status: order.status,
    tenantId: order.tenantId,
    paidAt: order.paidAt,
    provisionedAt: order.provisionedAt,
    expiredAt: order.expiredAt,
    createdAt: order.createdAt,
    dashboardUrl: order.status === "PAID" && order.provisionedAt ? `https://${order.domain}/login` : null
  };
}

export async function registerSaasRoutes(app: FastifyInstance) {
  app.get("/api/public/saas/config", async () => {
    const [baseDomain, branding] = await Promise.all([
      getSaasBaseDomain(),
      prisma.systemSetting.findUnique({
        where: { id: "default" },
        select: {
          companyName: true,
          companySlogan: true,
          companyLogoUrl: true,
          csWhatsapp: true
        }
      })
    ]);

    return {
      baseDomain,
      plans: SAAS_PLANS,
      branding: {
        companyName: branding?.companyName || "Cloud RADIUS ISP",
        companySlogan: branding?.companySlogan || "Billing ISP & Manajemen RADIUS MikroTik",
        companyLogoUrl: branding?.companyLogoUrl || null,
        csWhatsapp: branding?.csWhatsapp || ""
      }
    };
  });

  app.get("/api/public/saas/channels", async () => {
    try {
      const channels = await getTripayChannels();
      const active = channels.filter((c) => c.active !== false);
      if (active.length > 0) {
        return active;
      }
    } catch {
      // Fallback ke transfer manual jika Tripay belum dikonfigurasi
    }
    return [
      {
        code: "MANUAL",
        name: "Transfer Bank / Konfirmasi Admin",
        group: "Manual",
        active: true,
        configured: false
      }
    ];
  });

  app.get("/api/public/saas/check-subdomain", async (request, reply) => {
    const q = (request.query || {}) as { code?: string };
    if (!q.code || !q.code.trim()) {
      return reply.code(400).send({ error: "Parameter code wajib diisi" });
    }
    return isSubdomainAvailable(q.code);
  });

  app.post(
    "/api/public/saas/orders",
    {
      preHandler: [
        createRateLimiter({ keyPrefix: "saas_order_create", maxRequests: 10, windowSeconds: 900 })
      ]
    },
    async (request, reply) => {
      const parsed = createSaasOrderSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: parsed.error.issues[0]?.message || "Data pendaftaran tidak valid"
        });
      }
      const d = parsed.data;
      const plan = getSaasPlanBySlug(d.planSlug);
      if (!plan) {
        return reply.code(400).send({ error: "Paket layanan tidak ditemukan" });
      }

      const subCheck = await isSubdomainAvailable(d.subdomainCode);
      if (!subCheck.available) {
        return reply.code(409).send({ error: subCheck.reason || "Subdomain tidak tersedia" });
      }

      const usernameExists = await prisma.user.findUnique({
        where: { username: d.adminUsername.trim() },
        select: { id: true }
      });
      if (usernameExists) {
        return reply.code(409).send({
          error: `Username admin "${d.adminUsername.trim()}" sudah digunakan. Silakan pilih username lain.`
        });
      }

      const amount = computeSaasOrderAmount(plan, d.billingCycle);
      const orderCode = `SAAS-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;

      let txInfo: {
        externalRef?: string;
        channelName?: string;
        payCode?: string | null;
        checkoutUrl?: string | null;
        expiredAt?: Date;
      } = {};

      if (d.channel !== "MANUAL") {
        try {
          const tripayData = await createSaasTripayTransaction(
            {
              orderCode,
              planSlug: plan.slug,
              planName: plan.name,
              billingCycle: d.billingCycle,
              amount,
              ispName: d.ispName.trim(),
              ownerName: d.ownerName.trim(),
              ownerPhone: d.ownerPhone.trim(),
              domain: subCheck.domain
            },
            d.channel
          );
          txInfo = {
            externalRef: tripayData.reference,
            channelName: tripayData.payment_name,
            payCode: tripayData.pay_code || null,
            checkoutUrl: tripayData.checkout_url || null,
            expiredAt: tripayData.expired_time
              ? new Date(tripayData.expired_time * 1000)
              : new Date(Date.now() + 24 * 3600 * 1000)
          };
        } catch (err) {
          return reply.code(502).send({
            error:
              err instanceof Error
                ? `Gagal membuat pembayaran online: ${err.message}`
                : "Gagal terhubung ke Payment Gateway"
          });
        }
      } else {
        txInfo = {
          channelName: "Transfer Bank / Konfirmasi Admin",
          expiredAt: new Date(Date.now() + 24 * 3600 * 1000)
        };
      }

      const created = await prisma.tenantOrder.create({
        data: {
          orderCode,
          planSlug: plan.slug,
          planName: plan.name,
          billingCycle: d.billingCycle,
          amount,
          subdomainCode: subCheck.code,
          domain: subCheck.domain,
          ispName: d.ispName.trim(),
          ownerName: d.ownerName.trim(),
          ownerPhone: d.ownerPhone.trim(),
          adminUsername: d.adminUsername.trim(),
          adminPassHash: hashPassword(d.adminPassword),
          maxRouters: plan.maxRouters,
          maxCustomers: plan.maxCustomers,
          maxVouchers: plan.maxVouchers,
          channel: d.channel,
          channelName: txInfo.channelName || d.channel,
          externalRef: txInfo.externalRef || null,
          payCode: txInfo.payCode || null,
          checkoutUrl: txInfo.checkoutUrl || null,
          status: "UNPAID",
          expiredAt: txInfo.expiredAt || null
        }
      });

      return reply.code(201).send(sanitizeOrderResponse(created));
    }
  );

  app.get("/api/public/saas/orders/:orderCode", async (request, reply) => {
    const { orderCode } = request.params as { orderCode: string };
    const order = await prisma.tenantOrder.findUnique({ where: { orderCode } });
    if (!order) {
      return reply.code(404).send({ error: "Pesanan tidak ditemukan" });
    }
    return sanitizeOrderResponse(order);
  });

  app.get("/api/saas/orders", { preHandler: [requireSuperAdmin] }, async () => {
    const orders = await prisma.tenantOrder.findMany({
      orderBy: { createdAt: "desc" },
      take: 50
    });
    return orders.map(sanitizeOrderResponse);
  });

  app.post("/api/saas/orders/:id/confirm", { preHandler: [requireSuperAdmin] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      const result = await provisionTenantFromOrder(id);
      return {
        ok: true,
        tenantId: result.tenant.id,
        domain: result.tenant.domain,
        alreadyProvisioned: result.alreadyProvisioned
      };
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : "Gagal mengaktifkan pesanan"
      });
    }
  });
}
