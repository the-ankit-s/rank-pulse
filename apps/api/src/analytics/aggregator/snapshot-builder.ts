import type {
  CumulativeCurve,
  SecondaryNormSlot,
  StatsSnapshotPayload,
} from "@repo/db";
import {
  divBigIntRoundHalfUp,
  formatDecimal,
  GENDERS,
  NORMALIZED_SUBJECTS,
  type NormalizationFormulaConfig,
  parseDecimal,
  SCALE_FACTOR,
  type ShiftDifficultyRow,
  VERTICAL_CATEGORIES,
} from "@repo/shared";
import { and, desc, eq, getDb, schema, sql } from "../../lib/infra/db";
import { getRuntimeSettings } from "../../lib/settings/runtime-settings";
import {
  CACHE_INVALIDATION_CHANNELS,
  publishCacheInvalidation,
} from "../../lib/storage/cache";
import { logger } from "../../logger";
import { computeConfidenceBand } from "../../normalization/core/confidence";
import {
  addToFreq,
  buildCumulativeCurve,
  computeStrategyBuckets,
  computeWeightedShiftStats,
  getOrCreateFreqMap,
  weightedMean,
} from "./curves";
import {
  lastCycleFingerprint,
  lastCycleRebuildAtMs,
  snapshotMemoryCache,
} from "./snapshot-cache";

const SNAPSHOT_KEEP_VERSIONS = 5;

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
        normByShift[String(r.shift_key)]?.[String(r.raw_score)] ?? null,
    }));

    let sumShiftMeans5 = 0n;
    for (const sh of shifts) {
      sumShiftMeans5 += parseDecimal(sh.meanRawScore);
    }
    const overallUnweightedShiftAvgRaw =
      shifts.length > 0
        ? formatDecimal(
            divBigIntRoundHalfUp(sumShiftMeans5, BigInt(shifts.length)),
          )
        : null;
    const eligibleShiftCount = shifts.filter(
      (s) => s.candidateCount >= minShiftSamples,
    ).length;
    const totalShiftCount = shifts.length;

    const normOverallAvg = weightedMean(normOverallFreq);
    const normShiftAverages: Record<string, string> = {};
    for (const [shift, m] of normByShiftFreq.entries()) {
      const avg = weightedMean(m);
      if (avg !== null) normShiftAverages[shift] = avg;
    }
    const normCategoryAverages: Record<string, string> = {};
    for (const [cat, m] of normByCatFreq.entries()) {
      const avg = weightedMean(m);
      if (avg !== null) normCategoryAverages[cat] = avg;
    }

    const primaryFormulaMeta = primaryCfg
      ? {
          strategyType: primaryCfg.strategyType,
          tieRule:
            primaryCfg.strategyType === "equipercentile" ||
            primaryCfg.strategyType === "percentile_only"
              ? (primaryCfg.tieRule ?? "inclusive")
              : null,
          percentileDecimals:
            primaryCfg.strategyType === "equipercentile" ||
            primaryCfg.strategyType === "percentile_only"
              ? (primaryCfg.percentileDecimals ?? 7)
              : null,
          baseShiftRule:
            primaryCfg.strategyType === "equipercentile"
              ? (primaryCfg.baseShiftRule ?? "all_shifts_mean")
              : null,
          minSampleCount: minShiftSamples,
        }
      : null;

    const payload: StatsSnapshotPayload = {
      keyVersion: 1,
      totalVerified: rawCurves.overall.total,
      minShiftSamplesForNorm: minShiftSamples,
      overallAvgRaw: weightedMean(overallFreq),
      overallUnweightedShiftAvgRaw,
      eligibleShiftCount,
      totalShiftCount,
      normOverallAvg,
      normShiftAverages,
      normCategoryAverages,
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
      primaryFormulaMeta,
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
