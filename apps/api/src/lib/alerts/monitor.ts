import { env } from "../../env";
import { purgeResolvedDeadLetterJobs } from "../../ingestion/queue/dead-letter-admin";
import { logger } from "../../logger";
import { purgeExpiredIdempotencyKeys } from "../domain/idempotency";
import { isShuttingDown } from "../infra/lifecycle";
import { uptimeAlerts } from "./dispatcher";
import { computeReadinessSnapshot } from "./readiness";
import { getResolvedTelegramConfig } from "./telegram-settings";

const MONITOR_INTERVAL_MS = 30_000;
const DLQ_PURGE_INTERVAL_MS = 6 * 3_600_000;
const HOST_BREAKER_ALERT_MS = 5 * 60_000;

let monitorTimer: ReturnType<typeof setTimeout> | null = null;
let monitorStopped = true;
let lastPurgeAtMs = 0;

const hostBreakerOpenedAt = new Map<string, number>();

export function startUptimeMonitor(
  getOpenBreakerHosts: () => string[],
): () => void {
  if (env.NODE_ENV === "test") {
    return () => undefined;
  }

  monitorStopped = false;

  const tick = async () => {
    if (monitorStopped || isShuttingDown()) return;
    try {
      const cfg = await getResolvedTelegramConfig();
      const snap = await computeReadinessSnapshot();

      await uptimeAlerts.evaluateCondition({
        alertKey: "db_down",
        firing: snap.database.configured && !snap.database.ok,
        severity: "critical",
        title: "PostgreSQL Database Unreachable",
        summary:
          "Readiness probe failed to execute SELECT 1 within 2s. Student submissions and admin actions may fail.",
        metrics: { dbOk: snap.database.ok, latencyMs: snap.database.latencyMs },
      });

      await uptimeAlerts.evaluateCondition({
        alertKey: "worker_stale",
        firing: snap.worker.stale,
        severity: "critical",
        title: "Fetch Worker Heartbeat Stalled",
        summary:
          "The polite SSC fetch worker has stopped ticking for over 60 seconds.",
        metrics: { ageSec: snap.worker.heartbeatAgeSec },
      });

      await uptimeAlerts.evaluateCondition({
        alertKey: "aggregator_stale",
        firing: snap.aggregator.stale,
        severity: "critical",
        title: "Stats Aggregator Stalled",
        summary:
          "Normalization/rank snapshot scheduler has not ticked in over 6 minutes.",
        metrics: { ageSec: snap.aggregator.heartbeatAgeSec },
      });

      await uptimeAlerts.evaluateCondition({
        alertKey: "redis_down",
        firing: snap.redis.configured && snap.redis.ok === false,
        severity: "warning",
        title: "Redis Cache Degraded",
        summary:
          "Redis PING failed. Site remains up using Postgres & memory fallback.",
        metrics: { redisOk: snap.redis.ok },
      });

      await uptimeAlerts.evaluateCondition({
        alertKey: "dlq_threshold",
        firing: snap.queue.dlqOpenCount >= cfg.dlqThreshold,
        severity: "warning",
        title: "Dead-Letter Queue Threshold Reached",
        summary: `Open DLQ entries (${snap.queue.dlqOpenCount}) reached threshold (${cfg.dlqThreshold}). Review /admin/queue -> Dead-Letter Queue.`,
        metrics: {
          openCount: snap.queue.dlqOpenCount,
          threshold: cfg.dlqThreshold,
        },
      });

      const openHosts = new Set(getOpenBreakerHosts());
      const nowMs = Date.now();
      for (const h of openHosts) {
        if (!hostBreakerOpenedAt.has(h)) {
          hostBreakerOpenedAt.set(h, nowMs);
        }
      }
      for (const h of [...hostBreakerOpenedAt.keys()]) {
        if (!openHosts.has(h)) {
          hostBreakerOpenedAt.delete(h);
        }
      }
      const longOpenHosts = [...hostBreakerOpenedAt.entries()]
        .filter(([, openedAt]) => nowMs - openedAt >= HOST_BREAKER_ALERT_MS)
        .map(([host]) => host);

      await uptimeAlerts.evaluateCondition({
        alertKey: "host_breaker_open",
        firing: longOpenHosts.length > 0,
        severity: "warning",
        title: "Exam Host Paused > 5 Minutes",
        summary:
          longOpenHosts.length > 0
            ? `Circuit breaker stayed OPEN for: ${longOpenHosts.join(", ")}.`
            : "All exam host circuit breakers recovered.",
        metrics: { hostsOpen: longOpenHosts.length },
      });

      if (nowMs - lastPurgeAtMs >= DLQ_PURGE_INTERVAL_MS) {
        lastPurgeAtMs = nowMs;
        await purgeResolvedDeadLetterJobs(30).catch((err) => {
          logger.error({ err }, "DLQ 30-day purge failed");
        });
        await purgeExpiredIdempotencyKeys().catch((err) => {
          logger.error({ err }, "Expired idempotency-key purge failed");
        });
      }
    } catch (err) {
      logger.error({ err }, "Uptime monitor tick failed");
    } finally {
      if (!monitorStopped) {
        monitorTimer = setTimeout(() => {
          void tick();
        }, MONITOR_INTERVAL_MS);
      }
    }
  };

  monitorTimer = setTimeout(() => {
    void tick();
  }, 5_000);

  return () => {
    monitorStopped = true;
    if (monitorTimer) {
      clearTimeout(monitorTimer);
      monitorTimer = null;
    }
  };
}
