import {
  divBigIntRoundHalfUp,
  formatDecimal,
  type NormalizationFormulaConfig,
  type NormalizationVariables,
  type ShadowDryRunResult,
  subDecimal,
} from "@repo/shared";
import { parseNormalizationAst } from "./ast";
import { evaluateNormalizationFormula } from "./evaluator";

export interface DryRunCandidate {
  id: string;
  shiftKey: string;
  isQuarantined?: boolean;
  shiftSampleCount: number;
  variables: NormalizationVariables;
}

function rankIds(rows: { id: string; score: bigint }[]): Map<string, number> {
  const sorted = [...rows].sort((a, b) =>
    a.score > b.score ? -1 : a.score < b.score ? 1 : a.id.localeCompare(b.id),
  );
  const rankMap = new Map<string, number>();
  let currentRank = 1;
  for (let i = 0; i < sorted.length; i++) {
    const row = sorted[i] as { id: string; score: bigint };
    const prev = sorted[i - 1];
    if (prev && row.score < prev.score) {
      currentRank = i + 1;
    }
    rankMap.set(row.id, currentRank);
  }
  return rankMap;
}

function percentileBand(rank: number, total: number): number {
  if (total <= 0) return 0;
  const pct = ((total - rank + 1) * 100) / total;
  const bands = [99, 95, 90, 75, 50];
  for (const band of bands) {
    if (pct >= band) return band;
  }
  return 0;
}

/**
 * Executes a read-only shadow dry-run comparing a draft formula against the active formula.
 * Strictly excludes quarantined rows and never mutates database state.
 */
export function runShadowDryRun(
  draftConfig: NormalizationFormulaConfig,
  activeConfig: NormalizationFormulaConfig,
  candidates: DryRunCandidate[],
): ShadowDryRunResult {
  const clean = candidates.filter((c) => !c.isQuarantined);
  if (clean.length === 0) {
    return {
      totalCandidates: 0,
      shiftDiffs: [],
      top10RankChurn: 0,
      top100RankChurn: 0,
      maxRankDelta: 0,
      percentileFlips: 0,
    };
  }

  const draftAst = parseNormalizationAst(draftConfig.expression);
  const activeAst = parseNormalizationAst(activeConfig.expression);

  const activeScores: { id: string; score: bigint }[] = [];
  const draftScores: { id: string; score: bigint }[] = [];
  const shiftDeltas = new Map<
    string,
    {
      count: number;
      sumDelta: bigint;
      min: bigint;
      max: bigint;
      lowSample: boolean;
    }
  >();

  for (const c of clean) {
    const activeRes = evaluateNormalizationFormula(
      activeConfig,
      c.variables,
      c.shiftSampleCount,
      activeAst,
    );
    const draftRes = evaluateNormalizationFormula(
      draftConfig,
      c.variables,
      c.shiftSampleCount,
      draftAst,
    );

    activeScores.push({ id: c.id, score: activeRes.normalizedScoreScaled });
    draftScores.push({ id: c.id, score: draftRes.normalizedScoreScaled });

    const delta = subDecimal(
      draftRes.normalizedScoreScaled,
      activeRes.normalizedScoreScaled,
    );
    const existing = shiftDeltas.get(c.shiftKey);
    const isLow = draftRes.flags.includes("LOW_SAMPLE");
    if (!existing) {
      shiftDeltas.set(c.shiftKey, {
        count: 1,
        sumDelta: delta,
        min: delta,
        max: delta,
        lowSample: isLow,
      });
    } else {
      existing.count++;
      existing.sumDelta += delta;
      if (delta < existing.min) existing.min = delta;
      if (delta > existing.max) existing.max = delta;
      if (isLow) existing.lowSample = true;
    }
  }

  const activeRanks = rankIds(activeScores);
  const draftRanks = rankIds(draftScores);
  const total = clean.length;

  let top10RankChurn = 0;
  let top100RankChurn = 0;
  let maxRankDelta = 0;
  let percentileFlips = 0;

  for (const c of clean) {
    const aRank = activeRanks.get(c.id) ?? total;
    const dRank = draftRanks.get(c.id) ?? total;
    const rankDelta = Math.abs(dRank - aRank);
    if (rankDelta > maxRankDelta) maxRankDelta = rankDelta;
    if (aRank <= 10 !== dRank <= 10) top10RankChurn++;
    if (aRank <= 100 !== dRank <= 100) top100RankChurn++;
    if (percentileBand(aRank, total) !== percentileBand(dRank, total)) {
      percentileFlips++;
    }
  }

  const shiftDiffs = [...shiftDeltas.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([shiftKey, stats]) => ({
      shiftKey,
      candidateCount: stats.count,
      meanDelta: formatDecimal(
        divBigIntRoundHalfUp(stats.sumDelta, BigInt(stats.count)),
      ),
      minNormalizedDelta: formatDecimal(stats.min),
      maxNormalizedDelta: formatDecimal(stats.max),
      lowSample: stats.lowSample,
    }));

  return {
    totalCandidates: total,
    shiftDiffs,
    top10RankChurn,
    top100RankChurn,
    maxRankDelta,
    percentileFlips,
  };
}
