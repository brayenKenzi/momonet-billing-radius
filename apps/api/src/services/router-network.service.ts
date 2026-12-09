import crypto from "crypto";

export interface RouterIpPlan {
  inputCidr: string;
  activeNetworkCidr: string;
  activeNetmask: string;
  activeBroadcast: string;
  activeHostCount: number;
  activeGateway: string;
  activeRange: string;
  isolirNetworkCidr: string;
  isolirNetmask: string;
  isolirBroadcast: string;
  isolirGateway: string;
  isolirRange: string;
}

export function isExternalVpnConnection(connectionType: string): boolean {
  return ["VPN_RADIUS", "VPN_WIREGUARD", "L2TP", "SSTP", "OVPN"].includes(connectionType);
}

export function generateRandomCredential(length = 16): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export function buildVpnUsername(routerName: string): string {
  const slug = routerName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 12) || "router";
  const suffix = crypto.randomBytes(2).toString("hex");
  return `rtr_${slug}_${suffix}`;
}

export function ipToInt(ip: string): number {
  const parts = ip.trim().split(".").map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    throw new Error(`Format IPv4 tidak valid: ${ip}`);
  }
  return (((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0);
}

export function intToIp(num: number): string {
  const u = num >>> 0;
  return `${(u >>> 24) & 255}.${(u >>> 16) & 255}.${(u >>> 8) & 255}.${u & 255}`;
}

/**
 * Alokasi IP VPN tunnel otomatis untuk router dari luar jaringan LAN.
 * Gateway server berada di 172.31.192.1/18, router dialokasikan mulai 172.31.192.10.
 */
export function allocateNextVpnIp(existingIps: string[]): string {
  const used = new Set(existingIps.map((ip) => ip.trim()));
  const start = ipToInt("172.31.192.10");
  const end = ipToInt("172.31.254.254");
  for (let cur = start; cur <= end; cur += 1) {
    const lastOctet = cur & 255;
    if (lastOctet === 0 || lastOctet === 255) continue;
    const candidate = intToIp(cur);
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  throw new Error("Kapasitas alokasi IP VPN otomatis penuh");
}

/**
 * Hitung pembagian subnet IP Client Active & IP Client Isolir mengikuti logika RLRadius:
 * - Pool Active menggunakan CIDR input (default 10.200.192.1/20 -> 10.200.192.2 - 10.200.207.254)
 * - Pool Isolir otomatis mengambil blok /23 berikutnya tepat setelah broadcast Active
 *   (default 10.200.208.0/23 -> gateway .1, range 10.200.208.10 - 10.200.209.254)
 */
export function computeRouterIpPlan(cidrInput = "10.200.192.1/20"): RouterIpPlan {
  const raw = (cidrInput || "10.200.192.1/20").trim();
  const [ipPart, prefixPart] = raw.split("/");
  const prefixNum = Number(prefixPart ?? "20");
  const prefix = Number.isInteger(prefixNum) ? Math.min(28, Math.max(16, prefixNum)) : 20;

  let baseIpInt: number;
  try {
    baseIpInt = ipToInt(ipPart || "10.200.192.1");
  } catch {
    baseIpInt = ipToInt("10.200.192.1");
  }

  const mask = (0xffffffff << (32 - prefix)) >>> 0;
  const network = (baseIpInt & mask) >>> 0;
  const broadcast = (network | (~mask >>> 0)) >>> 0;
  const hostCount = Math.max(0, broadcast - network - 1);

  const activeGatewayInt = (network + 1) >>> 0;
  const activeStartInt = (network + 2) >>> 0;
  const activeEndInt = (broadcast - 1) >>> 0;

  // Blok /23 untuk pool Isolir = 512 IP, tepat setelah broadcast pool active (dibulatkan ke kelipatan 512)
  const rawNext = (broadcast + 1) >>> 0;
  const isolirStep = 512;
  const isolirNetworkInt =
    (rawNext % isolirStep === 0 ? rawNext : Math.ceil(rawNext / isolirStep) * isolirStep) >>> 0;
  const isolirBroadcastInt = (isolirNetworkInt + isolirStep - 1) >>> 0;
  const isolirGatewayInt = (isolirNetworkInt + 1) >>> 0;
  const isolirStartInt = (isolirNetworkInt + 10) >>> 0;
  const isolirEndInt = (isolirBroadcastInt - 1) >>> 0;

  return {
    inputCidr: `${intToIp(activeGatewayInt)}/${prefix}`,
    activeNetworkCidr: `${intToIp(network)}/${prefix}`,
    activeNetmask: intToIp(mask),
    activeBroadcast: intToIp(broadcast),
    activeHostCount: hostCount,
    activeGateway: intToIp(activeGatewayInt),
    activeRange: `${intToIp(activeStartInt)}-${intToIp(activeEndInt)}`,
    isolirNetworkCidr: `${intToIp(isolirNetworkInt)}/23`,
    isolirNetmask: "255.255.254.0",
    isolirBroadcast: intToIp(isolirBroadcastInt),
    isolirGateway: intToIp(isolirGatewayInt),
    isolirRange: `${intToIp(isolirStartInt)}-${intToIp(isolirEndInt)}`
  };
}

export function rangesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return (aStart >>> 0) <= (bEnd >>> 0) && (bStart >>> 0) <= (aEnd >>> 0);
}

export function doRouterIpPlansOverlap(planA: RouterIpPlan, planB: RouterIpPlan): boolean {
  const aActStart = ipToInt(planA.activeNetworkCidr.split("/")[0]);
  const aActEnd = ipToInt(planA.activeBroadcast);
  const aIsoStart = ipToInt(planA.isolirNetworkCidr.split("/")[0]);
  const aIsoEnd = ipToInt(planA.isolirBroadcast);

  const bActStart = ipToInt(planB.activeNetworkCidr.split("/")[0]);
  const bActEnd = ipToInt(planB.activeBroadcast);
  const bIsoStart = ipToInt(planB.isolirNetworkCidr.split("/")[0]);
  const bIsoEnd = ipToInt(planB.isolirBroadcast);

  return (
    rangesOverlap(aActStart, aActEnd, bActStart, bActEnd) ||
    rangesOverlap(aActStart, aActEnd, bIsoStart, bIsoEnd) ||
    rangesOverlap(aIsoStart, aIsoEnd, bActStart, bActEnd) ||
    rangesOverlap(aIsoStart, aIsoEnd, bIsoStart, bIsoEnd)
  );
}

export function findConflictingRouter(
  candidateCidr: string,
  existingRouters: Array<{ id?: string; name: string; activeCidr: string }>,
  excludeRouterId?: string
): { id?: string; name: string; activeCidr: string; plan: RouterIpPlan } | null {
  const candidatePlan = computeRouterIpPlan(candidateCidr);
  for (const r of existingRouters) {
    if (excludeRouterId && r.id === excludeRouterId) continue;
    const otherPlan = computeRouterIpPlan(r.activeCidr);
    if (doRouterIpPlansOverlap(candidatePlan, otherPlan)) {
      return { ...r, plan: otherPlan };
    }
  }
  return null;
}

/**
 * Alokasi segment CIDR Pool Active yang unik per site/router agar semua ONT dapat diremote
 * dari Core/NOC tanpa konflik IP (contoh: Site 1 10.200.0.1/20, Site 2 10.201.0.1/20, dst.).
 */
export function allocateNextActiveCidr(existingCidrs: string[], prefixInput = 20): string {
  const prefix = Number.isInteger(prefixInput) ? Math.min(28, Math.max(16, prefixInput)) : 20;
  const existingPlans = existingCidrs
    .filter((c) => Boolean(c && c.trim()))
    .map((c) => computeRouterIpPlan(c));

  const usedSecondOctets = new Set<number>();
  for (const p of existingPlans) {
    const parts = p.activeNetworkCidr.split("/")[0].split(".").map(Number);
    if (parts[0] === 10 && parts[1] >= 200 && parts[1] <= 254) {
      usedSecondOctets.add(parts[1]);
    }
  }

  // Putaran 1: gunakan oktet ke-2 unik per site (10.200.0.1/prefix, 10.201.0.1/prefix, ...)
  for (let oct2 = 200; oct2 <= 254; oct2 += 1) {
    if (usedSecondOctets.has(oct2)) continue;
    const candidate = `10.${oct2}.0.1/${prefix}`;
    const candidatePlan = computeRouterIpPlan(candidate);
    if (!existingPlans.some((ep) => doRouterIpPlansOverlap(candidatePlan, ep))) {
      return candidate;
    }
  }

  // Putaran 2: jika > 55 site, cari blok bebas di dalam 10.200..254 dengan langkah /19 (32 oktet-3)
  for (let oct2 = 200; oct2 <= 254; oct2 += 1) {
    for (let oct3 = 0; oct3 <= 224; oct3 += 32) {
      const candidate = `10.${oct2}.${oct3}.1/${prefix}`;
      const candidatePlan = computeRouterIpPlan(candidate);
      if (!existingPlans.some((ep) => doRouterIpPlansOverlap(candidatePlan, ep))) {
        return candidate;
      }
    }
  }

  throw new Error("Tidak ada segment IP bebas tersisa pada blok 10.200.0.0 - 10.254.255.255");
}

export function generateRemoteOntRoutesScript(
  routers: Array<{ name: string; ipAddress: string; activeCidr: string; isActive?: boolean }>
): string {
  const activeRouters = routers.filter((r) => r.isActive !== false);
  if (activeRouters.length === 0) {
    return "# Belum ada router aktif untuk dibuatkan rute remote ONT.";
  }
  const lines = [
    `# === SCRIPT STATIC ROUTE CORE ROUTER (AKSES REMOTE ONT LINTAS SITE BEBAS KONFLIK) ===`,
    `# Tempelkan di Core Router / Router NOC agar semua segmen ONT di tiap site bisa diremote`,
    `/ip route`,
    `rem [find comment~"REMOTE_ONT_SITE"]`
  ];
  for (const r of activeRouters) {
    const plan = computeRouterIpPlan(r.activeCidr);
    const safeName = r.name.replace(/"/g, "");
    lines.push(
      `add dst-address=${plan.activeNetworkCidr} gateway=${r.ipAddress} comment="REMOTE_ONT_SITE: ${safeName} (Active)"`,
      `add dst-address=${plan.isolirNetworkCidr} gateway=${r.ipAddress} comment="REMOTE_ONT_SITE: ${safeName} (Isolir)"`
    );
  }
  return lines.join("\n");
}

export function generateMikrotikRouterScript(params: {
  routerName: string;
  nasIp: string;
  connectionType: string;
  routerOsVersion: "v6" | "v7" | string;
  radiusSecret: string;
  coaPort: number;
  snmpCommunity: string;
  radiusServerIp: string;
  vpnServerIp?: string;
  vpnHost?: string;
  vpnProtocol?: string | null;
  vpnUsername?: string | null;
  vpnPassword?: string | null;
  activeCidr?: string | null;
  isolirAction?: string | null;
  natMode?: string | null;
  service?: "PPPOE" | "HOTSPOT" | "PPPOE_HOTSPOT" | "VPN_ONLY" | string;
  billingPublicUrl?: string;
}): { script: string; ipPlan: RouterIpPlan } {
  const isV7 = String(params.routerOsVersion).toLowerCase() !== "v6";
  const isExternal = isExternalVpnConnection(params.connectionType);
  const service = params.service || "PPPOE_HOTSPOT";
  const isolirAction = (params.isolirAction || "WEBPROXY").toUpperCase();
  const natMode = (params.natMode || "MASQUERADE").toUpperCase();
  const vpnProto = (params.vpnProtocol || (params.connectionType === "L2TP" ? "L2TP" : "OVPN")).toUpperCase();

  const plan = computeRouterIpPlan(params.activeCidr || "10.200.192.1/20");
  const radiusServerIp = isExternal ? params.vpnServerIp || "172.31.192.1" : params.radiusServerIp;
  const vpnHost = params.vpnHost || process.env.VPN_PUBLIC_HOST || "billing.brayenkenzi.my.id";
  const billingUrl = (params.billingPublicUrl || process.env.PUBLIC_APP_URL || "https://billing.brayenkenzi.my.id").replace(
    /\/+$/,
    ""
  );
  let billingHost = "billing.brayenkenzi.my.id";
  try {
    billingHost = new URL(billingUrl).hostname;
  } catch {
    // Fallback
  }
  const isolirPageUrl = `${billingUrl}/isolir`;
  const snmpComm = params.snmpCommunity || "public";
  const safeIdentity = params.routerName.replace(/"/g, "");

  const lines: string[] = [
    `# === SCRIPT KONFIGURASI MIKROTIK (${safeIdentity}) ===`,
    `# Tipe: ${params.connectionType} | RouterOS: ${isV7 ? "v7" : "v6"} | Service: ${service} | Isolir: ${isolirAction}`,
    `# Segment Site Unik -> Client Active: ${plan.activeNetworkCidr} | Client Isolir: ${plan.isolirNetworkCidr}`,
    ``,
    `# 1. SNMP MIKROTIK (Terhubung ke Billing & NMS)`,
    `/snmp community`,
    `set [ find default=yes ] disabled=yes write-access=no`,
    `rem [find name="${snmpComm}"]`,
    `add addresses=${radiusServerIp}/32 name=${snmpComm} read-access=yes write-access=no`,
    `/snmp`,
    `set enabled=yes trap-community=${snmpComm} trap-version=2`,
    ``,
    `# 2. SYSTEM, NTP & DNS`,
    `/system identity set name="${safeIdentity}"`,
    isV7
      ? `/system ntp client set enabled=yes servers=162.159.200.1,162.159.200.123`
      : `/system ntp client set enabled=yes primary-ntp=162.159.200.1 secondary-ntp=162.159.200.123`,
    `/system clock set time-zone-autodetect=no time-zone-name=Asia/Makassar`,
    `/ip dns set allow-remote-requests=yes`,
    ``,
    `# 3. RADIUS & INCOMING CoA/PoD`,
    `/radius incoming set accept=yes port=${params.coaPort}`,
    `/radius`,
    `rem [find comment="BILLING_RADIUS"]`,
    `add address=${radiusServerIp} comment=BILLING_RADIUS authentication-port=1812 accounting-port=1813 secret="${params.radiusSecret}" service=ppp,login,hotspot src-address=${params.nasIp} timeout=3000ms`
  ];

  if (isV7) {
    lines.push(`/radius set [find comment="BILLING_RADIUS"] require-message-auth=no`);
  }

  if (isExternal) {
    const vpnUser = params.vpnUsername || "rtr_vpn";
    const vpnPass = params.vpnPassword || "vpn_password";
    lines.push(
      ``,
      `# 4. TUNNEL VPN LUAR JARINGAN LAN (IP Tunnel Otomatis: ${params.nasIp})`,
      `/ppp profile`,
      `rem [find name=BILLING_VPN]`,
      `add change-tcp-mss=yes name=BILLING_VPN only-one=yes use-compression=no use-encryption=yes`
    );
    if (vpnProto === "SSTP") {
      lines.push(
        `/interface sstp-client`,
        `rem [find name=VPN_BILLING]`,
        `add connect-to=${vpnHost}:1443 verify-server-address-from-certificate=no disabled=no name=VPN_BILLING profile=BILLING_VPN user="${vpnUser}" password="${vpnPass}"`
      );
    } else if (vpnProto === "L2TP") {
      lines.push(
        `/interface l2tp-client`,
        `rem [find name=VPN_BILLING]`,
        `add connect-to=${vpnHost} disabled=no name=VPN_BILLING profile=BILLING_VPN use-ipsec=yes user="${vpnUser}" password="${vpnPass}"`
      );
    } else {
      lines.push(
        `/interface ovpn-client`,
        `rem [find name=VPN_BILLING]`,
        isV7
          ? `add cipher=aes128-cbc connect-to=${vpnHost} port=1194 name=VPN_BILLING disabled=no use-peer-dns=no profile=BILLING_VPN user="${vpnUser}" password="${vpnPass}"`
          : `add cipher=aes128 connect-to=${vpnHost} port=1194 name=VPN_BILLING disabled=no profile=BILLING_VPN user="${vpnUser}" password="${vpnPass}"`
      );
    }
    lines.push(
      `/ip route`,
      `rem [find comment="ROUTE_VPN_BILLING"]`,
      `add dst-address=${radiusServerIp}/32 gateway=VPN_BILLING comment="ROUTE_VPN_BILLING"`
    );
  }

  if (service !== "VPN_ONLY") {
    if (service === "PPPOE" || service === "PPPOE_HOTSPOT") {
      lines.push(
        ``,
        `# 5. PEMBAGIAN IP CLIENT ACTIVE vs CLIENT ISOLIR (Otomatis)`,
        `/ip pool`,
        `rem [find name="POOL_ACTIVE" or name="POOL_ISOLIR"]`,
        `add comment="Client Active ${plan.activeNetworkCidr}" name=POOL_ACTIVE ranges=${plan.activeRange}`,
        `add comment="Client Isolir ${plan.isolirNetworkCidr}" name=POOL_ISOLIR ranges=${plan.isolirRange}`,
        ``,
        `# 6. PPP PROFILE ACTIVE & ISOLIR + PPP AAA`,
        `/ppp profile`,
        `rem [find name="BILLING_ACTIVE" or name="ISOLIR"]`,
        `add insert-queue-before=first local-address=${plan.activeGateway} name=BILLING_ACTIVE only-one=yes remote-address=POOL_ACTIVE`,
        `add insert-queue-before=first local-address=${plan.isolirGateway} name=ISOLIR comment="Auto Redirect Halaman Isolir" only-one=yes remote-address=POOL_ISOLIR address-list=ISOLIR`,
        `/ppp aaa`,
        `set use-radius=yes accounting=yes interim-update=00:05:00`
      );
    }

    if (service === "HOTSPOT" || service === "PPPOE_HOTSPOT") {
      lines.push(
        ``,
        `# 7. HOTSPOT RADIUS`,
        `/ip hotspot profile`,
        `set [find] use-radius=yes radius-accounting=yes radius-interim-update=00:05:00`
      );
    }

    if (natMode === "SRC_NAT") {
      lines.push(
        ``,
        `# 8. PENGECUALIAN SRC-NAT AGAR IP CLIENT & SERVER RADIUS TERBACA ASLI`,
        `/ip firewall address-list`,
        `rem [find list=SERVER-RADIUS]`,
        `add address=${params.nasIp} list=SERVER-RADIUS`,
        `add address=${radiusServerIp} list=SERVER-RADIUS`,
        `/ip firewall nat`,
        `set [find action=src-nat or action=same] dst-address-list=!SERVER-RADIUS`
      );
    }

    if (isolirAction === "RAW_DROP") {
      lines.push(
        ``,
        `# 9. ISOLIR ACTION: RAW-DROP`,
        `/ip firewall nat rem [find comment~"ISOLIR"]`,
        `/ip firewall filter rem [find comment~"ISOLIR"]`,
        `/ip firewall raw rem [find comment~"ISOLIR"]`,
        `add action=drop chain=prerouting comment="ISOLIR_RAW_DROP" src-address-list=ISOLIR`
      );
    } else {
      lines.push(
        ``,
        `# 9. ISOLIR AUTO-REDIRECT KE HALAMAN PEMBERITAHUAN (${isolirPageUrl})`,
        `/ip firewall address-list`,
        `rem [find list=BILLING_ALLOW]`,
        `add address=${billingHost} list=BILLING_ALLOW comment="Halaman Isolir & Portal Pembayaran"`,
        `add address=${radiusServerIp} list=BILLING_ALLOW`,
        `add address=tripay.co.id list=BILLING_ALLOW`,
        `add address=payment.tripay.co.id list=BILLING_ALLOW`,
        ``,
        `/ip firewall raw rem [find comment~"ISOLIR"]`,
        `/ip firewall nat rem [find comment~"ISOLIR"]`,
        `add action=redirect chain=dstnat comment="ISOLIR_WEBPROXY_REDIRECT" dst-address-list=!BILLING_ALLOW dst-port=80,443,8080 protocol=tcp src-address-list=ISOLIR to-ports=3125`,
        ``,
        `/ip firewall filter rem [find comment~"ISOLIR"]`,
        `add action=reject chain=forward comment="ISOLIR_BLOCK_TCP" dst-address-list=!BILLING_ALLOW protocol=tcp reject-with=icmp-network-unreachable src-address-list=ISOLIR`,
        `add action=reject chain=forward comment="ISOLIR_BLOCK_UDP" dst-address-list=!BILLING_ALLOW dst-port=!53,5353 protocol=udp reject-with=icmp-network-unreachable src-address-list=ISOLIR`,
        ``,
        `# 10. WEB PROXY PORT 3125 AUTO-REDIRECT HALAMAN ISOLIR`,
        `/ip proxy`,
        `set enabled=yes max-cache-object-size=1KiB max-cache-size=none max-client-connections=100 max-fresh-time=5m max-server-connections=100 port=3125`,
        `/ip proxy access`,
        `rem [find comment~"ISOLIR"]`,
        `add action=allow dst-host=${billingHost} comment="ISOLIR_ALLOW_BILLING"`,
        `add action=allow dst-host=*tripay.co.id comment="ISOLIR_ALLOW_TRIPAY"`,
        `add action=deny redirect-to="${isolirPageUrl}" src-address=${plan.isolirNetworkCidr} comment="ISOLIR_REDIRECT_PAGE"`
      );
    }
  }

  return { script: lines.join("\n"), ipPlan: plan };
}

export function generateStaticRoutingScript(
  gatewayIp = "192.168.1.1",
  vpnHost = "billing.brayenkenzi.my.id"
): string {
  const gw = gatewayIp.trim() || "192.168.1.1";
  const host = vpnHost.trim() || "billing.brayenkenzi.my.id";
  return [
    `# STATIC ROUTING VPN UNTUK ROUTER LOAD BALANCE / MULTI-GATEWAY`,
    `/ip dns set allow-remote-requests=yes`,
    `/ip firewall address-list`,
    `remove [find list=ServerVPNRadius]`,
    `add address=${host} list=ServerVPNRadius`,
    `/system scheduler`,
    `remove [find name=StaticRoutingVPNBilling]`,
    `add interval=1h name=StaticRoutingVPNBilling on-event={`,
    `    :local gateway ${gw}`,
    `    :local komentar "Static Routing VPN Billing"`,
    `    /ip route remove [find comment=$komentar]`,
    `    :foreach value in=[/ip firewall address-list find where list=ServerVPNRadius] do={`,
    `        :local Address [/ip firewall address-list get $value address]`,
    `        :if (!($Address ~ "[a-zA-Z]")) do={`,
    `            /ip route add gateway=$gateway dst-address=$Address comment=$komentar`,
    `        }`,
    `    }`,
    `}`
  ].join("\n");
}
