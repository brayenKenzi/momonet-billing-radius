import { prisma } from "../lib/db";
import { syncAllActiveRadiusRealms } from "../routes/system.routes";
import { createAndEnqueueWaLog } from "./fonnte.service";

export interface SaasPlan {
  slug: "starter" | "basic" | "premium" | "gold" | "corporate";
  name: string;
  tagline: string;
  monthlyPrice: number;
  yearlyPrice: number;
  maxRouters: number;
  maxCustomers: number;
  maxVouchers: number;
  activeSessions: number;
  popular?: boolean;
  features: string[];
}

export const SAAS_PLANS: SaasPlan[] = [
  {
    slug: "starter",
    name: "Radius Starter",
    tagline: "Cocok untuk RT/RW Net pemula & warung voucher",
    monthlyPrice: 100_000,
    yearlyPrice: 1_000_000,
    maxRouters: 0,
    maxCustomers: 200,
    maxVouchers: 10_000,
    activeSessions: 300,
    features: [
      "Unlimited Router NAS MikroTik",
      "Maks 200 Pelanggan PPPoE",
      "Maks 10.000 Stok Voucher Hotspot",
      "Auto-Isolir CoA & Halaman Isolir",
      "Notifikasi WhatsApp Otomatis",
      "Payment Gateway Tripay & Portal Pelanggan"
    ]
  },
  {
    slug: "basic",
    name: "Radius Basic",
    tagline: "Untuk jaringan FTTH & Hotspot berkembang",
    monthlyPrice: 150_000,
    yearlyPrice: 1_500_000,
    maxRouters: 0,
    maxCustomers: 350,
    maxVouchers: 20_000,
    activeSessions: 500,
    features: [
      "Unlimited Router NAS MikroTik",
      "Maks 350 Pelanggan PPPoE",
      "Maks 20.000 Stok Voucher Hotspot",
      "Peta ODC / ODP & Pemetaan Pelanggan",
      "Manajemen Reseller, Biller & Sales",
      "Laporan Keuangan & Mutasi Saldo"
    ]
  },
  {
    slug: "premium",
    name: "Radius Premium",
    tagline: "Pilihan paling populer untuk ISP lokal aktif",
    monthlyPrice: 250_000,
    yearlyPrice: 2_500_000,
    maxRouters: 0,
    maxCustomers: 700,
    maxVouchers: 40_000,
    activeSessions: 1_000,
    popular: true,
    features: [
      "Unlimited Router NAS MikroTik",
      "Maks 700 Pelanggan PPPoE",
      "Maks 40.000 Stok Voucher Hotspot",
      "Integrasi NMS / GenieACS & SNMP MikroTik",
      "Monitoring Redaman ONT di Peta",
      "Multi-Realm Fleksibel & Portal PPOB"
    ]
  },
  {
    slug: "gold",
    name: "Radius Gold",
    tagline: "Skala besar dengan kebutuhan manajemen lengkap",
    monthlyPrice: 400_000,
    yearlyPrice: 4_000_000,
    maxRouters: 0,
    maxCustomers: 1_200,
    maxVouchers: 60_000,
    activeSessions: 1_800,
    features: [
      "Unlimited Router NAS MikroTik",
      "Maks 1.200 Pelanggan PPPoE",
      "Maks 60.000 Stok Voucher Hotspot",
      "Laporan Pajak PPN & BHP/USO ISP",
      "Multi-Admin & Role Akses Granular",
      "Template Voucher Custom & API Integration"
    ]
  },
  {
    slug: "corporate",
    name: "Radius Corporate",
    tagline: "Performa tinggi untuk ISP berizin & multi-wilayah",
    monthlyPrice: 600_000,
    yearlyPrice: 6_000_000,
    maxRouters: 0,
    maxCustomers: 2_000,
    maxVouchers: 120_000,
    activeSessions: 3_000,
    features: [
      "Unlimited Router NAS MikroTik",
      "Maks 2.000 Pelanggan PPPoE",
      "Maks 120.000 Stok Voucher Hotspot",
      "Prioritas Antrean RADIUS & Isolir Massal",
      "Dukungan Teknis Setup & Migrasi",
      "Custom Subdomain & Branding Penuh"
    ]
  }
];

export const RESERVED_SUBDOMAINS = new Set([
  "www",
  "billing",
  "radius",
  "api",
  "admin",
  "mail",
  "ftp",
  "ns1",
  "ns2",
  "portal",
  "app",
  "docs",
  "status"
]);

export function sanitizeSubdomainCode(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
}

export function getSaasPlanBySlug(slug: string): SaasPlan | undefined {
  return SAAS_PLANS.find((p) => p.slug === slug.trim().toLowerCase());
}

export function computeSaasOrderAmount(plan: SaasPlan, billingCycle: string): number {
  return billingCycle === "YEARLY" ? plan.yearlyPrice : plan.monthlyPrice;
}

export async function getSaasBaseDomain(): Promise<string> {
  const sys = await prisma.systemSetting.findUnique({ where: { id: "default" } });
  return (sys?.saasBaseDomain || "brayenkenzi.my.id")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "");
}

export async function isSubdomainAvailable(
  rawCode: string
): Promise<{ available: boolean; code: string; domain: string; reason?: string }> {
  const code = sanitizeSubdomainCode(rawCode);
  const baseDomain = await getSaasBaseDomain();
  const domain = code ? `${code}.${baseDomain}` : "";

  if (!code || !/^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/.test(code)) {
    return {
      available: false,
      code,
      domain,
      reason: "Subdomain harus 3–32 karakter huruf kecil, angka, atau tanda hubung (-)."
    };
  }
  if (RESERVED_SUBDOMAINS.has(code)) {
    return {
      available: false,
      code,
      domain,
      reason: `Subdomain "${code}" dicadangkan untuk sistem.`
    };
  }

  const now = new Date();
  const [existingTenant, activeOrder] = await Promise.all([
    prisma.tenant.findFirst({
      where: {
        OR: [
          { code: { equals: code, mode: "insensitive" } },
          { domain: { equals: domain, mode: "insensitive" } }
        ]
      }
    }),
    prisma.tenantOrder.findFirst({
      where: {
        subdomainCode: code,
        status: "UNPAID",
        OR: [{ expiredAt: null }, { expiredAt: { gt: now } }]
      }
    })
  ]);

  if (existingTenant) {
    return {
      available: false,
      code,
      domain,
      reason: `Subdomain "${domain}" sudah digunakan oleh ISP lain.`
    };
  }
  if (activeOrder) {
    return {
      available: false,
      code,
      domain,
      reason: `Subdomain "${domain}" sedang dalam proses pembayaran pesanan lain.`
    };
  }

  return { available: true, code, domain };
}

export async function provisionTenantFromOrder(orderId: string) {
  const order = await prisma.tenantOrder.findUnique({ where: { id: orderId } });
  if (!order) {
    throw new Error("Order pendaftaran tidak ditemukan");
  }

  if (order.provisionedAt && order.tenantId) {
    const existing = await prisma.tenant.findUnique({ where: { id: order.tenantId } });
    if (existing) {
      return { tenant: existing, alreadyProvisioned: true };
    }
  }

  const adminRole = await prisma.role.findFirst({
    where: {
      OR: [{ name: "ADMIN" }, { name: "SUPERADMIN" }, { permissions: { has: "*" } }]
    },
    orderBy: { createdAt: "asc" }
  });
  if (!adminRole) {
    throw new Error("Role admin default tidak ditemukan");
  }

  const durationDays = order.billingCycle === "YEARLY" ? 365 : 30;
  const expiredAt = new Date(Date.now() + durationDays * 86400 * 1000);

  const provisioned = await prisma.$transaction(async (tx) => {
    let tenant = await tx.tenant.findFirst({
      where: {
        OR: [{ code: order.subdomainCode }, { domain: order.domain }]
      }
    });

    if (!tenant) {
      tenant = await tx.tenant.create({
        data: {
          code: order.subdomainCode,
          name: order.ispName,
          domain: order.domain,
          ownerName: order.ownerName,
          ownerPhone: order.ownerPhone,
          planName: order.planName,
          maxRouters: order.maxRouters,
          maxCustomers: order.maxCustomers,
          maxVouchers: order.maxVouchers,
          monthlyFee: order.amount,
          radiusPrefix: "",
          expiredAt,
          note: `Auto-provisioned dari order ${order.orderCode} (${order.billingCycle})`,
          isActive: true
        }
      });
    }

    await tx.systemSetting.upsert({
      where: { id: tenant.id },
      update: {
        companyName: order.ispName,
        hotspotName: order.ispName,
        csWhatsapp: order.ownerPhone,
        genieacsNbiUrl: "",
        hotspotDnsName: "",
        nmsUrl: ""
      },
      create: {
        id: tenant.id,
        companyName: order.ispName,
        hotspotName: order.ispName,
        csWhatsapp: order.ownerPhone,
        genieacsNbiUrl: "",
        hotspotDnsName: "",
        nmsUrl: "",
        radiusRealms: order.subdomainCode,
        radiusStripRealm: true
      }
    });

    const existingRegion = await tx.region.findFirst({ where: { tenantId: tenant.id } });
    if (!existingRegion) {
      await tx.region.create({
        data: {
          tenantId: tenant.id,
          name: "Pusat",
          description: `Wilayah default ${order.ispName}`
        }
      });
    }

    const existingUser = await tx.user.findUnique({ where: { username: order.adminUsername } });
    if (!existingUser) {
      await tx.user.create({
        data: {
          tenantId: tenant.id,
          fullName: order.ownerName,
          username: order.adminUsername,
          phone: order.ownerPhone,
          passwordHash: order.adminPassHash,
          roleId: adminRole.id,
          isActive: true
        }
      });
    }

    const now = new Date();
    const updatedOrder = await tx.tenantOrder.update({
      where: { id: order.id },
      data: {
        status: "PAID",
        paidAt: order.paidAt || now,
        provisionedAt: now,
        tenantId: tenant.id
      }
    });

    await tx.auditLog.create({
      data: {
        actorName: "Sistem SaaS",
        action: "PROVISION_SAAS_TENANT",
        detail: `Aktivasi otomatis subdomain https://${order.domain} untuk ${order.ispName} (Order ${order.orderCode})`
      }
    });

    return { tenant, order: updatedOrder, alreadyProvisioned: false };
  });

  await syncAllActiveRadiusRealms().catch(() => null);

  if (order.ownerPhone && !provisioned.alreadyProvisioned) {
    const waText = [
      `Halo ${order.ownerName}, pembayaran langganan *${order.planName}* (${order.orderCode}) telah *BERHASIL*!`,
      ``,
      `Dashboard Billing RADIUS Anda sudah aktif otomatis:`,
      `URL Login: https://${order.domain}/login`,
      `Username: ${order.adminUsername}`,
      `Masa Aktif: s.d. ${expiredAt.toLocaleDateString("id-ID")}`,
      ``,
      `Terima kasih telah menggunakan layanan kami.`
    ].join("\n");

    await createAndEnqueueWaLog({
      phone: order.ownerPhone,
      message: waText
    }).catch(() => null);
  }

  return provisioned;
}
