import Redis from "ioredis";
import { env } from "../../env";
import { logger } from "../../logger";

export const REDIS_INVALIDATION_CHANNELS = {
  parserProfile: "rank-mitra:invalidate:parser-profile",
  normalizationFormula: "rank-mitra:invalidate:normalization-formula",
} as const;

let redisClient: Redis | null = null;

export function createRedisClient(url: string): Redis {
  const client = new Redis(url, {
    lazyConnect: true,
    maxRetriesPerRequest: 2,
    enableReadyCheck: true,
  });

  client.on("error", (err) => {
    logger.error({ err }, "Redis client error");
  });

  return client;
}

export function getRedisClient(): Redis | null {
  if (!env.REDIS_URL) return null;
  if (!redisClient) {
    redisClient = createRedisClient(env.REDIS_URL);
  }
  return redisClient;
}

export async function disconnectRedis(): Promise<void> {
  if (!redisClient) return;
  const client = redisClient;
  redisClient = null;
  await client.quit().catch(() => {
    client.disconnect();
  });
}
