import { env } from "../../env";
import { getDb, schema, sql } from "../infra/db";
import { getHeartbeatSnapshot, isShuttingDown } from "../infra/lifecycle";
import { getRedisClient } from "../infra/redis";
import { getResolvedTelegramConfig } from "./telegram-settings";

export interface ReadinessSnapshot {
  status: "ok" | "degraded" | "draining" | "unhealthy";
  database: {
    configured: boolean;
    ok: boolean;
    latencyMs: number | null;
  };
  redis: {
    configured: boolean;
    ok: boolean | null;
  };
  worker: {
    enabled: boolean;
    heartbeatAgeSec: number | null;
    stale: boolean;
  };
  aggregator: {
    heartbeatAgeSec: number | null;
    stale: boolean;
  };
  queue: {
    dlqOpenCount: number;
    staleLocksCount: number;
  };
  shutdown: {
    draining: boolean;
  };
  timestamp: string;
}

const WORKER_STALE_SEC = 60;
const AGGREGATOR_STALE_SEC = 360;

/**
 * Evaluates live service readiness (DB ping, Redis ping, worker/aggregator heartbeats,
 * DLQ open count, stale locks, and graceful-shutdown drain flag).
 */
export async function computeReadinessSnapshot(): Promise<ReadinessSnapshot> {
  const draining = isShuttingDown();
  const hb = getHeartbeatSnapshot();
  const cfg = await getResolvedTelegramConfig();
  const db = getDb();
  const dbConfigured = Boolean(env.DATABASE_URL);
  let dbOk = false;
  let dbLatencyMs: number | null = null;
  let dlqOpenCount = 0;
  let staleLocksCount = 0;

  if (db) {
    const start = performance.now();
    try {
      await Promise.race([
        db.execute(sql`SELECT 1`),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("DB ping timeout")), 2_000),
        ),
      ]);
      dbOk = true;
      dbLatencyMs = Math.round((performance.now() - start) * 100) / 100;

      const staleCutoff = new Date(Date.now() - 120_000).toISOString();
      const [dlqRows, staleRows] = await Promise.all([
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(schema.deadLetterJobs)
          .where(sql`${schema.deadLetterJobs.status} = 'OPEN'`),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(schema.fetchJobs)
          .where(
            sql`${schema.fetchJobs.status} = 'FETCHING' AND ${schema.fetchJobs.lockedAt} < ${staleCutoff}::timestamptz`,
          ),
      ]);
      dlqOpenCount = dlqRows[0]?.count ?? 0;
      staleLocksCount = staleRows[0]?.count ?? 0;
    } catch {
      dbOk = false;
    }
  } else {
    dbOk = !dbConfigured;
  }

  const redisConfigured = Boolean(env.REDIS_URL);
  let redisOk: boolean | null = null;
  if (redisConfigured) {
    const redis = getRedisClient();
    if (redis) {
      try {
        const res = await Promise.race([
          redis.ping(),
          new Promise<string>((_, reject) =>
            setTimeout(() => reject(new Error("Redis ping timeout")), 1_500),
          ),
        ]);
        redisOk = res === "PONG";
      } catch {
        redisOk = false;
      }
    } else {
      redisOk = false;
    }
  }

  const workerStale =
    env.FETCH_WORKER_ENABLED &&
    Boolean(db) &&
    hb.workerHeartbeatAgeSec !== null &&
    hb.workerHeartbeatAgeSec > WORKER_STALE_SEC;
  const aggregatorStale =
    Boolean(db) &&
    hb.aggregatorHeartbeatAgeSec !== null &&
    hb.aggregatorHeartbeatAgeSec > AGGREGATOR_STALE_SEC;

  let status: ReadinessSnapshot["status"] = "ok";
  if (draining) status = "draining";
  else if (dbConfigured && !dbOk) status = "unhealthy";
  else if (
    (redisConfigured && redisOk === false) ||
    workerStale ||
    aggregatorStale ||
    dlqOpenCount >= cfg.dlqThreshold
  ) {
    status = "degraded";
  }

  return {
    status,
    database: { configured: dbConfigured, ok: dbOk, latencyMs: dbLatencyMs },
    redis: { configured: redisConfigured, ok: redisOk },
    worker: {
      enabled: env.FETCH_WORKER_ENABLED,
      heartbeatAgeSec: hb.workerHeartbeatAgeSec,
      stale: workerStale,
    },
    aggregator: {
      heartbeatAgeSec: hb.aggregatorHeartbeatAgeSec,
      stale: aggregatorStale,
    },
    queue: { dlqOpenCount, staleLocksCount },
    shutdown: { draining },
    timestamp: new Date().toISOString(),
  };
}

const _monitorTimer: ReturnType<typeof setTimeout> | null = null;
const _monitorStopped = true;
