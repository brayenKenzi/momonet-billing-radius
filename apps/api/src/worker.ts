import { Worker } from "bullmq";
import IORedis from "ioredis";
import { getRadiusPool, masterPrisma, prisma, runWithTenantDb } from "./lib/db";
import { CoaJobData, WaJobData } from "./lib/queues";
import { sendRadiusDisconnect } from "./services/radius-sync.service";
import { sendViaFonnte } from "./services/fonnte.service";
import { isolateSubscription } from "./services/billing.service";
import { getNmsRuntimeConfig, syncNmsDelta } from "./services/nms.service";
import { syncAllRoutersSnmp } from "./services/mikrotik-snmp.service";

const connection = new IORedis(process.env.REDIS_URL || "redis://127.0.0.1:6379", {
  maxRetriesPerRequest: null
});

async function forEachActiveDatabase(
  label: string,
  task: (dbName: string | null) => Promise<void>
): Promise<void> {
  const targets: Array<{ dbName: string | null; code: string; name: string; domain: string }> = [
    { dbName: null, code: "utama", name: "Site Utama", domain: "" }
  ];
  try {
    const clientTenants = await masterPrisma.tenant.findMany({
      where: { id: { not: "default" }, isActive: true, dbName: { not: null } },
      select: { code: true, name: true, domain: true, dbName: true }
    });
    for (const t of clientTenants) {
      if (t.dbName) {
        targets.push({
          dbName: t.dbName,
          code: t.code,
          name: t.name,
          domain: t.domain || ""
        });
      }
    }
  } catch (err) {
    console.error(`[Worker ${label}] Gagal memuat daftar database tenant:`, err);
  }

  for (const target of targets) {
    try {
      await runWithTenantDb(
        target.dbName,
        async () => {
          await task(target.dbName);
        },
        {
          tenantCode: target.code,
          tenantName: target.name,
          domain: target.domain
        }
      );
    } catch (err) {
      console.error(`[Worker ${label}] Error pada DB ${target.dbName || "master"}:`, err);
    }
  }
}

const coaWorker = new Worker<CoaJobData>(
  "coa-pod",
  async (job) => {
    const res = await sendRadiusDisconnect({
      nasIp: job.data.nasIp,
      coaPort: job.data.coaPort,
      secretEnc: job.data.secretEnc,
      username: job.data.username,
      framedIp: job.data.framedIp,
      acctSessionId: job.data.acctSessionId
    });
    if (!res.ok) {
      throw new Error(`CoA/PoD gagal ke ${job.data.nasIp}:${job.data.coaPort}: ${res.output}`);
    }
    return res;
  },
  { connection, concurrency: 5 }
);

const waWorker = new Worker<WaJobData>(
  "whatsapp",
  async (job) => {
    return runWithTenantDb(job.data.tenantDbName || null, async () => {
      // Atomic lock: hanya boleh mengirim jika status masih QUEUED (anti kirim ganda)
      const claimed = await prisma.waLog.updateMany({
        where: { id: job.data.waLogId, status: "QUEUED" },
        data: { status: "SENDING" }
      });
      if (claimed.count === 0) {
        return { skipped: true, reason: "Sudah diproses / bukan QUEUED" };
      }

      const res = await sendViaFonnte({
        phone: job.data.phone,
        message: job.data.message
      });
      await prisma.waLog.update({
        where: { id: job.data.waLogId },
        data: res.ok
          ? {
              status: "SENT",
              externalId:
                res.externalId !== undefined && res.externalId !== null
                  ? String(res.externalId)
                  : null,
              sentAt: new Date(),
              errorMsg: null
            }
          : { status: "FAILED", errorMsg: res.error || "Gagal kirim via Fonnte" }
      });
      return res;
    });
  },
  { connection, concurrency: 1 }
);

async function runOverdueIsolationSweep() {
  await forEachActiveDatabase("Isolir", async () => {
    const now = new Date();
    const overdueInvoices = await prisma.invoice.findMany({
      where: {
        status: { in: ["UNPAID", "SUSPENDED"] },
        dueDate: { lt: now },
        OR: [{ dispensationUntil: null }, { dispensationUntil: { lt: now } }]
      },
      include: { subscription: true }
    });

    for (const inv of overdueInvoices) {
      if (inv.subscription.status === "ACTIVE") {
        await isolateSubscription(inv.subscriptionId, false, "Auto-Isolir Scheduler");
      }
    }
  });
}

async function syncVoucherActivationFromRadacct() {
  await forEachActiveDatabase("Voucher", async () => {
    const unused = await prisma.voucher.findMany({
      where: { status: "UNUSED" },
      include: { profile: { select: { activeDays: true } } },
      take: 500
    });
    if (unused.length === 0) return;

    const usernames = unused.map((v) => v.username);
    const pool = getRadiusPool();
    const res = await pool.query(
      `SELECT DISTINCT ON (username) username, acctstarttime, callingstationid
       FROM radacct
       WHERE username = ANY($1::text[])
       ORDER BY username, acctstarttime ASC`,
      [usernames]
    );

    const activeMap = new Map<string, { start: Date; mac: string | null }>();
    for (const row of res.rows as Array<{
      username: string;
      acctstarttime: Date | null;
      callingstationid: string | null;
    }>) {
      if (row.acctstarttime) {
        activeMap.set(row.username, {
          start: new Date(row.acctstarttime),
          mac: row.callingstationid || null
        });
      }
    }

    for (const v of unused) {
      const hit = activeMap.get(v.username);
      if (!hit) continue;
      const expiredAt = new Date(hit.start.getTime() + v.profile.activeDays * 86400000);
      await prisma.voucher.update({
        where: { id: v.id },
        data: {
          status: expiredAt < new Date() ? "EXPIRED" : "ACTIVE",
          activatedAt: hit.start,
          expiredAt,
          macAddress: v.macAddress || hit.mac
        }
      });
    }
  });
}

async function runNmsScheduledSync() {
  await forEachActiveDatabase("NMS", async (dbName) => {
    const cfg = await getNmsRuntimeConfig();
    if (!cfg.syncEnabled || !cfg.url || !cfg.username || !cfg.hasPassword) {
      return;
    }
    const intervalMs = Math.max(1, cfg.syncIntervalMin || 5) * 60 * 1000;
    const lastAt = cfg.lastSyncAt ? cfg.lastSyncAt.getTime() : 0;
    if (Date.now() - lastAt < intervalMs - 5000) {
      return;
    }
    const summary = await syncNmsDelta();
    console.log(
      `[Worker NMS ${dbName || "master"}] Sync selesai (${summary.skippedNoChange ? "NO_CHANGE" : `+${summary.createdCount} ~${summary.updatedCount} -${summary.removedCount}`}, ${summary.durationMs}ms)`
    );
  });
}

async function runMikrotikSnmpSync() {
  await forEachActiveDatabase("SNMP", async (dbName) => {
    const res = await syncAllRoutersSnmp();
    if (res.total > 0) {
      console.log(`[Worker SNMP ${dbName || "master"}] Router MikroTik: ${res.connected}/${res.total} terhubung.`);
    }
  });
}

coaWorker.on("failed", (job, err) => {
  console.error(`[Worker CoA] Job ${job?.id} gagal:`, err.message);
});

waWorker.on("failed", (job, err) => {
  console.error(`[Worker WA] Job ${job?.id} gagal:`, err.message);
});

setInterval(runOverdueIsolationSweep, 15 * 60 * 1000);
setInterval(syncVoucherActivationFromRadacct, 2 * 60 * 1000);
setInterval(runNmsScheduledSync, 60 * 1000);
setInterval(runMikrotikSnmpSync, 2 * 60 * 1000);
console.log("[Worker] BullMQ Multi-DB CoA/PoD, Fonnte WA, Voucher, NMS & SNMP Sync Worker aktif.");
