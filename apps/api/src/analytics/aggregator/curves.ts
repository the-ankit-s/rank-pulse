import type { CumulativeCurve } from "@repo/db";
import {
  divBigIntRoundHalfUp,
  formatDecimal,
  fromInternalRoundHalfUp,
  INTERNAL_SCALE,
  mulDecimalScaled,
  type NormalizationFormulaConfig,
  parseDecimal,
  SCALE_FACTOR,
  sqrtDecimalScaled,
  subDecimal,
  toInternal,
} from "@repo/shared";
import { evaluateSingleStrategyCase } from "../../normalization/strategies/dispatch";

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
