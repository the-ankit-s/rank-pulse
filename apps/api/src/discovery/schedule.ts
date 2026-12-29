import type {
  DiscoveryScheduleConfig,
  DiscoveryScheduleMode,
  DiscoverySourceKey,
  DiscoverySourceState,
  DiscoverySourceStats24h,
} from "@repo/shared";

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const ERROR_BACKOFF_CAP_MS = 6 * 60 * 60 * 1000;
const BLOCKED_BACKOFF_MIN_MS = 30 * 60 * 1000;
const BLOCKED_BACKOFF_CAP_MS = 12 * 60 * 60 * 1000;
const FAST_WATCH_RSS_MS = 5 * 60 * 1000;
const FAST_WATCH_TELEGRAM_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const DEFAULT_SCHEDULE_CONFIG: DiscoveryScheduleConfig = {
  peakStartHourIst: 9,
  peakEndHourIst: 22,
  rssPeakIntervalMs: 600_000,
  rssOffPeakIntervalMs: 3_600_000,
  telegramPeakIntervalMs: 900_000,
  telegramOffPeakIntervalMs: 5_400_000,
  htmlBackfillIntervalMs: 86_400_000,
};

export function getIstHour(nowMs: number): number {
  return new Date(nowMs + IST_OFFSET_MS).getUTCHours();
}

export function isIstPeakWindow(
  nowMs: number,
  startHourIst: number,
  endHourIst: number,
): boolean {
  const hour = getIstHour(nowMs);
  if (startHourIst === endHourIst) return true;
  if (startHourIst < endHourIst) {
    return hour >= startHourIst && hour < endHourIst;
  }
  // Wraparound overnight window (e.g. 22 -> 6).
  return hour >= startHourIst || hour < endHourIst;
}

export function isFastWatchActive(
  fastWatchUntil: string | null | undefined,
  nowMs: number,
): boolean {
  if (!fastWatchUntil) return false;
  const untilMs = Date.parse(fastWatchUntil);
  return Number.isFinite(untilMs) && untilMs > nowMs;
}

export function computeBaseIntervalMs(params: {
  source: DiscoverySourceKey;
  scheduleMode: DiscoveryScheduleMode;
  fixedIntervalMs: number;
  scheduleConfig: DiscoveryScheduleConfig;
  fastWatchUntil?: string | null;
  nowMs: number;
}): number {
  const {
    source,
    scheduleMode,
    fixedIntervalMs,
    scheduleConfig,
    fastWatchUntil,
    nowMs,
  } = params;

  if (source === "sarkari_html") {
    return scheduleConfig.htmlBackfillIntervalMs;
  }

  if (scheduleMode === "FIXED") {
    return fixedIntervalMs;
  }

  if (
    scheduleMode === "FAST_WATCH" &&
    isFastWatchActive(fastWatchUntil, nowMs)
  ) {
    return source === "sarkari_rss"
      ? FAST_WATCH_RSS_MS
      : FAST_WATCH_TELEGRAM_MS;
  }

  const peak = isIstPeakWindow(
    nowMs,
    scheduleConfig.peakStartHourIst,
    scheduleConfig.peakEndHourIst,
  );
  if (source === "sarkari_rss") {
    return peak
      ? scheduleConfig.rssPeakIntervalMs
      : scheduleConfig.rssOffPeakIntervalMs;
  }
  return peak
    ? scheduleConfig.telegramPeakIntervalMs
    : scheduleConfig.telegramOffPeakIntervalMs;
}

export function computeNextRunAtMs(params: {
  nowMs: number;
  baseIntervalMs: number;
  status: "OK" | "NOT_MODIFIED" | "BLOCKED" | "ERROR";
  consecutiveFailures: number;
  randomFn?: () => number;
}): number {
  const rand = params.randomFn ? params.randomFn() : Math.random();
  const jitterMultiplier = 0.85 + Math.max(0, Math.min(1, rand)) * 0.3;

  if (params.status === "BLOCKED") {
    const exp = 2 ** Math.min(Math.max(0, params.consecutiveFailures - 1), 5);
    const delay = Math.min(
      Math.max(params.baseIntervalMs, BLOCKED_BACKOFF_MIN_MS) * exp,
      BLOCKED_BACKOFF_CAP_MS,
    );
    return Math.round(params.nowMs + delay);
  }

  if (params.status === "ERROR") {
    const exp = 2 ** Math.min(Math.max(0, params.consecutiveFailures - 1), 4);
    const delay = Math.min(params.baseIntervalMs * exp, ERROR_BACKOFF_CAP_MS);
    return Math.round(params.nowMs + delay * jitterMultiplier);
  }

  return Math.round(params.nowMs + params.baseIntervalMs * jitterMultiplier);
}

export function isSourceDue(
  state: DiscoverySourceState | undefined,
  nowMs: number,
): boolean {
  if (!state?.nextRunAt) return true;
  const nextMs = Date.parse(state.nextRunAt);
  return !Number.isFinite(nextMs) || nowMs >= nextMs;
}

export function rollSourceStats24h(
  prev: DiscoverySourceStats24h | undefined,
  nowMs: number,
  delta: { notModified?: boolean; inserted?: number },
): DiscoverySourceStats24h {
  const nowIso = new Date(nowMs).toISOString();
  const resetMs = prev?.lastResetAt ? Date.parse(prev.lastResetAt) : 0;
  const fresh = !prev || !Number.isFinite(resetMs) || nowMs - resetMs >= DAY_MS;

  return {
    checks: (fresh ? 0 : prev.checks) + 1,
    notModified: (fresh ? 0 : prev.notModified) + (delta.notModified ? 1 : 0),
    inserted: (fresh ? 0 : prev.inserted) + (delta.inserted ?? 0),
    lastResetAt: fresh ? nowIso : prev.lastResetAt,
  };
}
