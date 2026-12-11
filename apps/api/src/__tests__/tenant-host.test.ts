import { describe, expect, it } from "vitest";
import { extractSubdomainLabel, normalizeHost } from "../lib/tenant-host";

describe("tenant host resolver helpers", () => {
  it("normalizes domain host headers and ignores localhost or raw IPs", () => {
    expect(normalizeHost("QairenNet.BrayenKenzi.my.id:443")).toBe("qairennet.brayenkenzi.my.id");
    expect(normalizeHost(["billing.brayenkenzi.my.id, 10.10.10.7"])).toBe("billing.brayenkenzi.my.id");
    expect(normalizeHost("localhost:4100")).toBeNull();
    expect(normalizeHost("127.0.0.1:4100")).toBeNull();
    expect(normalizeHost("10.10.10.7")).toBeNull();
  });

  it("extracts subdomain label for 3+ label hostnames only", () => {
    expect(extractSubdomainLabel("qairennet.brayenkenzi.my.id")).toBe("qairennet");
    expect(extractSubdomainLabel("billing.brayenkenzi.my.id")).toBe("billing");
    expect(extractSubdomainLabel("gobel.radiusadt.com")).toBe("gobel");
    expect(extractSubdomainLabel("radiusadt.com")).toBeNull();
  });
});
