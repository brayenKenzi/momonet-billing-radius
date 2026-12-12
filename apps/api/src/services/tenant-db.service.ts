import { execFile } from "child_process";
import fs from "fs";
import path from "path";
import { promisify } from "util";
import { Pool } from "pg";
import { ALL_PERMISSIONS } from "@momonet/shared";
import {
  buildTenantDatabaseUrl,
  disconnectTenantPrisma,
  getTenantPrisma,
  masterPrisma,
  TENANT_DB_NAME_REGEX
} from "../lib/db";
import { DEFAULT_WA_TEMPLATES } from "./wa-templates";

const execFileAsync = promisify(execFile);

const DEFAULT_ROLES: Array<{
  name: string;
  description: string;
  isSystem: boolean;
  permissions: string[];
}> = [
  {
    name: "Administrator",
    description: "Akses penuh seluruh fitur billing & jaringan",
    isSystem: true,
    permissions: ["*"]
  },
  {
    name: "Operator",
    description: "Operasional pelanggan, voucher, router, dan tiket",
    isSystem: true,
    permissions: [
      "router.view",
      "langganan.view",
      "langganan.create",
      "langganan.update",
      "langganan.isolate",
      "langganan.kick",
      "voucher.view",
      "voucher.create",
      "voucher.kick",
      "ftth.view",
      "tiket.view",
      "tiket.manage",
      "whatsapp.view",
      "whatsapp.send"
    ]
  },
  {
    name: "Keuangan",
    description: "Penagihan, pelunasan invoice, topup mitra, dan laporan",
    isSystem: true,
    permissions: [
      "mitra.view",
      "mitra.wallet",
      "langganan.view",
      "billing.view",
      "billing.generate",
      "billing.pay",
      "billing.rapel",
      "billing.dispensation",
      "billing.report"
    ]
  },
  {
    name: "Teknisi",
    description: "Instalasi FTTH, ODP/ODC, ACS/NMS, dan tiket gangguan",
    isSystem: true,
    permissions: [
      "router.view",
      "langganan.view",
      "ftth.view",
      "ftth.create",
      "ftth.update",
      "acs.view",
      "acs.reboot",
      "acs.wifi",
      "tiket.view",
      "tiket.manage"
    ]
  },
  {
    name: "Kasir",
    description: "Penerimaan pembayaran tagihan dan cetak struk",
    isSystem: true,
    permissions: ["langganan.view", "billing.view", "billing.pay"]
  }
];

const DEFAULT_VOUCHER_ROW_HTML = `<div style="display:inline-block;width:190px;margin:4px;padding:8px;border:1px solid #cbd5e1;border-radius:8px;font-family:sans-serif;font-size:11px;">
  <div style="font-weight:700;color:#0f766e;margin-bottom:4px;">#hotspot# · #profile#</div>
  <div style="font-family:monospace;font-size:13px;font-weight:700;background:#f8fafc;padding:4px 6px;border-radius:4px;text-align:center;">#username#</div>
  <div style="display:flex;justify-content:space-between;margin-top:6px;color:#475569;font-size:10px;">
    <span>#harga#</span>
    <span>#dns#</span>
  </div>
</div>`;

export function toTenantDbName(code: string): string {
  const cleaned = code
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 34);
  const dbName = `tenant_${cleaned}`;
  if (!TENANT_DB_NAME_REGEX.test(dbName)) {
    throw new Error(`Kode tenant tidak dapat dijadikan nama database yang aman: ${code}`);
  }
  return dbName;
}

function resolvePrismaPaths(): { cliPath: string; schemaPath: string } {
  const cwd = process.cwd();
  const schemaCandidates = [
    path.resolve(cwd, "apps/api/prisma/schema.prisma"),
    path.resolve(cwd, "prisma/schema.prisma"),
    path.resolve(__dirname, "../../prisma/schema.prisma")
  ];
  const schemaPath = schemaCandidates.find((p) => fs.existsSync(p));
  if (!schemaPath) {
    throw new Error("File prisma/schema.prisma tidak ditemukan untuk inisialisasi database tenant");
  }

  let cliPath = "";
  try {
    cliPath = require.resolve("prisma/build/index.js");
  } catch {
    const cliCandidates = [
      path.resolve(cwd, "node_modules/prisma/build/index.js"),
      path.resolve(cwd, "../../node_modules/prisma/build/index.js")
    ];
    cliPath = cliCandidates.find((p) => fs.existsSync(p)) || "";
  }
  if (!cliPath) {
    throw new Error("Binary Prisma CLI tidak ditemukan untuk inisialisasi database tenant");
  }
  return { cliPath, schemaPath };
}

function createAdminPgPool(): Pool {
  const raw = process.env.BILLING_DATABASE_URL;
  if (!raw) throw new Error("BILLING_DATABASE_URL belum dikonfigurasi");
  const parsed = new URL(raw);
  parsed.pathname = "/postgres";
  return new Pool({ connectionString: parsed.toString(), max: 2 });
}

export async function pushSchemaToTenantDatabase(dbName: string): Promise<void> {
  if (!TENANT_DB_NAME_REGEX.test(dbName)) {
    throw new Error(`Nama database tidak valid: ${dbName}`);
  }
  const { cliPath, schemaPath } = resolvePrismaPaths();
  const tenantUrl = buildTenantDatabaseUrl(dbName);

  await execFileAsync(
    process.execPath,
    [cliPath, "db", "push", "--schema", schemaPath, "--skip-generate", "--accept-data-loss"],
    {
      env: {
        ...process.env,
        BILLING_DATABASE_URL: tenantUrl
      },
      timeout: 60_000
    }
  );
}

export async function ensureDatabaseExists(dbName: string): Promise<void> {
  if (!TENANT_DB_NAME_REGEX.test(dbName)) {
    throw new Error(`Nama database tidak valid: ${dbName}`);
  }
  const adminPool = createAdminPgPool();
  try {
    const existing = await adminPool.query("SELECT 1 FROM pg_database WHERE datname = $1", [dbName]);
    if (existing.rowCount === 0) {
      await adminPool.query(`CREATE DATABASE "${dbName}"`);
    }
  } finally {
    await adminPool.end();
  }
}

export async function seedFreshTenantDatabase(params: {
  dbName: string;
  code: string;
  name: string;
  domain: string;
  ownerName?: string | null;
  ownerPhone?: string | null;
  planName?: string;
  maxRouters?: number;
  maxCustomers?: number;
  maxVouchers?: number;
  monthlyFee?: number;
  radiusPrefix?: string;
  note?: string | null;
  expiredAt?: Date | null;
  companyLogoUrl?: string | null;
  companySlogan?: string | null;
  adminUsers?: Array<{
    fullName: string;
    username: string;
    email?: string | null;
    phone?: string | null;
    passwordHash: string;
    roleName?: string;
    isActive?: boolean;
  }>;
}): Promise<void> {
  const db = getTenantPrisma(params.dbName);

  const roleMap = new Map<string, string>();
  for (const r of DEFAULT_ROLES) {
    const saved = await db.role.upsert({
      where: { name: r.name },
      update: {},
      create: {
        name: r.name,
        description: r.description,
        isSystem: r.isSystem,
        permissions: r.permissions.includes("*") ? ["*"] : r.permissions.filter((p) => ALL_PERMISSIONS.includes(p))
      }
    });
    roleMap.set(r.name, saved.id);
  }
  const adminRoleId = roleMap.get("Administrator")!;

  await db.tenant.upsert({
    where: { id: "default" },
    update: {
      code: params.code,
      name: params.name,
      domain: params.domain,
      ownerName: params.ownerName || null,
      ownerPhone: params.ownerPhone || null,
      ...(params.planName !== undefined ? { planName: params.planName } : {}),
      ...(params.maxRouters !== undefined ? { maxRouters: params.maxRouters } : {}),
      ...(params.maxCustomers !== undefined ? { maxCustomers: params.maxCustomers } : {}),
      ...(params.maxVouchers !== undefined ? { maxVouchers: params.maxVouchers } : {}),
      ...(params.monthlyFee !== undefined ? { monthlyFee: params.monthlyFee } : {}),
      ...(params.radiusPrefix !== undefined ? { radiusPrefix: params.radiusPrefix } : {}),
      ...(params.note !== undefined ? { note: params.note } : {}),
      expiredAt: params.expiredAt || null,
      isActive: true
    },
    create: {
      id: "default",
      code: params.code,
      name: params.name,
      domain: params.domain,
      ownerName: params.ownerName || null,
      ownerPhone: params.ownerPhone || null,
      planName: params.planName || "UNLIMITED",
      maxRouters: params.maxRouters ?? 0,
      maxCustomers: params.maxCustomers ?? 0,
      maxVouchers: params.maxVouchers ?? 0,
      monthlyFee: params.monthlyFee ?? 0,
      radiusPrefix: params.radiusPrefix || "",
      note: params.note || null,
      expiredAt: params.expiredAt || null,
      isActive: true
    }
  });

  await db.systemSetting.upsert({
    where: { id: "default" },
    update: {
      companyName: params.name,
      ...(params.companySlogan ? { companySlogan: params.companySlogan } : {}),
      ...(params.companyLogoUrl !== undefined ? { companyLogoUrl: params.companyLogoUrl } : {})
    },
    create: {
      id: "default",
      companyName: params.name,
      companySlogan: params.companySlogan || "Solusi Internet Cepat & Stabil",
      companyLogoUrl: params.companyLogoUrl || null,
      csWhatsapp: params.ownerPhone || "",
      hotspotName: params.name,
      hotspotDnsName: "",
      genieacsNbiUrl: "",
      nmsUrl: "",
      radiusRealms: params.code,
      radiusStripRealm: true
    }
  });

  await db.billingSetting.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default" }
  });

  const existingRegion = await db.region.findFirst({ where: { tenantId: "default" } });
  if (!existingRegion) {
    await db.region.create({
      data: {
        tenantId: "default",
        name: "Pusat",
        description: `Wilayah utama ${params.name}`
      }
    });
  }

  const existingTpl = await db.voucherTemplate.findFirst();
  if (!existingTpl) {
    await db.voucherTemplate.create({
      data: {
        name: "Template Standar Thermal / A4",
        headerHtml: "<div style='display:flex;flex-wrap:wrap;'>",
        rowHtml: DEFAULT_VOUCHER_ROW_HTML,
        footerHtml: "</div>",
        isDefault: true
      }
    });
  }

  for (const tpl of DEFAULT_WA_TEMPLATES) {
    await db.waTemplate.upsert({
      where: { triggerType: tpl.triggerType },
      update: {},
      create: {
        triggerType: tpl.triggerType,
        title: tpl.title,
        body: tpl.defaultBody,
        defaultBody: tpl.defaultBody,
        isActive: true
      }
    });
  }

  if (params.adminUsers && params.adminUsers.length > 0) {
    for (const u of params.adminUsers) {
      await db.user.upsert({
        where: { username: u.username },
        update: {},
        create: {
          tenantId: "default",
          fullName: u.fullName,
          username: u.username,
          email: u.email || null,
          phone: u.phone || null,
          passwordHash: u.passwordHash,
          roleId: (u.roleName && roleMap.get(u.roleName)) || adminRoleId,
          isActive: u.isActive ?? true
        }
      });
    }
  }
}

export async function createAndInitializeTenantDatabase(params: {
  code: string;
  name: string;
  domain: string;
  ownerName?: string | null;
  ownerPhone?: string | null;
  planName?: string;
  maxRouters?: number;
  maxCustomers?: number;
  maxVouchers?: number;
  monthlyFee?: number;
  radiusPrefix?: string;
  note?: string | null;
  expiredAt?: Date | null;
  adminFullName: string;
  adminUsername: string;
  adminPasswordHash: string;
}): Promise<string> {
  const dbName = toTenantDbName(params.code);
  await ensureDatabaseExists(dbName);
  await pushSchemaToTenantDatabase(dbName);
  await seedFreshTenantDatabase({
    dbName,
    code: params.code,
    name: params.name,
    domain: params.domain,
    ownerName: params.ownerName,
    ownerPhone: params.ownerPhone,
    planName: params.planName,
    maxRouters: params.maxRouters,
    maxCustomers: params.maxCustomers,
    maxVouchers: params.maxVouchers,
    monthlyFee: params.monthlyFee,
    radiusPrefix: params.radiusPrefix,
    note: params.note,
    expiredAt: params.expiredAt,
    adminUsers: [
      {
        fullName: params.adminFullName,
        username: params.adminUsername,
        phone: params.ownerPhone || null,
        passwordHash: params.adminPasswordHash,
        roleName: "Administrator",
        isActive: true
      }
    ]
  });
  return dbName;
}

export async function dropTenantDatabase(dbName: string): Promise<void> {
  if (!TENANT_DB_NAME_REGEX.test(dbName)) {
    throw new Error(`Nama database tidak valid: ${dbName}`);
  }
  await disconnectTenantPrisma(dbName);
  const adminPool = createAdminPgPool();
  try {
    await adminPool.query(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
      [dbName]
    );
    await adminPool.query(`DROP DATABASE IF EXISTS "${dbName}"`);
  } finally {
    await adminPool.end();
  }
}

export async function migrateLegacyTenantToDedicatedDb(tenantId: string): Promise<string | null> {
  const tenant = await masterPrisma.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant || tenant.id === "default" || tenant.dbName) {
    return tenant?.dbName || null;
  }

  const dbName = toTenantDbName(tenant.code);
  const [legacySetting, legacyUsers, legacyRegions] = await Promise.all([
    masterPrisma.systemSetting.findUnique({ where: { id: tenant.id } }),
    masterPrisma.user.findMany({
      where: { tenantId: tenant.id },
      include: { role: { select: { name: true } } }
    }),
    masterPrisma.region.findMany({ where: { tenantId: tenant.id } })
  ]);

  await ensureDatabaseExists(dbName);
  await pushSchemaToTenantDatabase(dbName);
  await seedFreshTenantDatabase({
    dbName,
    code: tenant.code,
    name: legacySetting?.companyName || tenant.name,
    domain: tenant.domain || `${tenant.code}.brayenkenzi.my.id`,
    ownerName: tenant.ownerName,
    ownerPhone: tenant.ownerPhone || legacySetting?.csWhatsapp,
    planName: tenant.planName,
    maxRouters: tenant.maxRouters,
    maxCustomers: tenant.maxCustomers,
    maxVouchers: tenant.maxVouchers,
    monthlyFee: tenant.monthlyFee,
    radiusPrefix: tenant.radiusPrefix,
    note: tenant.note,
    expiredAt: tenant.expiredAt,
    companyLogoUrl: legacySetting?.companyLogoUrl || null,
    companySlogan: legacySetting?.companySlogan || "Solusi Internet Cepat & Stabil",
    adminUsers: legacyUsers.map((u) => ({
      fullName: u.fullName,
      username: u.username,
      email: u.email,
      phone: u.phone,
      passwordHash: u.passwordHash,
      roleName: u.role?.name || "Administrator",
      isActive: u.isActive
    }))
  });

  if (legacyRegions.length > 0) {
    const db = getTenantPrisma(dbName);
    for (const reg of legacyRegions) {
      await db.region
        .upsert({
          where: { tenantId_name: { tenantId: "default", name: reg.name } },
          update: { description: reg.description },
          create: { tenantId: "default", name: reg.name, description: reg.description }
        })
        .catch(() => null);
    }
  }

  await masterPrisma.tenant.update({
    where: { id: tenant.id },
    data: { dbName }
  });

  // Bersihkan data tenant klien yang lama dari master billing_db agar benar-benar terpisah
  await masterPrisma.$transaction([
    masterPrisma.userSession.deleteMany({ where: { user: { tenantId: tenant.id } } }),
    masterPrisma.user.deleteMany({ where: { tenantId: tenant.id } }),
    masterPrisma.region.deleteMany({ where: { tenantId: tenant.id } }),
    masterPrisma.systemSetting.deleteMany({ where: { id: tenant.id } })
  ]);

  return dbName;
}
