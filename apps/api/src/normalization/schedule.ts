import type { NormScheduleMode } from "@repo/shared";

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

export function getIstDateAndTime(now: Date = new Date()): {
  dateIst: string;
  hhmmIst: string;
  minutesOfDay: number;
} {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const year = ist.getUTCFullYear();
  const month = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const day = String(ist.getUTCDate()).padStart(2, "0");
  const hour = ist.getUTCHours();
  const minute = ist.getUTCMinutes();
  return {
    dateIst: `${year}-${month}-${day}`,
    hhmmIst: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
    minutesOfDay: hour * 60 + minute,
  };
}

export function parseDailyTimeMinutes(hhmm: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Returns true when the guaranteed once-per-IST-day normalization pass is due.
 * Persisting `lastDailyRunDateIst` in Postgres prevents duplicate daily runs on restart.
 */
export function isDailyRunDue(params: {
  mode: NormScheduleMode;
  dailyRunTimeIst: string;
  lastDailyRunDateIst: string | null;
  now?: Date;
}): boolean {
  if (params.mode === "INTERVAL_ONLY") return false;
  const { dateIst, minutesOfDay } = getIstDateAndTime(params.now);
  if (params.lastDailyRunDateIst === dateIst) return false;
  const targetMinutes = parseDailyTimeMinutes(params.dailyRunTimeIst);
  return minutesOfDay >= targetMinutes;
}

export function computeNextScheduledRefreshLabel(params: {
  mode: NormScheduleMode;
  dailyRunTimeIst: string;
  intervalMs: number;
}): string {
  const mins = Math.max(1, Math.round(params.intervalMs / 60_000));
  const dailyLabel =
    params.dailyRunTimeIst === "00:00"
      ? "Midnight (00:00 IST)"
      : `${params.dailyRunTimeIst} IST`;
  if (params.mode === "DAILY_SCHEDULED") {
    return `Daily at ${dailyLabel}`;
  }
  if (params.mode === "INTERVAL_ONLY") {
    return `Every ${mins}m when updated`;
  }
  return `Every ${mins}m when active + ${dailyLabel}`;
}
