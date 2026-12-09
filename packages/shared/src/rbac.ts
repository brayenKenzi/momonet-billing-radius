export const PERMISSION_MODULES = [
  {
    key: "router",
    label: "Router - Server - SNMP Mikrotik",
    permissions: ["router.view", "router.create", "router.update", "router.delete", "router.script"]
  },
  {
    key: "mitra",
    label: "Mitra Reseller dan Biller",
    permissions: ["mitra.view", "mitra.create", "mitra.update", "mitra.delete", "mitra.wallet"]
  },
  {
    key: "voucher",
    label: "Voucher Hotspot - Outlet",
    permissions: ["voucher.view", "voucher.create", "voucher.print", "voucher.delete", "voucher.kick"]
  },
  {
    key: "langganan",
    label: "Pelanggan dan Langganan PPPoE-DHCP",
    permissions: [
      "langganan.view",
      "langganan.create",
      "langganan.update",
      "langganan.delete",
      "langganan.isolate",
      "langganan.kick",
      "langganan.billing_rule"
    ]
  },
  {
    key: "billing",
    label: "Billing Invoice dan Transaksi",
    permissions: [
      "billing.view",
      "billing.generate",
      "billing.pay",
      "billing.rapel",
      "billing.dispensation",
      "billing.delete",
      "billing.report"
    ]
  },
  {
    key: "ftth",
    label: "MAP ODP ODC OLT",
    permissions: ["ftth.view", "ftth.create", "ftth.update", "ftth.delete"]
  },
  {
    key: "acs",
    label: "GenieACS",
    permissions: ["acs.view", "acs.reboot", "acs.wifi", "acs.reset"]
  },
  {
    key: "tiket",
    label: "Tiket",
    permissions: ["tiket.view", "tiket.create", "tiket.update", "tiket.resolve", "tiket.delete"]
  },
  {
    key: "whatsapp",
    label: "Whatsapp Gateway",
    permissions: ["whatsapp.view", "whatsapp.send", "whatsapp.blast", "whatsapp.config"]
  },
  {
    key: "system",
    label: "Admin - Wilayah - Setting - Logs",
    permissions: ["admin.manage", "setting.manage", "logs.view", "tools.use"]
  }
] as const;

export const ALL_PERMISSIONS: string[] = PERMISSION_MODULES.flatMap((m) => [...m.permissions]);

export const DEFAULT_ROLES = [
  {
    name: "Administrator",
    description: "Akses penuh seluruh modul sistem Billing & RADIUS",
    isSystem: true,
    permissions: ["*"]
  },
  {
    name: "Operator",
    description: "Operasional harian pelanggan, voucher, tagihan, WA, dan tiket",
    isSystem: true,
    permissions: [
      "router.view",
      "mitra.view",
      "voucher.view",
      "voucher.create",
      "voucher.print",
      "langganan.view",
      "langganan.create",
      "langganan.update",
      "langganan.isolate",
      "langganan.kick",
      "billing.view",
      "billing.pay",
      "billing.dispensation",
      "tiket.view",
      "tiket.create",
      "tiket.update",
      "whatsapp.view",
      "whatsapp.send",
      "tools.use"
    ]
  },
  {
    name: "Keuangan",
    description: "Pengelolaan invoice, pembayaran, Tripay, kas, dan laporan",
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
    description: "Monitoring router, sesi PPPoE, ODP/OLT, GenieACS, dan tiket",
    isSystem: true,
    permissions: [
      "router.view",
      "router.script",
      "langganan.view",
      "langganan.kick",
      "ftth.view",
      "ftth.create",
      "ftth.update",
      "acs.view",
      "acs.reboot",
      "acs.wifi",
      "tiket.view",
      "tiket.update",
      "tiket.resolve",
      "tools.use"
    ]
  }
] as const;
