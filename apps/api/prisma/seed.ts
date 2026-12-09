import { PrismaClient } from "@prisma/client";
import { DEFAULT_ROLES } from "@momonet/shared";
import { Pool } from "pg";
import { hashPassword } from "../src/lib/crypto";
import { RLRADIUS_WA_TEMPLATES } from "../src/services/wa-templates";

const prisma = new PrismaClient();

async function seedRadiusDefaults() {
  const radiusUrl = process.env.RADIUS_DATABASE_URL;
  if (!radiusUrl) return;
  const pool = new Pool({ connectionString: radiusUrl });
  try {
    await pool.query(`
      INSERT INTO radgroupreply (groupname, attribute, op, value)
      SELECT 'ISOLIR', 'Mikrotik-Address-List', ':=', 'ISOLIR'
      WHERE NOT EXISTS (
        SELECT 1 FROM radgroupreply WHERE groupname = 'ISOLIR' AND attribute = 'Mikrotik-Address-List'
      );
    `);
    await pool.query(`
      INSERT INTO radgroupreply (groupname, attribute, op, value)
      SELECT 'ISOLIR', 'Mikrotik-Rate-Limit', ':=', '512k/512k'
      WHERE NOT EXISTS (
        SELECT 1 FROM radgroupreply WHERE groupname = 'ISOLIR' AND attribute = 'Mikrotik-Rate-Limit'
      );
    `);
    await pool.query(`
      INSERT INTO radgroupreply (groupname, attribute, op, value)
      SELECT 'ISOLIR', 'Framed-Pool', ':=', 'POOL_ISOLIR'
      WHERE NOT EXISTS (
        SELECT 1 FROM radgroupreply WHERE groupname = 'ISOLIR' AND attribute = 'Framed-Pool'
      );
    `);
  } finally {
    await pool.end();
  }
}

async function main() {
  for (const roleDef of DEFAULT_ROLES) {
    await prisma.role.upsert({
      where: { name: roleDef.name },
      update: {
        description: roleDef.description,
        permissions: [...roleDef.permissions]
      },
      create: {
        name: roleDef.name,
        description: roleDef.description,
        isSystem: roleDef.isSystem,
        permissions: [...roleDef.permissions]
      }
    });
  }

  const adminRole = await prisma.role.findUniqueOrThrow({ where: { name: "Administrator" } });

  await prisma.user.upsert({
    where: { username: "superadmin" },
    update: {},
    create: {
      fullName: "Super Administrator",
      username: "superadmin",
      email: "admin@momonet.local",
      phone: "6281200000000",
      passwordHash: hashPassword("admin12345"),
      roleId: adminRole.id,
      isActive: true
    }
  });

  await prisma.billingSetting.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default" }
  });

  await prisma.systemSetting.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default" }
  });

  await prisma.region.upsert({
    where: { name: "Pusat" },
    update: {},
    create: { name: "Pusat", description: "Wilayah utama operasional" }
  });

  for (const tpl of RLRADIUS_WA_TEMPLATES) {
    await prisma.waTemplate.upsert({
      where: { triggerType: tpl.triggerType },
      update: { title: tpl.title, defaultBody: tpl.defaultBody },
      create: {
        triggerType: tpl.triggerType,
        title: tpl.title,
        body: tpl.defaultBody,
        defaultBody: tpl.defaultBody,
        isActive: true
      }
    });
  }

  await prisma.voucherTemplate.upsert({
    where: { name: "A4 Multi-Kolom Standar" },
    update: {},
    create: {
      name: "A4 Multi-Kolom Standar",
      isDefault: true,
      headerHtml: `<div style="font-family:sans-serif;display:grid;grid-template-columns:repeat(4,1fr);gap:10px;padding:12px;">`,
      rowHtml: `<div style="border:1.5px solid #0d9488;border-radius:10px;padding:10px;background:#fff;page-break-inside:avoid;">
  <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px dashed #cbd5e1;padding-bottom:6px;margin-bottom:6px;">
    <strong style="font-size:12px;color:#0f172a;">#hsname#</strong>
    <span style="font-size:11px;font-weight:700;color:#0d9488;">#harga#</span>
  </div>
  <div style="font-size:11px;color:#475569;">Paket: <b>#profile#</b> (#durasi#)</div>
  <div style="margin:8px 0;padding:6px;background:#f1f5f9;border-radius:6px;font-family:monospace;font-size:13px;font-weight:700;text-align:center;">
    User: #username# | Pass: #password#
  </div>
  <div style="display:flex;justify-content:space-between;font-size:10px;color:#64748b;">
    <span>Mitra: #mitra#</span>
    <span>#dns#</span>
  </div>
</div>`,
      footerHtml: `</div>`
    }
  });

  await prisma.voucherTemplate.upsert({
    where: { name: "Thermal 58mm Struk" },
    update: {},
    create: {
      name: "Thermal 58mm Struk",
      isDefault: false,
      headerHtml: `<div style="font-family:monospace;width:58mm;margin:0 auto;font-size:12px;">`,
      rowHtml: `<div style="border-bottom:1px dashed #000;padding:8px 0;text-align:center;">
  <div style="font-weight:bold;">#hsname#</div>
  <div>#profile# - #harga#</div>
  <div style="font-size:15px;font-weight:bold;margin:6px 0;">#kode#</div>
  <div style="font-size:11px;">Durasi: #durasi# | Login: http://#dns#</div>
  <div style="font-size:10px;">#mitra# (#outlet#) - #printdate#</div>
</div>`,
      footerHtml: `</div>`
    }
  });

  await prisma.libreQosSetting.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default" }
  });

  await seedRadiusDefaults();
  console.log("[Seed] Seed database billing_db & radius_db selesai.");
}

main()
  .catch((err) => {
    console.error("[Seed] Error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
