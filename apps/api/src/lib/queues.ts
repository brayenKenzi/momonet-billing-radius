import { Queue } from "bullmq";
import IORedis from "ioredis";

const connection = new IORedis(process.env.REDIS_URL || "redis://127.0.0.1:6379", {
  maxRetriesPerRequest: null
});

export interface CoaJobData {
  username: string;
  nasIp: string;
  coaPort: number;
  secretEnc: string;
  action: "DISCONNECT" | "COA_ISOLATE" | "COA_UNISOLATE";
  framedIp?: string | null;
  acctSessionId?: string | null;
}

export interface WaJobData {
  waLogId: string;
  phone: string;
  message: string;
  tenantDbName?: string | null;
}

export const coaQueue = new Queue<CoaJobData>("coa-pod", {
  connection,
  defaultJobOptions: {
    attempts: 4,
    backoff: { type: "exponential", delay: 3000 },
    removeOnComplete: 200,
    removeOnFail: 200
  }
});

// PENTING: attempts = 1 agar pesan WA tidak pernah terkirim ganda otomatis.
// Admin dapat menekan tombol "Kirim Ulang" bila status FAILED.
export const waQueue = new Queue<WaJobData>("whatsapp", {
  connection,
  defaultJobOptions: {
    attempts: 1,
    removeOnComplete: 500,
    removeOnFail: 500
  }
});

export async function enqueueCoaDisconnect(data: CoaJobData): Promise<void> {
  await coaQueue.add("execute-coa", data);
}

export async function enqueueWhatsappMessage(data: WaJobData, delayMs = 0): Promise<void> {
  await waQueue.add("send-wa", data, {
    delay: delayMs,
    jobId: `wa-${data.waLogId}-${Date.now()}`
  });
}
