import { PrismaClient } from "@prisma/client";
import { Pool } from "pg";
import IORedis from "ioredis";

export const prisma = new PrismaClient();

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
