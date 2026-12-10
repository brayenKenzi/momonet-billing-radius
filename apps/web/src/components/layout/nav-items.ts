export interface NavChild {
  label: string;
  href: string;
}

export interface NavItem {
  id: string;
  label: string;
  href?: string;
  icon: string;
  children?: NavChild[];
}

export const SIDEBAR_MENU: NavItem[] = [
  { id: "dashboard", label: "Dashboard", href: "/home", icon: "LayoutDashboard" },
  { id: "router", label: "Router", href: "/routers", icon: "Router" },
  { id: "mitra", label: "Mitra", href: "/mitra", icon: "Users" },
  {
    id: "voucher",
    label: "Voucher",
    icon: "Ticket",
    children: [
      { label: "Profile voucher", href: "/voucher/profiles" },
      { label: "Stok voucher", href: "/voucher/stok" },
      { label: "Voucher terjual", href: "/voucher/terjual" },
      { label: "Voucher online", href: "/voucher/online" },
      { label: "Voucher offline", href: "/voucher/offline" },
      { label: "Template", href: "/voucher/template" }
    ]
  },
  {
    id: "langganan",
    label: "Langganan",
    icon: "Wifi",
    children: [
      { label: "Profile langganan", href: "/langganan/profiles" },
      { label: "Data Pelanggan", href: "/langganan" },
      { label: "Stop langganan", href: "/langganan/stop" },
      { label: "Langganan online", href: "/langganan/online" },
      { label: "Langganan offline", href: "/langganan/offline" }
    ]
  },
  {
    id: "map",
    label: "Map",
    icon: "Map",
    children: [
      { label: "Map pelanggan", href: "/map/pelanggan" },
      { label: "Map ODP", href: "/map/odp" }
    ]
  },
  { id: "odp", label: "ODP", href: "/odp", icon: "Network" },
  { id: "nms", label: "NMS", href: "/nms", icon: "Activity" },
  { id: "acs", label: "GenieACS", href: "/acs", icon: "Cpu" },
  // LibreQoS dinonaktifkan sementara dari sidebar karena MikroTik CCR sudah memakai fq_codel
  { id: "tiket", label: "Tiket", href: "/tiket", icon: "LifeBuoy" },
  {
    id: "billing",
    label: "Billing",
    icon: "Receipt",
    children: [
      { label: "Invoice unpaid", href: "/billing/unpaid" },
      { label: "Invoice paid", href: "/billing/paid" },
      { label: "TopUp saldo", href: "/billing/topup" },
      { label: "Mutasi saldo", href: "/billing/mutasi" },
      { label: "Kupon diskon", href: "/billing/kupon" },
      { label: "Transaksi PG (Tripay)", href: "/billing/tripay" }
    ]
  },
  { id: "keuangan", label: "Keuangan", href: "/keuangan", icon: "BarChart3" },
  { id: "transaksi", label: "Transaksi", href: "/transaksi", icon: "ArrowLeftRight" },
  { id: "whatsapp", label: "WhatsApp", href: "/whatsapp", icon: "MessageSquare" },
  { id: "setting", label: "Setting", href: "/setting", icon: "Settings" },
  { id: "tenants", label: "Akun RADIUS / Site", href: "/tenants", icon: "Building2" },
  { id: "tools", label: "Tools", href: "/tools", icon: "Wrench" },
  { id: "admin", label: "Admin", href: "/admin", icon: "ShieldCheck" },
  { id: "logs", label: "Logs", href: "/logs", icon: "ScrollText" },
  { id: "portal", label: "Portal Pelanggan", href: "/portal", icon: "Globe" },
  { id: "docs", label: "Dok. API", href: "/docs-api", icon: "FileCode2" },
  { id: "about", label: "About", href: "/about", icon: "Info" }
];
