import {
  type HorizontalCategory,
  parseDecimal,
  type VerticalCategory,
} from "@repo/shared";

export interface RankedCandidateInput {
  id: string;
  shiftKey: string;
  verticalCategory: VerticalCategory;
  horizontalCategory: HorizontalCategory;
  regionCode?: string | null;
  rawScore: string;
  normalizedScore?: string | null;
  isQuarantined?: boolean;
}

export interface CandidateRankSummary {
  id: string;
  overallRawRank: number;
  overallNormalizedRank: number | null;
  shiftRawRank: number;
  verticalCategoryRank: number;
  horizontalCategoryRank: number | null;
  regionRank: number | null;
  lowSampleFlags: string[];
}

function competitionRanks(
  items: { id: string; score: bigint }[],
): Map<string, number> {
  const sorted = [...items].sort((a, b) =>
    a.score > b.score ? -1 : a.score < b.score ? 1 : a.id.localeCompare(b.id),
  );
  const map = new Map<string, number>();
  let rank = 1;
  for (let i = 0; i < sorted.length; i++) {
    const item = sorted[i] as { id: string; score: bigint };
    const prev = sorted[i - 1];
    if (prev && item.score < prev.score) {
      rank = i + 1;
    }
    map.set(item.id, rank);
  }
  return map;
}

/**
 * Computes raw and normalized competition ranks across overall, shift, vertical/horizontal
 * category, and region cohorts. Quarantined rows are strictly excluded.
 */
export function computeRanks(
  candidates: RankedCandidateInput[],
  minSampleCount = 30,
): CandidateRankSummary[] {
  const clean = candidates.filter((c) => !c.isQuarantined);
  if (clean.length === 0) return [];

  const overallRaw = competitionRanks(
    clean.map((c) => ({ id: c.id, score: parseDecimal(c.rawScore) })),
  );

  const withNorm = clean.filter((c) => c.normalizedScore != null);
  const overallNorm = competitionRanks(
    withNorm.map((c) => ({
      id: c.id,
      score: parseDecimal(c.normalizedScore as string),
    })),
  );

  const byShift = new Map<string, { id: string; score: bigint }[]>();
  const byVertical = new Map<string, { id: string; score: bigint }[]>();
  const byHorizontal = new Map<string, { id: string; score: bigint }[]>();
  const byRegion = new Map<string, { id: string; score: bigint }[]>();

  const push = (
    map: Map<string, { id: string; score: bigint }[]>,
    key: string,
    id: string,
    score: bigint,
  ) => {
    const list = map.get(key) ?? [];
    list.push({ id, score });
    map.set(key, list);
  };

  for (const c of clean) {
    const sortScore = parseDecimal(c.normalizedScore ?? c.rawScore);
    const rawScore = parseDecimal(c.rawScore);
    push(byShift, c.shiftKey, c.id, rawScore);
    push(byVertical, c.verticalCategory, c.id, sortScore);
    if (c.horizontalCategory !== "NONE") {
      push(byHorizontal, c.horizontalCategory, c.id, sortScore);
    }
    if (c.regionCode) {
      push(byRegion, c.regionCode, c.id, sortScore);
    }
  }

  const shiftRanks = new Map<string, Map<string, number>>();
  for (const [k, v] of byShift) shiftRanks.set(k, competitionRanks(v));

  const vertRanks = new Map<string, Map<string, number>>();
  for (const [k, v] of byVertical) vertRanks.set(k, competitionRanks(v));

  const horizRanks = new Map<string, Map<string, number>>();
  for (const [k, v] of byHorizontal) horizRanks.set(k, competitionRanks(v));

  const regRanks = new Map<string, Map<string, number>>();
  for (const [k, v] of byRegion) regRanks.set(k, competitionRanks(v));

  return clean.map((c) => {
    const lowSampleFlags: string[] = [];
    if ((byShift.get(c.shiftKey)?.length ?? 0) < minSampleCount) {
      lowSampleFlags.push(`SHIFT_LOW_SAMPLE:${c.shiftKey}`);
    }
    if (
      c.horizontalCategory !== "NONE" &&
      (byHorizontal.get(c.horizontalCategory)?.length ?? 0) < minSampleCount
    ) {
      lowSampleFlags.push(`HORIZONTAL_LOW_SAMPLE:${c.horizontalCategory}`);
    }

    return {
      id: c.id,
      overallRawRank: overallRaw.get(c.id) ?? clean.length,
      overallNormalizedRank: overallNorm.get(c.id) ?? null,
      shiftRawRank: shiftRanks.get(c.shiftKey)?.get(c.id) ?? 1,
      verticalCategoryRank: vertRanks.get(c.verticalCategory)?.get(c.id) ?? 1,
      horizontalCategoryRank:
        c.horizontalCategory !== "NONE"
          ? (horizRanks.get(c.horizontalCategory)?.get(c.id) ?? null)
          : null,
      regionRank: c.regionCode
        ? (regRanks.get(c.regionCode)?.get(c.id) ?? null)
        : null,
      lowSampleFlags,
    };
  });
}
