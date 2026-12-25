import { createStorage, type Driver, type StorageValue } from "unstorage";
import redisDriver from "unstorage/drivers/redis";
import { env } from "../env";
import { logger } from "../logger";
import { createDb, getDbClient } from "./db";
import { createRedisClient, getRedisClient } from "./redis";

export const DEFAULT_LRU_MAX_ENTRIES = 500;

/**
 * Bounded LRU driver conforming to unstorage's Driver interface.
 * Promotes read keys to most-recently-used and evicts oldest keys past maxEntries.
 */
export function createLruMemoryDriver(
  maxEntries = DEFAULT_LRU_MAX_ENTRIES,
): Driver {
  if (!Number.isInteger(maxEntries) || maxEntries < 1) {
    throw new RangeError(
      `LRU maxEntries must be a positive integer, got ${maxEntries}`,
    );
  }

  const entries = new Map<string, StorageValue>();

  const promote = (key: string, value: StorageValue) => {
    entries.delete(key);
    entries.set(key, value);
  };

  return {
    name: "memory-lru",
    options: { maxEntries },
    hasItem(key) {
      return entries.has(key);
    },
    getItem(key) {
      if (!entries.has(key)) return null;
      const value = entries.get(key) ?? null;
      if (value !== null) {
        promote(key, value);
      }
      return value;
    },
    setItem(key, value) {
      entries.delete(key);
      entries.set(key, value);
      while (entries.size > maxEntries) {
        const oldestKey = entries.keys().next().value;
        if (oldestKey === undefined) break;
        entries.delete(oldestKey);
      }
    },
    removeItem(key) {
      entries.delete(key);
    },
    getKeys(base) {
      const keys = Array.from(entries.keys());
      if (!base) return keys;
      return keys.filter((key) => key.startsWith(base));
    },
    clear(base) {
      if (!base) {
        entries.clear();
        return;
      }
      for (const key of Array.from(entries.keys())) {
        if (key.startsWith(base)) {
          entries.delete(key);
        }
      }
    },
    dispose() {
      entries.clear();
    },
  };
}

/**
 * Shared cache layer using unstorage so callers keep the exact same API across drivers.
 * - When REDIS_URL is set: Redis L2 cache + ioredis pub/sub invalidation.
 * - When REDIS_URL is unset & DATABASE_URL is set: bounded LRU memory + Postgres LISTEN/NOTIFY ($0).
 * - Otherwise (unit tests): bounded LRU memory.
 */
export const storage = createStorage({
  driver: env.REDIS_URL
    ? redisDriver({
        base: "rank-mitra:",
        url: env.REDIS_URL,
      })
    : createLruMemoryDriver(DEFAULT_LRU_MAX_ENTRIES),
});

export const cacheDriverName: "redis" | "memory-lru+pg-notify" | "memory-lru" =
  env.REDIS_URL
    ? "redis"
    : env.DATABASE_URL
      ? "memory-lru+pg-notify"
      : "memory-lru";

export const CACHE_INVALIDATION_CHANNELS = {
  parserProfile: "rank_mitra_invalidate_parser_profile",
  normalizationFormula: "rank_mitra_invalidate_normalization_formula",
  analytics: "rank_mitra_invalidate_analytics",
} as const;

export type CacheInvalidationChannel =
  (typeof CACHE_INVALIDATION_CHANNELS)[keyof typeof CACHE_INVALIDATION_CHANNELS];

export const cacheKeys = {
  parserProfile: (examCycleId: string) =>
    `parser-profile:active:${examCycleId}`,
  normalizationFormula: (examCycleId: string) =>
    `normalization-formula:active:${examCycleId}`,
  shiftAggregate: (examCycleId: string, shiftKey: string) =>
    `shift-aggregate:${examCycleId}:${shiftKey}`,
  rankRefresh: (examCycleId: string) => `rank-refresh:${examCycleId}`,
  histogram: (
    examCycleId: string,
    mode: string,
    step: string,
    shiftKey: string,
    category: string,
  ) => `histogram:${examCycleId}:${mode}:${step}:${shiftKey}:${category}`,
  objections: (examCycleId: string, shiftKey: string) =>
    `objections:${examCycleId}:${shiftKey}`,
} as const;

export async function clearAnalyticsCachesForCycle(
  examCycleId: string,
): Promise<void> {
  const keys = await storage.getKeys();
  const targets = keys.filter(
    (key) =>
      key.startsWith(`histogram:${examCycleId}:`) ||
      key.startsWith(`objections:${examCycleId}:`) ||
      key.startsWith(`shift-aggregate:${examCycleId}:`) ||
      key === cacheKeys.rankRefresh(examCycleId),
  );
  await Promise.all(targets.map((key) => storage.removeItem(key)));
}

export async function handleCacheInvalidationMessage(
  channel: string,
  payload: string,
): Promise<void> {
  const examCycleId = payload.trim();
  if (!examCycleId) return;

  if (channel === CACHE_INVALIDATION_CHANNELS.parserProfile) {
    await storage.removeItem(cacheKeys.parserProfile(examCycleId));
    return;
  }
  if (channel === CACHE_INVALIDATION_CHANNELS.normalizationFormula) {
    await storage.removeItem(cacheKeys.normalizationFormula(examCycleId));
    return;
  }
  if (channel === CACHE_INVALIDATION_CHANNELS.analytics) {
    await clearAnalyticsCachesForCycle(examCycleId);
  }
}

export async function publishCacheInvalidation(
  channel: CacheInvalidationChannel,
  examCycleId: string,
): Promise<void> {
  await handleCacheInvalidationMessage(channel, examCycleId);

  const redis = getRedisClient();
  if (redis) {
    await redis.publish(channel, examCycleId).catch((err) => {
      logger.error(
        { err, channel, examCycleId },
        "Failed to publish Redis cache invalidation",
      );
    });
    return;
  }

  const pgClient = getDbClient();
  if (pgClient) {
    await pgClient.notify(channel, examCycleId).catch((err) => {
      logger.error(
        { err, channel, examCycleId },
        "Failed to publish Postgres NOTIFY cache invalidation",
      );
    });
  }
}

export async function startCacheInvalidationListener(): Promise<
  (() => Promise<void>) | null
> {
  const channels = Object.values(CACHE_INVALIDATION_CHANNELS);

  if (env.REDIS_URL) {
    const subscriber = createRedisClient(env.REDIS_URL);
    await subscriber.subscribe(...channels);
    subscriber.on("message", (channel, message) => {
      void handleCacheInvalidationMessage(channel, message);
      logger.info(
        { channel, examCycleId: message },
        "Cache invalidated via Redis",
      );
    });
    return async () => {
      await subscriber.unsubscribe(...channels);
      await subscriber.quit().catch(() => {
        subscriber.disconnect();
      });
    };
  }

  if (env.DATABASE_URL) {
    const { client } = createDb(env.DATABASE_URL, { max: 1 });
    const unlisteners: Array<{ unlisten: () => Promise<void> }> = [];
    for (const channel of channels) {
      const sub = await client.listen(channel, (payload) => {
        void handleCacheInvalidationMessage(channel, payload);
        logger.info(
          { channel, examCycleId: payload },
          "Cache invalidated via Postgres LISTEN/NOTIFY",
        );
      });
      unlisteners.push(sub);
    }

    return async () => {
      await Promise.allSettled(unlisteners.map((sub) => sub.unlisten()));
      await client.end({ timeout: 5 });
    };
  }

  return null;
}
