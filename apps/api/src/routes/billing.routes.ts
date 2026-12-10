import { FastifyInstance } from "fastify";
import {
  dispensationSchema,
  payInvoiceSchema,
  rapelInvoiceSchema,
  tripayCreateSchema
} from "@momonet/shared";
import { prisma } from "../lib/db";
import { getEffectiveTenantId, requirePermission } from "../lib/auth";
import {
  calculatePpnAmount,
  computeNextIsolateDate,
  generateInvoiceNumber,
  settleInvoicePayment,
  unisolateSubscription
} from "../services/billing.service";
import {
  createTripayTransaction,
  getTripayChannels,
  processTripayPpobWebhook,
  processTripayWebhook
} from "../services/tripay.service";
import { buildInvoiceVariables, queueTriggerNotification } from "../services/fonnte.service";

export async function registerBillingRoutes(app: FastifyInstance) {
  app.get("/api/invoices", { preHandler: [requirePermission("billing.view")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    const q = request.query as { status?: string; search?: string };
    const where: Record<string, unknown> = {
      subscription: { tenantId }
    };
    if (q.status === "UNPAID") {
      where.status = { in: ["UNPAID", "SUSPENDED"] };
    } else if (q.status === "PAID") {
      where.status = "PAID";
    }
    if (q.search) {
      where.OR = [
        { invoiceNumber: { contains: q.search, mode: "insensitive" } },
        { subscription: { customer: { name: { contains: q.search, mode: "insensitive" } } } },
        { subscription: { serviceNumber: { contains: q.search, mode: "insensitive" } } }
      ];
    }
    return prisma.invoice.findMany({
      where,
      include: {
        subscription: { include: { customer: true, profile: true, mitra: true } },
        pgTransactions: { orderBy: { createdAt: "desc" }, take: 1 }
      },
      orderBy: { createdAt: "desc" },
      take: 300
    });
  });

  app.post("/api/invoices/generate-batch", { preHandler: [requirePermission("billing.generate")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    const setting = await prisma.billingSetting.upsert({
      where: { id: "default" },
      update: {},
      create: { id: "default" }
    });
    const now = new Date();
    const subs = await prisma.subscription.findMany({
      where: { tenantId, status: { in: ["ACTIVE", "ISOLATED"] } },
      include: { customer: true, profile: true }
    });

    let createdCount = 0;
    for (const sub of subs) {
      const hasOpen = await prisma.invoice.findFirst({
        where: { subscriptionId: sub.id, status: { in: ["UNPAID", "SUSPENDED"] } }
      });
      if (hasOpen) continue;

      const dueDate = sub.isolateDate || computeNextIsolateDate({
        baseDate: now,
        cycle: sub.billingCycle,
        activeDays: sub.profile.activeDays,
        monthlyIsolateDay: setting.monthlyIsolateDay
      });
      const diffDays = Math.ceil((dueDate.getTime() - now.getTime()) / 86400000);
      if (diffDays > setting.invoiceDaysBefore) continue;

      const subtotal = sub.profile.price;
      const ppnAmount = calculatePpnAmount(subtotal, sub.applyPpn, setting.ppnRate);
      const totalAmount = subtotal + ppnAmount;

      const inv = await prisma.invoice.create({
        data: {
          invoiceNumber: generateInvoiceNumber(now),
          subscriptionId: sub.id,
          periodStart: now,
          periodEnd: dueDate,
          dueDate,
          subtotal,
          ppnAmount,
          totalAmount,
          status: "UNPAID",
          items: {
            create: [
              {
                description: `Tagihan Bulanan ${sub.profile.name}`,
                qty: 1,
                unitPrice: subtotal,
                total: subtotal
              }
            ]
          }
        }
      });
      createdCount += 1;

      const publicUrl = process.env.PUBLIC_APP_URL || "http://10.10.10.7:4100";
      await queueTriggerNotification({
        triggerType: "PENAGIHAN",
        phone: sub.customer.phone,
        variables: buildInvoiceVariables({
          customerName: sub.customer.name,
          serviceNumber: sub.serviceNumber,
          invoiceNumber: inv.invoiceNumber,
          totalAmount: inv.totalAmount,
          dueDate: inv.dueDate,
          packageName: sub.profile.name,
          payLink: `${publicUrl}/portal`
        })
      }).catch(() => null);
    }

    await prisma.auditLog.create({
      data: {
        userId: request.authUser?.id,
        actorName: request.authUser?.fullName || "Admin",
        ipAddress: request.ip,
        action: "GENERATE_INVOICE_BATCH",
        detail: `Generate ${createdCount} invoice baru`
      }
    });

    return { ok: true, createdCount };
  });

  app.post("/api/invoices/:id/pay", { preHandler: [requirePermission("billing.pay")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = payInvoiceSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || "Input pembayaran tidak valid" });
    }
    const invoice = await prisma.invoice.findUnique({ where: { id } });
    if (!invoice) return reply.code(404).send({ error: "Invoice tidak ditemukan" });

    return settleInvoicePayment({
      invoiceId: id,
      amount: invoice.totalAmount,
      method: parsed.data.paymentMethod,
      channel: parsed.data.channel,
      bankAccount: parsed.data.bankAccount,
      recordedBy: request.authUser?.fullName || "Kasir",
      note: parsed.data.note
    });
  });

  app.post("/api/invoices/rapel", { preHandler: [requirePermission("billing.rapel")] }, async (request, reply) => {
    const parsed = rapelInvoiceSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || "Input rapel tidak valid" });
    }
    const { subscriptionId, months, paymentMethod, note } = parsed.data;
    const sub = await prisma.subscription.findUnique({
      where: { id: subscriptionId },
      include: { profile: true, customer: true }
    });
    if (!sub) return reply.code(404).send({ error: "Langganan tidak ditemukan" });

    const setting = await prisma.billingSetting.upsert({
      where: { id: "default" },
      update: {},
      create: { id: "default" }
    });
    const now = new Date();
    const subtotal = sub.profile.price * months;
    const ppnAmount = calculatePpnAmount(subtotal, sub.applyPpn, setting.ppnRate);
    const totalAmount = subtotal + ppnAmount;

    const endPeriod = new Date(sub.isolateDate || now);
    endPeriod.setMonth(endPeriod.getMonth() + months);

    const inv = await prisma.invoice.create({
      data: {
        invoiceNumber: generateInvoiceNumber(now),
        subscriptionId: sub.id,
        periodStart: now,
        periodEnd: endPeriod,
        dueDate: endPeriod,
        subtotal,
        ppnAmount,
        totalAmount,
        status: "PAID",
        paidAt: now,
        paidByAdmin: request.authUser?.fullName || "Kasir",
        paymentMethod,
        paymentChannel: `Rapel ${months} Bulan`,
        note: note || `Pembayaran rapel ${months} bulan`,
        items: {
          create: [
            {
              description: `Rapel ${months} bulan ${sub.profile.name}`,
              qty: months,
              unitPrice: sub.profile.price,
              total: subtotal
            }
          ]
        }
      }
    });

    const wasIsolated = sub.status === "ISOLATED";
    await prisma.$transaction(async (tx) => {
      await tx.payment.create({
        data: {
          invoiceId: inv.id,
          amount: totalAmount,
          method: paymentMethod,
          channel: `Rapel ${months} Bulan`,
          recordedBy: request.authUser?.fullName || "Kasir",
          paidAt: now,
          note: note || `Rapel ${months} bulan`
        }
      });
      await tx.subscription.update({
        where: { id: sub.id },
        data: { isolateDate: endPeriod, status: "ACTIVE", manualIsolated: false }
      });
    });

    if (wasIsolated) {
      await unisolateSubscription(sub.id, request.authUser?.fullName || "Kasir");
    }

    const publicUrl = process.env.PUBLIC_APP_URL || "http://10.10.10.7:4100";
    await queueTriggerNotification({
      triggerType: "LUNAS",
      phone: sub.customer.phone,
      variables: buildInvoiceVariables({
        customerName: sub.customer.name,
        serviceNumber: sub.serviceNumber,
        invoiceNumber: inv.invoiceNumber,
        totalAmount: inv.totalAmount,
        dueDate: inv.dueDate,
        packageName: sub.profile.name,
        payLink: `${publicUrl}/portal`,
        channel: parsed.data.paymentMethod,
        paidAt: now,
        isolateDate: endPeriod
      })
    }).catch(() => null);

    return reply.code(201).send(inv);
  });

  // Buat Invoice Manual Baru (INV BARU)
  app.post("/api/invoices", { preHandler: [requirePermission("billing.generate")] }, async (request, reply) => {
    const body = (request.body || {}) as {
      subscriptionId?: string;
      description?: string;
      amount?: number;
      dueDate?: string;
      applyPpn?: boolean;
    };
    if (!body.subscriptionId || !body.amount || Number(body.amount) <= 0) {
      return reply.code(400).send({ error: "Pelanggan dan nominal invoice wajib diisi" });
    }
    const sub = await prisma.subscription.findUnique({
      where: { id: body.subscriptionId },
      include: { customer: true, profile: true }
    });
    if (!sub) return reply.code(404).send({ error: "Langganan tidak ditemukan" });

    const setting = await prisma.billingSetting.upsert({
      where: { id: "default" },
      update: {},
      create: { id: "default" }
    });
    const now = new Date();
    const subtotal = Math.round(Number(body.amount));
    const ppnAmount = calculatePpnAmount(subtotal, Boolean(body.applyPpn), setting.ppnRate);
    const totalAmount = subtotal + ppnAmount;
    const due = body.dueDate ? new Date(body.dueDate) : new Date(now.getTime() + 7 * 86400000);

    const inv = await prisma.invoice.create({
      data: {
        invoiceNumber: generateInvoiceNumber(now),
        subscriptionId: sub.id,
        periodStart: now,
        periodEnd: due,
        dueDate: due,
        subtotal,
        ppnAmount,
        totalAmount,
        status: "UNPAID",
        items: {
          create: [
            {
              description: body.description || `Tagihan ${sub.profile.name}`,
              qty: 1,
              unitPrice: subtotal,
              total: subtotal
            }
          ]
        }
      }
    });
    return reply.code(201).send(inv);
  });

  // Update Diskon Invoice Unpaid
  app.put("/api/invoices/:id/discount", { preHandler: [requirePermission("billing.pay")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = (request.body || {}) as { discount?: number; note?: string };
    const inv = await prisma.invoice.findUnique({ where: { id } });
    if (!inv) return reply.code(404).send({ error: "Invoice tidak ditemukan" });
    if (inv.status === "PAID") return reply.code(400).send({ error: "Invoice sudah lunas" });

    const discount = Math.max(0, Math.min(inv.subtotal, Math.round(Number(body.discount || 0))));
    const totalAmount = Math.max(0, inv.subtotal - discount + inv.ppnAmount + inv.uniqueCode);
    return prisma.invoice.update({
      where: { id },
      data: { discount, totalAmount, note: body.note ?? inv.note }
    });
  });

  app.post("/api/invoices/:id/dispensation", { preHandler: [requirePermission("billing.dispensation")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = dispensationSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || "Input dispensasi tidak valid" });
    }
    const updated = await prisma.invoice.update({
      where: { id },
      data: {
        dispensationUntil: new Date(parsed.data.dispensationUntil),
        note: parsed.data.reason || "Dispensasi diperpanjang"
      }
    });
    return updated;
  });

  app.post("/api/invoices/:id/remind-wa", { preHandler: [requirePermission("whatsapp.send")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const inv = await prisma.invoice.findUnique({
      where: { id },
      include: {
        subscription: { include: { customer: true, profile: true } },
        pgTransactions: { where: { status: "UNPAID" }, take: 1, orderBy: { createdAt: "desc" } }
      }
    });
    if (!inv) return reply.code(404).send({ error: "Invoice tidak ditemukan" });
    const publicUrl = process.env.PUBLIC_APP_URL || "http://10.10.10.7:4100";
    const logId = await queueTriggerNotification({
      triggerType: "PENAGIHAN",
      phone: inv.subscription.customer.phone,
      variables: buildInvoiceVariables({
        customerName: inv.subscription.customer.name,
        serviceNumber: inv.subscription.serviceNumber,
        invoiceNumber: inv.invoiceNumber,
        totalAmount: inv.totalAmount,
        dueDate: inv.dueDate,
        packageName: inv.subscription.profile.name,
        payLink: inv.pgTransactions[0]?.checkoutUrl || `${publicUrl}/portal`
      })
    });
    return { ok: true, logId };
  });

  // Tripay Channels & Checkout
  app.get("/api/tripay/channels", { preHandler: [requirePermission("billing.view")] }, async () => {
    return getTripayChannels();
  });

  app.post("/api/invoices/:id/tripay", { preHandler: [requirePermission("billing.pay")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = tripayCreateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Channel pembayaran Tripay wajib diisi" });
    }
    try {
      const tx = await createTripayTransaction(id, parsed.data.channelCode);
      return tx;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal membuat transaksi Tripay";
      return reply.code(400).send({ error: msg });
    }
  });

  app.get("/api/pg-transactions", { preHandler: [requirePermission("billing.view")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    return prisma.pgTransaction.findMany({
      where: { invoice: { subscription: { tenantId } } },
      include: { invoice: { include: { subscription: { include: { customer: true } } } } },
      orderBy: { createdAt: "desc" },
      take: 200
    });
  });

  // Webhook Tripay (Publik + Verifikasi Signature HMAC-SHA256)
  app.post("/api/webhooks/tripay", async (request, reply) => {
    const signature = String(request.headers["x-callback-signature"] || "");
    const rawBody =
      request.rawBodyText ||
      (typeof request.body === "string" ? request.body : JSON.stringify(request.body || {}));
    try {
      const result = await processTripayWebhook(rawBody, signature);
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Webhook error";
      return reply.code(400).send({ success: false, message: msg });
    }
  });

  // Webhook Tripay Merchant 2 (Khusus Top-Up Saldo / PPOB Pelanggan)
  app.post("/api/webhooks/tripay-ppob", async (request, reply) => {
    const signature = String(request.headers["x-callback-signature"] || "");
    const rawBody =
      request.rawBodyText ||
      (typeof request.body === "string" ? request.body : JSON.stringify(request.body || {}));
    try {
      const result = await processTripayPpobWebhook(rawBody, signature);
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Webhook PPOB error";
      return reply.code(400).send({ success: false, message: msg });
    }
  });
}
