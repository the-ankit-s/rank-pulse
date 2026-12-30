import {
  divBigIntRoundHalfUp,
  formatDecimal,
  fromInternalRoundHalfUp,
  INTERNAL_SCALE,
  mulDecimalScaled,
  parseDecimal,
  SCALE_FACTOR,
  type ShiftDifficultyRow,
  sqrtDecimalScaled,
  subDecimal,
  toInternal,
} from "@repo/shared";
import { computeConfidenceBand } from "../../normalization/core/confidence";

export interface ShiftScoreInput {
  shiftKey: string;
  rawScore: string;
  isQuarantined?: boolean;
}

export function computeMeanAndSd(scores5: bigint[]): {
  mean5: bigint;
  sd5: bigint;
  topCohortMean5: bigint;
} {
  const n = scores5.length;
  if (n === 0) return { mean5: 0n, sd5: 0n, topCohortMean5: 0n };

  let sum = 0n;
  for (const s of scores5) sum += s;
  const mean5 = divBigIntRoundHalfUp(sum, BigInt(n));

  if (n < 2) {
    return { mean5, sd5: 0n, topCohortMean5: mean5 };
  }

  // Compute population variance in 10-decimal internal scale to prevent intermediate drift.
  const mean10 = toInternal(mean5);
  let sumSq10 = 0n;
  for (const s of scores5) {
    const diff10 = subDecimal(toInternal(s), mean10);
    sumSq10 += mulDecimalScaled(diff10, diff10, INTERNAL_SCALE);
  }
  const variance10 = divBigIntRoundHalfUp(sumSq10, BigInt(n));
  const sd10 = sqrtDecimalScaled(variance10, INTERNAL_SCALE);
  const sd5 = fromInternalRoundHalfUp(sd10);

  // Top 0.1% cohort mean (at least top 1 candidate)
  const sortedDesc = [...scores5].sort((a, b) => (a > b ? -1 : a < b ? 1 : 0));
  const topCount = Math.max(1, Math.ceil(n * 0.001));
  let topSum = 0n;
  for (let i = 0; i < topCount; i++) {
    topSum += sortedDesc[i] ?? 0n;
  }
  const topCohortMean5 = divBigIntRoundHalfUp(topSum, BigInt(topCount));

  return { mean5, sd5, topCohortMean5 };
}

/**
 * Computes shift aggregates and orders shifts from hardest (lowest mean)
 * to easiest (highest mean). Strictly excludes quarantined submissions.
 */
export function computeShiftDifficulty(
  rows: ShiftScoreInput[],
  options?: { minSampleCount?: number; confidenceZ?: string },
): ShiftDifficultyRow[] {
  const minSample = options?.minSampleCount ?? 30;
  const confidenceZ = options?.confidenceZ ?? "1.96000";

  const byShift = new Map<string, bigint[]>();
  for (const row of rows) {
    if (row.isQuarantined) continue;
    const score5 = parseDecimal(row.rawScore);
    const list = byShift.get(row.shiftKey) ?? [];
    list.push(score5);
    byShift.set(row.shiftKey, list);
  }

  const summaries = [...byShift.entries()].map(([shiftKey, scores]) => {
    const { mean5, sd5, topCohortMean5 } = computeMeanAndSd(scores);
    const meanStr = formatDecimal(mean5);
    const sdStr = formatDecimal(sd5);
    return {
      shiftKey,
      candidateCount: scores.length,
      mean5,
      meanRawScore: meanStr,
      sdRawScore: sdStr,
      topCohortMean: formatDecimal(topCohortMean5),
      lowSample: scores.length < minSample,
      confidenceBand: computeConfidenceBand({
        midScore: meanStr,
        sd: sdStr,
        sampleCount: scores.length,
        minSampleCount: minSample,
        zScore: confidenceZ,
      }),
    };
  });

  // Order hardest (lowest mean) -> easiest (highest mean)
  summaries.sort((a, b) =>
    a.mean5 < b.mean5
      ? -1
      : a.mean5 > b.mean5
        ? 1
        : a.shiftKey.localeCompare(b.shiftKey),
  );

  return summaries.map(({ mean5: _mean5, ...row }, idx) => ({
    ...row,
    difficultyRank: idx + 1,
  }));
}

export function computeGlobalStats(rows: ShiftScoreInput[]): {
  totalCount: number;
  globalMean: string;
  globalSd: string;
  globalTopMean: string;
  scaleFactor: bigint;
} {
  const cleanScores = rows
    .filter((r) => !r.isQuarantined)
    .map((r) => parseDecimal(r.rawScore));
  const { mean5, sd5, topCohortMean5 } = computeMeanAndSd(cleanScores);
  return {
    totalCount: cleanScores.length,
    globalMean: formatDecimal(mean5),
    globalSd: formatDecimal(sd5),
    globalTopMean: formatDecimal(topCohortMean5),
    scaleFactor: SCALE_FACTOR,
  };
}
