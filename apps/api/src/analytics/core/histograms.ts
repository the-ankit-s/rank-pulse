import {
  formatDecimal,
  type HistogramQuery,
  type HistogramResponse,
  parseDecimal,
} from "@repo/shared";
import { cacheKeys, storage } from "../../lib/storage/cache";

export interface HistogramScoreRow {
  score: string;
  isQuarantined?: boolean;
}

interface CachedHistogram {
  totalCandidates: number;
  step5: string;
  buckets: { bucketStart: string; count: number; prefixBelow: number }[];
}

function floorDivBigInt(a: bigint, b: bigint): bigint {
  let q = a / b;
  const r = a % b;
  if (r !== 0n && a < 0n !== b < 0n) {
    q -= 1n;
  }
  return q;
}

export function buildHistogramBuckets(
  rows: HistogramScoreRow[],
  step = "0.50000",
): CachedHistogram {
  const step5 = parseDecimal(step);
  if (step5 <= 0n) {
    throw new RangeError("Histogram step must be positive");
  }

  const counts = new Map<bigint, number>();
  let total = 0;

  for (const row of rows) {
    if (row.isQuarantined) continue;
    const score5 = parseDecimal(row.score);
    const bucketIdx = floorDivBigInt(score5, step5);
    const bucketStart = bucketIdx * step5;
    counts.set(bucketStart, (counts.get(bucketStart) ?? 0) + 1);
    total++;
  }

  const sortedStarts = [...counts.keys()].sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0,
  );

  let running = 0;
  const buckets = sortedStarts.map((start5) => {
    const count = counts.get(start5) ?? 0;
    const entry = {
      bucketStart: formatDecimal(start5),
      count,
      prefixBelow: running,
    };
    running += count;
    return entry;
  });

  return {
    totalCandidates: total,
    step5: formatDecimal(step5),
    buckets,
  };
}

export function queryHistogram(
  histogram: CachedHistogram,
  query: Pick<HistogramQuery, "mode" | "score" | "step">,
): HistogramResponse {
  const step5 = parseDecimal(histogram.step5);
  const score5 = parseDecimal(query.score);
  const targetStart5 = floorDivBigInt(score5, step5) * step5;

  let exactCount = 0;
  let belowCount = 0;

  for (const bucket of histogram.buckets) {
    const bStart = parseDecimal(bucket.bucketStart);
    if (bStart < targetStart5) {
      belowCount = bucket.prefixBelow + bucket.count;
    } else if (bStart === targetStart5) {
      exactCount = bucket.count;
      belowCount = bucket.prefixBelow;
      break;
    } else {
      belowCount = bucket.prefixBelow;
      break;
    }
  }

  const atOrAboveCount = histogram.totalCandidates - belowCount;

  return {
    mode: query.mode,
    score: formatDecimal(score5),
    step: histogram.step5,
    totalCandidates: histogram.totalCandidates,
    exactCount,
    atOrAboveCount,
    belowCount,
    buckets: histogram.buckets.map(({ bucketStart, count }) => ({
      bucketStart,
      count,
    })),
  };
}

export async function getOrBuildCachedHistogram(options: {
  examCycleId: string;
  mode: "raw" | "normalized";
  step: string;
  shiftKey?: string;
  verticalCategory?: string;
  loadRows: () => Promise<HistogramScoreRow[]>;
}): Promise<CachedHistogram> {
  const key = cacheKeys.histogram(
    options.examCycleId,
    options.mode,
    options.step,
    options.shiftKey ?? "all",
    options.verticalCategory ?? "all",
  );
  const cached = await storage.getItem<CachedHistogram>(key);
  if (cached) return cached;

  const built = buildHistogramBuckets(await options.loadRows(), options.step);
  await storage.setItem(key, built);
  return built;
}
