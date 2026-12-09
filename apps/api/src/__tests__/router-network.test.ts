import { describe, expect, it } from "vitest";
import {
  allocateNextActiveCidr,
  allocateNextVpnIp,
  computeRouterIpPlan,
  findConflictingRouter,
  generateMikrotikRouterScript,
  generateRemoteOntRoutesScript,
  generateStaticRoutingScript
} from "../services/router-network.service";

describe("Router IP plan, auto VPN allocation, & RouterOS script generator", () => {
  it("allocates unique non-overlapping Pool Active segments per site and detects conflicts", () => {
    // Jika masih kosong -> site 1 dapat 10.200.0.1/20
    const site1 = allocateNextActiveCidr([], 20);
    expect(site1).toBe("10.200.0.1/20");

    // Jika router lama sudah pakai 10.200.192.1/20 -> site berikutnya otomatis pindah ke 10.201.0.1/20
    const site2 = allocateNextActiveCidr(["10.200.192.1/20"], 20);
    expect(site2).toBe("10.201.0.1/20");

    // Site ke-3 otomatis dapat 10.202.0.1/20
    const site3 = allocateNextActiveCidr(["10.200.192.1/20", site2], 20);
    expect(site3).toBe("10.202.0.1/20");

    // Deteksi bentrok pada Pool Active maupun Pool Isolir (/23)
    const routers = [
      { id: "r1", name: "CCR TES", activeCidr: "10.200.192.1/20" },
      { id: "r2", name: "RB LOLAN", activeCidr: "10.201.0.1/20" }
    ];
    expect(findConflictingRouter("10.201.5.1/24", routers)?.name).toBe("RB LOLAN");
    // 10.200.208.1/24 bentrok dengan Isolir milik CCR TES (10.200.208.0/23)
    expect(findConflictingRouter("10.200.208.1/24", routers)?.name).toBe("CCR TES");
    // Edit router r2 memakai segment miliknya sendiri harus diizinkan jika excludeRouterId=r2
    expect(findConflictingRouter("10.201.0.1/20", routers, "r2")).toBeNull();

    const ontRoutes = generateRemoteOntRoutesScript([
      { name: "CCR TES", ipAddress: "10.0.1.2", activeCidr: "10.200.192.1/20" },
      { name: "RB LOLAN", ipAddress: "172.31.192.10", activeCidr: "10.201.0.1/20" }
    ]);
    expect(ontRoutes).toContain("add dst-address=10.200.192.0/20 gateway=10.0.1.2");
    expect(ontRoutes).toContain("add dst-address=10.201.0.0/20 gateway=172.31.192.10");
  });

  it("allocates sequential external VPN tunnel IPs avoiding existing entries", () => {
    const first = allocateNextVpnIp([]);
    expect(first).toBe("172.31.192.10");

    const next = allocateNextVpnIp(["172.31.192.10", "172.31.192.11"]);
    expect(next).toBe("172.31.192.12");
  });

  it("computes RLRadius Active /20 and Isolir /23 IP pools without overlap", () => {
    const plan = computeRouterIpPlan("10.200.192.1/20");
    expect(plan.activeNetworkCidr).toBe("10.200.192.0/20");
    expect(plan.activeGateway).toBe("10.200.192.1");
    expect(plan.activeRange).toBe("10.200.192.2-10.200.207.254");
    expect(plan.activeHostCount).toBe(4094);

    // Pool Isolir tepat di blok /23 berikutnya setelah 10.200.207.255
    expect(plan.isolirNetworkCidr).toBe("10.200.208.0/23");
    expect(plan.isolirGateway).toBe("10.200.208.1");
    expect(plan.isolirRange).toBe("10.200.208.10-10.200.209.254");

    const plan24 = computeRouterIpPlan("192.168.50.1/24");
    expect(plan24.activeRange).toBe("192.168.50.2-192.168.50.254");
    expect(plan24.isolirNetworkCidr).toBe("192.168.52.0/23");
  });

  it("generates RouterOS scripts with SNMP, VPN tunnel, IP pools, and /isolir auto-redirect", () => {
    const webproxyRes = generateMikrotikRouterScript({
      routerName: "CCR MONGKONAI",
      nasIp: "172.31.192.10",
      connectionType: "VPN_RADIUS",
      routerOsVersion: "v7",
      radiusSecret: "secret123",
      coaPort: 3799,
      snmpCommunity: "public",
      radiusServerIp: "10.10.10.7",
      vpnServerIp: "172.31.192.1",
      vpnHost: "billing.brayenkenzi.my.id",
      vpnProtocol: "OVPN",
      vpnUsername: "rtr_ccr_ab12",
      vpnPassword: "vpnpw123",
      activeCidr: "10.200.192.1/20",
      isolirAction: "WEBPROXY",
      natMode: "MASQUERADE",
      service: "PPPOE_HOTSPOT",
      billingPublicUrl: "https://billing.brayenkenzi.my.id"
    });

    expect(webproxyRes.script).toContain("/snmp");
    expect(webproxyRes.script).toContain("/interface ovpn-client");
    expect(webproxyRes.script).toContain("name=POOL_ACTIVE ranges=10.200.192.2-10.200.207.254");
    expect(webproxyRes.script).toContain("name=POOL_ISOLIR ranges=10.200.208.10-10.200.209.254");
    expect(webproxyRes.script).toContain("to-ports=3125");
    expect(webproxyRes.script).toContain('redirect-to="https://billing.brayenkenzi.my.id/isolir"');
    expect(webproxyRes.script).toContain("require-message-auth=no");

    const rawDropRes = generateMikrotikRouterScript({
      routerName: "RB LOLAN",
      nasIp: "10.0.1.2",
      connectionType: "LAN_MGMT",
      routerOsVersion: "v6",
      radiusSecret: "secret123",
      coaPort: 3799,
      snmpCommunity: "public",
      radiusServerIp: "10.10.10.7",
      isolirAction: "RAW_DROP",
      natMode: "SRC_NAT",
      service: "PPPOE"
    });
    expect(rawDropRes.script).not.toContain("/interface ovpn-client");
    expect(rawDropRes.script).toContain('comment="ISOLIR_RAW_DROP"');
    expect(rawDropRes.script).toContain("list=SERVER-RADIUS");

    const sRoute = generateStaticRoutingScript("192.168.1.1", "billing.brayenkenzi.my.id");
    expect(sRoute).toContain(":local gateway 192.168.1.1");
  });
});
