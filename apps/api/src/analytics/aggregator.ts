import type {
  CumulativeCurve,
  SecondaryNormSlot,
  StatsSnapshotPayload,
} from "@repo/db";
import {
  divBigIntRoundHalfUp,
  formatDecimal,
  fromInternalRoundHalfUp,
  GENDERS,
  INTERNAL_SCALE,
  mulDecimalScaled,
  NORMALIZED_SUBJECTS,
  type NormalizationFormulaConfig,
  parseDecimal,
  SCALE_FACTOR,
  type ShiftDifficultyRow,
  type SubjectScore,
  sqrtDecimalScaled,
  subDecimal,
  toInternal,
  VERTICAL_CATEGORIES,
} from "@repo/shared";
import { and, desc, eq, getDb, schema, sql } from "../lib/infra/db";
import { recordAggregatorHeartbeat } from "../lib/infra/lifecycle";
import {
  getRuntimeSettings,
  markDailyNormRunCompleted,
} from "../lib/settings/runtime-settings";
import {
  CACHE_INVALIDATION_CHANNELS,
  publishCacheInvalidation,
  registerAnalyticsInvalidationHook,
} from "../lib/storage/cache";
import { logger } from "../logger";
import { computeConfidenceBand } from "../normalization/core/confidence";
import { ensureCycleHasPrimaryFormula } from "../normalization/runtime/auto-provision";
import {
  getIstDateAndTime,
  isDailyRunDue,
} from "../normalization/runtime/schedule";
import { evaluateSingleStrategyCase } from "../normalization/strategies/dispatch";

const snapshotMemoryCache = new Map<
  string,
  { payload: StatsSnapshotPayload; loadedAtMs: number }
>();
const lastCycleFingerprint = new Map<string, string>();
const lastCycleRebuildAtMs = new Map<string, number>();
const SNAPSHOT_TTL_MS = 60_000;
const SNAPSHOT_KEEP_VERSIONS = 5;
const SCHEDULER_TICK_MS = 60_000;

/**
 * Computes bucket-level normalization lookups for any supported strategy strictly
 * over unique (shift, score_bucket) histogram entries — O(shifts × unique_buckets).
 */
export function computeStrategyBuckets(params: {
  cfg: NormalizationFormulaConfig | null;
  byShiftCurves: Record<string, CumulativeCurve>;
  shiftStatsByKey: Map<string, ReturnType<typeof computeWeightedShiftStats>>;
  globalStats: ReturnType<typeof computeWeightedShiftStats>;
  minShiftSamples: number;
  maxMarks: string;
}): Record<string, Record<string, string> | null> {
  const {
    cfg,
    byShiftCurves,
    shiftStatsByKey,
    globalStats,
    minShiftSamples,
    maxMarks,
  } = params;
  const eligibleEntries = Object.entries(byShiftCurves).filter(
    ([, c]) => c.total >= minShiftSamples,
  );
  const eligibleCurves = eligibleEntries.map(([, c]) => c);
  const result: Record<string, Record<string, string> | null> = {};

  if (cfg?.strategyType === "percentile_only") {
    for (const [shift, curve] of Object.entries(byShiftCurves)) {
      if (curve.total < minShiftSamples) {
        result[shift] = null;
        continue;
      }
      const lk: Record<string, string> = {};
      const den = BigInt(curve.total);
      for (let i = 0; i < curve.scores.length; i++) {
        lk[curve.scores[i] as string] = formatDecimal(
          divBigIntRoundHalfUp(
            BigInt(curve.cumCounts[i] as number) * 100n * SCALE_FACTOR,
            den,
          ),
        );
      }
      result[shift] = lk;
    }
    return result;
  }

  if (
    cfg &&
    (cfg.strategyType === "algebraic_ast" ||
      cfg.strategyType === "z_score_linear")
  ) {
    for (const [shift, curve] of Object.entries(byShiftCurves)) {
      const st = shiftStatsByKey.get(shift);
      if (!st || curve.total < minShiftSamples) {
        result[shift] = null;
        continue;
      }
      const lk: Record<string, string> = {};
      const den = BigInt(curve.total);
      for (let i = 0; i < curve.scores.length; i++) {
        const scoreStr = curve.scores[i] as string;
        const pctShift = formatDecimal(
          divBigIntRoundHalfUp(
            BigInt(curve.cumCounts[i] as number) * 100n * SCALE_FACTOR,
            den,
          ),
        );
        try {
          const evaluated = evaluateSingleStrategyCase(cfg, {
            shiftSampleCount: st.total,
            variables: {
              M_ij: scoreStr,
              M_ti: formatDecimal(st.topCohortMean5),
              M_tg: formatDecimal(globalStats.topCohortMean5),
              M_g: formatDecimal(globalStats.mean5),
              M_q: formatDecimal(st.mean5),
              M_iq: formatDecimal(st.mean5),
              sd_shift: formatDecimal(st.sd5),
              sd_global: formatDecimal(globalStats.sd5),
              pct_shift: pctShift,
              base_shift_mean: formatDecimal(globalStats.mean5),
              max_marks: maxMarks,
            },
          });
          lk[scoreStr] = evaluated.normalizedScore;
        } catch {
          lk[scoreStr] = scoreStr;
        }
      }
      result[shift] = lk;
    }
    return result;
  }

  // Equipercentile (SSC all_shifts_mean OR RRB largest_sample/highest_mean/median_mean/custom).
  let referenceCurves = eligibleCurves;
  if (
    cfg?.strategyType === "equipercentile" &&
    eligibleEntries.length > 0 &&
    cfg.baseShiftRule !== "all_shifts_mean"
  ) {
    if (cfg.baseShiftRule === "largest_sample") {
      const best = [...eligibleEntries].sort(
        (a, b) => b[1].total - a[1].total,
      )[0];
      if (best) referenceCurves = [best[1]];
    } else if (cfg.baseShiftRule === "highest_mean") {
      const best = [...eligibleEntries].sort((a, b) => {
        const am = shiftStatsByKey.get(a[0])?.mean5 ?? 0n;
        const bm = shiftStatsByKey.get(b[0])?.mean5 ?? 0n;
        return bm > am ? 1 : bm < am ? -1 : 0;
      })[0];
      if (best) referenceCurves = [best[1]];
    } else if (cfg.baseShiftRule === "median_mean") {
      const sorted = [...eligibleEntries].sort((a, b) => {
        const am = shiftStatsByKey.get(a[0])?.mean5 ?? 0n;
        const bm = shiftStatsByKey.get(b[0])?.mean5 ?? 0n;
        return am < bm ? -1 : am > bm ? 1 : 0;
      });
      const mid = sorted[Math.floor(sorted.length / 2)];
      if (mid) referenceCurves = [mid[1]];
    } else if (cfg.baseShiftRule === "custom" && cfg.customBaseShiftKey) {
      const match = eligibleEntries.find(([k]) => k === cfg.customBaseShiftKey);
      if (match) referenceCurves = [match[1]];
    }
  }

  for (const [shift, curve] of Object.entries(byShiftCurves)) {
    if (curve.total < minShiftSamples || referenceCurves.length === 0) {
      result[shift] = null;
      continue;
    }
    const lk: Record<string, string> = {};
    const ownDen = BigInt(curve.total);
    const refCount = BigInt(referenceCurves.length);
    for (let i = 0; i < curve.scores.length; i++) {
      const scoreStr = curve.scores[i] as string;
      const ownNum = BigInt(curve.cumCounts[i] as number);
      let sumScaled = 0n;
      for (const c of referenceCurves) {
        sumScaled += scoreAtPercentileExact(c, ownNum, ownDen);
      }
      lk[scoreStr] = formatDecimal(divBigIntRoundHalfUp(sumScaled, refCount));
    }
    result[shift] = lk;
  }
  return result;
}

/** Caches parsed BigInt[] arrays per immutable CumulativeCurve object to skip parseDecimal inside binary search. */
const parsedScoreCache = new WeakMap<CumulativeCurve, bigint[]>();

function getParsedCurveScores(curve: CumulativeCurve): bigint[] {
  let cached = parsedScoreCache.get(curve);
  if (!cached) {
    cached = curve.scores.map((s) => parseDecimal(s));
    parsedScoreCache.set(curve, cached);
  }
  return cached;
}

export function clearSnapshotMemoryCache(examCycleId?: string): void {
  if (examCycleId) snapshotMemoryCache.delete(examCycleId);
  else snapshotMemoryCache.clear();
}

registerAnalyticsInvalidationHook((examCycleId) => {
  clearSnapshotMemoryCache(examCycleId);
});

/**
 * Pure O(log N) binary-search rank lookup on a sorted ascending cumulative curve.
 * Uses exact BigInt scaled decimals (NUMERIC(12,5)) — zero floating-point drift.
 */
export function binarySearchRank(
  curve: CumulativeCurve | undefined,
  targetScoreStr: string,
): { rank: number; total: number; percentile: string } {
  if (!curve || curve.total <= 0 || curve.scores.length === 0) {
    return { rank: 0, total: 0, percentile: "0.00000" };
  }

  const parsedScores = getParsedCurveScores(curve);
  const target = parseDecimal(targetScoreStr);
  let lo = 0;
  let hi = parsedScores.length - 1;
  let foundIdx = -1;

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const midScore = parsedScores[mid] as bigint;
    if (midScore <= target) {
      foundIdx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  const atOrBelow = foundIdx >= 0 ? (curve.cumCounts[foundIdx] ?? 0) : 0;
  const higher = Math.max(0, curve.total - atOrBelow);
  const rank = higher + 1;
  const pctScaled = divBigIntRoundHalfUp(
    BigInt(atOrBelow) * 100n * SCALE_FACTOR,
    BigInt(curve.total),
  );
  return {
    rank,
    total: curve.total,
    percentile: formatDecimal(pctScaled),
  };
}

export function buildCumulativeCurve(
  freqMap: Map<string, number>,
): CumulativeCurve {
  const entries = [...freqMap.entries()]
    .filter(([, n]) => n > 0)
    .map(([score, n]) => ({ score, scaled: parseDecimal(score), n }))
    .sort((a, b) => (a.scaled < b.scaled ? -1 : a.scaled > b.scaled ? 1 : 0));

  const scores: string[] = [];
  const cumCounts: number[] = [];
  let running = 0;
  for (const e of entries) {
    running += e.n;
    scores.push(e.score);
    cumCounts.push(running);
  }
  return { scores, cumCounts, total: running };
}

function weightedMean(freqMap: Map<string, number>): string | null {
  let totalWeight = 0n;
  let sumScaled = 0n;
  for (const [scoreStr, count] of freqMap.entries()) {
    if (count <= 0) continue;
    const w = BigInt(count);
    sumScaled += parseDecimal(scoreStr) * w;
    totalWeight += w;
  }
  if (totalWeight === 0n) return null;
  return formatDecimal(divBigIntRoundHalfUp(sumScaled, totalWeight));
}

/**
 * Exact fixed-point O(log B) equipercentile lookup using binary search + BigInt cross-multiplication.
 * Zero IEEE-754 drift: target proportion is represented as rational `cumNum / cumDen`.
 */
function scoreAtPercentileExact(
  curve: CumulativeCurve,
  cumNum: bigint,
  cumDen: bigint,
): bigint {
  const n = curve.scores.length;
  if (n === 0 || curve.total <= 0 || cumDen <= 0n) return 0n;
  const parsedScores = getParsedCurveScores(curve);
  const targetScaled = BigInt(curve.total) * cumNum;

  // Binary search smallest idx where cumCounts[idx] * cumDen >= targetScaled.
  let lo = 0;
  let hi = n - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (BigInt(curve.cumCounts[mid] as number) * cumDen >= targetScaled) {
      idx = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  if (idx === -1) return parsedScores[n - 1] as bigint;
  if (idx === 0) return parsedScores[0] as bigint;

  const prevC = BigInt(curve.cumCounts[idx - 1] as number);
  const currC = BigInt(curve.cumCounts[idx] as number);
  const prevS = parsedScores[idx - 1] as bigint;
  const currS = parsedScores[idx] as bigint;
  if (currC === prevC) return currS;

  const num = (currS - prevS) * (targetScaled - prevC * cumDen);
  const den = (currC - prevC) * cumDen;
  return prevS + divBigIntRoundHalfUp(num, den);
}

/**
 * Rebuilds `histograms` for a cycle strictly from verified, non-quarantined submissions.
 * Used for initial backfill and hourly drift recovery.
 */
export async function rebuildCycleHistograms(
  examCycleId: string,
  keyVersion = 1,
): Promise<number> {
  const db = getDb();
  if (!db) return 0;

  return db.transaction(async (tx) => {
    await tx
      .delete(schema.histograms)
      .where(
        and(
          eq(schema.histograms.examCycleId, examCycleId),
          eq(schema.histograms.keyVersion, keyVersion),
        ),
      );

    await tx.execute(sql`
      INSERT INTO histograms (
        exam_cycle_id, key_version, shift_key, vertical_category, gender, score_bucket, count, updated_at
      )
      SELECT
        s.exam_cycle_id,
        ${keyVersion},
        s.shift_key,
        s.vertical_category,
        s.gender,
        ls.raw_score,
        count(*)::int,
        NOW()
      FROM submissions s
      INNER JOIN LATERAL (
        SELECT raw_score
        FROM score_snapshots ss
        WHERE ss.submission_id = s.id AND ss.exam_cycle_id = s.exam_cycle_id
        ORDER BY ss.version DESC
        LIMIT 1
      ) ls ON TRUE
      WHERE s.exam_cycle_id = ${examCycleId}::uuid
        AND s.is_quarantined = false
        AND s.is_verified = true
      GROUP BY s.exam_cycle_id, s.shift_key, s.vertical_category, s.gender, ls.raw_score
    `);

    const [sumRow] = await tx
      .select({
        total: sql<number>`coalesce(sum(${schema.histograms.count}), 0)::int`,
      })
      .from(schema.histograms)
      .where(
        and(
          eq(schema.histograms.examCycleId, examCycleId),
          eq(schema.histograms.keyVersion, keyVersion),
        ),
      );

    return sumRow?.total ?? 0;
  });
}

function addToFreq(map: Map<string, number>, score: string, delta: number) {
  map.set(score, (map.get(score) ?? 0) + delta);
}

function getOrCreateFreqMap(
  outer: Map<string, Map<string, number>>,
  key: string,
): Map<string, number> {
  let inner = outer.get(key);
  if (!inner) {
    inner = new Map<string, number>();
    outer.set(key, inner);
  }
  return inner;
}

function computeWeightedShiftStats(freq: Map<string, number>): {
  mean5: bigint;
  sd5: bigint;
  topCohortMean5: bigint;
  total: number;
} {
  let total = 0;
  let sum5 = 0n;
  const entriesDesc: Array<{ score5: bigint; count: number }> = [];
  for (const [scoreStr, count] of freq.entries()) {
    if (count <= 0) continue;
    const score5 = parseDecimal(scoreStr);
    total += count;
    sum5 += score5 * BigInt(count);
    entriesDesc.push({ score5, count });
  }
  if (total === 0) {
    return { mean5: 0n, sd5: 0n, topCohortMean5: 0n, total: 0 };
  }
  const nBig = BigInt(total);
  const mean5 = divBigIntRoundHalfUp(sum5, nBig);
  if (total < 2) {
    return { mean5, sd5: 0n, topCohortMean5: mean5, total };
  }

  const mean10 = toInternal(mean5);
  let sumSq10 = 0n;
  for (const e of entriesDesc) {
    const diff10 = subDecimal(toInternal(e.score5), mean10);
    sumSq10 +=
      mulDecimalScaled(diff10, diff10, INTERNAL_SCALE) * BigInt(e.count);
  }
  const variance10 = divBigIntRoundHalfUp(sumSq10, nBig);
  const sd5 = fromInternalRoundHalfUp(
    sqrtDecimalScaled(variance10, INTERNAL_SCALE),
  );

  entriesDesc.sort((a, b) =>
    a.score5 > b.score5 ? -1 : a.score5 < b.score5 ? 1 : 0,
  );
  const topNeed = Math.max(1, Math.ceil(total * 0.001));
  let remaining = topNeed;
  let topSum5 = 0n;
  for (const e of entriesDesc) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, e.count);
    topSum5 += e.score5 * BigInt(take);
    remaining -= take;
  }
  const topCohortMean5 = divBigIntRoundHalfUp(topSum5, BigInt(topNeed));
  return { mean5, sd5, topCohortMean5, total };
}

/**
 * Rebuilds a versioned `stats_snapshots` row guarded by a Postgres advisory lock
 * so only one aggregator runs across any number of API replicas.
 */
export async function buildStatsSnapshot(
  examCycleId: string,
  options?: { forceRebuildHistograms?: boolean; force?: boolean },
): Promise<StatsSnapshotPayload | null> {
  const db = getDb();
  if (!db) return null;

  const lockResult = await db.transaction(async (tx) => {
    const lockRows = await tx.execute(
      sql`SELECT pg_try_advisory_xact_lock(hashtext(${`agg:${examCycleId}`})) AS acquired`,
    );
    const acquired = Boolean(
      (Array.from(lockRows)[0] as { acquired?: boolean } | undefined)?.acquired,
    );
    if (!acquired) return { acquired: false as const, payload: null };

    const [cycle] = await tx
      .select({
        id: schema.examCycles.id,
        examBody: schema.examCycles.examBody,
        name: schema.examCycles.name,
        markingScheme: schema.examCycles.markingScheme,
        activeNormalizationFormulaId:
          schema.examCycles.activeNormalizationFormulaId,
        activeAnswerKeyReleaseId: schema.examCycles.activeAnswerKeyReleaseId,
      })
      .from(schema.examCycles)
      .where(eq(schema.examCycles.id, examCycleId))
      .limit(1);
    if (!cycle) return { acquired: true as const, payload: null };

    // Load active formula slots first so PRIMARY config & minSampleCount drive normalization.
    const activeSlots = await tx
      .select({
        formulaSlot: schema.examCycleFormulaSlots.formulaSlot,
        activeFormulaId: schema.examCycleFormulaSlots.activeFormulaId,
        displayLabel: schema.normalizationFormulas.displayLabel,
        presetName: schema.normalizationFormulas.presetName,
        strategyType: schema.normalizationFormulas.strategyType,
        config: schema.normalizationFormulas.config,
      })
      .from(schema.examCycleFormulaSlots)
      .innerJoin(
        schema.normalizationFormulas,
        eq(
          schema.examCycleFormulaSlots.activeFormulaId,
          schema.normalizationFormulas.id,
        ),
      )
      .where(eq(schema.examCycleFormulaSlots.examCycleId, examCycleId));

    // Check drift between histograms total and verified clean submissions count + dirty fingerprint.
    const [histMetaRow, subMetaRow] = await Promise.all([
      tx
        .select({
          total: sql<number>`coalesce(sum(${schema.histograms.count}), 0)::int`,
          buckets: sql<number>`count(*)::int`,
        })
        .from(schema.histograms)
        .where(
          and(
            eq(schema.histograms.examCycleId, examCycleId),
            eq(schema.histograms.keyVersion, 1),
          ),
        ),
      tx
        .select({
          count: sql<number>`count(*)::int`,
          maxUpdatedAt: sql<
            string | null
          >`max(${schema.submissions.updatedAt})::text`,
        })
        .from(schema.submissions)
        .where(
          and(
            eq(schema.submissions.examCycleId, examCycleId),
            eq(schema.submissions.isQuarantined, false),
            eq(schema.submissions.isVerified, true),
          ),
        ),
    ]);

    const histTotal = histMetaRow[0]?.total ?? 0;
    const histBuckets = histMetaRow[0]?.buckets ?? 0;
    const subTotal = subMetaRow[0]?.count ?? 0;
    const maxUpdated = subMetaRow[0]?.maxUpdatedAt ?? "";
    const slotKey = activeSlots
      .map((s) => `${s.formulaSlot}:${s.activeFormulaId}`)
      .sort()
      .join(",");
    const fingerprint = `${histTotal}|${histBuckets}|${subTotal}|${maxUpdated}|${cycle.activeNormalizationFormulaId ?? ""}|${cycle.activeAnswerKeyReleaseId ?? ""}|${slotKey}`;

    if (
      !options?.force &&
      !options?.forceRebuildHistograms &&
      histTotal === subTotal &&
      lastCycleFingerprint.get(examCycleId) === fingerprint &&
      snapshotMemoryCache.has(examCycleId)
    ) {
      return {
        acquired: true as const,
        skipped: true as const,
        payload: snapshotMemoryCache.get(examCycleId)?.payload ?? null,
      };
    }

    if (options?.forceRebuildHistograms || histTotal !== subTotal) {
      logger.info(
        { examCycleId, histTotal, subTotal },
        "Histogram drift detected or backfill needed; rebuilding from verified submissions",
      );
      await rebuildCycleHistograms(examCycleId, 1);
    }

    const histRows = await tx
      .select({
        shiftKey: schema.histograms.shiftKey,
        verticalCategory: schema.histograms.verticalCategory,
        gender: schema.histograms.gender,
        scoreBucket: schema.histograms.scoreBucket,
        count: schema.histograms.count,
      })
      .from(schema.histograms)
      .where(
        and(
          eq(schema.histograms.examCycleId, examCycleId),
          eq(schema.histograms.keyVersion, 1),
        ),
      );

    const overallFreq = new Map<string, number>();
    const byShiftFreq = new Map<string, Map<string, number>>();
    const byCatFreq = new Map<string, Map<string, number>>();
    const byGenderFreq = new Map<string, Map<string, number>>();
    const byShiftGenderFreq = new Map<string, Map<string, number>>();
    const byCatGenderFreq = new Map<string, Map<string, number>>();

    for (const r of histRows) {
      if (r.count <= 0) continue;
      addToFreq(overallFreq, r.scoreBucket, r.count);
      addToFreq(
        getOrCreateFreqMap(byShiftFreq, r.shiftKey),
        r.scoreBucket,
        r.count,
      );
      addToFreq(
        getOrCreateFreqMap(byCatFreq, r.verticalCategory),
        r.scoreBucket,
        r.count,
      );
      addToFreq(
        getOrCreateFreqMap(byGenderFreq, r.gender),
        r.scoreBucket,
        r.count,
      );
      addToFreq(
        getOrCreateFreqMap(byShiftGenderFreq, `${r.shiftKey}||${r.gender}`),
        r.scoreBucket,
        r.count,
      );
      addToFreq(
        getOrCreateFreqMap(
          byCatGenderFreq,
          `${r.verticalCategory}||${r.gender}`,
        ),
        r.scoreBucket,
        r.count,
      );
    }

    const rawCurves = {
      overall: buildCumulativeCurve(overallFreq),
      byShift: Object.fromEntries(
        [...byShiftFreq.entries()].map(([k, m]) => [
          k,
          buildCumulativeCurve(m),
        ]),
      ),
      byCategory: Object.fromEntries(
        [...byCatFreq.entries()].map(([k, m]) => [k, buildCumulativeCurve(m)]),
      ),
      byGender: Object.fromEntries(
        [...byGenderFreq.entries()].map(([k, m]) => [
          k,
          buildCumulativeCurve(m),
        ]),
      ),
      byShiftGender: Object.fromEntries(
        [...byShiftGenderFreq.entries()].map(([k, m]) => [
          k,
          buildCumulativeCurve(m),
        ]),
      ),
      byCategoryGender: Object.fromEntries(
        [...byCatGenderFreq.entries()].map(([k, m]) => [
          k,
          buildCumulativeCurve(m),
        ]),
      ),
    };

    const shiftCounts: Record<string, number> = {};
    const shiftAverages: Record<string, string> = {};
    const shiftStatsByKey = new Map<
      string,
      ReturnType<typeof computeWeightedShiftStats>
    >();
    for (const [shift, curve] of Object.entries(rawCurves.byShift)) {
      shiftCounts[shift] = curve.total;
      const freq = byShiftFreq.get(shift);
      if (freq) {
        const stats = computeWeightedShiftStats(freq);
        shiftStatsByKey.set(shift, stats);
        if (stats.total > 0) shiftAverages[shift] = formatDecimal(stats.mean5);
      }
    }

    const categoryAverages: Record<string, string> = {};
    const categoryCounts: Record<string, number> = {};
    for (const [cat, m] of byCatFreq.entries()) {
      const avg = weightedMean(m);
      if (avg !== null) categoryAverages[cat] = avg;
      categoryCounts[cat] = rawCurves.byCategory[cat]?.total ?? 0;
    }

    const genderAverages: Record<string, string> = {};
    const genderCounts: Record<string, number> = {};
    for (const [gen, m] of byGenderFreq.entries()) {
      const avg = weightedMean(m);
      if (avg !== null) genderAverages[gen] = avg;
      genderCounts[gen] = rawCurves.byGender[gen]?.total ?? 0;
    }

    // Shift difficulty table ordered hardest (lowest mean) -> easiest (highest mean).
    const shifts: ShiftDifficultyRow[] = Object.entries(rawCurves.byShift)
      .map(([shiftKey, curve]) => {
        const stats = shiftStatsByKey.get(shiftKey) ?? {
          mean5: 0n,
          sd5: 0n,
          topCohortMean5: 0n,
          total: curve.total,
        };
        const meanStr = formatDecimal(stats.mean5);
        const sdStr = formatDecimal(stats.sd5);
        return {
          shiftKey,
          candidateCount: curve.total,
          meanRawScore: meanStr,
          sdRawScore: sdStr,
          topCohortMean: formatDecimal(stats.topCohortMean5),
          difficultyRank: 1,
          lowSample: curve.total < 30,
          confidenceBand: computeConfidenceBand({
            midScore: meanStr,
            sd: sdStr,
            sampleCount: curve.total,
          }),
        };
      })
      .sort((a, b) => {
        const diff =
          parseDecimal(a.meanRawScore) - parseDecimal(b.meanRawScore);
        return diff < 0n
          ? -1
          : diff > 0n
            ? 1
            : a.shiftKey.localeCompare(b.shiftKey);
      })
      .map((row, idx) => ({ ...row, difficultyRank: idx + 1 }));

    // Normalize strictly using the active PRIMARY formula's strategy & minSampleCount (fallback: live runtime_settings).
    const runtimeSettings = await getRuntimeSettings();
    const primarySlot = activeSlots.find((s) => s.formulaSlot === "PRIMARY");
    const primaryCfg =
      (primarySlot?.config as NormalizationFormulaConfig | null) ?? null;
    const primaryFormulaLabel =
      primarySlot?.displayLabel ?? primarySlot?.presetName ?? "Formula-1";
    const minShiftSamples =
      primaryCfg?.minSampleCount ?? runtimeSettings.minShiftSamplesForNorm;
    const globalStats = computeWeightedShiftStats(overallFreq);

    const normByShift = computeStrategyBuckets({
      cfg: primaryCfg,
      byShiftCurves: rawCurves.byShift,
      shiftStatsByKey,
      globalStats,
      minShiftSamples,
      maxMarks: cycle.markingScheme.maxMarks,
    });

    const normOverallFreq = new Map<string, number>();
    const normByShiftFreq = new Map<string, Map<string, number>>();
    const normByCatFreq = new Map<string, Map<string, number>>();
    const normByGenderFreq = new Map<string, Map<string, number>>();
    const normByShiftGenderFreq = new Map<string, Map<string, number>>();
    const normByCatGenderFreq = new Map<string, Map<string, number>>();

    for (const r of histRows) {
      if (r.count <= 0) continue;
      const mappedNorm = normByShift[r.shiftKey]?.[r.scoreBucket] ?? null;
      if (!mappedNorm) continue;
      addToFreq(normOverallFreq, mappedNorm, r.count);
      addToFreq(
        getOrCreateFreqMap(normByShiftFreq, r.shiftKey),
        mappedNorm,
        r.count,
      );
      addToFreq(
        getOrCreateFreqMap(normByCatFreq, r.verticalCategory),
        mappedNorm,
        r.count,
      );
      addToFreq(
        getOrCreateFreqMap(normByGenderFreq, r.gender),
        mappedNorm,
        r.count,
      );
      addToFreq(
        getOrCreateFreqMap(normByShiftGenderFreq, `${r.shiftKey}||${r.gender}`),
        mappedNorm,
        r.count,
      );
      addToFreq(
        getOrCreateFreqMap(
          normByCatGenderFreq,
          `${r.verticalCategory}||${r.gender}`,
        ),
        mappedNorm,
        r.count,
      );
    }

    const normCurves = {
      overall: buildCumulativeCurve(normOverallFreq),
      byShift: Object.fromEntries(
        [...normByShiftFreq.entries()].map(([k, m]) => [
          k,
          buildCumulativeCurve(m),
        ]),
      ),
      byCategory: Object.fromEntries(
        [...normByCatFreq.entries()].map(([k, m]) => [
          k,
          buildCumulativeCurve(m),
        ]),
      ),
      byGender: Object.fromEntries(
        [...normByGenderFreq.entries()].map(([k, m]) => [
          k,
          buildCumulativeCurve(m),
        ]),
      ),
      byShiftGender: Object.fromEntries(
        [...normByShiftGenderFreq.entries()].map(([k, m]) => [
          k,
          buildCumulativeCurve(m),
        ]),
      ),
      byCategoryGender: Object.fromEntries(
        [...normByCatGenderFreq.entries()].map(([k, m]) => [
          k,
          buildCumulativeCurve(m),
        ]),
      ),
    };

    // Precompute histogram buckets by category (ALL + each vertical category).
    const maxMarksNum = Math.max(
      1,
      Number(cycle.markingScheme.maxMarks) || 100,
    );
    const stepSize = maxMarksNum >= 150 ? 2 : 1;
    const stepScaled = BigInt(stepSize) * SCALE_FACTOR;
    const buildBuckets = (freq: Map<string, number>) => {
      const bm = new Map<number, number>();
      for (const [scoreStr, count] of freq.entries()) {
        const scaled = parseDecimal(scoreStr);
        // Floor division toward -Infinity for negative scores without JS floating point.
        const q =
          scaled >= 0n
            ? scaled / stepScaled
            : -((-scaled + stepScaled - 1n) / stepScaled);
        const start = Number(q) * stepSize;
        bm.set(start, (bm.get(start) ?? 0) + count);
      }
      return [...bm.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([start, count]) => ({ start, count }));
    };

    const byCategoryBuckets: Record<
      string,
      { start: number; count: number }[]
    > = { ALL: buildBuckets(overallFreq) };
    for (const cat of VERTICAL_CATEGORIES) {
      byCategoryBuckets[cat] = buildBuckets(byCatFreq.get(cat) ?? new Map());
    }
    const byCategoryGenderBuckets: Record<
      string,
      { start: number; count: number }[]
    > = {};
    for (const gen of GENDERS) {
      if (gen === "NONE") continue;
      byCategoryGenderBuckets[`ALL||${gen}`] = buildBuckets(
        byGenderFreq.get(gen) ?? new Map(),
      );
      for (const cat of VERTICAL_CATEGORIES) {
        byCategoryGenderBuckets[`${cat}||${gen}`] = buildBuckets(
          byCatGenderFreq.get(`${cat}||${gen}`) ?? new Map(),
        );
      }
    }

    // Serious-candidate threshold = 10% of maxMarks (Option A: e.g. 20 on 200-mark CGL, 10 on 100-mark CPO).
    const maxMarksScaled = parseDecimal(cycle.markingScheme.maxMarks);
    const seriousThreshold5 = divBigIntRoundHalfUp(maxMarksScaled, 10n);
    const seriousThresholdMarks = formatDecimal(seriousThreshold5);

    // Single pass computing subject curves (all verified) + serious-candidate averages & avg accuracy.
    const subjectAggRows = await tx.execute(sql`
      SELECT
        subject,
        marks_bucket,
        is_serious,
        count(*)::int AS cnt,
        sum(right_cnt)::bigint AS sum_right,
        sum(attempted_cnt)::bigint AS sum_attempted
      FROM (
        SELECT
          elem->>'subject' AS subject,
          (elem->>'marks')::numeric(12,5)::text AS marks_bucket,
          (ls.raw_score >= ${seriousThresholdMarks}::numeric(12,5)) AS is_serious,
          COALESCE((elem->>'right')::int, 0) AS right_cnt,
          COALESCE((elem->>'attempted')::int, 0) AS attempted_cnt
        FROM submissions s
        INNER JOIN LATERAL (
          SELECT raw_score, subject_breakdown
          FROM score_snapshots ss
          WHERE ss.submission_id = s.id AND ss.exam_cycle_id = s.exam_cycle_id
          ORDER BY ss.version DESC
          LIMIT 1
        ) ls ON TRUE,
        LATERAL jsonb_array_elements(ls.subject_breakdown) AS elem
        WHERE s.exam_cycle_id = ${examCycleId}::uuid
          AND s.is_quarantined = false
          AND s.is_verified = true
      ) sub_rows
      GROUP BY subject, marks_bucket, is_serious
    `);

    const subjectAverages: Record<string, string | null> = {};
    const subjectAccuracyAverages: Record<string, string | null> = {};
    const subjectCurveFreq = new Map<string, Map<string, number>>();
    const subjectSeriousFreq = new Map<string, Map<string, number>>();
    const subjAccAll = new Map<string, { right: bigint; attempted: bigint }>();
    const subjAccSerious = new Map<
      string,
      { right: bigint; attempted: bigint }
    >();
    const subjSeriousCounts = new Map<string, number>();

    for (const subj of NORMALIZED_SUBJECTS) {
      subjectAverages[subj] = null;
      subjectAccuracyAverages[subj] = null;
    }

    for (const row of Array.from(subjectAggRows) as Array<{
      subject: string;
      marks_bucket: string;
      is_serious: boolean;
      cnt: number;
      sum_right: string | number;
      sum_attempted: string | number;
    }>) {
      if (!row.subject || row.cnt <= 0) continue;
      addToFreq(
        getOrCreateFreqMap(subjectCurveFreq, row.subject),
        row.marks_bucket,
        row.cnt,
      );
      const prevAll = subjAccAll.get(row.subject) ?? {
        right: 0n,
        attempted: 0n,
      };
      subjAccAll.set(row.subject, {
        right: prevAll.right + BigInt(row.sum_right ?? 0),
        attempted: prevAll.attempted + BigInt(row.sum_attempted ?? 0),
      });
      if (row.is_serious) {
        addToFreq(
          getOrCreateFreqMap(subjectSeriousFreq, row.subject),
          row.marks_bucket,
          row.cnt,
        );
        const prevS = subjAccSerious.get(row.subject) ?? {
          right: 0n,
          attempted: 0n,
        };
        subjAccSerious.set(row.subject, {
          right: prevS.right + BigInt(row.sum_right ?? 0),
          attempted: prevS.attempted + BigInt(row.sum_attempted ?? 0),
        });
        subjSeriousCounts.set(
          row.subject,
          (subjSeriousCounts.get(row.subject) ?? 0) + row.cnt,
        );
      }
    }

    // Serious candidate count from already-loaded overallFreq (zero extra SQL scan!).
    let rawSeriousCount = 0;
    for (const [scoreStr, cnt] of overallFreq.entries()) {
      if (cnt > 0 && parseDecimal(scoreStr) >= seriousThreshold5) {
        rawSeriousCount += cnt;
      }
    }
    const useSeriousFilter = rawSeriousCount >= 30;
    const seriousCandidateCount = useSeriousFilter
      ? rawSeriousCount
      : rawCurves.overall.total;
    const seriousFallbackUsed = !useSeriousFilter;

    const subjectCurves: Record<string, CumulativeCurve> = {};
    for (const [subj, freq] of subjectCurveFreq.entries()) {
      subjectCurves[subj] = buildCumulativeCurve(freq);
      const activeFreq = useSeriousFilter
        ? (subjectSeriousFreq.get(subj) ?? freq)
        : freq;
      const activeAcc = useSeriousFilter
        ? (subjAccSerious.get(subj) ?? subjAccAll.get(subj))
        : subjAccAll.get(subj);
      subjectAverages[subj] = weightedMean(activeFreq);
      subjectAccuracyAverages[subj] =
        activeAcc && activeAcc.attempted > 0n
          ? formatDecimal(
              divBigIntRoundHalfUp(
                activeAcc.right * 100n * SCALE_FACTOR,
                activeAcc.attempted,
              ),
            )
          : null;
    }

    // Secondary comparison slots computed via the same O(shifts × buckets) helper.
    const secondaryNormSlots: SecondaryNormSlot[] = [];
    for (const slot of activeSlots) {
      if (
        slot.formulaSlot !== "SECONDARY_1" &&
        slot.formulaSlot !== "SECONDARY_2"
      ) {
        continue;
      }
      const cfg = slot.config as NormalizationFormulaConfig | null;
      if (!cfg) continue;
      const byShift = computeStrategyBuckets({
        cfg,
        byShiftCurves: rawCurves.byShift,
        shiftStatsByKey,
        globalStats,
        minShiftSamples: cfg.minSampleCount ?? minShiftSamples,
        maxMarks: cycle.markingScheme.maxMarks,
      });
      secondaryNormSlots.push({
        slot: slot.formulaSlot,
        label: slot.displayLabel ?? slot.presetName ?? slot.formulaSlot,
        strategyType: slot.strategyType,
        byShift,
      });
    }

    // Top 100 rankers (LIMIT 100 in Postgres — unmasked per user decision #4).
    // Fast path: when all snapshots in the cycle share a single stage (normal exam-day or post-final state),
    // read top candidates directly from score_snapshots_cycle_stage_raw_idx (~16ms vs ~1,638ms at 3 lakh rows).
    const stageChecks = await tx.execute(sql`
      SELECT
        EXISTS (SELECT 1 FROM score_snapshots WHERE exam_cycle_id = ${examCycleId}::uuid AND snapshot_stage = 'TENTATIVE' LIMIT 1) AS has_tent,
        EXISTS (SELECT 1 FROM score_snapshots WHERE exam_cycle_id = ${examCycleId}::uuid AND snapshot_stage = 'REVISED' LIMIT 1) AS has_rev,
        EXISTS (SELECT 1 FROM score_snapshots WHERE exam_cycle_id = ${examCycleId}::uuid AND snapshot_stage = 'FINAL' LIMIT 1) AS has_fin
    `);
    const sc = (Array.from(stageChecks)[0] ?? {}) as {
      has_tent?: boolean;
      has_rev?: boolean;
      has_fin?: boolean;
    };
    const stageCount =
      (sc.has_tent ? 1 : 0) + (sc.has_rev ? 1 : 0) + (sc.has_fin ? 1 : 0);
    const singleStage =
      stageCount === 1
        ? sc.has_fin
          ? "FINAL"
          : sc.has_rev
            ? "REVISED"
            : "TENTATIVE"
        : null;

    let topRows = singleStage
      ? await tx.execute(sql`
          SELECT
            s.id AS submission_id,
            s.roll_number,
            s.candidate_name,
            s.shift_key,
            s.vertical_category,
            s.horizontal_category,
            s.gender,
            COALESCE(s.region_code, '') AS region_code,
            s.paper_language,
            ss.raw_score::text AS raw_score,
            ss.normalized_score::text AS normalized_score
          FROM (
            SELECT submission_id, raw_score, normalized_score, version
            FROM score_snapshots
            WHERE exam_cycle_id = ${examCycleId}::uuid
              AND snapshot_stage = ${singleStage}::snapshot_stage
            ORDER BY raw_score DESC, submission_id ASC
            LIMIT 400
          ) ss
          INNER JOIN submissions s ON s.id = ss.submission_id
          WHERE s.is_quarantined = false
            AND s.is_verified = true
            AND NOT EXISTS (
              SELECT 1 FROM score_snapshots ss2
              WHERE ss2.exam_cycle_id = ${examCycleId}::uuid
                AND ss2.submission_id = ss.submission_id
                AND ss2.version > ss.version
            )
          ORDER BY ss.raw_score DESC, s.id ASC
          LIMIT 100
        `)
      : null;

    // Exact fallback if multi-stage cycle or if >300 top snapshot rows were quarantined/unverified/superseded.
    if (!topRows || (Array.from(topRows).length < 100 && subTotal >= 100)) {
      topRows = await tx.execute(sql`
        SELECT
          s.id AS submission_id,
          s.roll_number,
          s.candidate_name,
          s.shift_key,
          s.vertical_category,
          s.horizontal_category,
          s.gender,
          COALESCE(s.region_code, '') AS region_code,
          s.paper_language,
          ls.raw_score::text AS raw_score,
          ls.normalized_score::text AS normalized_score
        FROM submissions s
        INNER JOIN LATERAL (
          SELECT raw_score, normalized_score
          FROM score_snapshots ss
          WHERE ss.submission_id = s.id AND ss.exam_cycle_id = s.exam_cycle_id
          ORDER BY ss.version DESC
          LIMIT 1
        ) ls ON TRUE
        WHERE s.exam_cycle_id = ${examCycleId}::uuid
          AND s.is_quarantined = false
          AND s.is_verified = true
        ORDER BY ls.raw_score DESC, s.id ASC
        LIMIT 100
      `);
    }

    const topRankers = (
      Array.from(topRows) as Array<Record<string, unknown>>
    ).map((r, idx) => ({
      rank: idx + 1,
      submissionId: String(r.submission_id),
      rollNumber: String(r.roll_number),
      candidateName: String(r.candidate_name),
      shiftKey: String(r.shift_key),
      verticalCategory: String(r.vertical_category),
      horizontalCategory: String(r.horizontal_category),
      gender: String(r.gender),
      regionCode: String(r.region_code ?? ""),
      paperLanguage: String(r.paper_language),
      rawScore: String(r.raw_score),
      normalizedScore:
        typeof r.normalized_score === "string"
          ? r.normalized_score
          : (normByShift[String(r.shift_key)]?.[String(r.raw_score)] ?? null),
    }));

    const payload: StatsSnapshotPayload = {
      keyVersion: 1,
      totalVerified: rawCurves.overall.total,
      minShiftSamplesForNorm: minShiftSamples,
      overallAvgRaw: weightedMean(overallFreq),
      shiftAverages,
      shiftCounts,
      categoryAverages,
      categoryCounts,
      genderAverages,
      genderCounts,
      subjectAverages,
      subjectAccuracyAverages,
      subjectCurves,
      seriousCandidateCount,
      seriousThresholdMarks,
      seriousFallbackUsed,
      primaryFormulaLabel,
      secondaryNormSlots,
      rawCurves,
      normByShift,
      normCurves,
      shifts,
      histogramBuckets: {
        stepSize,
        byCategory: byCategoryBuckets,
        byCategoryGender: byCategoryGenderBuckets,
      },
      topRankers,
      availableShifts: Object.keys(rawCurves.byShift).sort(),
      builtAt: new Date().toISOString(),
    };

    const [latest] = await tx
      .select({ version: schema.statsSnapshots.version })
      .from(schema.statsSnapshots)
      .where(eq(schema.statsSnapshots.examCycleId, examCycleId))
      .orderBy(desc(schema.statsSnapshots.version))
      .limit(1);

    const nextVersion = (latest?.version ?? 0) + 1;
    await tx.insert(schema.statsSnapshots).values({
      examCycleId,
      version: nextVersion,
      totalVerified: payload.totalVerified,
      payload,
    });

    // Keep only the latest 5 snapshot versions per exam cycle to prevent DB bloat.
    if (nextVersion > SNAPSHOT_KEEP_VERSIONS) {
      await tx
        .delete(schema.statsSnapshots)
        .where(
          and(
            eq(schema.statsSnapshots.examCycleId, examCycleId),
            sql`${schema.statsSnapshots.version} <= ${nextVersion - SNAPSHOT_KEEP_VERSIONS}`,
          ),
        );
    }

    return {
      acquired: true as const,
      skipped: false as const,
      fingerprint,
      payload,
    };
  });

  if (!lockResult.payload) return null;
  if ("skipped" in lockResult && lockResult.skipped) {
    lastCycleRebuildAtMs.set(examCycleId, Date.now());
    return lockResult.payload;
  }

  if ("fingerprint" in lockResult && lockResult.fingerprint) {
    lastCycleFingerprint.set(examCycleId, lockResult.fingerprint);
  }
  lastCycleRebuildAtMs.set(examCycleId, Date.now());
  snapshotMemoryCache.set(examCycleId, {
    payload: lockResult.payload,
    loadedAtMs: Date.now(),
  });
  await publishCacheInvalidation(
    CACHE_INVALIDATION_CHANNELS.analytics,
    examCycleId,
  );
  return lockResult.payload;
}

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

// Keep unused SubjectScore import referenced cleanly without changing public contracts.
export type { SubjectScore };

let aggTimer: ReturnType<typeof setTimeout> | null = null;
let aggStopped = true;
let activeAggRunPromise: Promise<void> | null = null;

export interface AggregatorTickResult {
  cyclesChecked: number;
  cyclesRebuilt: number;
  dailyRunTriggered: boolean;
}

/**
 * Single-pass stats/normalization tick (shared by the long-running Bun loop
 * and serverless POST /api/internal/cron/* endpoints).
 */
export async function runStatsAggregatorTick(options?: {
  isStartup?: boolean;
  force?: boolean;
}): Promise<AggregatorTickResult> {
  recordAggregatorHeartbeat();
  const db = getDb();
  if (!db) {
    return { cyclesChecked: 0, cyclesRebuilt: 0, dailyRunTriggered: false };
  }

  const isStartup = Boolean(options?.isStartup);
  const force = Boolean(options?.force);
  let cyclesChecked = 0;
  let cyclesRebuilt = 0;
  let dailyRunTriggered = false;

  try {
    const rt = await getRuntimeSettings();
    const cycles = await db
      .select({
        id: schema.examCycles.id,
        examBody: schema.examCycles.examBody,
        name: schema.examCycles.name,
        activeNormalizationFormulaId:
          schema.examCycles.activeNormalizationFormulaId,
      })
      .from(schema.examCycles)
      .where(eq(schema.examCycles.status, "ACTIVE"));

    cyclesChecked = cycles.length;

    // Self-heal any ACTIVE cycle missing a PRIMARY normalization formula (zero admin effort).
    for (const cycle of cycles) {
      if (!cycle.activeNormalizationFormulaId) {
        await ensureCycleHasPrimaryFormula(db, cycle, null);
      }
    }

    const now = new Date();
    const dailyDue = isDailyRunDue({
      mode: rt.normScheduleMode,
      dailyRunTimeIst: rt.normDailyRunTimeIst,
      lastDailyRunDateIst: rt.normLastDailyRunDateIst,
      now,
    });

    if (force || isStartup || dailyDue) {
      for (const cycle of cycles) {
        await buildStatsSnapshot(cycle.id, { force: force || dailyDue });
        cyclesRebuilt++;
      }
      if (dailyDue) {
        dailyRunTriggered = true;
        await markDailyNormRunCompleted(getIstDateAndTime(now).dateIst);
      }
      return { cyclesChecked, cyclesRebuilt, dailyRunTriggered };
    }

    if (rt.normScheduleMode === "DAILY_SCHEDULED") {
      // Pure scheduled mode skips daytime rebuilds unless a cycle has never been built yet.
      return { cyclesChecked, cyclesRebuilt, dailyRunTriggered };
    }

    // AUTO_SMART and INTERVAL_ONLY: respect cooldown and skip idle exams via dirty fingerprint.
    const nowMs = Date.now();
    for (const cycle of cycles) {
      const lastMs = lastCycleRebuildAtMs.get(cycle.id) ?? 0;
      if (nowMs - lastMs >= rt.aggregatorIntervalMs) {
        await buildStatsSnapshot(cycle.id);
        cyclesRebuilt++;
      }
    }
  } catch (err) {
    logger.error({ err }, "Background stats aggregator cycle failed");
  }

  return { cyclesChecked, cyclesRebuilt, dailyRunTriggered };
}

export function startStatsAggregator(): (
  drainTimeoutMs?: number,
) => Promise<void> {
  if (!getDb()) {
    return async () => undefined;
  }

  aggStopped = false;

  const launchTick = (isStartup: boolean) => {
    const p = runStatsAggregatorTick({ isStartup })
      .then(() => undefined)
      .finally(() => {
        if (activeAggRunPromise === p) activeAggRunPromise = null;
        scheduleNext();
      });
    activeAggRunPromise = p;
  };

  const scheduleNext = () => {
    if (aggStopped) return;
    aggTimer = setTimeout(() => {
      launchTick(false);
    }, SCHEDULER_TICK_MS);
  };

  launchTick(true);

  logger.info(
    { tickMs: SCHEDULER_TICK_MS },
    "Background hybrid normalization scheduler started (AUTO_SMART / DAILY_SCHEDULED / INTERVAL_ONLY)",
  );

  return async (drainTimeoutMs = 15_000) => {
    aggStopped = true;
    if (aggTimer) {
      clearTimeout(aggTimer);
      aggTimer = null;
    }
    if (activeAggRunPromise) {
      await Promise.race([
        activeAggRunPromise,
        new Promise<void>((resolve) => setTimeout(resolve, drainTimeoutMs)),
      ]);
    }
  };
}
