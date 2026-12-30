import type { CumulativeCurve } from "@repo/db";
import {
  addDecimal,
  clampDecimal,
  divBigIntRoundHalfUp,
  divDecimalScaled,
  type EquipercentileTieRule,
  formatDecimal,
  fromInternalRoundHalfUp,
  fromInternalWithRounding,
  INTERNAL_PLACES,
  INTERNAL_SCALE,
  mulDecimalScaled,
  type NormalizationFormulaConfig,
  parseDecimal,
  roundDecimalScaled,
  SCALE_FACTOR,
  sqrtDecimalScaled,
  subDecimal,
  toInternal,
} from "@repo/shared";
import { evaluateSingleStrategyCase } from "../../normalization/strategies/dispatch";
import {
  formatPercentileAtPlaces,
  interpolateShiftScore,
  type ShiftCurvePoint,
} from "../../normalization/strategies/equipercentile";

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

  // Equipercentile (single source of truth with runSsc2025Equipercentile).
  const eqCfg = cfg?.strategyType === "equipercentile" ? cfg : null;
  const tieRule: EquipercentileTieRule = eqCfg?.tieRule ?? "inclusive";
  const baseShiftRule = eqCfg?.baseShiftRule ?? "all_shifts_mean";
  const boundaryClamp = eqCfg?.boundaryClamp ?? true;
  const mode = eqCfg?.roundingMode ?? "ROUND_HALF_UP";
  const decimalPlaces = Math.max(0, Math.min(5, eqCfg?.decimalPlaces ?? 5));
  const floor5 =
    eqCfg?.scoreFloor != null ? parseDecimal(eqCfg.scoreFloor) : null;
  const ceiling5 =
    eqCfg?.scoreCeiling != null ? parseDecimal(eqCfg.scoreCeiling) : null;

  const buildCurvePoints = (curve: CumulativeCurve): ShiftCurvePoint[] => {
    const n = BigInt(curve.total);
    if (n === 0n) return [];
    const parsedScores = getParsedCurveScores(curve);
    const pts: ShiftCurvePoint[] = [];
    for (let i = 0; i < curve.scores.length; i++) {
      const prevC = i === 0 ? 0 : (curve.cumCounts[i - 1] ?? 0);
      const currC = curve.cumCounts[i] ?? 0;
      const tieCount = BigInt(currC - prevC);
      const belowCount = BigInt(prevC);
      let p10: bigint;
      if (tieRule === "exclusive") {
        p10 = divDecimalScaled(
          belowCount * INTERNAL_SCALE,
          n * INTERNAL_SCALE,
          INTERNAL_SCALE,
        );
      } else if (tieRule === "midpoint") {
        p10 = divDecimalScaled(
          (belowCount * 2n + tieCount) * INTERNAL_SCALE,
          n * 2n * INTERNAL_SCALE,
          INTERNAL_SCALE,
        );
      } else {
        // inclusive (SSC June 2025 PDF): P = m / N where m = count(score <= T)
        p10 = divDecimalScaled(
          BigInt(currC) * INTERNAL_SCALE,
          n * INTERNAL_SCALE,
          INTERNAL_SCALE,
        );
      }
      pts.push({
        percentile10: p10,
        score10: toInternal(parsedScores[i] as bigint),
      });
    }
    return pts.sort((a, b) =>
      a.percentile10 < b.percentile10
        ? -1
        : a.percentile10 > b.percentile10
          ? 1
          : 0,
    );
  };

  const eligiblePointsByShift = new Map<string, ShiftCurvePoint[]>();
  for (const [shiftKey, curve] of eligibleEntries) {
    eligiblePointsByShift.set(shiftKey, buildCurvePoints(curve));
  }

  let anchorShiftKey: string | null = null;
  let referenceEntries = eligibleEntries;
  if (eligibleEntries.length > 0 && baseShiftRule !== "all_shifts_mean") {
    if (baseShiftRule === "largest_sample") {
      const best = [...eligibleEntries].sort(
        (a, b) => b[1].total - a[1].total,
      )[0];
      if (best) {
        anchorShiftKey = best[0];
        referenceEntries = [best];
      }
    } else if (baseShiftRule === "highest_mean") {
      const best = [...eligibleEntries].sort((a, b) => {
        const am = shiftStatsByKey.get(a[0])?.mean5 ?? 0n;
        const bm = shiftStatsByKey.get(b[0])?.mean5 ?? 0n;
        return bm > am ? 1 : bm < am ? -1 : a[0].localeCompare(b[0]);
      })[0];
      if (best) {
        anchorShiftKey = best[0];
        referenceEntries = [best];
      }
    } else if (baseShiftRule === "median_mean") {
      const sorted = [...eligibleEntries].sort((a, b) => {
        const am = shiftStatsByKey.get(a[0])?.mean5 ?? 0n;
        const bm = shiftStatsByKey.get(b[0])?.mean5 ?? 0n;
        return am < bm ? -1 : am > bm ? 1 : a[0].localeCompare(b[0]);
      });
      const mid = sorted[Math.floor(sorted.length / 2)];
      if (mid) {
        anchorShiftKey = mid[0];
        referenceEntries = [mid];
      }
    } else if (
      baseShiftRule === "custom" &&
      eqCfg?.customBaseShiftKey &&
      eligiblePointsByShift.has(eqCfg.customBaseShiftKey)
    ) {
      const match = eligibleEntries.find(
        ([k]) => k === eqCfg.customBaseShiftKey,
      );
      if (match) {
        anchorShiftKey = match[0];
        referenceEntries = [match];
      }
    }
  }

  // Multi-shift all_shifts_mean requires at least 2 eligible shifts; 1 shift alone would just echo rawScore.
  const insufficientShifts =
    referenceEntries.length === 0 ||
    (baseShiftRule === "all_shifts_mean" && referenceEntries.length < 2);

  for (const [shift, curve] of Object.entries(byShiftCurves)) {
    if (curve.total < minShiftSamples || insufficientShifts) {
      result[shift] = null;
      continue;
    }
    const lk: Record<string, string> = {};
    const parsedScores = getParsedCurveScores(curve);
    const ownPoints =
      eligiblePointsByShift.get(shift) ?? buildCurvePoints(curve);
    const refCount = BigInt(referenceEntries.length);

    for (let i = 0; i < curve.scores.length; i++) {
      const scoreStr = curve.scores[i] as string;
      const raw5 = parsedScores[i] as bigint;
      const targetP10 = ownPoints[i]?.percentile10 ?? 0n;
      let result10 = 0n;

      if (anchorShiftKey && baseShiftRule !== "all_shifts_mean") {
        if (anchorShiftKey === shift) {
          result10 = toInternal(raw5);
        } else {
          const anchorPts = eligiblePointsByShift.get(anchorShiftKey);
          result10 = anchorPts
            ? interpolateShiftScore(anchorPts, targetP10, boundaryClamp).score10
            : toInternal(raw5);
        }
      } else {
        let sum10 = 0n;
        for (const [refShift] of referenceEntries) {
          if (refShift === shift) {
            sum10 = addDecimal(sum10, toInternal(raw5));
          } else {
            const refPts = eligiblePointsByShift.get(refShift);
            if (!refPts) continue;
            sum10 = addDecimal(
              sum10,
              interpolateShiftScore(refPts, targetP10, boundaryClamp).score10,
            );
          }
        }
        result10 = divDecimalScaled(
          sum10,
          refCount * INTERNAL_SCALE,
          INTERNAL_SCALE,
        );
      }

      const roundedInternal =
        decimalPlaces < 5
          ? roundDecimalScaled(result10, INTERNAL_PLACES, decimalPlaces, mode)
          : result10;
      let normalized5 = fromInternalWithRounding(roundedInternal, mode);
      if (floor5 !== null && ceiling5 !== null) {
        normalized5 = clampDecimal(normalized5, floor5, ceiling5);
      } else if (floor5 !== null && normalized5 < floor5) {
        normalized5 = floor5;
      } else if (ceiling5 !== null && normalized5 > ceiling5) {
        normalized5 = ceiling5;
      }
      lk[scoreStr] = formatDecimal(normalized5);
    }
    result[shift] = lk;
  }
  return result;
}

const parsedScoreCache = new WeakMap<CumulativeCurve, bigint[]>();

function getParsedCurveScores(curve: CumulativeCurve): bigint[] {
  let cached = parsedScoreCache.get(curve);
  if (!cached) {
    cached = curve.scores.map((s) => parseDecimal(s));
    parsedScoreCache.set(curve, cached);
  }
  return cached;
}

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

export function weightedMean(freqMap: Map<string, number>): string | null {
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

export function computeExactScoreCounts(
  curve: CumulativeCurve | undefined,
  targetScoreStr: string,
): { atOrAbove: number; below: number; exact: number; total: number } {
  if (!curve || curve.total <= 0 || curve.scores.length === 0) {
    return { atOrAbove: 0, below: 0, exact: 0, total: 0 };
  }
  const parsedScores = getParsedCurveScores(curve);
  const target = parseDecimal(targetScoreStr);
  let lo = 0;
  let hi = parsedScores.length - 1;
  let ltIdx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if ((parsedScores[mid] as bigint) < target) {
      ltIdx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  const below = ltIdx >= 0 ? (curve.cumCounts[ltIdx] ?? 0) : 0;
  const nextScore = parsedScores[ltIdx + 1];
  const exact =
    nextScore === target ? (curve.cumCounts[ltIdx + 1] ?? 0) - below : 0;
  return {
    atOrAbove: Math.max(0, curve.total - below),
    below,
    exact,
    total: curve.total,
  };
}

export function computeInclusivePercentileFormatted(
  curve: CumulativeCurve | undefined,
  targetScoreStr: string,
  places: 5 | 7 = 7,
): string | null {
  if (!curve || curve.total <= 0 || curve.scores.length === 0) return null;
  const parsedScores = getParsedCurveScores(curve);
  const target = parseDecimal(targetScoreStr);
  let lo = 0;
  let hi = parsedScores.length - 1;
  let foundIdx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if ((parsedScores[mid] as bigint) <= target) {
      foundIdx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  const atOrBelow = foundIdx >= 0 ? (curve.cumCounts[foundIdx] ?? 0) : 0;
  const p10 = divDecimalScaled(
    BigInt(atOrBelow) * INTERNAL_SCALE,
    BigInt(curve.total) * INTERNAL_SCALE,
    INTERNAL_SCALE,
  );
  return formatPercentileAtPlaces(p10, places, "ROUND_HALF_UP");
}

export function addToFreq(
  map: Map<string, number>,
  score: string,
  delta: number,
) {
  map.set(score, (map.get(score) ?? 0) + delta);
}

export function getOrCreateFreqMap(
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

export function computeWeightedShiftStats(freq: Map<string, number>): {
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
