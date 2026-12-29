import type { TelegramAlertKey, TelegramAlertToggles } from "@repo/shared";
import { ofetch } from "ofetch";
import { env } from "../env";
import { purgeResolvedDeadLetterJobs } from "../ingestion/dead-letter-admin";
import { logger } from "../logger";
import { getDb, schema, sql } from "./db";
import { purgeExpiredIdempotencyKeys } from "./idempotency";
import { getHeartbeatSnapshot, isShuttingDown } from "./lifecycle";
import { getRedisClient } from "./redis";
import {
  getResolvedTelegramConfig,
  isWithinIstQuietHours,
  type ResolvedTelegramConfig,
} from "./telegram-settings";

export type AlertSeverity = "critical" | "warning" | "resolved";

export interface UptimeAlertEvent {
  alertKey: string;
  severity: AlertSeverity;
  title: string;
  summary: string;
  metrics?: Record<string, string | number | boolean | null>;
  timestamp?: string;
}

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

interface ActiveAlertState {
  severity: "critical" | "warning";
  title: string;
  summary: string;
  firstFiredAtMs: number;
  lastSentAtMs: number;
}

const MONITOR_INTERVAL_MS = 30_000;
const DLQ_PURGE_INTERVAL_MS = 6 * 3_600_000;
const WORKER_STALE_SEC = 60;
const AGGREGATOR_STALE_SEC = 360;
const HOST_BREAKER_ALERT_MS = 5 * 60_000;

export type TelegramSender = (payload: {
  botToken: string;
  chatId: string;
  text: string;
  disableNotification: boolean;
}) => Promise<void>;

const defaultTelegramSender: TelegramSender = async ({
  botToken,
  chatId,
  text,
  disableNotification,
}) => {
  await ofetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    timeout: 5_000,
    retry: 0,
    body: {
      chat_id: chatId,
      text,
      disable_notification: disableNotification,
      disable_web_page_preview: true,
    },
  });
};

export async function isTelegramAlertConfigured(): Promise<boolean> {
  const cfg = await getResolvedTelegramConfig();
  return Boolean(cfg.botToken && cfg.chatId);
}

/** Formats concise, PII-free plain-text Telegram message (no student data, URLs, or secrets). */
export function formatTelegramAlertText(event: UptimeAlertEvent): string {
  const icon =
    event.severity === "critical"
      ? "🚨 CRITICAL"
      : event.severity === "warning"
        ? "⚠️ WARNING"
        : "✅ RESOLVED";
  const lines = [`${icon} · RankPulse`, `${event.title}`, event.summary];
  if (event.metrics && Object.keys(event.metrics).length > 0) {
    const metricPairs = Object.entries(event.metrics)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => `${k}=${v === null ? "n/a" : String(v)}`);
    if (metricPairs.length > 0) {
      lines.push(`Metrics: ${metricPairs.join(" · ")}`);
    }
  }
  lines.push(`Key: ${event.alertKey}`);
  lines.push(`Time: ${event.timestamp ?? new Date().toISOString()}`);
  return lines.join("\n");
}

function isToggleEnabled(
  toggles: TelegramAlertToggles,
  alertKey: string,
): boolean {
  if (alertKey in toggles) {
    return toggles[alertKey as TelegramAlertKey];
  }
  return true;
}

/**
 * Deduplicated Telegram alert dispatcher honoring encrypted DB settings (fallback .env):
 * - `critical` sends with sound (`disable_notification: false`) EVEN during quiet hours.
 * - `warning` respects per-alert toggles + warning-only IST quiet hours + sends silently.
 * - `resolved` sends silently.
 */
export class UptimeAlertDispatcher {
  private readonly active = new Map<string, ActiveAlertState>();
  private readonly cooldownMsOverride?: number;
  private readonly sender: TelegramSender;
  private readonly configLoader: () => Promise<ResolvedTelegramConfig>;

  constructor(options?: {
    cooldownMs?: number;
    sender?: TelegramSender;
    configLoader?: () => Promise<ResolvedTelegramConfig>;
  }) {
    this.cooldownMsOverride = options?.cooldownMs;
    this.sender = options?.sender ?? defaultTelegramSender;
    this.configLoader = options?.configLoader ?? getResolvedTelegramConfig;
  }

  getActiveAlerts() {
    return Array.from(this.active.entries()).map(([alertKey, state]) => ({
      alertKey,
      severity: state.severity,
      title: state.title,
      summary: state.summary,
      firstFiredAt: new Date(state.firstFiredAtMs).toISOString(),
      lastSentAt: new Date(state.lastSentAtMs).toISOString(),
    }));
  }

  async sendDirectTest(
    actorLabel: string,
  ): Promise<{ sent: boolean; reason?: string }> {
    const cfg = await this.configLoader();
    if (!cfg.botToken || !cfg.chatId) {
      return {
        sent: false,
        reason:
          "Telegram alerts are not configured. Save a Bot Token & Chat ID inside Configure Telegram first.",
      };
    }

    const text = formatTelegramAlertText({
      alertKey: "manual_test",
      severity: "warning",
      title: "Test Alert Verified",
      summary: `Triggered from RankPulse Command Center by ${actorLabel}. Phone notifications are wired up.`,
      metrics: { source: cfg.tokenSource },
    });

    await this.sender({
      botToken: cfg.botToken,
      chatId: cfg.chatId,
      text,
      disableNotification: false,
    });
    return { sent: true };
  }

  async evaluateCondition(params: {
    alertKey: string;
    firing: boolean;
    severity: "critical" | "warning";
    title: string;
    summary: string;
    metrics?: Record<string, string | number | boolean | null>;
    nowMs?: number;
  }): Promise<"sent_firing" | "sent_resolved" | "suppressed" | "noop"> {
    const nowMs = params.nowMs ?? Date.now();
    const cfg = await this.configLoader();
    const existing = this.active.get(params.alertKey);

    if (!params.firing) {
      if (!existing) return "noop";
      this.active.delete(params.alertKey);
      if (!cfg.alertsEnabled) return "suppressed";
      await this.dispatchTelegram(cfg, {
        alertKey: params.alertKey,
        severity: "resolved",
        title: `Recovered: ${params.title}`,
        summary: params.summary,
        metrics: params.metrics,
        timestamp: new Date(nowMs).toISOString(),
      });
      return "sent_resolved";
    }

    // Master mute or per-alert toggle check (critical db_down still tracks active state).
    if (
      !cfg.alertsEnabled ||
      !isToggleEnabled(cfg.alertToggles, params.alertKey)
    ) {
      return "suppressed";
    }

    // Warning-only IST quiet hours (critical alerts ALWAYS ring even during quiet hours).
    if (
      params.severity === "warning" &&
      isWithinIstQuietHours({
        enabled: cfg.quietHoursEnabled,
        startHm: cfg.quietStartIst,
        endHm: cfg.quietEndIst,
        nowMs,
      })
    ) {
      return "suppressed";
    }

    const cooldownMs = this.cooldownMsOverride ?? cfg.cooldownMs;
    const escalated =
      existing?.severity === "warning" && params.severity === "critical";
    if (existing && !escalated && nowMs - existing.lastSentAtMs < cooldownMs) {
      return "suppressed";
    }

    this.active.set(params.alertKey, {
      severity: params.severity,
      title: params.title,
      summary: params.summary,
      firstFiredAtMs: existing?.firstFiredAtMs ?? nowMs,
      lastSentAtMs: nowMs,
    });

    await this.dispatchTelegram(cfg, {
      alertKey: params.alertKey,
      severity: params.severity,
      title: params.title,
      summary: params.summary,
      metrics: params.metrics,
      timestamp: new Date(nowMs).toISOString(),
    });
    return "sent_firing";
  }

  private async dispatchTelegram(
    cfg: ResolvedTelegramConfig,
    event: UptimeAlertEvent,
  ): Promise<void> {
    const disableNotification = event.severity !== "critical";

    if (!cfg.botToken || !cfg.chatId) {
      logger.warn(
        {
          alertKey: event.alertKey,
          severity: event.severity,
          title: event.title,
        },
        "Uptime alert triggered (Telegram credentials not configured)",
      );
      return;
    }

    try {
      await this.sender({
        botToken: cfg.botToken,
        chatId: cfg.chatId,
        text: formatTelegramAlertText(event),
        disableNotification,
      });
      logger.info(
        {
          alertKey: event.alertKey,
          severity: event.severity,
          silent: disableNotification,
        },
        "Sent Telegram uptime alert",
      );
    } catch (err) {
      logger.error(
        { err, alertKey: event.alertKey, severity: event.severity },
        "Failed to deliver Telegram uptime alert",
      );
    }
  }
}

export const uptimeAlerts = new UptimeAlertDispatcher();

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
