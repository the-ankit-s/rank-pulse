"use client";

import type { RuntimeSettingsDto } from "@repo/shared";
import { useCallback, useEffect, useState } from "react";

export const ADMIN_POLL_INTERVALS = [3_000, 5_000, 15_000, 0] as const;

export const ADMIN_PREF_KEYS = {
  queuePollMs: "rankpulse.admin.queue.pollMs",
  overviewPollMs: "rankpulse.admin.overview.pollMs",
  overviewDensity: "rankpulse.admin.overview.density",
  overviewReadinessCollapsed: "rankpulse.admin.overview.readinessCollapsed",
  overviewControlsCollapsed: "rankpulse.admin.overview.controlsCollapsed",
} as const;

export function readStoredNumber<T extends number>(
  key: string,
  allowed: readonly T[],
  fallback: T,
): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && allowed.includes(parsed as T)) {
      return parsed as T;
    }
  } catch {
    // Ignore storage access errors in private browsing.
  }
  return fallback;
}

export function usePersistedNumber<T extends number>(
  key: string,
  fallback: T,
  allowed: readonly T[],
): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(fallback);

  useEffect(() => {
    setValue(readStoredNumber(key, allowed, fallback));
  }, [key, allowed, fallback]);

  const setPersisted = useCallback(
    (next: T) => {
      setValue(next);
      try {
        window.localStorage.setItem(key, String(next));
      } catch {
        // Ignore storage write errors.
      }
    },
    [key],
  );

  return [value, setPersisted];
}

export function usePersistedBoolean(
  key: string,
  fallback: boolean,
): [boolean, (next: boolean) => void] {
  const [value, setValue] = useState<boolean>(fallback);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === "true") setValue(true);
      else if (raw === "false") setValue(false);
    } catch {
      // Ignore storage read errors.
    }
  }, [key]);

  const setPersisted = useCallback(
    (next: boolean) => {
      setValue(next);
      try {
        window.localStorage.setItem(key, next ? "true" : "false");
      } catch {
        // Ignore storage write errors.
      }
    },
    [key],
  );

  return [value, setPersisted];
}

export function usePersistedEnum<T extends string>(
  key: string,
  fallback: T,
  allowed: readonly T[],
): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(fallback);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw && allowed.includes(raw as T)) {
        setValue(raw as T);
      }
    } catch {
      // Ignore storage read errors.
    }
  }, [key, allowed]);

  const setPersisted = useCallback(
    (next: T) => {
      setValue(next);
      try {
        window.localStorage.setItem(key, next);
      } catch {
        // Ignore storage write errors.
      }
    },
    [key],
  );

  return [value, setPersisted];
}

export interface NormalizationScheduleSummary {
  modeLabel: string;
  countdownLabel: string;
  detailLabel: string;
  isDaily: boolean;
}

const IST_OFFSET_MS = 330 * 60_000;

export function formatDurationCompact(ms: number): string {
  const clamped = Math.max(0, Math.round(ms / 1000));
  if (clamped < 60) return `${clamped}s`;
  const totalMin = Math.floor(clamped / 60);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours === 0) return `${mins}m`;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

/**
 * Pure IST countdown summary for the background hybrid normalization scheduler.
 */
export function computeNextNormalizationRun(
  settings: Pick<
    RuntimeSettingsDto,
    | "normScheduleMode"
    | "normDailyRunTimeIst"
    | "normLastDailyRunDateIst"
    | "aggregatorIntervalMs"
  > | null,
  lastRefreshIso: string | null,
  nowMs: number,
): NormalizationScheduleSummary {
  if (!settings) {
    return {
      modeLabel: "Loading",
      countdownLabel: "—",
      detailLabel: "Reading live runtime schedule",
      isDaily: false,
    };
  }

  const intervalMin = Math.max(
    1,
    Math.round(settings.aggregatorIntervalMs / 60_000),
  );
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(settings.normDailyRunTimeIst);
  const targetH = timeMatch ? Number(timeMatch[1]) : 0;
  const targetM = timeMatch ? Number(timeMatch[2]) : 0;

  if (settings.normScheduleMode === "INTERVAL_ONLY") {
    const lastMs = lastRefreshIso ? new Date(lastRefreshIso).getTime() : NaN;
    const nextMs = Number.isFinite(lastMs)
      ? lastMs + settings.aggregatorIntervalMs
      : nowMs + settings.aggregatorIntervalMs;
    const remainingMs = nextMs - nowMs;
    return {
      modeLabel: "Interval Only",
      countdownLabel:
        remainingMs <= 0 ? "Due now" : `~${formatDurationCompact(remainingMs)}`,
      detailLabel: `Refreshes every ${intervalMin}m`,
      isDaily: false,
    };
  }

  // Compute next daily target in IST (UTC+05:30).
  const istNow = new Date(nowMs + IST_OFFSET_MS);
  const y = istNow.getUTCFullYear();
  const m = istNow.getUTCMonth();
  const d = istNow.getUTCDate();
  const todayStr = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

  let nextRunUtcMs = Date.UTC(y, m, d, targetH, targetM, 0, 0) - IST_OFFSET_MS;
  const alreadyRanToday = settings.normLastDailyRunDateIst === todayStr;
  if (nextRunUtcMs <= nowMs || alreadyRanToday) {
    nextRunUtcMs =
      Date.UTC(y, m, d + 1, targetH, targetM, 0, 0) - IST_OFFSET_MS;
  }

  const countdown = formatDurationCompact(nextRunUtcMs - nowMs);
  if (settings.normScheduleMode === "DAILY_SCHEDULED") {
    return {
      modeLabel: "Daily IST",
      countdownLabel: `in ${countdown}`,
      detailLabel: `Runs daily at ${settings.normDailyRunTimeIst} IST`,
      isDaily: true,
    };
  }

  return {
    modeLabel: "Auto Smart",
    countdownLabel: `in ${countdown}`,
    detailLabel: `Daily ${settings.normDailyRunTimeIst} IST + adaptive ${intervalMin}m checks`,
    isDaily: true,
  };
}
