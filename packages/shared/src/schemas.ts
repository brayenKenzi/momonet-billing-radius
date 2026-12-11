import { z } from "zod";

export const loginSchema = z.object({
  username: z.string().min(3, "Username minimal 3 karakter").max(64),
  password: z.string().min(4, "Password minimal 4 karakter").max(128)
});

export const nasDeviceSchema = z.object({
  name: z.string().min(2).max(100),
  connectionType: z
    .enum(["VPN_RADIUS", "VPN_WIREGUARD", "IP_PUBLIC", "LAN_MGMT", "L2TP", "SSTP", "OVPN"])
    .default("LAN_MGMT"),
  ipAddress: z.string().max(64).optional().nullable(),
  secret: z.string().min(4).max(128).optional().or(z.literal("")),
  coaPort: z.coerce.number().int().min(1).max(65535).default(3799),
  routerOsVersion: z.enum(["v6", "v7"]).default("v7"),
  snmpCommunity: z.string().max(64).optional().nullable(),
  snmpPort: z.coerce.number().int().min(1).max(65535).default(161),
  vpnProtocol: z.enum(["OVPN", "SSTP", "L2TP", "WIREGUARD"]).optional().nullable(),
  activeCidr: z.string().max(32).optional().nullable(),
  isolirAction: z.enum(["WEBPROXY", "RAW_DROP"]).default("WEBPROXY"),
  natMode: z.enum(["MASQUERADE", "SRC_NAT"]).default("MASQUERADE"),
  isActive: z.boolean().default(true),
  description: z.string().max(255).optional().nullable()
});

export const serviceProfileSchema = z.object({
  name: z.string().min(2).max(100),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#007BFF"),
  serviceCategory: z.enum(["PPP", "DHCP", "HOTSPOT"]).default("PPP"),
  tierType: z.enum(["RUMAHAN", "BISNIS", "DEDICATED"]).default("RUMAHAN"),
  mediaType: z
    .enum(["FIBER_OPTIC", "KOAKSIAL", "WIRELESS", "TWISTED_PAIR", "SATELIT"])
    .default("FIBER_OPTIC"),
  radiusGroup: z.string().min(2).max(64),
  rateLimit: z.string().max(128).default(""),
  framedPool: z.string().max(64).optional().nullable(),
  sharedUsers: z.coerce.number().int().min(1).max(1000).default(1),
  activeDays: z.coerce.number().int().min(1).max(3650).default(30),
  hpp: z.coerce.number().int().min(0).default(0),
  commission: z.coerce.number().int().min(0).default(0),
  price: z.coerce.number().int().min(0),
  isActive: z.boolean().default(true)
});

export const createSubscriptionSchema = z.object({
  customerName: z.string().min(2).max(120),
  customerCode: z.string().max(40).optional().nullable(),
  phone: z.string().min(8).max(24),
  regionId: z.string().optional().nullable(),
  coordinates: z.string().max(64).optional().nullable(),
  installAddress: z.string().min(3).max(500),
  mitraId: z.string().optional().nullable(),
  nasId: z.string().min(1, "Router NAS wajib dipilih"),
  profileId: z.string().min(1, "Profile langganan wajib dipilih"),
  serviceCategory: z.enum(["PPP", "DHCP", "HOTSPOT"]).default("PPP"),
  username: z.string().min(3).max(64),
  password: z.string().min(3).max(128),
  staticIp: z.string().max(45).optional().nullable(),
  macAddress: z.string().max(32).optional().nullable(),
  addressList: z.string().max(64).optional().nullable(),
  billingCycle: z.enum(["SIKLUS_PROFILE", "SIKLUS_TETAP", "SIKLUS_BULAN"]).default("SIKLUS_TETAP"),
  billingType: z.enum(["PRABAYAR", "PASCABAYAR"]).default("PASCABAYAR"),
  activeDate: z.string().optional(),
  installDate: z.string().optional(),
  applyProrata: z.boolean().default(false),
  applyPpn: z.boolean().default(false),
  generateFirstInvoice: z.boolean().default(true),
  note: z.string().max(500).optional().nullable()
});

export const billingSettingSchema = z.object({
  defaultBillingType: z.enum(["PRABAYAR", "PASCABAYAR"]).default("PASCABAYAR"),
  defaultCycle: z.enum(["SIKLUS_PROFILE", "SIKLUS_TETAP", "SIKLUS_BULAN"]).default("SIKLUS_TETAP"),
  monthlyIsolateDay: z.coerce.number().int().min(3).max(25).default(20),
  invoiceDaysBefore: z.coerce.number().int().min(1).max(30).default(5),
  enableProrata: z.boolean().default(true),
  ppnMode: z.enum(["ALL_TAX", "NO_TAX", "OPTIONAL"]).default("OPTIONAL"),
  ppnRate: z.coerce.number().min(0).max(100).default(11),
  suspendedExtensionMode: z.enum(["FROM_PAYMENT_DATE", "FROM_ISOLATE_DATE"]).default("FROM_PAYMENT_DATE"),
  isolateHour: z.string().regex(/^\d{2}:\d{2}$/, "Format jam HH:mm").default("00:01"),
  usernameSuffix: z.string().max(32).default(""),
  autoDeductMitraRecurring: z.boolean().default(false),
  autoDeductMitraOneTime: z.boolean().default(false)
});

export const payInvoiceSchema = z.object({
  paymentMethod: z.enum(["TUNAI", "TRANSFER_MANUAL", "SALDO_MITRA"]).default("TUNAI"),
  channel: z.string().max(64).default("Kasir"),
  bankAccount: z.string().max(128).optional().nullable(),
  note: z.string().max(255).optional().nullable()
});

export const rapelInvoiceSchema = z.object({
  subscriptionId: z.string().min(1),
  months: z.coerce.number().int().min(2).max(24),
  paymentMethod: z.enum(["TUNAI", "TRANSFER_MANUAL"]).default("TUNAI"),
  note: z.string().max(255).optional().nullable()
});

export const dispensationSchema = z.object({
  dispensationUntil: z.string().min(8),
  reason: z.string().max(255).optional().nullable()
});

export const tripayCreateSchema = z.object({
  channelCode: z.string().min(2).max(32)
});

export const waSendSchema = z.object({
  phone: z.string().min(8).max(24),
  message: z.string().min(1).max(4000)
});

export const waConfigSchema = z.object({
  fonnteToken: z.string().max(255).optional(),
  delaySeconds: z.coerce.number().int().min(1).max(60).default(3),
  quietHoursStart: z.string().max(5).default("22:00"),
  quietHoursEnd: z.string().max(5).default("06:00")
});

// === Phase 2–4 Schemas ===
export const mitraSchema = z.object({
  name: z.string().min(2).max(120),
  category: z.enum(["RESELLER", "BILLER", "SALES", "OUTLET"]).default("RESELLER"),
  identityNumber: z.string().max(64).optional().nullable(),
  phone: z.string().min(8).max(24),
  email: z.string().email().optional().or(z.literal("")).nullable(),
  address: z.string().max(300).optional().nullable(),
  username: z.string().max(64).optional().nullable(),
  password: z.string().max(128).optional().nullable(),
  joinedAt: z.string().optional().nullable(),
  debtLimit: z.coerce.number().int().min(0).default(0),
  uniqueCode: z.string().max(16).optional().nullable(),
  billerCommission: z.coerce.number().int().min(0).default(0),
  commissionPct: z.coerce.number().min(0).max(100).default(0),
  allowedRouters: z.array(z.string()).default(["ALL"]),
  allowedServers: z.array(z.string()).default(["ALL"]),
  allowedProfiles: z.array(z.string()).default(["ALL"]),
  isActive: z.boolean().default(true)
});

export const topupCreateSchema = z.object({
  mitraId: z.string().min(1),
  amount: z.coerce.number().int().min(1000),
  method: z.enum(["TUNAI", "TRANSFER_MANUAL"]).default("TRANSFER_MANUAL"),
  channel: z.string().max(64).default("Transfer Bank"),
  bankAccount: z.string().max(128).optional().nullable(),
  note: z.string().max(255).optional().nullable()
});

export const voucherProfileSchema = z.object({
  name: z.string().min(2).max(100),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#007BFF"),
  radiusGroup: z.string().min(2).max(64),
  addressList: z.string().max(64).optional().nullable(),
  rateLimit: z.string().max(128).default(""),
  sharedUsers: z.coerce.number().int().min(1).max(1000).default(1),
  quotaUnit: z.enum(["UNLIMITED", "MB", "GB"]).default("UNLIMITED"),
  quotaValue: z.coerce.number().int().min(0).default(0),
  quotaMb: z.coerce.number().int().min(0).optional().nullable(),
  durationUnit: z.enum(["UNLIMITED", "HARI", "JAM", "MENIT"]).default("UNLIMITED"),
  durationValue: z.coerce.number().int().min(0).default(0),
  durationMin: z.coerce.number().int().min(1).optional().nullable(),
  activeUnit: z.enum(["HARI", "JAM", "MENIT"]).default("HARI"),
  activeValue: z.coerce.number().int().min(1).max(3650).default(1),
  activeDays: z.coerce.number().int().min(1).max(3650).default(1),
  hpp: z.coerce.number().int().min(0).default(0),
  commission: z.coerce.number().int().min(0).default(0),
  price: z.coerce.number().int().min(0),
  isActive: z.boolean().default(true)
});

export const generateVoucherBatchSchema = z.object({
  profileId: z.string().min(1),
  nasId: z.string().optional().nullable(),
  mitraId: z.string().optional().nullable(),
  outletName: z.string().max(100).optional().nullable(),
  quantity: z.coerce.number().int().min(1).max(100000),
  prefix: z.string().max(10).default(""),
  codeLength: z.coerce.number().int().min(4).max(16).default(6),
  codeCharset: z
    .enum(["ALPHANUM_LOWER", "ALPHANUM_UPPER", "ALPHANUM_MIXED", "NUMERIC", "ALPHA_UPPER", "ALPHA_LOWER"])
    .default("ALPHANUM_UPPER"),
  authMode: z.enum(["KODE_SAMA", "USER_PASS"]).default("KODE_SAMA"),
  deductMitraBalance: z.boolean().default(false)
});

export const voucherTemplateSchema = z.object({
  name: z.string().min(2).max(100),
  headerHtml: z.string().default(""),
  rowHtml: z.string().min(5),
  footerHtml: z.string().default(""),
  isDefault: z.boolean().default(false)
});

export const couponSchema = z.object({
  name: z.string().min(2).max(100),
  code: z.string().min(2).max(32),
  discount: z.coerce.number().int().min(1),
  minTrx: z.coerce.number().int().min(0).default(0),
  expiredAt: z.string().optional().nullable()
});

export const operatingTransactionSchema = z.object({
  trxDate: z.string().optional(),
  category: z.string().min(2).max(64),
  type: z.enum(["INCOME", "EXPENSE"]),
  description: z.string().min(2).max(300),
  qty: z.coerce.number().int().min(1).default(1),
  total: z.coerce.number().int().min(1)
});

export const odcSchema = z.object({
  code: z.string().min(2).max(40),
  name: z.string().min(2).max(120),
  totalPort: z.coerce.number().int().min(1).max(288).default(24),
  regionId: z.string().optional().nullable(),
  location: z.string().max(255).optional().nullable(),
  coordinates: z.string().max(64).optional().nullable()
});

export const odpSchema = z.object({
  code: z.string().min(2).max(40),
  brand: z.string().max(64).optional().nullable(),
  odcId: z.string().optional().nullable(),
  odcPort: z.string().max(32).optional().nullable(),
  totalPort: z.coerce.number().int().min(1).max(64).default(8),
  usedPort: z.coerce.number().int().min(0).max(64).default(0),
  regionId: z.string().optional().nullable(),
  location: z.string().max(255).optional().nullable(),
  coordinates: z.string().max(64).optional().nullable()
});

export const oltSchema = z.object({
  name: z.string().min(2).max(100),
  vendor: z.string().min(2).max(40),
  model: z.string().min(2).max(64),
  type: z.enum(["GPON", "EPON", "XGPON"]).default("GPON"),
  remoteIp: z.string().min(7).max(64),
  snmpPort: z.coerce.number().int().min(1).max(65535).default(161),
  communityRead: z.string().min(1).max(64).default("public"),
  communityWrite: z.string().min(1).max(64).default("private")
});

export const ticketSchema = z.object({
  customerId: z.string().min(1),
  title: z.string().min(3).max(150),
  description: z.string().max(2000).optional().nullable(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).default("MEDIUM"),
  technician: z.string().max(100).optional().nullable()
});

export const libreQosSchema = z.object({
  enabled: z.boolean().default(false),
  mode: z.enum(["CSV_EXPORT", "API_PUSH"]).default("CSV_EXPORT"),
  apiUrl: z.string().max(255).optional().nullable(),
  apiKey: z.string().max(255).optional(),
  defaultParentNode: z.string().min(1).max(100).default("Core-Router"),
  disableMikrotikQueue: z.boolean().default(false)
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(4),
  newPassword: z.string().min(6, "Password baru minimal 6 karakter").max(128)
});
