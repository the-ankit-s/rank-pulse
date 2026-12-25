import { createStorage } from "unstorage";
import memoryDriver from "unstorage/drivers/memory";
import redisDriver from "unstorage/drivers/redis";
import { env } from "../env";

/**
 * Shared cache layer using unstorage so callers keep the exact same API across drivers.
 * Switching from memory to Redis only requires setting REDIS_URL (or swapping the driver line below).
 */
export const storage = createStorage({
  driver: env.REDIS_URL
    ? redisDriver({
        base: "rank-mitra:",
        url: env.REDIS_URL,
      })
    : memoryDriver(),
});

export const cacheDriverName = env.REDIS_URL ? "redis" : "memory";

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
