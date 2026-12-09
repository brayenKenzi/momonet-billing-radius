import { PrismaClient } from "@prisma/client";
import { DEFAULT_ROLES } from "@momonet/shared";
import { Pool } from "pg";
import { hashPassword } from "../src/lib/crypto";

const prisma = new PrismaClient();

const DEFAULT_WA_TEMPLATES = [
  {
    triggerType: "REGISTRASI" as const,
    title: "Notifikasi Registrasi Pelanggan Baru",
    body: "Halo *{nama}*, layanan internet Anda ({id_pelanggan}) telah aktif dengan paket *{paket}*. Terima kasih telah bergabung bersama MOMO NETWORK."
  },
  {
    triggerType: "PENAGIHAN" as const,
    title: "Notifikasi Penagihan Invoice",
    body: "Halo *{nama}*, tagihan internet Anda No. *{no_invoice}* sebesar *{nominal}* telah terbit. Jatuh tempo: *{jatuh_tempo}*. Bayar mudah di sini: {link_bayar}"
  },
  {
    triggerType: "ISOLIR" as const,
    title: "Notifikasi Layanan Terisolir",
    body: "Mohon maaf *{nama}*, layanan internet ({id_pelanggan}) saat ini sedang *TERISOLIR* karena melewati jatuh tempo tagihan {no_invoice} sebesar {nominal}. Segera lakukan pembayaran melalui {link_bayar} agar aktif otomatis."
  },
  {
    triggerType: "LUNAS" as const,
    title: "Notifikasi Pembayaran Lunas",
    body: "Terima kasih *{nama}*! Pembayaran invoice *{no_invoice}* sebesar *{nominal}* telah kami terima. Layanan internet Anda sudah aktif kembali."
  },
  {
    triggerType: "TIKET_MASUK" as const,
    title: "Notifikasi Tiket Gangguan Masuk",
    body: "Halo *{nama}*, laporan gangguan Anda dengan nomor tiket *{no_tiket}* telah kami terima dan sedang diteruskan ke tim teknisi."
  },
  {
    triggerType: "UPDATE_TIKET" as const,
    title: "Notifikasi Update Tiket",
    body: "Update tiket *{no_tiket}*: Status saat ini *{status}*. Catatan teknisi: {catatan}."
  },
  {
    triggerType: "JADWAL_TIKET" as const,
    title: "Notifikasi Jadwal Pengerjaan Tiket",
    body: "Halo *{nama}*, kunjungan teknisi untuk tiket *{no_tiket}* dijadwalkan pada *{jadwal}*."
  },
  {
    triggerType: "KIRIM_VOUCHER" as const,
    title: "Notifikasi Pengiriman Voucher Hotspot",
    body: "Berikut kode voucher Wi-Fi Anda: *{kode_voucher}* (Paket: {paket}, Berlaku: {durasi})."
  }
];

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
      SELECT 'ISOLIR', 'Mikrotik-Rate-Limit', ':=', '128k/128k'
      WHERE NOT EXISTS (
        SELECT 1 FROM radgroupreply WHERE groupname = 'ISOLIR' AND attribute = 'Mikrotik-Rate-Limit'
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

  for (const tpl of DEFAULT_WA_TEMPLATES) {
    await prisma.waTemplate.upsert({
      where: { triggerType: tpl.triggerType },
      update: { defaultBody: tpl.body },
      create: {
        triggerType: tpl.triggerType,
        title: tpl.title,
        body: tpl.body,
        defaultBody: tpl.body,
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
