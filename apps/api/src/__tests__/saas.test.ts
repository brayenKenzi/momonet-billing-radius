import { describe, expect, it } from "vitest";
import {
  computeSaasOrderAmount,
  getSaasPlanBySlug,
  RESERVED_SUBDOMAINS,
  SAAS_PLANS,
  sanitizeSubdomainCode
} from "../services/saas.service";

describe("saas provisioning helpers", () => {
  it("sanitizes subdomain strings into clean DNS labels", () => {
    expect(sanitizeSubdomainCode("  Qairen_Net 123! ")).toBe("qairen-net-123");
    expect(sanitizeSubdomainCode("---Gobel---")).toBe("gobel");
  });

  it("reserves system-critical subdomains", () => {
    expect(RESERVED_SUBDOMAINS.has("billing")).toBe(true);
    expect(RESERVED_SUBDOMAINS.has("radius")).toBe(true);
    expect(RESERVED_SUBDOMAINS.has("www")).toBe(true);
    expect(RESERVED_SUBDOMAINS.has("qairennet")).toBe(false);
  });

  it("computes monthly and yearly pricing accurately (yearly saves 2 months)", () => {
    expect(SAAS_PLANS.length).toBeGreaterThanOrEqual(5);
    const premium = getSaasPlanBySlug("premium");
    expect(premium).toBeDefined();
    expect(computeSaasOrderAmount(premium!, "MONTHLY")).toBe(250000);
    expect(computeSaasOrderAmount(premium!, "YEARLY")).toBe(2500000);
  });
});
