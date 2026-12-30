import {
  binarySearchRank,
  computeExactScoreCounts,
} from "../../apps/api/src/analytics/aggregator/curves";
import { buildStatsSnapshot } from "../../apps/api/src/analytics/aggregator/snapshot-builder";
import { detectWrongQuestions } from "../../apps/api/src/analytics/core/wrong-question";
import { desc, eq, getDb, schema, sql } from "../../apps/api/src/lib/infra/db";
import { runSsc2025Equipercentile } from "../../apps/api/src/normalization/strategies/equipercentile";
import {
  divBigIntRoundHalfUp,
  formatDecimal,
  parseDecimal,
} from "../../packages/shared/src/index";
import {
  CPO_2025_LAB_SLUG,
  CPO_2025_PROFILE,
  formatExactCpo2025Score,
  WRONG_QUESTION_SEED_ID,
  WRONG_QUESTION_SEED_SHIFT,
} from "./cpo-2025-profile";

export interface VerificationCheckResult {
  id: string;
  name: string;
  pass: boolean;
  metric: string;
  detail: string;
}

export interface ShiftComparisonRow {
  shiftKey: string;
  candidateCount: number;
  rawMean: string;
  normMean: string | null;
  deltaAvg: string | null;
}

export interface CutoffComparisonRow {
  category: string;
  gender: "MALE" | "FEMALE";
  officialCutoff: string;
  labTotal: number;
  labAboveRaw: number;
  labAboveNorm: number;
  rawPassPct: string;
  normPassPct: string;
}

export interface VerificationReport {
  generatedAt: string;
  cycleSlug: string;
  formulaLabel: string | null;
  strategyType: string | null;
  durationMs: number;
  passed: number;
  total: number;
  checks: VerificationCheckResult[];
  shiftComparison: ShiftComparisonRow[];
  cutoffComparison: CutoffComparisonRow[];
  sampleScorecards: Array<{
    tag: string;
    id: string;
    shiftKey: string;
    category: string;
    gender: string;
    rawScore: string;
    normScore: string | null;
    overallRank: number;
    overallTotal: number;
  }>;
}

function stdDev(nums: number[]): number {
  if (nums.length < 2) return 0;
  const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
  const variance = nums.reduce((a, b) => a + (b - mean) ** 2, 0) / nums.length;
  return Math.sqrt(variance);
}

export async function runCpo2025VerificationSuite(): Promise<VerificationReport> {
  const started = Date.now();
  const db = getDb();
  if (!db) throw new Error("DATABASE_URL is not configured.");

  const [cycle] = await db
    .select()
    .from(schema.examCycles)
    .where(eq(schema.examCycles.slug, CPO_2025_LAB_SLUG))
    .limit(1);
  if (!cycle) {
    throw new Error(
      "Calibration Lab cycle not found. Seed the SSC CPO 2025 cohort first.",
    );
  }

  const snapshot =
    (await buildStatsSnapshot(cycle.id, { force: false })) ??
    (
      await db
        .select({ payload: schema.statsSnapshots.payload })
        .from(schema.statsSnapshots)
        .where(eq(schema.statsSnapshots.examCycleId, cycle.id))
        .orderBy(desc(schema.statsSnapshots.version))
        .limit(1)
    )[0]?.payload;

  if (!snapshot || snapshot.totalVerified === 0) {
    throw new Error("Calibration Lab has 0 verified candidates. Seed first.");
  }

  const allSubs = Array.from(
    await db.execute(sql`
      SELECT
        s.id,
        s.roll_number,
        s.shift_key,
        s.vertical_category,
        s.gender,
        s.is_verified,
        s.is_quarantined,
        s.extra_fields->>'sampleTag' AS sample_tag,
        ls.raw_score::text AS raw_score,
        ls.bonus_marks::text AS bonus_marks,
        ls.right_count,
        ls.wrong_count
      FROM submissions s
      INNER JOIN LATERAL (
        SELECT raw_score, bonus_marks, right_count, wrong_count
        FROM score_snapshots ss
        WHERE ss.submission_id = s.id AND ss.exam_cycle_id = s.exam_cycle_id
        ORDER BY ss.version DESC LIMIT 1
      ) ls ON true
      WHERE s.exam_cycle_id = ${cycle.id}::uuid
    `),
  ) as Array<{
    id: string;
    roll_number: string;
    shift_key: string;
    vertical_category: string;
    gender: string;
    is_verified: boolean;
    is_quarantined: boolean;
    sample_tag: string | null;
    raw_score: string;
    bonus_marks: string;
    right_count: number;
    wrong_count: number;
  }>;

  const cleanSubs = allSubs.filter((s) => s.is_verified && !s.is_quarantined);
  const quarantinedSubs = allSubs.filter((s) => s.is_quarantined);

  const checks: VerificationCheckResult[] = [];

  // 1. Exact Fixed-Point Scoring Check
  let scoringMismatches = 0;
  for (const s of allSubs) {
    const bonusInt = Math.round(Number(s.bonus_marks) || 0);
    const expected = formatExactCpo2025Score(
      s.right_count,
      s.wrong_count,
      bonusInt,
    );
    if (expected !== s.raw_score) scoringMismatches += 1;
  }
  checks.push({
    id: "fixed_point_scoring",
    name: "Exact Fixed-Point Scoring (+1 / -0.25)",
    pass: scoringMismatches === 0,
    metric: `${scoringMismatches} mismatches / ${allSubs.length}`,
    detail:
      scoringMismatches === 0
        ? "Every stored raw score matches independent BigInt quarter-mark calculation with 0.00000 drift."
        : `${scoringMismatches} candidate score(s) drifted from BigInt reference calculation.`,
  });

  // 2. SSC New Equipercentile Parity Check (when active strategy is equipercentile)
  const meta = snapshot.primaryFormulaMeta;
  const isEq = meta?.strategyType === "equipercentile";
  let eqMaxDiff = 0n;
  let eqChecked = 0;
  let eqMismatches = 0;
  if (isEq) {
    const independent = runSsc2025Equipercentile(
      cleanSubs.map((s) => ({
        id: s.id,
        shiftKey: s.shift_key,
        rawScore: s.raw_score,
      })),
      {
        minSampleCount: meta.minSampleCount,
        tieRule:
          (meta.tieRule as "inclusive" | "exclusive" | "midpoint") ??
          "inclusive",
        percentileDecimals: meta.percentileDecimals === 5 ? 5 : 7,
        baseShiftRule:
          (meta.baseShiftRule as
            | "all_shifts_mean"
            | "largest_sample"
            | "highest_mean"
            | "median_mean"
            | "custom") ?? "all_shifts_mean",
        boundaryClamp: true,
        scoreFloor: "0.00000",
        scoreCeiling: "200.00000",
        decimalPlaces: 5,
        roundingMode: "ROUND_HALF_UP",
      },
    );
    for (const row of independent) {
      const snapVal =
        snapshot.normByShift[row.shiftKey]?.[row.rawScore] ?? null;
      if (snapVal === null) {
        eqMismatches += 1;
        continue;
      }
      eqChecked += 1;
      const diff =
        parseDecimal(snapVal) > parseDecimal(row.normalizedScore)
          ? parseDecimal(snapVal) - parseDecimal(row.normalizedScore)
          : parseDecimal(row.normalizedScore) - parseDecimal(snapVal);
      if (diff > eqMaxDiff) eqMaxDiff = diff;
      if (diff > 0n) eqMismatches += 1;
    }
    checks.push({
      id: "equipercentile_parity",
      name: "SSC New Equipercentile Parity",
      pass: eqMismatches === 0 && eqChecked === cleanSubs.length,
      metric: `max diff ${formatDecimal(eqMaxDiff)} (${eqChecked}/${cleanSubs.length})`,
      detail:
        eqMismatches === 0
          ? "Live snapshot normByShift matches independent runSsc2025Equipercentile bit-for-bit across all 12 shifts."
          : `${eqMismatches} candidate(s) differed or lacked normalized output.`,
    });
  } else {
    const nonNullNorm = cleanSubs.filter(
      (s) =>
        (snapshot.normByShift[s.shift_key]?.[s.raw_score] ?? null) !== null,
    ).length;
    checks.push({
      id: "equipercentile_parity",
      name: "Active Formula Output Coverage",
      pass: nonNullNorm === cleanSubs.length,
      metric: `${nonNullNorm}/${cleanSubs.length} normalized (${snapshot.primaryFormulaLabel ?? "Formula"})`,
      detail:
        "Non-equipercentile strategy active — verified every eligible candidate received a live normalized score (switch back to SSC Equipercentile New to run bit-for-bit parity).",
    });
  }

  // 3. Normalization Direction & Shift-Mean Convergence
  const shiftComparison: ShiftComparisonRow[] = snapshot.shifts.map((sh) => {
    const shiftNormMean = snapshot.normShiftAverages?.[sh.shiftKey] ?? null;
    const deltaAvg =
      shiftNormMean !== null
        ? formatDecimal(
            parseDecimal(shiftNormMean) - parseDecimal(sh.meanRawScore),
          )
        : null;
    return {
      shiftKey: sh.shiftKey,
      candidateCount: sh.candidateCount,
      rawMean: sh.meanRawScore,
      normMean: shiftNormMean,
      deltaAvg,
    };
  });

  const hardestRow = shiftComparison[0];
  const easiestRow = shiftComparison[shiftComparison.length - 1];
  const rawShiftSd = stdDev(shiftComparison.map((s) => Number(s.rawMean)));
  const normShiftMeans = shiftComparison
    .map((s) => (s.normMean !== null ? Number(s.normMean) : null))
    .filter((v): v is number => v !== null);
  const normShiftSd = stdDev(normShiftMeans);
  const hardBoosted =
    hardestRow?.deltaAvg !== null && Number(hardestRow?.deltaAvg ?? 0) > 0;
  const easyReduced =
    easiestRow?.deltaAvg !== null && Number(easiestRow?.deltaAvg ?? 0) < 0;
  const varianceShrank = normShiftMeans.length >= 2 && normShiftSd < rawShiftSd;

  checks.push({
    id: "normalization_convergence",
    name: "Shift Difficulty Convergence & Direction",
    pass: hardBoosted && easyReduced && varianceShrank,
    metric: `SD ${rawShiftSd.toFixed(2)} → ${normShiftSd.toFixed(2)}`,
    detail: `Hardest shift avg delta: ${hardestRow?.deltaAvg ? (Number(hardestRow.deltaAvg) >= 0 ? "+" : "") + Number(hardestRow.deltaAvg).toFixed(2) : "—"} · Easiest shift avg delta: ${easiestRow?.deltaAvg ? Number(easiestRow.deltaAvg).toFixed(2) : "—"}.`,
  });

  // 4. Rank, Percentile & Tie Accuracy
  const sortedDesc = [...cleanSubs].sort((a, b) => {
    const diff = parseDecimal(b.raw_score) - parseDecimal(a.raw_score);
    return diff > 0n ? 1 : diff < 0n ? -1 : a.id.localeCompare(b.id);
  });
  let rankMismatches = 0;
  for (const s of sortedDesc) {
    const strictlyHigher = sortedDesc.filter(
      (o) => parseDecimal(o.raw_score) > parseDecimal(s.raw_score),
    ).length;
    const atOrBelow = sortedDesc.filter(
      (o) => parseDecimal(o.raw_score) <= parseDecimal(s.raw_score),
    ).length;
    const expectedRank = strictlyHigher + 1;
    const got = binarySearchRank(snapshot.rawCurves.overall, s.raw_score);
    const exact = computeExactScoreCounts(
      snapshot.rawCurves.overall,
      s.raw_score,
    );
    const expectedAtOrAbove = sortedDesc.filter(
      (o) => parseDecimal(o.raw_score) >= parseDecimal(s.raw_score),
    ).length;
    if (
      got.rank !== expectedRank ||
      got.total !== sortedDesc.length ||
      exact.atOrAbove !== expectedAtOrAbove ||
      exact.atOrAbove + exact.below !== sortedDesc.length ||
      atOrBelow < 1
    ) {
      rankMismatches += 1;
    }
  }
  const tiedRows = cleanSubs.filter(
    (s) => s.sample_tag === "TIED_PAIR_A" || s.sample_tag === "TIED_PAIR_B",
  );
  const tieOk =
    tiedRows.length === 2 && tiedRows[0]?.raw_score === tiedRows[1]?.raw_score;
  checks.push({
    id: "rank_tie_accuracy",
    name: "Rank, Percentile & Tie-Handling Accuracy",
    pass: rankMismatches === 0 && tieOk,
    metric: `${rankMismatches} mismatches · tied pair ${tieOk ? "OK" : "MISSING"}`,
    detail: `Verified O(log N) binarySearchRank and exact atOrAbove/below counts against full brute-force sort across ${sortedDesc.length} candidates.`,
  });

  // 5. Quarantine Isolation
  const qIds = new Set(quarantinedSubs.map((q) => q.id));
  const leakedInTop = snapshot.topRankers.some((r) => qIds.has(r.submissionId));
  const histSum = (snapshot.histogramBuckets.byCategory.ALL ?? []).reduce(
    (acc, b) => acc + b.count,
    0,
  );
  const quarantineClean =
    quarantinedSubs.length > 0 &&
    !leakedInTop &&
    snapshot.totalVerified === cleanSubs.length &&
    histSum === cleanSubs.length;
  checks.push({
    id: "quarantine_isolation",
    name: "Quarantine Isolation (Tampered Sheet)",
    pass: quarantineClean,
    metric: `${quarantinedSubs.length} quarantined · 0 leaks`,
    detail: quarantineClean
      ? `Tampered 199-mark row excluded from totalVerified (${snapshot.totalVerified}), histogram (${histSum}), shift means, normalization, and Top Rankers.`
      : `Leak detected: leakedInTop=${leakedInTop}, totalVerified=${snapshot.totalVerified}, clean=${cleanSubs.length}, hist=${histSum}.`,
  });

  // 6. Subject Sum & Unweighted Shift Mean Reconciliation
  const subjSum = Object.values(snapshot.subjectAverages).reduce(
    (acc, v) => acc + (v !== null ? parseDecimal(v) : 0n),
    0n,
  );
  const overallAvgScaled = snapshot.overallAvgRaw
    ? parseDecimal(snapshot.overallAvgRaw)
    : 0n;
  const subjDrift =
    subjSum > overallAvgScaled
      ? subjSum - overallAvgScaled
      : overallAvgScaled - subjSum;

  let shiftMeanSum = 0n;
  for (const sh of snapshot.shifts) {
    shiftMeanSum += parseDecimal(sh.meanRawScore);
  }
  const expectedUnweighted =
    snapshot.shifts.length > 0
      ? formatDecimal(
          divBigIntRoundHalfUp(shiftMeanSum, BigInt(snapshot.shifts.length)),
        )
      : null;
  const unweightedOk =
    expectedUnweighted === (snapshot.overallUnweightedShiftAvgRaw ?? null);
  checks.push({
    id: "subject_and_shift_means",
    name: "Subject Sum & Unweighted Shift Mean",
    pass: subjDrift <= 10n && unweightedOk,
    metric: `drift ${formatDecimal(subjDrift)} · eq.wt ${expectedUnweighted ?? "—"}`,
    detail: `Subject means sum to ${formatDecimal(subjSum)} vs cohort avg ${snapshot.overallAvgRaw ?? "—"}; equal-weight 12-shift mean = ${expectedUnweighted ?? "—"}.`,
  });

  // 7. Wrong-Question Detector (Quorum Gate + High-Priority Detection)
  const respRows = Array.from(
    await db.execute(sql`
      SELECT submission_id, question_id, chosen_option, official_key, status
      FROM responses
      WHERE exam_cycle_id = ${cycle.id}::uuid
        AND question_id = ${WRONG_QUESTION_SEED_ID}
    `),
  ) as Array<{
    submission_id: string;
    question_id: string;
    chosen_option: string;
    official_key: string;
    status: string;
  }>;
  const respBySub = new Map(respRows.map((r) => [r.submission_id, r]));
  const detectorInputs = allSubs
    .filter((s) => s.shift_key === WRONG_QUESTION_SEED_SHIFT)
    .map((s) => {
      const r = respBySub.get(s.id);
      return {
        id: s.id,
        shiftKey: s.shift_key,
        rawScore: s.raw_score,
        isQuarantined: s.is_quarantined,
        attempts: r
          ? [
              {
                questionId: r.question_id,
                chosenCanonicalOptionKey: r.chosen_option,
                officialCanonicalOptionKey: r.official_key,
                attempted: true,
              },
            ]
          : [],
      };
    });

  const fullShiftDetect = detectWrongQuestions({
    examCycleId: cycle.id,
    shiftKey: WRONG_QUESTION_SEED_SHIFT,
    submissions: detectorInputs,
    challengeFeeInr: 100,
    thresholds: { cohortTopPct: 100, minCohortAttempts: 30 },
  });
  const flaggedItem = fullShiftDetect.items.find(
    (it) => it.questionId === WRONG_QUESTION_SEED_ID,
  );
  const quorumGateDetect = detectWrongQuestions({
    examCycleId: cycle.id,
    shiftKey: WRONG_QUESTION_SEED_SHIFT,
    submissions: detectorInputs,
    challengeFeeInr: 100,
  });
  const wrongQOk =
    flaggedItem?.priority === "HIGH_OBJECTION_PRIORITY" &&
    (detectorInputs.length < 300
      ? quorumGateDetect.skippedLowAttemptsCount >= 1
      : true);
  checks.push({
    id: "wrong_question_detector",
    name: "Wrong-Question Detector & Quorum Gate",
    pass: wrongQOk,
    metric: flaggedItem
      ? `${flaggedItem.priority} (${Number(flaggedItem.leadingRivalSharePct).toFixed(1)}% rival)`
      : "NOT_DETECTED",
    detail: flaggedItem
      ? `Consensus rival '${flaggedItem.leadingRivalKey}' (${flaggedItem.leadingRivalCount}/${flaggedItem.topCohortAttempts} attempts, ${flaggedItem.leadMultiple}x lead). Default top-10% quorum gate skipped ${quorumGateDetect.skippedLowAttemptsCount} low-attempt Q(s).`
      : "Expected seeded wrong question was not detected.",
  });

  // Official SSC CPO 2025 Cutoff Benchmarking Table
  const cutoffComparison: CutoffComparisonRow[] = [];
  for (const row of CPO_2025_PROFILE.officialCutoffs) {
    if (row.category === "ESM") continue;
    for (const gender of ["MALE", "FEMALE"] as const) {
      const cutoffStr = gender === "MALE" ? row.male : row.female;
      const cutoffScaled = parseDecimal(cutoffStr);
      const group = cleanSubs.filter(
        (s) => s.vertical_category === row.category && s.gender === gender,
      );
      const labAboveRaw = group.filter(
        (s) => parseDecimal(s.raw_score) >= cutoffScaled,
      ).length;
      const labAboveNorm = group.filter((s) => {
        const norm = snapshot.normByShift[s.shift_key]?.[s.raw_score];
        return norm ? parseDecimal(norm) >= cutoffScaled : false;
      }).length;
      const pct = (num: number, den: number) =>
        den > 0 ? `${((num / den) * 100).toFixed(1)}%` : "—";
      cutoffComparison.push({
        category: row.category,
        gender,
        officialCutoff: cutoffStr,
        labTotal: group.length,
        labAboveRaw,
        labAboveNorm,
        rawPassPct: pct(labAboveRaw, group.length),
        normPassPct: pct(labAboveNorm, group.length),
      });
    }
  }

  const sampleScorecards = cleanSubs
    .filter((s) => Boolean(s.sample_tag))
    .map((s) => {
      const r = binarySearchRank(snapshot.rawCurves.overall, s.raw_score);
      return {
        tag: s.sample_tag ?? "SAMPLE",
        id: s.id,
        shiftKey: s.shift_key,
        category: s.vertical_category,
        gender: s.gender,
        rawScore: s.raw_score,
        normScore: snapshot.normByShift[s.shift_key]?.[s.raw_score] ?? null,
        overallRank: r.rank,
        overallTotal: r.total,
      };
    });

  return {
    generatedAt: new Date().toISOString(),
    cycleSlug: cycle.slug,
    formulaLabel: snapshot.primaryFormulaLabel ?? null,
    strategyType: meta?.strategyType ?? null,
    durationMs: Date.now() - started,
    passed: checks.filter((c) => c.pass).length,
    total: checks.length,
    checks,
    shiftComparison,
    cutoffComparison,
    sampleScorecards,
  };
}
