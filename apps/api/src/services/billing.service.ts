import {
  BillingCycle,
  BillingSetting,
  InvoiceStatus,
  SubscriptionStatus
} from "@prisma/client";
import { getTenantPublicUrl, prisma } from "../lib/db";
import { enqueueCoaDisconnect } from "../lib/queues";
import {
  getActiveSessionForUser,
  getServiceRadiusGroupKey,
  syncSubscriptionToRadius
} from "./radius-sync.service";
import { buildInvoiceVariables, queueTriggerNotification } from "./fonnte.service";
import { decryptSecret } from "../lib/crypto";

export function calculateProrataAmount(
  monthlyPrice: number,
  startDate: Date,
  endDate: Date
): number {
  const msPerDay = 86400000;
  const totalDaysInMonth = new Date(
    startDate.getFullYear(),
    startDate.getMonth() + 1,
    0
  ).getDate();
  const usedDays = Math.max(
    1,
    Math.ceil((endDate.getTime() - startDate.getTime()) / msPerDay) + 1
  );
  if (usedDays >= totalDaysInMonth) return monthlyPrice;
  return Math.round((monthlyPrice / totalDaysInMonth) * usedDays);
}

export function calculatePpnAmount(subtotal: number, applyPpn: boolean, ppnRate: number): number {
  if (!applyPpn || ppnRate <= 0) return 0;
  return Math.round((subtotal * ppnRate) / 100);
}

export function computeNextIsolateDate(params: {
  baseDate: Date;
  cycle: BillingCycle;
  activeDays: number;
  monthlyIsolateDay: number;
}): Date {
  const d = new Date(params.baseDate);
  if (params.cycle === "SIKLUS_PROFILE") {
    d.setDate(d.getDate() + params.activeDays);
    return d;
  }
  if (params.cycle === "SIKLUS_BULAN") {
    const next = new Date(d.getFullYear(), d.getMonth() + 1, params.monthlyIsolateDay);
    return next;
  }
  // SIKLUS_TETAP: jatuh tempo di tanggal yang sama bulan berikutnya
  const next = new Date(d);
  next.setMonth(next.getMonth() + 1);
  return next;
}

export function computeExtendedIsolateDate(params: {
  wasSuspendedOrIsolated: boolean;
  previousIsolateDate: Date | null;
  paidAt: Date;
  cycle: BillingCycle;
  activeDays: number;
  setting: Pick<BillingSetting, "suspendedExtensionMode" | "monthlyIsolateDay">;
}): Date {
  const anchor =
    params.wasSuspendedOrIsolated &&
    params.setting.suspendedExtensionMode === "FROM_ISOLATE_DATE" &&
    params.previousIsolateDate
      ? params.previousIsolateDate
      : params.paidAt;

  return computeNextIsolateDate({
    baseDate: anchor,
    cycle: params.cycle,
    activeDays: params.activeDays,
    monthlyIsolateDay: params.setting.monthlyIsolateDay
  });
}

export interface PlanChangeProrataResult {
  changeType: "UPGRADE" | "DOWNGRADE" | "SAME_PRICE";
  oldPrice: number;
  newPrice: number;
  priceDiff: number;
  cycleStart: Date;
  cycleEnd: Date;
  totalDays: number;
  usedDays: number;
  remainingDays: number;
  oldRemainingValue: number;
  newRemainingValue: number;
  prorataSubtotal: number; // positif = tagihan selisih upgrade, negatif = kredit downgrade
  ppnAmount: number;
  prorataTotal: number;
}

export function computePlanChangeProrata(params: {
  oldPrice: number;
  newPrice: number;
  oldActiveDays: number;
  cycle: BillingCycle;
  activeDate?: Date | null;
  isolateDate?: Date | null;
  applyPpn: boolean;
  ppnRate: number;
  now?: Date;
}): PlanChangeProrataResult {
  const now = params.now || new Date();
  const safeActiveDays = Math.max(1, params.oldActiveDays || 30);
  const cycleEnd = params.isolateDate
    ? new Date(params.isolateDate)
    : new Date(now.getTime() + safeActiveDays * 86400000);

  let cycleStart = params.activeDate
    ? new Date(params.activeDate)
    : new Date(cycleEnd.getTime() - safeActiveDays * 86400000);

  // Jika activeDate adalah tanggal registrasi berbulan-bulan lalu, mundurkan 1 siklus dari cycleEnd
  if (cycleEnd.getTime() - cycleStart.getTime() > 45 * 86400000 || cycleStart >= cycleEnd) {
    if (params.cycle === "SIKLUS_TETAP" || params.cycle === "SIKLUS_BULAN") {
      const prev = new Date(cycleEnd);
      prev.setMonth(prev.getMonth() - 1);
      cycleStart = prev;
    } else {
      cycleStart = new Date(cycleEnd.getTime() - safeActiveDays * 86400000);
    }
  }

  const totalDays = Math.max(1, Math.round((cycleEnd.getTime() - cycleStart.getTime()) / 86400000));
  const remainingDays = Math.max(
    0,
    Math.min(totalDays, Math.ceil((cycleEnd.getTime() - now.getTime()) / 86400000))
  );
  const usedDays = Math.max(0, totalDays - remainingDays);

  const oldRemainingValue = Math.round((params.oldPrice / totalDays) * remainingDays);
  const newRemainingValue = Math.round((params.newPrice / totalDays) * remainingDays);
  const prorataSubtotal = newRemainingValue - oldRemainingValue;

  const changeType: PlanChangeProrataResult["changeType"] =
    params.newPrice > params.oldPrice
      ? "UPGRADE"
      : params.newPrice < params.oldPrice
        ? "DOWNGRADE"
        : "SAME_PRICE";

  const ppnAmount =
    prorataSubtotal > 0 ? calculatePpnAmount(prorataSubtotal, params.applyPpn, params.ppnRate) : 0;
  const prorataTotal = prorataSubtotal > 0 ? prorataSubtotal + ppnAmount : prorataSubtotal;

  return {
    changeType,
    oldPrice: params.oldPrice,
    newPrice: params.newPrice,
    priceDiff: params.newPrice - params.oldPrice,
    cycleStart,
    cycleEnd,
    totalDays,
    usedDays,
    remainingDays,
    oldRemainingValue,
    newRemainingValue,
    prorataSubtotal,
    ppnAmount,
    prorataTotal
  };
}

export function generateInvoiceNumber(seqDate = new Date()): string {
  const y = seqDate.getFullYear();
  const m = String(seqDate.getMonth() + 1).padStart(2, "0");
  const d = String(seqDate.getDate()).padStart(2, "0");
  const rand = Math.floor(100000 + Math.random() * 900000);
  return `INV-${y}${m}${d}-${rand}`;
}

export async function isolateSubscription(
  subscriptionId: string,
  manual = false,
  actorName = "System Scheduler"
): Promise<{ ok: boolean; status: SubscriptionStatus }> {
  const sub = await prisma.subscription.findUnique({
    where: { id: subscriptionId },
    include: { customer: true, nas: true, profile: true }
  });
  if (!sub) throw new Error("Langganan tidak ditemukan");

  await prisma.subscription.update({
    where: { id: sub.id },
    data: {
      status: "ISOLATED",
      manualIsolated: manual
    }
  });

  await syncSubscriptionToRadius({
    username: sub.username,
    passwordPlain: decryptSecret(sub.passwordEnc),
    radiusGroup: getServiceRadiusGroupKey(sub.profileId),
    status: "ISOLATED",
    staticIp: sub.staticIp,
    addressList: sub.addressList
  });

  const activeSession = await getActiveSessionForUser(sub.username).catch(() => null);
  await enqueueCoaDisconnect({
    username: sub.username,
    nasIp: activeSession?.nasipaddress || sub.nas.ipAddress,
    coaPort: sub.nas.coaPort,
    secretEnc: sub.nas.secretEnc,
    action: "COA_ISOLATE",
    framedIp: activeSession?.framedipaddress || sub.staticIp,
    acctSessionId: activeSession?.acctsessionid || null
  });

  await prisma.auditLog.create({
    data: {
      actorName,
      action: manual ? "ISOLIR_MANUAL" : "ISOLIR_SISTEM",
      detail: `Isolir pelanggan ${sub.customer.name} (${sub.username})`
    }
  });

  const latestUnpaid = await prisma.invoice.findFirst({
    where: { subscriptionId: sub.id, status: { in: ["UNPAID", "SUSPENDED"] } },
    orderBy: { dueDate: "asc" },
    include: {
      pgTransactions: { where: { status: "UNPAID" }, take: 1, orderBy: { createdAt: "desc" } }
    }
  });
  if (latestUnpaid) {
    const publicUrl = getTenantPublicUrl();
    await queueTriggerNotification({
      triggerType: "ISOLIR",
      phone: sub.customer.phone,
      variables: buildInvoiceVariables({
        customerName: sub.customer.name,
        serviceNumber: sub.serviceNumber,
        invoiceNumber: latestUnpaid.invoiceNumber,
        totalAmount: latestUnpaid.totalAmount,
        dueDate: latestUnpaid.dueDate,
        packageName: sub.profile.name,
        payLink: latestUnpaid.pgTransactions[0]?.checkoutUrl || `${publicUrl}/portal`
      })
    }).catch(() => null);
  }

  return { ok: true, status: "ISOLATED" };
}

export async function unisolateSubscription(
  subscriptionId: string,
  actorName = "System"
): Promise<{ ok: boolean; status: SubscriptionStatus }> {
  const sub = await prisma.subscription.findUnique({
    where: { id: subscriptionId },
    include: { customer: true, nas: true, profile: true }
  });
  if (!sub) throw new Error("Langganan tidak ditemukan");

  await prisma.subscription.update({
    where: { id: sub.id },
    data: {
      status: "ACTIVE",
      manualIsolated: false
    }
  });

  await syncSubscriptionToRadius({
    username: sub.username,
    passwordPlain: decryptSecret(sub.passwordEnc),
    radiusGroup: getServiceRadiusGroupKey(sub.profileId),
    status: "ACTIVE",
    staticIp: sub.staticIp,
    addressList: sub.addressList
  });

  const activeSession = await getActiveSessionForUser(sub.username).catch(() => null);
  await enqueueCoaDisconnect({
    username: sub.username,
    nasIp: activeSession?.nasipaddress || sub.nas.ipAddress,
    coaPort: sub.nas.coaPort,
    secretEnc: sub.nas.secretEnc,
    action: "COA_UNISOLATE",
    framedIp: activeSession?.framedipaddress || sub.staticIp,
    acctSessionId: activeSession?.acctsessionid || null
  });

  await prisma.auditLog.create({
    data: {
      actorName,
      action: "BUKA_ISOLIR",
      detail: `Buka isolir pelanggan ${sub.customer.name} (${sub.username})`
    }
  });

  return { ok: true, status: "ACTIVE" };
}

export async function settleInvoicePayment(params: {
  invoiceId: string;
  amount: number;
  feeAmount?: number;
  method: string;
  channel: string;
  bankAccount?: string | null;
  reference?: string | null;
  recordedBy: string;
  note?: string | null;
}): Promise<{ invoice: { id: string; invoiceNumber: string; totalAmount: number; dueDate: Date }; unisolated: boolean }> {
  const paidAt = new Date();
  const setting = await prisma.billingSetting.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default" }
  });

  const result = await prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.findUnique({
      where: { id: params.invoiceId },
      include: {
        subscription: {
          include: { customer: true, profile: true }
        }
      }
    });

    if (!invoice) throw new Error("Invoice tidak ditemukan");
    if (invoice.status === "PAID") {
      return { invoice, alreadyPaid: true, wasIsolated: false, nextIsolateDate: invoice.subscription.isolateDate };
    }

    await tx.invoice.update({
      where: { id: invoice.id },
      data: {
        status: "PAID" as InvoiceStatus,
        paidAt,
        paidByAdmin: params.recordedBy,
        paymentMethod: params.method,
        paymentChannel: params.channel,
        note: params.note ?? invoice.note
      }
    });

    await tx.payment.create({
      data: {
        invoiceId: invoice.id,
        amount: params.amount,
        feeAmount: params.feeAmount ?? 0,
        method: params.method,
        channel: params.channel,
        bankAccount: params.bankAccount ?? null,
        reference: params.reference ?? null,
        recordedBy: params.recordedBy,
        paidAt,
        note: params.note ?? null
      }
    });

    const wasIsolated = invoice.subscription.status === "ISOLATED";
    const nextIsolateDate = computeExtendedIsolateDate({
      wasSuspendedOrIsolated: wasIsolated,
      previousIsolateDate: invoice.subscription.isolateDate,
      paidAt,
      cycle: invoice.subscription.billingCycle,
      activeDays: invoice.subscription.profile.activeDays,
      setting
    });

    await tx.subscription.update({
      where: { id: invoice.subscriptionId },
      data: {
        isolateDate: nextIsolateDate
      }
    });

    return { invoice, alreadyPaid: false, wasIsolated, nextIsolateDate };
  });

  if (result.alreadyPaid) {
    return { invoice: result.invoice, unisolated: false };
  }

  let unisolated = false;
  if (result.wasIsolated) {
    const remainingOverdue = await prisma.invoice.count({
      where: {
        subscriptionId: result.invoice.subscriptionId,
        status: { in: ["UNPAID", "SUSPENDED"] },
        dueDate: { lt: paidAt }
      }
    });
    if (remainingOverdue === 0) {
      await unisolateSubscription(result.invoice.subscriptionId, params.recordedBy);
      unisolated = true;
    }
  }

  const publicUrl = getTenantPublicUrl();
  await queueTriggerNotification({
    triggerType: "LUNAS",
    phone: result.invoice.subscription.customer.phone,
    variables: buildInvoiceVariables({
      customerName: result.invoice.subscription.customer.name,
      serviceNumber: result.invoice.subscription.serviceNumber,
      invoiceNumber: result.invoice.invoiceNumber,
      totalAmount: result.invoice.totalAmount,
      dueDate: result.invoice.dueDate,
      packageName: result.invoice.subscription.profile.name,
      payLink: `${publicUrl}/portal`,
      channel: params.channel || params.method,
      paidAt,
      isolateDate: result.nextIsolateDate
    })
  }).catch(() => null);

  return { invoice: result.invoice, unisolated };
}
