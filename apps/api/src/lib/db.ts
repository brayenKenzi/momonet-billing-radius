import { AsyncLocalStorage } from "async_hooks";
import { PrismaClient } from "@prisma/client";
import { Pool } from "pg";
import IORedis from "ioredis";

export interface TenantDbContext {
  dbName: string;
  tenantId: string;
  tenantCode: string;
  tenantName: string;
  domain: string;
  client: PrismaClient;
}

export const TENANT_DB_NAME_REGEX = /^tenant_[a-z0-9_]{2,40}$/;
const MAX_TENANT_CLIENTS = 20;

export const masterPrisma = new PrismaClient();

const tenantDbStorage = new AsyncLocalStorage<TenantDbContext>();
const tenantClientCache = new Map<string, { client: PrismaClient; lastUsed: number }>();

export function buildTenantDatabaseUrl(dbName: string, baseUrl?: string): string {
  if (!TENANT_DB_NAME_REGEX.test(dbName)) {
    throw new Error(`Nama database tenant tidak valid: ${dbName}`);
  }
  const raw = baseUrl || process.env.BILLING_DATABASE_URL;
  if (!raw) {
    throw new Error("BILLING_DATABASE_URL belum dikonfigurasi");
  }
  const parsed = new URL(raw);
  parsed.pathname = `/${dbName}`;
  parsed.searchParams.set("connection_limit", "3");
  return parsed.toString();
}

export function getTenantPrisma(dbName: string): PrismaClient {
  if (!TENANT_DB_NAME_REGEX.test(dbName)) {
    throw new Error(`Nama database tenant tidak valid: ${dbName}`);
  }
  const existing = tenantClientCache.get(dbName);
  if (existing) {
    existing.lastUsed = Date.now();
    return existing.client;
  }

  // Evict klien paling lama menganggur jika melebihi batas pool
  if (tenantClientCache.size >= MAX_TENANT_CLIENTS) {
    let oldestKey: string | null = null;
    let oldestTime = Infinity;
    for (const [key, entry] of tenantClientCache.entries()) {
      if (entry.lastUsed < oldestTime) {
        oldestTime = entry.lastUsed;
        oldestKey = key;
      }
    }
    if (oldestKey) {
      const evicted = tenantClientCache.get(oldestKey);
      tenantClientCache.delete(oldestKey);
      evicted?.client.$disconnect().catch(() => null);
    }
  }

  const client = new PrismaClient({
    datasources: {
      db: {
        url: buildTenantDatabaseUrl(dbName)
      }
    }
  });
  tenantClientCache.set(dbName, { client, lastUsed: Date.now() });
  return client;
}

export async function disconnectTenantPrisma(dbName: string): Promise<void> {
  const entry = tenantClientCache.get(dbName);
  if (entry) {
    tenantClientCache.delete(dbName);
    await entry.client.$disconnect().catch(() => null);
  }
}

export function getCurrentTenantContext(): TenantDbContext | null {
  return tenantDbStorage.getStore() || null;
}

export function isMasterContext(): boolean {
  return !tenantDbStorage.getStore();
}

export function getTenantPublicUrl(): string {
  const ctx = tenantDbStorage.getStore();
  if (ctx?.domain) {
    return `https://${ctx.domain.replace(/^https?:\/\//i, "").replace(/\/+$/, "")}`;
  }
  return (process.env.PUBLIC_APP_URL || "https://billing.brayenkenzi.my.id").replace(/\/+$/, "");
}

export function runWithTenantContext<T>(
  ctx: Omit<TenantDbContext, "client">,
  fn: () => T
): T {
  const client = getTenantPrisma(ctx.dbName);
  return tenantDbStorage.run({ ...ctx, client }, fn);
}

export async function runWithTenantDb<T>(
  dbName: string | null | undefined,
  fn: () => Promise<T>,
  meta?: Partial<Omit<TenantDbContext, "dbName" | "client">>
): Promise<T> {
  if (!dbName) {
    return fn();
  }
  const client = getTenantPrisma(dbName);
  const ctx: TenantDbContext = {
    dbName,
    tenantId: meta?.tenantId || "default",
    tenantCode: meta?.tenantCode || dbName.replace(/^tenant_/, ""),
    tenantName: meta?.tenantName || dbName,
    domain: meta?.domain || "",
    client
  };
  return tenantDbStorage.run(ctx, fn);
}

// Proxy transparan: otomatis mengarahkan setiap query Prisma ke database milik subdomain aktif
export const prisma: PrismaClient = new Proxy(masterPrisma, {
  get(_target, prop) {
    const activeClient = tenantDbStorage.getStore()?.client || masterPrisma;
    const value = Reflect.get(activeClient, prop, activeClient);
    if (typeof value === "function") {
      return value.bind(activeClient);
    }
    return value;
  }
});

let radiusPool: Pool | null = null;

export function getRadiusPool(): Pool {
  if (!radiusPool) {
    const connectionString = process.env.RADIUS_DATABASE_URL;
    if (!connectionString) {
      throw new Error("RADIUS_DATABASE_URL belum dikonfigurasi");
    }
    radiusPool = new Pool({ connectionString, max: 10 });
  }
  return radiusPool;
}

let redisClient: IORedis | null = null;

export function getRedis(): IORedis {
  if (!redisClient) {
    redisClient = new IORedis(process.env.REDIS_URL || "redis://127.0.0.1:6379", {
      maxRetriesPerRequest: null
    });
  }
  return redisClient;
}
