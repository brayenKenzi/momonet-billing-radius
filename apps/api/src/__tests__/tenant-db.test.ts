import { describe, expect, it } from "vitest";
import {
  buildTenantDatabaseUrl,
  getCurrentTenantContext,
  getTenantPublicUrl,
  isMasterContext,
  runWithTenantContext,
  TENANT_DB_NAME_REGEX
} from "../lib/db";
import { toTenantDbName } from "../services/tenant-db.service";

describe("database-per-tenant isolation helpers", () => {
  it("converts tenant codes into safe PostgreSQL database identifiers", () => {
    expect(toTenantDbName("qairennet")).toBe("tenant_qairennet");
    expect(toTenantDbName("Qairen-Fiber 01")).toBe("tenant_qairen_fiber_01");
    expect(TENANT_DB_NAME_REGEX.test(toTenantDbName("gobel"))).toBe(true);
    expect(() => toTenantDbName("a")).toThrow();
    expect(() => toTenantDbName("!!!")).toThrow();
  });

  it("builds tenant connection URL with connection_limit=3 and blocks unsafe db names", () => {
    const base = "postgresql://user:pass@postgres:5432/billing_db?schema=public";
    const tenantUrl = buildTenantDatabaseUrl("tenant_qairennet", base);
    expect(tenantUrl).toContain("/tenant_qairennet");
    expect(tenantUrl).toContain("connection_limit=3");
    expect(tenantUrl).toContain("schema=public");

    expect(() => buildTenantDatabaseUrl("billing_db", base)).toThrow();
    expect(() => buildTenantDatabaseUrl("tenant_bad;DROP", base)).toThrow();
    expect(() => buildTenantDatabaseUrl("../postgres", base)).toThrow();
  });

  it("isolates AsyncLocalStorage tenant context and public URL per request", () => {
    process.env.BILLING_DATABASE_URL = "postgresql://user:pass@localhost:5432/billing_db";
    expect(isMasterContext()).toBe(true);
    expect(getCurrentTenantContext()).toBeNull();

    const inside = runWithTenantContext(
      {
        dbName: "tenant_qairennet",
        tenantId: "t-qairen",
        tenantCode: "qairennet",
        tenantName: "QAIREN NET",
        domain: "qairennet.brayenkenzi.my.id"
      },
      () => ({
        isMaster: isMasterContext(),
        dbName: getCurrentTenantContext()?.dbName,
        publicUrl: getTenantPublicUrl()
      })
    );

    expect(inside.isMaster).toBe(false);
    expect(inside.dbName).toBe("tenant_qairennet");
    expect(inside.publicUrl).toBe("https://qairennet.brayenkenzi.my.id");

    // Restored to master context outside callback
    expect(isMasterContext()).toBe(true);
    expect(getCurrentTenantContext()).toBeNull();
  });
});
