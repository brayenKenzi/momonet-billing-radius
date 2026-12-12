import { describe, expect, it } from "vitest";
import { extractSubdomainLabel, isMasterControlHost, normalizeHost } from "../lib/tenant-host";

describe("tenant host resolver helpers", () => {
  it("normalizes domain host headers and ignores localhost or raw IPs", () => {
    expect(normalizeHost("QairenNet.adtradius.my.id:443")).toBe("qairennet.adtradius.my.id");
    expect(normalizeHost(["billing.adtradius.my.id, 10.10.10.7"])).toBe("billing.adtradius.my.id");
    expect(normalizeHost("localhost:4100")).toBeNull();
    expect(normalizeHost("127.0.0.1:4100")).toBeNull();
    expect(normalizeHost("10.10.10.7")).toBeNull();
  });

  it("extracts subdomain label for 3+ label hostnames only", () => {
    expect(extractSubdomainLabel("qairennet.adtradius.my.id")).toBe("qairennet");
    expect(extractSubdomainLabel("billing.adtradius.my.id")).toBe("billing");
    expect(extractSubdomainLabel("gobel.radiusadt.com")).toBe("gobel");
    expect(extractSubdomainLabel("radiusadt.com")).toBeNull();
  });

  it("classifies master control hosts separately from unregistered subdomains", () => {
    const base = "adtradius.my.id";
    const defDomain = "billing.adtradius.my.id";

    expect(isMasterControlHost("adtradius.my.id", base, defDomain)).toBe(true);
    expect(isMasterControlHost("www.adtradius.my.id", base, defDomain)).toBe(true);
    expect(isMasterControlHost("billing.adtradius.my.id", base, defDomain)).toBe(true);
    expect(isMasterControlHost("radius.adtradius.my.id", base, defDomain)).toBe(true);
    expect(isMasterControlHost("api", base, defDomain)).toBe(true);

    expect(isMasterControlHost("momo.adtradius.my.id", base, defDomain)).toBe(false);
    expect(isMasterControlHost("random.adtradius.my.id", base, defDomain)).toBe(false);
    expect(isMasterControlHost("qairennet.adtradius.my.id", base, defDomain)).toBe(false);
  });
});
