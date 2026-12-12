import crypto from "crypto";
import { decryptSecret, encryptSecret } from "../lib/crypto";
import { getCurrentTenantContext, getRedis, isMasterContext, prisma } from "../lib/db";
import { syncAllRoutersSnmp } from "./mikrotik-snmp.service";

export interface RawNmsPppoe {
  mac?: string;
  username?: string;
  address?: string;
  uptime?: string;
  txGB?: number;
  rxGB?: number;
  txBps?: number;
  rxBps?: number;
  routerId?: string;
  routerName?: string;
  state?: string;
}

export interface RawNmsOnuRow {
  index?: string;
  name?: string;
  mac?: string;
  status?: string;
  rx?: number | null;
  rxDrop?: number | null;
  pppoe?: RawNmsPppoe | null;
}

export interface RawNmsOlt {
  name?: string;
  host?: string;
  rows?: RawNmsOnuRow[];
  updated?: number | string | null;
  error?: string | null;
  polling?: boolean;
  liveOk?: boolean;
  networkUnreachable?: boolean;
}

export interface NormalizedNmsOnu {
  key: string;
  oltHost: string;
  oltName: string;
  onuIndex: string;
  onuName: string;
  macAddress: string;
  status: string;
  rxPower: number | null;
  rxDrop: number;
  pppoeUsername: string | null;
  pppoeAddress: string | null;
  pppoeUptime: string | null;
  routerName: string | null;
  txBps: number | null;
  rxBps: number | null;
  subscriptionId: string | null;
}

export interface ExistingNmsOnuRecord {
  id: string;
  oltHost: string;
  oltName: string;
  onuIndex: string;
  onuName: string;
  macAddress: string;
  status: string;
  rxPower: number | null;
  rxDrop: number;
  pppoeUsername: string | null;
  pppoeAddress: string | null;
  pppoeUptime: string | null;
  routerName: string | null;
  txBps: number | null;
  rxBps: number | null;
  subscriptionId: string | null;
}

export interface NmsSyncSummary {
  ok: boolean;
  skippedNoChange: boolean;
  durationMs: number;
  oltCount: number;
  totalOnu: number;
  onlineOnu: number;
  offlineOnu: number;
  weakSignalOnu: number;
  matchedBillingCount: number;
  createdCount: number;
  updatedCount: number;
  removedCount: number;
  networkStatus: string;
  syncedAt: string;
}

export interface NmsAlarmEntry {
  id: number | string;
  key?: string;
  at?: number;
  until?: number | null;
  kind?: string;
  title?: string;
  detail?: string;
}

const REDIS_LOCK_KEY = "nms:sync:lock";
const REDIS_HASH_KEY = "nms:last_hash:v1";
const REDIS_OVERVIEW_KEY = "nms:overview:v1";
const REDIS_ALARMS_KEY = "nms:alarms:v1";

function nmsKey(base: string): string {
  const ns = getCurrentTenantContext()?.dbName || "master";
  return `${base}:${ns}`;
}

interface CachedSession {
  key: string;
  cookie: string;
  expiresAt: number;
}

let inMemorySession: CachedSession | null = null;

function validateNmsBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) {
    throw new Error("URL NMS belum dikonfigurasi");
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Format URL NMS tidak valid (contoh: http://ip-server-nms:8080)");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("URL NMS hanya mendukung protokol http:// atau https://");
  }
  return trimmed;
}

export async function getNmsRuntimeConfig(_tenantId = "default") {
  const setting = await prisma.systemSetting.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default" }
  });
  const allowEnv = isMasterContext();

  const url =
    setting.nmsUrl?.trim() || (allowEnv ? process.env.NMS_URL?.trim() || "" : "");
  const username =
    setting.nmsUsername?.trim() ||
    (allowEnv ? process.env.NMS_USERNAME?.trim() || "" : "");
  const password = setting.nmsPasswordEnc
    ? decryptSecret(setting.nmsPasswordEnc)
    : allowEnv
      ? process.env.NMS_PASSWORD || ""
      : "";

  return {
    url,
    username,
    password,
    hasPassword: Boolean(setting.nmsPasswordEnc || (allowEnv && process.env.NMS_PASSWORD)),
    syncEnabled: setting.nmsSyncEnabled,
    syncIntervalMin: setting.nmsSyncIntervalMin,
    lastSyncAt: setting.nmsLastSyncAt,
    lastSyncStatus: setting.nmsLastSyncStatus
  };
}

export async function updateNmsRuntimeConfig(
  input: {
    nmsUrl: string;
    nmsUsername: string;
    nmsPassword?: string;
    nmsSyncEnabled?: boolean;
    nmsSyncIntervalMin?: number;
  },
  _tenantId = "default"
) {
  const cleanUrl = input.nmsUrl.trim() ? validateNmsBaseUrl(input.nmsUrl) : "";
  const interval = Math.max(1, Math.min(60, Math.round(input.nmsSyncIntervalMin ?? 5)));
  const data: Record<string, unknown> = {
    nmsUrl: cleanUrl,
    nmsUsername: input.nmsUsername.trim() || null,
    nmsSyncEnabled: input.nmsSyncEnabled ?? true,
    nmsSyncIntervalMin: interval
  };
  if (input.nmsPassword && input.nmsPassword.trim().length > 0) {
    data.nmsPasswordEnc = encryptSecret(input.nmsPassword.trim());
  }
  inMemorySession = null;
  await getRedis()
    .del(nmsKey(REDIS_HASH_KEY), nmsKey(REDIS_OVERVIEW_KEY), nmsKey(REDIS_ALARMS_KEY))
    .catch(() => null);
  return prisma.systemSetting.upsert({
    where: { id: "default" },
    update: data,
    create: { id: "default", ...data }
  });
}

function extractSetCookies(headers: Headers): string {
  const getSetCookie = (headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  const rawList =
    typeof getSetCookie === "function"
      ? getSetCookie.call(headers)
      : headers.get("set-cookie")
        ? [headers.get("set-cookie") as string]
        : [];
  const pairs = rawList
    .map((entry) => entry.split(";")[0]?.trim())
    .filter((pair): pair is string => Boolean(pair && pair.includes("=")));
  return pairs.join("; ");
}

async function loginNmsSession(url: string, username: string, password: string): Promise<string> {
  const res = await fetch(`${url}/api/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
    signal: AbortSignal.timeout(8000)
  });

  if (!res.ok) {
    const errJson = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(errJson.message || `Login NMS gagal (HTTP ${res.status})`);
  }

  const cookie = extractSetCookies(res.headers);
  if (!cookie) {
    throw new Error("Server NMS tidak mengembalikan cookie sesi login");
  }
  return cookie;
}

async function fetchNmsAuthorized(
  path: string,
  options?: {
    method?: "GET" | "POST";
    body?: unknown;
    override?: { url: string; username: string; password: string };
  }
): Promise<Response> {
  const cfg = options?.override
    ? {
        url: validateNmsBaseUrl(options.override.url),
        username: options.override.username.trim(),
        password: options.override.password
      }
    : await getNmsRuntimeConfig();

  if (!cfg.url || !cfg.username || !cfg.password) {
    throw new Error("Koneksi NMS belum lengkap. Isi URL, Username, dan Password NMS terlebih dahulu.");
  }

  const baseUrl = validateNmsBaseUrl(cfg.url);
  const sessionKey = `${baseUrl}|${cfg.username}`;
  const now = Date.now();

  let cookie =
    !options?.override &&
    inMemorySession &&
    inMemorySession.key === sessionKey &&
    inMemorySession.expiresAt > now
      ? inMemorySession.cookie
      : "";

  if (!cookie) {
    cookie = await loginNmsSession(baseUrl, cfg.username, cfg.password);
    if (!options?.override) {
      inMemorySession = {
        key: sessionKey,
        cookie,
        expiresAt: now + 20 * 60 * 1000
      };
    }
  }

  const execFetch = (activeCookie: string) =>
    fetch(`${baseUrl}${path}`, {
      method: options?.method || "GET",
      headers: {
        Cookie: activeCookie,
        ...(options?.body ? { "Content-Type": "application/json" } : {})
      },
      body: options?.body ? JSON.stringify(options.body) : undefined,
      signal: AbortSignal.timeout(12000)
    });

  let resp = await execFetch(cookie);
  if ((resp.status === 401 || resp.status === 403) && !options?.override) {
    cookie = await loginNmsSession(baseUrl, cfg.username, cfg.password);
    inMemorySession = {
      key: sessionKey,
      cookie,
      expiresAt: Date.now() + 20 * 60 * 1000
    };
    resp = await execFetch(cookie);
  }

  return resp;
}

export function normalizeNmsOlts(
  rawOlts: RawNmsOlt[],
  subscriptionByUsername: Map<string, string>
): {
  olts: Array<{ host: string; name: string }>;
  onus: NormalizedNmsOnu[];
} {
  const oltMap = new Map<string, { host: string; name: string }>();
  const onuMap = new Map<string, NormalizedNmsOnu>();

  for (const olt of rawOlts) {
    const oltHost = String(olt.host || "").trim();
    const oltName = String(olt.name || oltHost || "OLT NMS").trim();
    if (!oltHost) continue;
    oltMap.set(oltHost, { host: oltHost, name: oltName });

    for (const row of olt.rows || []) {
      const onuIndex = String(row.index || "").trim();
      const macAddress = String(row.mac || "").trim().toUpperCase();
      if (!onuIndex && !macAddress) continue;

      const pppUser = row.pppoe?.username ? String(row.pppoe.username).trim() : null;
      const subId = pppUser ? subscriptionByUsername.get(pppUser.toLowerCase()) || null : null;
      const key = `${oltHost}\0${onuIndex}\0${macAddress}`;

      const rxPower =
        typeof row.rx === "number" && Number.isFinite(row.rx) ? Number(row.rx.toFixed(2)) : null;
      const rxDrop =
        typeof row.rxDrop === "number" && Number.isFinite(row.rxDrop)
          ? Number(row.rxDrop.toFixed(2))
          : 0;
      const txBps =
        typeof row.pppoe?.txBps === "number" && Number.isFinite(row.pppoe.txBps)
          ? Math.round(row.pppoe.txBps)
          : null;
      const rxBps =
        typeof row.pppoe?.rxBps === "number" && Number.isFinite(row.pppoe.rxBps)
          ? Math.round(row.pppoe.rxBps)
          : null;

      onuMap.set(key, {
        key,
        oltHost,
        oltName,
        onuIndex,
        onuName: String(row.name || onuIndex || macAddress).trim(),
        macAddress,
        status: String(row.status || "").toLowerCase() === "online" ? "Online" : "Offline",
        rxPower,
        rxDrop,
        pppoeUsername: pppUser,
        pppoeAddress: row.pppoe?.address ? String(row.pppoe.address).trim() : null,
        pppoeUptime: row.pppoe?.uptime ? String(row.pppoe.uptime).trim() : null,
        routerName: row.pppoe?.routerName ? String(row.pppoe.routerName).trim() : null,
        txBps,
        rxBps,
        subscriptionId: subId
      });
    }
  }

  const olts = [...oltMap.values()].sort((a, b) => a.host.localeCompare(b.host));
  const onus = [...onuMap.values()].sort((a, b) => a.key.localeCompare(b.key));
  return { olts, onus };
}

export function computeNmsPayloadHash(onus: NormalizedNmsOnu[]): string {
  const hash = crypto.createHash("sha256");
  for (const row of onus) {
    hash.update(
      `${row.key}|${row.oltName}|${row.onuName}|${row.status}|${row.rxPower ?? ""}|${row.rxDrop}|${row.pppoeUsername ?? ""}|${row.pppoeAddress ?? ""}|${row.routerName ?? ""}|${row.subscriptionId ?? ""}\n`
    );
  }
  return hash.digest("hex");
}

function hasOnuMeaningfulChange(next: NormalizedNmsOnu, prev: ExistingNmsOnuRecord): boolean {
  return (
    next.oltName !== prev.oltName ||
    next.onuName !== prev.onuName ||
    next.status !== prev.status ||
    next.rxPower !== prev.rxPower ||
    next.rxDrop !== prev.rxDrop ||
    next.pppoeUsername !== prev.pppoeUsername ||
    next.pppoeAddress !== prev.pppoeAddress ||
    next.pppoeUptime !== prev.pppoeUptime ||
    next.routerName !== prev.routerName ||
    next.txBps !== prev.txBps ||
    next.rxBps !== prev.rxBps ||
    next.subscriptionId !== prev.subscriptionId
  );
}

export function computeNmsOnuDelta(
  incoming: NormalizedNmsOnu[],
  existing: ExistingNmsOnuRecord[]
): {
  toCreate: NormalizedNmsOnu[];
  toUpdate: Array<{ id: string; data: NormalizedNmsOnu }>;
  toDeleteIds: string[];
} {
  const existingByKey = new Map<string, ExistingNmsOnuRecord>();
  for (const row of existing) {
    existingByKey.set(`${row.oltHost}\0${row.onuIndex}\0${row.macAddress}`, row);
  }

  const seenKeys = new Set<string>();
  const toCreate: NormalizedNmsOnu[] = [];
  const toUpdate: Array<{ id: string; data: NormalizedNmsOnu }> = [];

  for (const row of incoming) {
    seenKeys.add(row.key);
    const prev = existingByKey.get(row.key);
    if (!prev) {
      toCreate.push(row);
    } else if (hasOnuMeaningfulChange(row, prev)) {
      toUpdate.push({ id: prev.id, data: row });
    }
  }

  const toDeleteIds = existing
    .filter((row) => !seenKeys.has(`${row.oltHost}\0${row.onuIndex}\0${row.macAddress}`))
    .map((row) => row.id);

  return { toCreate, toUpdate, toDeleteIds };
}

export async function testNmsConnection(override?: {
  nmsUrl?: string;
  nmsUsername?: string;
  nmsPassword?: string;
}) {
  const cfg = await getNmsRuntimeConfig();
  const targetUrl = override?.nmsUrl?.trim() || cfg.url;
  const targetUser = override?.nmsUsername?.trim() || cfg.username;
  const targetPass = override?.nmsPassword?.trim() || cfg.password;

  const netRes = await fetchNmsAuthorized("/api/network-check", {
    override: { url: targetUrl, username: targetUser, password: targetPass }
  });
  const netJson = (await netRes.json().catch(() => ({}))) as {
    reachable?: boolean;
    oltReachable?: boolean;
    routerReachable?: boolean;
    message?: string;
  };

  const oltsRes = await fetchNmsAuthorized("/api/olts", {
    override: { url: targetUrl, username: targetUser, password: targetPass }
  });
  if (!oltsRes.ok) {
    throw new Error(`Gagal membaca /api/olts (HTTP ${oltsRes.status})`);
  }
  const olts = (await oltsRes.json()) as RawNmsOlt[];
  const totalOnu = olts.reduce((acc, o) => acc + (o.rows?.length || 0), 0);

  return {
    ok: true,
    message: netJson.message || "Terhubung ke NMS",
    reachable: netJson.reachable ?? true,
    oltReachable: netJson.oltReachable ?? true,
    routerReachable: netJson.routerReachable ?? true,
    oltCount: olts.length,
    totalOnu
  };
}

export async function fetchNmsAlarms(forceRefresh = false): Promise<{
  today: NmsAlarmEntry[];
  olderCount: number;
}> {
  const redis = getRedis();
  const alarmsKey = nmsKey(REDIS_ALARMS_KEY);
  if (!forceRefresh) {
    const cached = await redis.get(alarmsKey).catch(() => null);
    if (cached) {
      return JSON.parse(cached) as { today: NmsAlarmEntry[]; olderCount: number };
    }
  }

  const res = await fetchNmsAuthorized("/api/alarms?grouped=1");
  if (!res.ok) {
    return { today: [], olderCount: 0 };
  }
  const json = (await res.json().catch(() => ({}))) as {
    today?: NmsAlarmEntry[];
    older?: NmsAlarmEntry[];
  };
  const payload = {
    today: Array.isArray(json.today) ? json.today.slice(0, 100) : [],
    olderCount: Array.isArray(json.older) ? json.older.length : 0
  };
  await redis.setex(alarmsKey, 30, JSON.stringify(payload)).catch(() => null);
  return payload;
}

export async function syncNmsDelta(options?: { force?: boolean }): Promise<NmsSyncSummary> {
  const startedAt = Date.now();
  const redis = getRedis();
  const lockKey = nmsKey(REDIS_LOCK_KEY);
  const hashKey = nmsKey(REDIS_HASH_KEY);
  const overviewKey = nmsKey(REDIS_OVERVIEW_KEY);

  const lockOk = await redis.set(lockKey, "1", "EX", 55, "NX").catch(() => "OK");
  if (!lockOk) {
    throw new Error("Sinkronisasi NMS sedang berjalan, tunggu beberapa detik.");
  }

  try {
    const [oltsRes, netRes, subscriptions, existingOnus, existingOlts] = await Promise.all([
      fetchNmsAuthorized("/api/olts"),
      fetchNmsAuthorized("/api/network-check").catch(() => null),
      prisma.subscription.findMany({
        where: { tenantId: "default" },
        select: { id: true, username: true }
      }),
      prisma.nmsOnuCache.findMany({ where: { tenantId: "default" } }),
      prisma.olt.findMany({ where: { tenantId: "default" } })
    ]);

    if (!oltsRes.ok) {
      throw new Error(`NMS mengembalikan HTTP ${oltsRes.status}`);
    }

    const rawOlts = (await oltsRes.json()) as RawNmsOlt[];
    const netJson = netRes
      ? ((await netRes.json().catch(() => ({}))) as { message?: string; reachable?: boolean })
      : {};
    const networkStatus =
      netJson.message || (netJson.reachable === false ? "Sebagian jaringan tidak terjangkau" : "Terhubung");

    const subMap = new Map<string, string>();
    for (const s of subscriptions) {
      if (s.username) {
        subMap.set(s.username.toLowerCase(), s.id);
      }
    }

    const { olts, onus } = normalizeNmsOlts(rawOlts, subMap);
    const payloadHash = computeNmsPayloadHash(onus);
    const prevHash = options?.force ? null : await redis.get(hashKey).catch(() => null);

    const onlineOnu = onus.filter((o) => o.status === "Online").length;
    const offlineOnu = onus.length - onlineOnu;
    const weakSignalOnu = onus.filter((o) => o.rxPower !== null && o.rxPower < -25).length;
    const matchedBillingCount = onus.filter((o) => o.subscriptionId !== null).length;

    const now = new Date();
    let createdCount = 0;
    let updatedCount = 0;
    let removedCount = 0;
    let skippedNoChange = false;

    if (prevHash === payloadHash && existingOnus.length === onus.length) {
      skippedNoChange = true;
      await prisma.systemSetting.update({
        where: { id: "default" },
        data: {
          nmsLastSyncAt: now,
          nmsLastSyncStatus: `NO_CHANGE (${olts.length} OLT / ${onus.length} ONU)`
        }
      });
    } else {
      // Sinkron daftar OLT ke tabel Olt lokal tanpa duplikasi
      const existingOltByIp = new Map(existingOlts.map((o) => [o.remoteIp.trim(), o]));
      for (const nmsOlt of olts) {
        const match = existingOltByIp.get(nmsOlt.host);
        if (!match) {
          await prisma.olt.create({
            data: {
              name: nmsOlt.name,
              vendor: "ZTE/HSGQ",
              model: "NMS Sync",
              type: "GPON",
              remoteIp: nmsOlt.host,
              snmpPort: 161,
              communityRead: "public",
              communityWrite: "private"
            }
          });
        } else if (match.name !== nmsOlt.name) {
          await prisma.olt.update({
            where: { id: match.id },
            data: { name: nmsOlt.name }
          });
        }
      }

      const delta = computeNmsOnuDelta(onus, existingOnus);
      createdCount = delta.toCreate.length;
      updatedCount = delta.toUpdate.length;
      removedCount = delta.toDeleteIds.length;

      if (delta.toDeleteIds.length > 0) {
        await prisma.nmsOnuCache.deleteMany({
          where: { id: { in: delta.toDeleteIds } }
        });
      }

      if (delta.toCreate.length > 0) {
        await prisma.nmsOnuCache.createMany({
          data: delta.toCreate.map((item) => ({
            tenantId: "default",
            oltHost: item.oltHost,
            oltName: item.oltName,
            onuIndex: item.onuIndex,
            onuName: item.onuName,
            macAddress: item.macAddress,
            status: item.status,
            rxPower: item.rxPower,
            rxDrop: item.rxDrop,
            pppoeUsername: item.pppoeUsername,
            pppoeAddress: item.pppoeAddress,
            pppoeUptime: item.pppoeUptime,
            routerName: item.routerName,
            txBps: item.txBps,
            rxBps: item.rxBps,
            subscriptionId: item.subscriptionId,
            lastSeenAt: now
          })),
          skipDuplicates: true
        });
      }

      // Batch update 50 baris per batch agar efisien dan aman di pool koneksi DB
      for (let i = 0; i < delta.toUpdate.length; i += 50) {
        const chunk = delta.toUpdate.slice(i, i + 50);
        await prisma.$transaction(
          chunk.map(({ id, data }) =>
            prisma.nmsOnuCache.update({
              where: { id },
              data: {
                oltName: data.oltName,
                onuName: data.onuName,
                status: data.status,
                rxPower: data.rxPower,
                rxDrop: data.rxDrop,
                pppoeUsername: data.pppoeUsername,
                pppoeAddress: data.pppoeAddress,
                pppoeUptime: data.pppoeUptime,
                routerName: data.routerName,
                txBps: data.txBps,
                rxBps: data.rxBps,
                subscriptionId: data.subscriptionId,
                lastSeenAt: now
              }
            })
          )
        );
      }

      await prisma.systemSetting.update({
        where: { id: "default" },
        data: {
          nmsLastSyncAt: now,
          nmsLastSyncStatus: `OK (+${createdCount} ~${updatedCount} -${removedCount})`
        }
      });

      await redis.setex(hashKey, 86400, payloadHash).catch(() => null);
    }

    await redis.del(overviewKey).catch(() => null);
    await fetchNmsAlarms(true).catch(() => null);
    if (options?.force) {
      await syncAllRoutersSnmp().catch(() => null);
    }

    return {
      ok: true,
      skippedNoChange,
      durationMs: Date.now() - startedAt,
      oltCount: olts.length,
      totalOnu: onus.length,
      onlineOnu,
      offlineOnu,
      weakSignalOnu,
      matchedBillingCount,
      createdCount,
      updatedCount,
      removedCount,
      networkStatus,
      syncedAt: now.toISOString()
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal sinkronisasi NMS";
    await prisma.systemSetting
      .update({
        where: { id: "default" },
        data: {
          nmsLastSyncAt: new Date(),
          nmsLastSyncStatus: `ERROR: ${msg.slice(0, 140)}`
        }
      })
      .catch(() => null);
    throw err;
  } finally {
    await redis.del(lockKey).catch(() => null);
  }
}

export async function getNmsOverview(tenantId = "default") {
  const redis = getRedis();
  const cacheKey = nmsKey(REDIS_OVERVIEW_KEY);
  const cached = await redis.get(cacheKey).catch(() => null);
  if (cached) {
    return JSON.parse(cached);
  }

  const cfg = await getNmsRuntimeConfig(tenantId);
  const [allOnus, alarms, routers] = await Promise.all([
    cfg.url
      ? prisma.nmsOnuCache.findMany({
          where: { tenantId },
          select: {
            oltHost: true,
            oltName: true,
            status: true,
            rxPower: true,
            subscriptionId: true
          }
        })
      : Promise.resolve([]),
    cfg.url ? cfgIsConfiguredSafe() : Promise.resolve({ today: [], olderCount: 0 }),
    prisma.nasDevice.findMany({
      where: { tenantId, isActive: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        ipAddress: true,
        connectionType: true,
        snmpStatus: true,
        snmpIdentity: true,
        snmpModel: true,
        snmpRosVersion: true,
        snmpCpuLoad: true,
        snmpMemUsedPct: true,
        snmpUptime: true,
        snmpActivePppoe: true,
        snmpLastCheckedAt: true
      }
    })
  ]);

  const oltSummaryMap = new Map<
    string,
    {
      host: string;
      name: string;
      total: number;
      online: number;
      offline: number;
      weakSignal: number;
      matchedBilling: number;
    }
  >();

  let totalOnu = 0;
  let onlineOnu = 0;
  let offlineOnu = 0;
  let weakSignalOnu = 0;
  let matchedBillingCount = 0;

  for (const row of allOnus) {
    totalOnu += 1;
    const isOnline = row.status === "Online";
    if (isOnline) onlineOnu += 1;
    else offlineOnu += 1;
    const isWeak = row.rxPower !== null && row.rxPower < -25;
    if (isWeak) weakSignalOnu += 1;
    const isMatched = Boolean(row.subscriptionId);
    if (isMatched) matchedBillingCount += 1;

    const bucket = oltSummaryMap.get(row.oltHost) || {
      host: row.oltHost,
      name: row.oltName,
      total: 0,
      online: 0,
      offline: 0,
      weakSignal: 0,
      matchedBilling: 0
    };
    bucket.total += 1;
    if (isOnline) bucket.online += 1;
    else bucket.offline += 1;
    if (isWeak) bucket.weakSignal += 1;
    if (isMatched) bucket.matchedBilling += 1;
    oltSummaryMap.set(row.oltHost, bucket);
  }

  const result = {
    configured: Boolean(cfg.url && cfg.username && cfg.hasPassword),
    syncEnabled: cfg.syncEnabled,
    syncIntervalMin: cfg.syncIntervalMin,
    lastSyncAt: cfg.lastSyncAt,
    lastSyncStatus: cfg.lastSyncStatus,
    summary: {
      oltCount: oltSummaryMap.size,
      totalOnu,
      onlineOnu,
      offlineOnu,
      weakSignalOnu,
      matchedBillingCount
    },
    olts: [...oltSummaryMap.values()].sort((a, b) => a.host.localeCompare(b.host)),
    routers,
    alarms: alarms.today.slice(0, 30),
    olderAlarmCount: alarms.olderCount
  };

  await redis.setex(cacheKey, 30, JSON.stringify(result)).catch(() => null);
  return result;
}

async function cfgIsConfiguredSafe(): Promise<{ today: NmsAlarmEntry[]; olderCount: number }> {
  try {
    const cfg = await getNmsRuntimeConfig();
    if (!cfg.url || !cfg.username || !cfg.hasPassword) {
      return { today: [], olderCount: 0 };
    }
    return await fetchNmsAlarms(false);
  } catch {
    return { today: [], olderCount: 0 };
  }
}

export async function getNmsOnuDetail(host: string, mac: string, index: string, days = "1") {
  const qs = new URLSearchParams({ host, mac, index, days });
  const res = await fetchNmsAuthorized(`/api/onu/detail?${qs.toString()}`);
  if (!res.ok) {
    const errJson = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(errJson.message || `Gagal memuat detail ONU (HTTP ${res.status})`);
  }
  return res.json();
}

export async function restartNmsOnu(params: {
  host: string;
  mac: string;
  index: string;
  actorName: string;
  ipAddress?: string;
}) {
  const res = await fetchNmsAuthorized("/api/onu/restart", {
    method: "POST",
    body: {
      host: params.host,
      mac: params.mac,
      index: params.index
    }
  });
  const payload = (await res.json().catch(() => ({}))) as { message?: string };
  if (!res.ok) {
    throw new Error(payload.message || `Restart ONU gagal (HTTP ${res.status})`);
  }

  await prisma.auditLog.create({
    data: {
      actorName: params.actorName,
      ipAddress: params.ipAddress,
      action: "NMS_RESTART_ONU",
      detail: `Restart ONU via NMS: ${params.host} index ${params.index} (${params.mac})`
    }
  });

  return { ok: true, message: payload.message || "Perintah restart ONU dikirim ke NMS." };
}
