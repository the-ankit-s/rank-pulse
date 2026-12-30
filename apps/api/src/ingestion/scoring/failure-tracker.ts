import {
  divBigIntRoundHalfUp,
  formatDecimal,
  parseDecimal,
  SCALE_FACTOR,
} from "@repo/shared";
import { getRedisClient } from "../../lib/infra/redis";

export const FAILURE_WINDOW_MS = 5 * 60 * 1000; // 5 minutes

export interface FailureWindowStats {
  total: number;
  failed: number;
  failureRatePct: string;
  shouldCapture: boolean;
}

interface WindowEvent {
  timestamp: number;
  failed: boolean;
}

const memoryWindows = new Map<string, WindowEvent[]>();

export function resetMemoryFailureWindows(): void {
  memoryWindows.clear();
}

function computeStats(
  total: number,
  failed: number,
  thresholdPct: string,
): FailureWindowStats {
  const rateScaled =
    total <= 0
      ? 0n
      : divBigIntRoundHalfUp(
          BigInt(failed) * 100n * SCALE_FACTOR,
          BigInt(total),
        );
  const thresholdScaled = parseDecimal(thresholdPct);

  return {
    total,
    failed,
    failureRatePct: formatDecimal(rateScaled),
    shouldCapture: total > 0 && rateScaled > thresholdScaled,
  };
}

/**
 * Records a parse outcome inside a rolling 5-minute window per exam cycle.
 * Uses `ioredis` sorted sets when REDIS_URL is configured; falls back to memory otherwise.
 */
export async function recordParseAttempt(options: {
  examCycleId: string;
  failed: boolean;
  thresholdPct?: string;
  nowMs?: number;
}): Promise<FailureWindowStats> {
  const thresholdPct = options.thresholdPct ?? "2.00000";
  const now = options.nowMs ?? Date.now();
  const cutoff = now - FAILURE_WINDOW_MS;
  const redis = getRedisClient();

  if (redis) {
    const totalKey = `rank-mitra:parse-win:total:${options.examCycleId}`;
    const failKey = `rank-mitra:parse-win:fail:${options.examCycleId}`;
    const member = `${now}:${crypto.randomUUID()}`;
    const ttlSeconds = Math.ceil(FAILURE_WINDOW_MS / 1000) + 10;

    const pipeline = redis.multi();
    pipeline.zremrangebyscore(totalKey, 0, cutoff);
    pipeline.zadd(totalKey, now, member);
    pipeline.expire(totalKey, ttlSeconds);
    pipeline.zcard(totalKey);

    pipeline.zremrangebyscore(failKey, 0, cutoff);
    if (options.failed) {
      pipeline.zadd(failKey, now, member);
      pipeline.expire(failKey, ttlSeconds);
    }
    pipeline.zcard(failKey);

    const results = await pipeline.exec();
    const total = Number(results?.[3]?.[1] ?? 1);
    const failIdx = options.failed ? 7 : 5;
    const failed = Number(results?.[failIdx]?.[1] ?? (options.failed ? 1 : 0));
    return computeStats(total, failed, thresholdPct);
  }

  const events = (memoryWindows.get(options.examCycleId) ?? []).filter(
    (e) => e.timestamp >= cutoff,
  );
  events.push({ timestamp: now, failed: options.failed });
  memoryWindows.set(options.examCycleId, events);

  const total = events.length;
  const failed = events.filter((e) => e.failed).length;
  return computeStats(total, failed, thresholdPct);
}

/**
 * Reads the current rolling 5-minute parse failure stats without recording a new event.
 */
export async function getParseFailureWindowStats(options: {
  examCycleId: string;
  thresholdPct?: string;
  nowMs?: number;
}): Promise<FailureWindowStats> {
  const thresholdPct = options.thresholdPct ?? "2.00000";
  const now = options.nowMs ?? Date.now();
  const cutoff = now - FAILURE_WINDOW_MS;
  const redis = getRedisClient();

  if (redis) {
    const totalKey = `rank-mitra:parse-win:total:${options.examCycleId}`;
    const failKey = `rank-mitra:parse-win:fail:${options.examCycleId}`;
    const pipeline = redis.multi();
    pipeline.zremrangebyscore(totalKey, 0, cutoff);
    pipeline.zcard(totalKey);
    pipeline.zremrangebyscore(failKey, 0, cutoff);
    pipeline.zcard(failKey);

    const results = await pipeline.exec();
    const total = Number(results?.[1]?.[1] ?? 0);
    const failed = Number(results?.[3]?.[1] ?? 0);
    return computeStats(total, failed, thresholdPct);
  }

  const events = (memoryWindows.get(options.examCycleId) ?? []).filter(
    (e) => e.timestamp >= cutoff,
  );
  memoryWindows.set(options.examCycleId, events);

  const total = events.length;
  const failed = events.filter((e) => e.failed).length;
  return computeStats(total, failed, thresholdPct);
}
