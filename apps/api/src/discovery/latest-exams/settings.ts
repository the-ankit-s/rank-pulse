import type { LatestExamsSettingsDto } from "@repo/shared";
import { and, desc, eq, getDb, isNull, lte, schema } from "../../lib/infra/db";
import {
  CACHE_INVALIDATION_CHANNELS,
  publishCacheInvalidation,
  registerAnalyticsInvalidationHook,
} from "../../lib/storage/cache";
import { logger } from "../../logger";

export const RUNTIME_SETTINGS_ID = 1;
export const RECENT_UPDATE_WINDOW_MS = 72 * 3_600_000;
export const EXPIRING_SOON_WINDOW_MS = 7 * 86_400_000;
export const RECHECK_PLACEHOLDER_INTERVAL_MS = 24 * 3_600_000;
export const PURGE_INTERVAL_MS = 6 * 3_600_000;
export const POLITE_DELAY_MS = 750;
export const DETAIL_CACHE_TTL_MS = 10 * 60_000;
export const DETAIL_NEGATIVE_CACHE_TTL_MS = 60_000;
export const CYCLE_SLUG_MAP_TTL_MS = 60_000;

export type LatestExamRow = typeof schema.latestExams.$inferSelect;

let cachedCycleSlugMap: {
  map: Map<string, string>;
  loadedAtMs: number;
} | null = null;

registerAnalyticsInvalidationHook(() => {
  cachedCycleSlugMap = null;
});

let lastAutoPurgeCheckMs = 0;

export function getLastAutoPurgeCheckMs(): number {
  return lastAutoPurgeCheckMs;
}

export async function getLatestExamSettings(): Promise<LatestExamsSettingsDto> {
  const db = getDb();
  if (!db) {
    return {
      enabled: false,
      autoPublish: true,
      supportedOnly: false,
      listingUrl: "https://www.sarkariresult.com/latestjob/",
      topListSyncEnabled: true,
      topListIntervalHours: 6,
      postExamGraceDays: 15,
      awaitingExamGraceDays: 120,
      backfillClosedWindowDays: 60,
      keepLinkedCycles: true,
      lastListSyncAt: null,
      lastPurgeAt: null,
      lastPurgeCount: 0,
    };
  }
  const [row] = await db
    .select({
      enabled: schema.runtimeSettings.latestExamsEnabled,
      autoPublish: schema.runtimeSettings.latestExamsAutoPublish,
      supportedOnly: schema.runtimeSettings.latestExamsSupportedOnly,
      listingUrl: schema.runtimeSettings.latestExamsListingUrl,
      topListSyncEnabled: schema.runtimeSettings.latestExamsTopListSyncEnabled,
      topListIntervalHours:
        schema.runtimeSettings.latestExamsTopListIntervalHours,
      postExamGraceDays: schema.runtimeSettings.latestExamsPostExamGraceDays,
      awaitingExamGraceDays:
        schema.runtimeSettings.latestExamsAwaitingExamGraceDays,
      backfillClosedWindowDays:
        schema.runtimeSettings.latestExamsBackfillClosedWindowDays,
      keepLinkedCycles: schema.runtimeSettings.latestExamsKeepLinkedCycles,
      lastListSyncAt: schema.runtimeSettings.latestExamsLastListSyncAt,
      lastPurgeAt: schema.runtimeSettings.latestExamsLastPurgeAt,
      lastPurgeCount: schema.runtimeSettings.latestExamsLastPurgeCount,
    })
    .from(schema.runtimeSettings)
    .where(eq(schema.runtimeSettings.id, RUNTIME_SETTINGS_ID))
    .limit(1);

  return {
    enabled: row?.enabled ?? false,
    autoPublish: row?.autoPublish ?? true,
    supportedOnly: row?.supportedOnly ?? false,
    listingUrl: row?.listingUrl ?? "https://www.sarkariresult.com/latestjob/",
    topListSyncEnabled: row?.topListSyncEnabled ?? true,
    topListIntervalHours: row?.topListIntervalHours ?? 6,
    postExamGraceDays: row?.postExamGraceDays ?? 15,
    awaitingExamGraceDays: row?.awaitingExamGraceDays ?? 120,
    backfillClosedWindowDays: row?.backfillClosedWindowDays ?? 60,
    keepLinkedCycles: row?.keepLinkedCycles ?? true,
    lastListSyncAt: row?.lastListSyncAt
      ? row.lastListSyncAt.toISOString()
      : null,
    lastPurgeAt: row?.lastPurgeAt ? row.lastPurgeAt.toISOString() : null,
    lastPurgeCount: row?.lastPurgeCount ?? 0,
  };
}

export async function purgeExpiredLatestExams(): Promise<{
  purgedCount: number;
}> {
  const db = getDb();
  if (!db) return { purgedCount: 0 };

  const settings = await getLatestExamSettings();
  const now = new Date();
  const whereClause = settings.keepLinkedCycles
    ? and(
        lte(schema.latestExams.expiresAt, now),
        isNull(schema.latestExams.linkedExamCycleId),
      )
    : lte(schema.latestExams.expiresAt, now);

  const deleted = await db
    .delete(schema.latestExams)
    .where(whereClause)
    .returning({ id: schema.latestExams.id });

  const purgedCount = deleted.length;
  lastAutoPurgeCheckMs = now.getTime();

  await db
    .update(schema.runtimeSettings)
    .set({
      latestExamsLastPurgeAt: now,
      latestExamsLastPurgeCount: purgedCount,
      updatedAt: now,
    })
    .where(eq(schema.runtimeSettings.id, RUNTIME_SETTINGS_ID));

  if (purgedCount > 0) {
    await publishCacheInvalidation(
      CACHE_INVALIDATION_CHANNELS.analytics,
      "latest-exams",
    );
    logger.info({ purgedCount }, "Purged expired latest exam notices");
  }
  return { purgedCount };
}

export async function getCycleSlugMap(): Promise<Map<string, string>> {
  if (
    cachedCycleSlugMap &&
    Date.now() - cachedCycleSlugMap.loadedAtMs < CYCLE_SLUG_MAP_TTL_MS
  ) {
    return cachedCycleSlugMap.map;
  }
  const db = getDb();
  if (!db) return new Map();
  const rows = await db
    .select({ id: schema.examCycles.id, slug: schema.examCycles.slug })
    .from(schema.examCycles)
    .orderBy(desc(schema.examCycles.createdAt));
  const map = new Map(rows.map((r) => [r.id, r.slug]));
  cachedCycleSlugMap = { map, loadedAtMs: Date.now() };
  return map;
}
