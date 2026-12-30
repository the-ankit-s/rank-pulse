import type { StatsSnapshotPayload } from "@repo/db";
import { desc, eq, getDb, schema } from "../../lib/infra/db";
import { getRuntimeSettings } from "../../lib/settings/runtime-settings";
import { registerAnalyticsInvalidationHook } from "../../lib/storage/cache";
import { buildStatsSnapshot } from "./snapshot-builder";

export const SNAPSHOT_TTL_MS = 60_000;

export const snapshotMemoryCache = new Map<
  string,
  { payload: StatsSnapshotPayload; loadedAtMs: number }
>();
export const lastCycleFingerprint = new Map<string, string>();
export const lastCycleRebuildAtMs = new Map<string, number>();

export function clearSnapshotMemoryCache(examCycleId?: string): void {
  if (examCycleId) snapshotMemoryCache.delete(examCycleId);
  else snapshotMemoryCache.clear();
}

registerAnalyticsInvalidationHook((examCycleId) => {
  clearSnapshotMemoryCache(examCycleId);
});

export async function getOrLoadStatsSnapshot(
  examCycleId: string,
): Promise<StatsSnapshotPayload> {
  const cached = snapshotMemoryCache.get(examCycleId);
  if (cached && Date.now() - cached.loadedAtMs < SNAPSHOT_TTL_MS) {
    return cached.payload;
  }

  const db = getDb();
  const runtimeSettings = await getRuntimeSettings();
  if (!db) {
    return {
      keyVersion: 1,
      totalVerified: 0,
      minShiftSamplesForNorm: runtimeSettings.minShiftSamplesForNorm,
      overallAvgRaw: null,
      shiftAverages: {},
      shiftCounts: {},
      categoryAverages: {},
      subjectAverages: {},
      rawCurves: {
        overall: { scores: [], cumCounts: [], total: 0 },
        byShift: {},
        byCategory: {},
        byShiftGender: {},
        byCategoryGender: {},
      },
      normByShift: {},
      normCurves: {
        overall: { scores: [], cumCounts: [], total: 0 },
        byShift: {},
        byCategory: {},
        byShiftGender: {},
        byCategoryGender: {},
      },
      shifts: [],
      histogramBuckets: { stepSize: 1, byCategory: { ALL: [] } },
      topRankers: [],
      availableShifts: [],
      builtAt: new Date().toISOString(),
    };
  }

  const [latest] = await db
    .select({ payload: schema.statsSnapshots.payload })
    .from(schema.statsSnapshots)
    .where(eq(schema.statsSnapshots.examCycleId, examCycleId))
    .orderBy(desc(schema.statsSnapshots.version))
    .limit(1);

  if (latest?.payload) {
    snapshotMemoryCache.set(examCycleId, {
      payload: latest.payload,
      loadedAtMs: Date.now(),
    });
    return latest.payload;
  }

  const built = await buildStatsSnapshot(examCycleId);
  if (built) return built;

  // Another replica held the advisory lock; return empty placeholder until next poll.
  return {
    keyVersion: 1,
    totalVerified: 0,
    minShiftSamplesForNorm: runtimeSettings.minShiftSamplesForNorm,
    overallAvgRaw: null,
    shiftAverages: {},
    shiftCounts: {},
    categoryAverages: {},
    subjectAverages: {},
    rawCurves: {
      overall: { scores: [], cumCounts: [], total: 0 },
      byShift: {},
      byCategory: {},
      byShiftGender: {},
      byCategoryGender: {},
    },
    normByShift: {},
    normCurves: {
      overall: { scores: [], cumCounts: [], total: 0 },
      byShift: {},
      byCategory: {},
      byShiftGender: {},
      byCategoryGender: {},
    },
    shifts: [],
    histogramBuckets: { stepSize: 1, byCategory: { ALL: [] } },
    topRankers: [],
    availableShifts: [],
    builtAt: new Date().toISOString(),
  };
}
