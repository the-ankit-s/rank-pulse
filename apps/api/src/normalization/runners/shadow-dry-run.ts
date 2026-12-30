import { createHash } from "node:crypto";
import {
  divBigIntRoundHalfUp,
  formatDecimal,
  type NormalizationFormulaConfig,
  type NormalizationVariables,
  type ShadowDryRunResult,
  subDecimal,
} from "@repo/shared";
import {
  evaluateStrategyBatch,
  type StrategyCandidateInput,
  validateNormalizationConfig,
} from "../strategies/dispatch";

export interface DryRunCandidate extends StrategyCandidateInput {
  variables: NormalizationVariables;
  shiftSampleCount: number;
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
 * Executes a read-only shadow dry-run comparing a draft formula against the active formula
 * across any of the 5 normalization strategies. Excludes quarantined rows strictly.
 */
export function runShadowDryRun(
  draftConfig: NormalizationFormulaConfig,
  activeConfig: NormalizationFormulaConfig,
  candidates: StrategyCandidateInput[],
  source: "live" | "synthetic" = "synthetic",
): ShadowDryRunResult {
  validateNormalizationConfig(draftConfig);
  validateNormalizationConfig(activeConfig);

  const clean = candidates.filter((c) => !c.isQuarantined);
  if (clean.length === 0) {
    const emptyDigest = createHash("sha256")
      .update(JSON.stringify({ source, total: 0, draftConfig }))
      .digest("hex");
    return {
      source,
      totalCandidates: 0,
      shiftDiffs: [],
      top10RankChurn: 0,
      top100RankChurn: 0,
      maxRankDelta: 0,
      percentileFlips: 0,
      snapshotDigest: emptyDigest,
    };
  }

  const activeOut = evaluateStrategyBatch(activeConfig, clean);
  const draftOut = evaluateStrategyBatch(draftConfig, clean);
  const activeMap = new Map(activeOut.map((r) => [r.id, r]));
  const draftMap = new Map(draftOut.map((r) => [r.id, r]));

  const activeScores: { id: string; score: bigint }[] = [];
  const draftScores: { id: string; score: bigint }[] = [];
  const shiftStats = new Map<
    string,
    {
      count: number;
      sumActive: bigint;
      sumDraft: bigint;
      sumDelta: bigint;
      min: bigint;
      max: bigint;
      lowSample: boolean;
    }
  >();

  for (const c of clean) {
    const aRes = activeMap.get(c.id);
    const dRes = draftMap.get(c.id);
    if (!aRes || !dRes) continue;

    activeScores.push({ id: c.id, score: aRes.normalizedScoreScaled });
    draftScores.push({ id: c.id, score: dRes.normalizedScoreScaled });

    const delta = subDecimal(
      dRes.normalizedScoreScaled,
      aRes.normalizedScoreScaled,
    );
    const isLow = dRes.flags.includes("LOW_SAMPLE");
    const existing = shiftStats.get(c.shiftKey);
    if (!existing) {
      shiftStats.set(c.shiftKey, {
        count: 1,
        sumActive: aRes.normalizedScoreScaled,
        sumDraft: dRes.normalizedScoreScaled,
        sumDelta: delta,
        min: delta,
        max: delta,
        lowSample: isLow,
      });
    } else {
      existing.count++;
      existing.sumActive += aRes.normalizedScoreScaled;
      existing.sumDraft += dRes.normalizedScoreScaled;
      existing.sumDelta += delta;
      if (delta < existing.min) existing.min = delta;
      if (delta > existing.max) existing.max = delta;
      if (isLow) existing.lowSample = true;
    }
  }

  const activeRanks = rankIds(activeScores);
  const draftRanks = rankIds(draftScores);
  const total = activeScores.length;

  let top10RankChurn = 0;
  let top100RankChurn = 0;
  let maxRankDelta = 0;
  let percentileFlips = 0;

  for (const row of activeScores) {
    const aRank = activeRanks.get(row.id) ?? total;
    const dRank = draftRanks.get(row.id) ?? total;
    const rankDelta = Math.abs(dRank - aRank);
    if (rankDelta > maxRankDelta) maxRankDelta = rankDelta;
    if (aRank <= 10 !== dRank <= 10) top10RankChurn++;
    if (aRank <= 100 !== dRank <= 100) top100RankChurn++;
    if (percentileBand(aRank, total) !== percentileBand(dRank, total)) {
      percentileFlips++;
    }
  }

  const shiftDiffs = [...shiftStats.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([shiftKey, stats]) => ({
      shiftKey,
      candidateCount: stats.count,
      activeMean: formatDecimal(
        divBigIntRoundHalfUp(stats.sumActive, BigInt(stats.count)),
      ),
      draftMean: formatDecimal(
        divBigIntRoundHalfUp(stats.sumDraft, BigInt(stats.count)),
      ),
      meanDelta: formatDecimal(
        divBigIntRoundHalfUp(stats.sumDelta, BigInt(stats.count)),
      ),
      minNormalizedDelta: formatDecimal(stats.min),
      maxNormalizedDelta: formatDecimal(stats.max),
      lowSample: stats.lowSample,
    }));

  const snapshotDigest = createHash("sha256")
    .update(
      JSON.stringify({
        source,
        totalCandidates: total,
        strategyType: draftConfig.strategyType,
        expression: draftConfig.expression,
        shiftDiffs,
        top10RankChurn,
        top100RankChurn,
        percentileFlips,
      }),
    )
    .digest("hex");

  return {
    source,
    totalCandidates: total,
    shiftDiffs,
    top10RankChurn,
    top100RankChurn,
    maxRankDelta,
    percentileFlips,
    snapshotDigest,
  };
}
