import {
  divBigIntRoundHalfUp,
  type ExpectedAttendanceRow,
  parseDecimal,
  SCALE_FACTOR,
  type VerticalCategory,
} from "@repo/shared";

export interface ProjectionCandidate {
  id: string;
  shiftKey: string;
  verticalCategory: VerticalCategory;
  score: string;
  isQuarantined?: boolean;
}

export interface RankProjectionResult {
  candidateId: string;
  uploadedRank: number;
  uploadedTotal: number;
  projectedOverallRankMin: number;
  projectedOverallRankMax: number;
  projectedTotalAttendance: number;
  hasAttendanceWeights: boolean;
}

/**
 * Weights submitted counts against admin-maintained expected attendance tables
 * (by shift + vertical category) to estimate overall rank range.
 */
export function projectOverallRankRange(
  candidateId: string,
  candidates: ProjectionCandidate[],
  attendanceRows: ExpectedAttendanceRow[],
): RankProjectionResult {
  const clean = candidates.filter((c) => !c.isQuarantined);
  const target = clean.find((c) => c.id === candidateId);
  if (!target) {
    throw new Error(`Candidate "${candidateId}" not found in clean pool`);
  }

  const targetScore = parseDecimal(target.score);
  const uploadedAbove = clean.filter(
    (c) => parseDecimal(c.score) > targetScore,
  ).length;
  const uploadedRank = uploadedAbove + 1;

  if (attendanceRows.length === 0) {
    return {
      candidateId,
      uploadedRank,
      uploadedTotal: clean.length,
      projectedOverallRankMin: uploadedRank,
      projectedOverallRankMax: uploadedRank,
      projectedTotalAttendance: clean.length,
      hasAttendanceWeights: false,
    };
  }

  const expectedByKey = new Map<string, number>();
  let totalExpected = 0;
  for (const row of attendanceRows) {
    const k = `${row.shiftKey}|${row.verticalCategory}`;
    expectedByKey.set(k, row.expectedCount);
    totalExpected += row.expectedCount;
  }

  const uploadedByKey = new Map<string, number>();
  const aboveByKey = new Map<string, number>();
  for (const c of clean) {
    const k = `${c.shiftKey}|${c.verticalCategory}`;
    uploadedByKey.set(k, (uploadedByKey.get(k) ?? 0) + 1);
    if (parseDecimal(c.score) > targetScore) {
      aboveByKey.set(k, (aboveByKey.get(k) ?? 0) + 1);
    }
  }

  // Exact fixed-point weighted sum of expected candidates scoring strictly above target
  let weightedAbove5 = 0n;
  for (const [key, uploadedCount] of uploadedByKey) {
    const expectedCount = expectedByKey.get(key) ?? uploadedCount;
    const weight5 = divBigIntRoundHalfUp(
      BigInt(expectedCount) * SCALE_FACTOR,
      BigInt(uploadedCount),
    );
    const aboveCount = aboveByKey.get(key) ?? 0;
    weightedAbove5 += weight5 * BigInt(aboveCount);
  }

  const projectedAbove = Number(
    divBigIntRoundHalfUp(weightedAbove5, SCALE_FACTOR),
  );
  const midProjected = projectedAbove + 1;
  // ±10% uncertainty band for selection-bias sampling error (minimum ±1 when weighted > uploaded)
  const margin = Math.max(1, Math.ceil(midProjected * 0.1));

  return {
    candidateId,
    uploadedRank,
    uploadedTotal: clean.length,
    projectedOverallRankMin: Math.max(uploadedRank, midProjected - margin),
    projectedOverallRankMax: Math.min(totalExpected, midProjected + margin),
    projectedTotalAttendance: totalExpected,
    hasAttendanceWeights: true,
  };
}
