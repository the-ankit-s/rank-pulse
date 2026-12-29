import {
  addDecimal,
  CONFIDENCE_Z_BY_LEVEL,
  type ConfidenceBand,
  type ConfidenceIntervalLevel,
  divDecimal,
  formatDecimal,
  mulDecimal,
  parseDecimal,
  SCALE_FACTOR,
  sqrtDecimalScaled,
  subDecimal,
} from "@repo/shared";

/**
 * Computes Low–Mid–High confidence interval around a score from shift SD and sample size `n`
 * using exact fixed-point BigInt math: margin = z * (sd / sqrt(n)).
 */
export function computeConfidenceBand(options: {
  midScore: string;
  sd: string;
  sampleCount: number;
  minSampleCount?: number;
  zScore?: string;
  confidenceIntervalLevel?: ConfidenceIntervalLevel;
}): ConfidenceBand {
  const minSample = options.minSampleCount ?? 30;
  const zStr =
    options.confidenceIntervalLevel !== undefined
      ? CONFIDENCE_Z_BY_LEVEL[options.confidenceIntervalLevel]
      : (options.zScore ?? "1.96000");
  const z5 = parseDecimal(zStr);
  const mid5 = parseDecimal(options.midScore);
  const sd5 = parseDecimal(options.sd);
  const n = Math.max(0, options.sampleCount);

  if (n <= 0 || sd5 <= 0n) {
    return {
      low: formatDecimal(mid5),
      mid: formatDecimal(mid5),
      high: formatDecimal(mid5),
      sampleCount: n,
      lowSample: n < minSample,
    };
  }

  const sqrtN5 = sqrtDecimalScaled(BigInt(n) * SCALE_FACTOR, SCALE_FACTOR);
  const stdError5 = divDecimal(sd5, sqrtN5);
  const margin5 = mulDecimal(z5, stdError5);

  return {
    low: formatDecimal(subDecimal(mid5, margin5)),
    mid: formatDecimal(mid5),
    high: formatDecimal(addDecimal(mid5, margin5)),
    sampleCount: n,
    lowSample: n < minSample,
  };
}
