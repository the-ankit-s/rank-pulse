import type { LatestExamLifecycle } from "./enums";

export type LatestExamsPresetKey = "BALANCED" | "LIVE_PEAK" | "MANUAL";

export interface LatestExamsSettingsPreset {
  key: LatestExamsPresetKey;
  label: string;
  description: string;
  values: {
    enabled: boolean;
    autoPublish: boolean;
    supportedOnly: boolean;
    topListSyncEnabled: boolean;
    topListIntervalHours: number;
    postExamGraceDays: number;
    awaitingExamGraceDays: number;
    backfillClosedWindowDays: number;
    keepLinkedCycles: boolean;
  };
}

export const LATEST_EXAMS_SETTINGS_PRESETS: readonly LatestExamsSettingsPreset[] =
  [
    {
      key: "BALANCED",
      label: "Balanced (Recommended)",
      description: "Checks every 6h, publishes live, keeps 15d after exam",
      values: {
        enabled: true,
        autoPublish: true,
        supportedOnly: false,
        topListSyncEnabled: true,
        topListIntervalHours: 6,
        postExamGraceDays: 15,
        awaitingExamGraceDays: 120,
        backfillClosedWindowDays: 60,
        keepLinkedCycles: true,
      },
    },
    {
      key: "LIVE_PEAK",
      label: "Live Peak",
      description: "Checks every 2h, longer 30d post-exam retention",
      values: {
        enabled: true,
        autoPublish: true,
        supportedOnly: false,
        topListSyncEnabled: true,
        topListIntervalHours: 2,
        postExamGraceDays: 30,
        awaitingExamGraceDays: 180,
        backfillClosedWindowDays: 90,
        keepLinkedCycles: true,
      },
    },
    {
      key: "MANUAL",
      label: "Manual / Quiet",
      description: "Auto-sync paused, new imports held in Draft",
      values: {
        enabled: false,
        autoPublish: false,
        supportedOnly: false,
        topListSyncEnabled: false,
        topListIntervalHours: 12,
        postExamGraceDays: 15,
        awaitingExamGraceDays: 120,
        backfillClosedWindowDays: 30,
        keepLinkedCycles: true,
      },
    },
  ] as const;

export function matchLatestExamsPreset(
  values: LatestExamsSettingsPreset["values"],
): LatestExamsPresetKey | "CUSTOM" {
  for (const preset of LATEST_EXAMS_SETTINGS_PRESETS) {
    const p = preset.values;
    if (
      values.enabled === p.enabled &&
      values.autoPublish === p.autoPublish &&
      values.supportedOnly === p.supportedOnly &&
      values.topListSyncEnabled === p.topListSyncEnabled &&
      values.topListIntervalHours === p.topListIntervalHours &&
      values.postExamGraceDays === p.postExamGraceDays &&
      values.awaitingExamGraceDays === p.awaitingExamGraceDays &&
      values.backfillClosedWindowDays === p.backfillClosedWindowDays &&
      values.keepLinkedCycles === p.keepLinkedCycles
    ) {
      return preset.key;
    }
  }
  return "CUSTOM";
}

/** Computes live application lifecycle from ISO YYYY-MM-DD dates in IST (+05:30). */
export function computeLatestExamLifecycle(
  applicationBeginAt: string | null | undefined,
  lastDateApply: string | null | undefined,
  nowMs: number = Date.now(),
): LatestExamLifecycle {
  const istToday = new Date(nowMs + 5.5 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  if (lastDateApply && istToday > lastDateApply) {
    return "CLOSED";
  }
  if (applicationBeginAt && istToday < applicationBeginAt) {
    return "UPCOMING";
  }
  if (lastDateApply) {
    const todayMs = Date.parse(`${istToday}T00:00:00Z`);
    const endMs = Date.parse(`${lastDateApply}T00:00:00Z`);
    const daysLeft = Math.round((endMs - todayMs) / 86_400_000);
    if (daysLeft >= 0 && daysLeft <= 5) {
      return "CLOSING_SOON";
    }
  }
  return "OPEN";
}

function addDaysIsoUtc(isoDate: string, days: number): Date {
  const baseMs = Date.parse(`${isoDate}T18:29:59.000Z`);
  return new Date(baseMs + days * 86_400_000);
}

/**
 * Computes automatic zero-maintenance expiry timestamp for a recruitment notice:
 * - Announced exam date -> examDate + postExamGraceDays (default 15d)
 * - No exam date yet -> lastDateApply + awaitingExamGraceDays (default 120d)
 * - Neither date known -> publishedAtSource (or now) + 90d
 */
export function computeLatestExamExpiresAt(params: {
  examDateIso?: string | null;
  lastDateApply?: string | null;
  publishedAtSource?: Date | null;
  postExamGraceDays?: number;
  awaitingExamGraceDays?: number;
  nowMs?: number;
}): Date {
  const postExamDays = Math.max(3, params.postExamGraceDays ?? 15);
  const awaitingDays = Math.max(14, params.awaitingExamGraceDays ?? 120);

  if (params.examDateIso && /^\d{4}-\d{2}-\d{2}$/.test(params.examDateIso)) {
    return addDaysIsoUtc(params.examDateIso, postExamDays);
  }
  if (
    params.lastDateApply &&
    /^\d{4}-\d{2}-\d{2}$/.test(params.lastDateApply)
  ) {
    return addDaysIsoUtc(params.lastDateApply, awaitingDays);
  }
  const baseMs =
    params.publishedAtSource &&
    Number.isFinite(params.publishedAtSource.getTime())
      ? params.publishedAtSource.getTime()
      : (params.nowMs ?? Date.now());
  return new Date(baseMs + 90 * 86_400_000);
}
