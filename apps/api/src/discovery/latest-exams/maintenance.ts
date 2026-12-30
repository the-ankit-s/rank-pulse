import type { LatestExamsScanStatusDto } from "@repo/shared";
import { logger } from "../../logger";
import {
  getLastAutoPurgeCheckMs,
  getLatestExamSettings,
  PURGE_INTERVAL_MS,
  purgeExpiredLatestExams,
} from "./settings";
import {
  abortActiveScan,
  getActiveScanPromise,
  getLatestExamsScanStatus,
  startLatestExamsBackfillJob,
} from "./sync";

export async function runLatestExamsMaintenanceTick(): Promise<void> {
  const nowMs = Date.now();
  if (nowMs - getLastAutoPurgeCheckMs() >= PURGE_INTERVAL_MS) {
    await purgeExpiredLatestExams().catch((err) =>
      logger.warn({ err }, "Latest exams auto-purge tick failed"),
    );
  }

  const settings = await getLatestExamSettings();
  if (!settings.enabled || !settings.topListSyncEnabled) return;
  if (getActiveScanPromise()) return;

  const intervalMs = Math.max(1, settings.topListIntervalHours) * 3_600_000;
  const lastSyncMs = settings.lastListSyncAt
    ? Date.parse(settings.lastListSyncAt)
    : 0;
  if (nowMs - lastSyncMs >= intervalMs) {
    startLatestExamsBackfillJob("FULL_ACTIVE");
  }
}

/**
 * Serverless-safe awaited maintenance pass (used by POST /api/internal/cron/*).
 * Runs purge + listing sync inline with an abort ceiling instead of firing an
 * unawaited background promise that Lambda/Amplify SSR would freeze.
 */
export async function runLatestExamsMaintenancePass(options?: {
  forceSync?: boolean;
  maxSyncMs?: number;
}): Promise<{
  purgedAttempted: boolean;
  syncRan: boolean;
  status: LatestExamsScanStatusDto;
}> {
  let purgedAttempted = false;
  const nowMs = Date.now();
  if (
    options?.forceSync ||
    nowMs - getLastAutoPurgeCheckMs() >= PURGE_INTERVAL_MS
  ) {
    purgedAttempted = true;
    await purgeExpiredLatestExams().catch((err) =>
      logger.warn({ err }, "Latest exams auto-purge pass failed"),
    );
  }

  const settings = await getLatestExamSettings();
  if (!settings.enabled || !settings.topListSyncEnabled) {
    return {
      purgedAttempted,
      syncRan: false,
      status: getLatestExamsScanStatus(),
    };
  }
  if (getActiveScanPromise()) {
    return {
      purgedAttempted,
      syncRan: false,
      status: getLatestExamsScanStatus(),
    };
  }

  const intervalMs = Math.max(1, settings.topListIntervalHours) * 3_600_000;
  const lastSyncMs = settings.lastListSyncAt
    ? Date.parse(settings.lastListSyncAt)
    : 0;
  const due = Boolean(options?.forceSync) || nowMs - lastSyncMs >= intervalMs;
  if (!due) {
    return {
      purgedAttempted,
      syncRan: false,
      status: getLatestExamsScanStatus(),
    };
  }

  const maxSyncMs = Math.min(
    45_000,
    Math.max(3_000, options?.maxSyncMs ?? 20_000),
  );
  const started = startLatestExamsBackfillJob("FULL_ACTIVE");
  if (!started.started || !getActiveScanPromise()) {
    return {
      purgedAttempted,
      syncRan: false,
      status: started.status,
    };
  }

  const timeoutHandle = setTimeout(() => {
    abortActiveScan();
  }, maxSyncMs);
  try {
    await getActiveScanPromise();
  } finally {
    clearTimeout(timeoutHandle);
  }

  return {
    purgedAttempted,
    syncRan: true,
    status: getLatestExamsScanStatus(),
  };
}
