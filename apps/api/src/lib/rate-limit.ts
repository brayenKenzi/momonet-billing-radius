import { FastifyReply, FastifyRequest } from "fastify";
import { getRedis } from "./db";

export function createRateLimiter(options: {
  keyPrefix: string;
  maxRequests: number;
  windowSeconds: number;
}) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    try {
      const redis = getRedis();
      const key = `rl:${options.keyPrefix}:${request.ip}`;
      const count = await redis.incr(key);
      if (count === 1) {
        await redis.expire(key, options.windowSeconds);
      }
      if (count > options.maxRequests) {
        reply.code(429).send({
          error: `Terlalu banyak percobaan. Silakan coba lagi dalam ${Math.ceil(
            options.windowSeconds / 60
          )} menit.`
        });
      }
    } catch {
      // Fail open only if Redis unavailable so auth isn't broken by cache outage
    }
  };
}
