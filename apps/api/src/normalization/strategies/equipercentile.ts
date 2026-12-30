import {
  addDecimal,
  type BaseShiftRule,
  clampDecimal,
  divBigIntWithRounding,
  divDecimalScaled,
  type EquipercentileTieRule,
  formatDecimal,
  formatDecimalScaled,
  fromInternalWithRounding,
  INTERNAL_PLACES,
  INTERNAL_SCALE,
  mulDecimalScaled,
  type NormalizationGuardFlag,
  type NormalizationRoundingMode,
  parseDecimal,
  roundDecimalScaled,
  subDecimal,
  toInternal,
} from "@repo/shared";

export interface EquipercentileCandidate {
  id: string;
  shiftKey: string;
  rawScore: string;
}

export interface EquipercentileResult {
  id: string;
  shiftKey: string;
  rawScore: string;
  /** Percentile in [0, 1] formatted at `percentileDecimals` (default 7, or 5). */
  percentile: string;
  normalizedScore: string;
  normalizedScoreScaled: bigint;
  flags: NormalizationGuardFlag[];
}

export interface ShiftCurvePoint {
  percentile10: bigint;
  score10: bigint;
}

function buildShiftCurve(
  scores5: bigint[],
  tieRule: EquipercentileTieRule = "inclusive",
): {
  total: number;
  mean5: bigint;
  scoreToPercentile10: Map<bigint, bigint>;
  pointsAsc: ShiftCurvePoint[];
} {
  const n = scores5.length;
  if (n === 0) {
    return {
      total: 0,
      mean5: 0n,
      scoreToPercentile10: new Map(),
      pointsAsc: [],
    };
  }
  const sortedAsc = [...scores5].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const sum5 = sortedAsc.reduce((acc, s) => acc + s, 0n);
  const mean5 = divBigIntWithRounding(sum5, BigInt(n), "ROUND_HALF_UP");
  const scoreToPercentile10 = new Map<bigint, bigint>();

  let i = 0;
  while (i < sortedAsc.length) {
    const score = sortedAsc[i] as bigint;
    let end = i;
    while (end + 1 < sortedAsc.length && sortedAsc[end + 1] === score) {
      end += 1;
    }
    const belowCount = BigInt(i);
    const tieCount = BigInt(end - i + 1);
    // Calculate exact numerator * 2 to avoid 0.5 float on midpoint ties.
    let p10: bigint;
    if (tieRule === "exclusive") {
      p10 = divDecimalScaled(
        belowCount * INTERNAL_SCALE,
        BigInt(n) * INTERNAL_SCALE,
        INTERNAL_SCALE,
      );
    } else if (tieRule === "midpoint") {
      p10 = divDecimalScaled(
        (belowCount * 2n + tieCount) * INTERNAL_SCALE,
        BigInt(n) * 2n * INTERNAL_SCALE,
        INTERNAL_SCALE,
      );
    } else {
      // inclusive (SSC June 2025 PDF): P = m / N where m = count(score <= T)
      p10 = divDecimalScaled(
        BigInt(end + 1) * INTERNAL_SCALE,
        BigInt(n) * INTERNAL_SCALE,
        INTERNAL_SCALE,
      );
    }
    scoreToPercentile10.set(score, p10);
    i = end + 1;
  }

  const pointsAsc: ShiftCurvePoint[] = [...scoreToPercentile10.entries()]
    .map(([score5, percentile10]) => ({
      percentile10,
      score10: toInternal(score5),
    }))
    .sort((a, b) =>
      a.percentile10 < b.percentile10
        ? -1
        : a.percentile10 > b.percentile10
          ? 1
          : 0,
    );

  return { total: n, mean5, scoreToPercentile10, pointsAsc };
}

export function interpolateShiftScore(
  pointsAsc: ShiftCurvePoint[],
  targetP10: bigint,
  boundaryClamp = true,
): { score10: bigint; extrapolated: boolean } {
  const first = pointsAsc[0];
  const last = pointsAsc[pointsAsc.length - 1];
  if (!first || !last) return { score10: 0n, extrapolated: true };

  if (targetP10 < first.percentile10) {
    if (boundaryClamp || pointsAsc.length < 2) {
      return { score10: first.score10, extrapolated: true };
    }
    const second = pointsAsc[1] as ShiftCurvePoint;
    const dx = subDecimal(second.score10, first.score10);
    const dp = subDecimal(second.percentile10, first.percentile10);
    if (dp === 0n) return { score10: first.score10, extrapolated: true };
    const slope = divDecimalScaled(dx, dp, INTERNAL_SCALE);
    return {
      score10: addDecimal(
        first.score10,
        mulDecimalScaled(
          slope,
          subDecimal(targetP10, first.percentile10),
          INTERNAL_SCALE,
        ),
      ),
      extrapolated: true,
    };
  }
  if (targetP10 > last.percentile10) {
    if (boundaryClamp || pointsAsc.length < 2) {
      return { score10: last.score10, extrapolated: true };
    }
    const prev = pointsAsc[pointsAsc.length - 2] as ShiftCurvePoint;
    const dx = subDecimal(last.score10, prev.score10);
    const dp = subDecimal(last.percentile10, prev.percentile10);
    if (dp === 0n) return { score10: last.score10, extrapolated: true };
    const slope = divDecimalScaled(dx, dp, INTERNAL_SCALE);
    return {
      score10: addDecimal(
        last.score10,
        mulDecimalScaled(
          slope,
          subDecimal(targetP10, last.percentile10),
          INTERNAL_SCALE,
        ),
      ),
      extrapolated: true,
    };
  }

  for (let i = 0; i < pointsAsc.length; i++) {
    const pt = pointsAsc[i] as ShiftCurvePoint;
    if (pt.percentile10 === targetP10) {
      return { score10: pt.score10, extrapolated: false };
    }
    const next = pointsAsc[i + 1];
    if (next && targetP10 > pt.percentile10 && targetP10 < next.percentile10) {
      const dx = subDecimal(next.score10, pt.score10);
      const dp = subDecimal(next.percentile10, pt.percentile10);
      const frac = divDecimalScaled(dx, dp, INTERNAL_SCALE);
      const step = mulDecimalScaled(
        frac,
        subDecimal(targetP10, pt.percentile10),
        INTERNAL_SCALE,
      );
      return { score10: addDecimal(pt.score10, step), extrapolated: false };
    }
  }

  return { score10: last.score10, extrapolated: true };
}

function selectTargetShiftKey(
  curves: Map<string, ReturnType<typeof buildShiftCurve>>,
  shiftKeys: string[],
  rule: BaseShiftRule,
  customKey?: string,
): string | null {
  if (shiftKeys.length === 0) return null;
  if (rule === "custom" && customKey && curves.has(customKey)) {
    return customKey;
  }
  if (rule === "highest_mean") {
    return (
      [...shiftKeys].sort((a, b) => {
        const ma = curves.get(a)?.mean5 ?? 0n;
        const mb = curves.get(b)?.mean5 ?? 0n;
        return ma > mb ? -1 : ma < mb ? 1 : a.localeCompare(b);
      })[0] ?? null
    );
  }
  if (rule === "median_mean") {
    const sorted = [...shiftKeys].sort((a, b) => {
      const ma = curves.get(a)?.mean5 ?? 0n;
      const mb = curves.get(b)?.mean5 ?? 0n;
      return ma < mb ? -1 : ma > mb ? 1 : a.localeCompare(b);
    });
    return sorted[Math.floor(sorted.length / 2)] ?? null;
  }
  if (rule === "largest_sample") {
    return (
      [...shiftKeys].sort((a, b) => {
        const na = curves.get(a)?.total ?? 0;
        const nb = curves.get(b)?.total ?? 0;
        return na > nb ? -1 : na < nb ? 1 : a.localeCompare(b);
      })[0] ?? null
    );
  }
  return null;
}

export function formatPercentileAtPlaces(
  p10: bigint,
  places: 5 | 7,
  mode: NormalizationRoundingMode,
): string {
  const factor = 10n ** BigInt(INTERNAL_PLACES - places);
  const rounded = divBigIntWithRounding(p10, factor, mode);
  return formatDecimalScaled(rounded, places);
}

/**
 * Exact fixed-point BigInt multi-shift Equipercentile implementation
 * (defaulting to SSC June 2025 PDF: inclusive ties, linear interpolation, all-shifts mean).
 */
export function runSsc2025Equipercentile(
  candidates: EquipercentileCandidate[],
  options?: {
    minSampleCount?: number;
    scoreFloor?: string | null;
    scoreCeiling?: string | null;
    tieRule?: EquipercentileTieRule;
    percentileDecimals?: 5 | 7;
    baseShiftRule?: BaseShiftRule;
    customBaseShiftKey?: string;
    boundaryClamp?: boolean;
    roundingMode?: NormalizationRoundingMode;
    decimalPlaces?: number;
  },
): EquipercentileResult[] {
  if (candidates.length === 0) return [];
  const minSample = options?.minSampleCount ?? 1;
  const tieRule = options?.tieRule ?? "inclusive";
  const pctDecimals = options?.percentileDecimals ?? 7;
  const baseShiftRule = options?.baseShiftRule ?? "all_shifts_mean";
  const boundaryClamp = options?.boundaryClamp ?? true;
  const mode = options?.roundingMode ?? "ROUND_HALF_UP";
  const decimalPlaces = Math.max(0, Math.min(5, options?.decimalPlaces ?? 5));
  const floor5 =
    options?.scoreFloor != null ? parseDecimal(options.scoreFloor) : null;
  const ceiling5 =
    options?.scoreCeiling != null ? parseDecimal(options.scoreCeiling) : null;

  const byShift = new Map<string, bigint[]>();
  for (const c of candidates) {
    const score5 = parseDecimal(c.rawScore);
    const list = byShift.get(c.shiftKey) ?? [];
    list.push(score5);
    byShift.set(c.shiftKey, list);
  }

  const shiftKeys = [...byShift.keys()].sort();
  const curves = new Map<string, ReturnType<typeof buildShiftCurve>>();
  for (const key of shiftKeys) {
    curves.set(key, buildShiftCurve(byShift.get(key) ?? [], tieRule));
  }

  const anchorShiftKey = selectTargetShiftKey(
    curves,
    shiftKeys,
    baseShiftRule,
    options?.customBaseShiftKey,
  );
  const shiftCount = BigInt(shiftKeys.length);
  const results: EquipercentileResult[] = [];

  for (const c of candidates) {
    const raw5 = parseDecimal(c.rawScore);
    const ownCurve = curves.get(c.shiftKey);
    const p10 = ownCurve?.scoreToPercentile10.get(raw5) ?? 0n;
    const flags: NormalizationGuardFlag[] = [];

    if ((ownCurve?.total ?? 0) < minSample) {
      flags.push("LOW_SAMPLE");
    }

    let result10 = 0n;
    let extrapolated = false;

    if (anchorShiftKey && baseShiftRule !== "all_shifts_mean") {
      const anchorCurve = curves.get(anchorShiftKey);
      if (anchorShiftKey === c.shiftKey) {
        result10 = toInternal(raw5);
      } else if (anchorCurve) {
        const interp = interpolateShiftScore(
          anchorCurve.pointsAsc,
          p10,
          boundaryClamp,
        );
        result10 = interp.score10;
        if (interp.extrapolated) extrapolated = true;
      }
    } else {
      let sum10 = 0n;
      for (const shiftKey of shiftKeys) {
        const curve = curves.get(shiftKey);
        if (!curve) continue;
        if (shiftKey === c.shiftKey) {
          sum10 = addDecimal(sum10, toInternal(raw5));
        } else {
          const interp = interpolateShiftScore(
            curve.pointsAsc,
            p10,
            boundaryClamp,
          );
          sum10 = addDecimal(sum10, interp.score10);
          if (interp.extrapolated) extrapolated = true;
        }
      }
      result10 = divDecimalScaled(
        sum10,
        shiftCount * INTERNAL_SCALE,
        INTERNAL_SCALE,
      );
    }

    if (extrapolated) {
      flags.push("EXTRAPOLATED_BOUNDARY");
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

    results.push({
      id: c.id,
      shiftKey: c.shiftKey,
      rawScore: formatDecimal(raw5),
      percentile: formatPercentileAtPlaces(p10, pctDecimals, mode),
      normalizedScore: formatDecimal(normalized5),
      normalizedScoreScaled: normalized5,
      flags,
    });
  }

  return results;
}

/**
 * Pure Percentile-Only normalization: maps each candidate's within-shift percentile
 * onto [0, 100] with exact BigInt tie rule and 5 or 7 decimal places.
 */
export function runPercentileOnly(
  candidates: EquipercentileCandidate[],
  options?: {
    minSampleCount?: number;
    scoreFloor?: string | null;
    scoreCeiling?: string | null;
    tieRule?: EquipercentileTieRule;
    percentileDecimals?: 5 | 7;
    roundingMode?: NormalizationRoundingMode;
    decimalPlaces?: number;
  },
): EquipercentileResult[] {
  if (candidates.length === 0) return [];
  const minSample = options?.minSampleCount ?? 1;
  const tieRule = options?.tieRule ?? "inclusive";
  const pctDecimals = options?.percentileDecimals ?? 7;
  const mode = options?.roundingMode ?? "ROUND_HALF_UP";
  const decimalPlaces = Math.max(0, Math.min(5, options?.decimalPlaces ?? 5));
  const floor5 =
    options?.scoreFloor != null ? parseDecimal(options.scoreFloor) : null;
  const ceiling5 =
    options?.scoreCeiling != null ? parseDecimal(options.scoreCeiling) : null;

  const byShift = new Map<string, bigint[]>();
  for (const c of candidates) {
    const list = byShift.get(c.shiftKey) ?? [];
    list.push(parseDecimal(c.rawScore));
    byShift.set(c.shiftKey, list);
  }

  const curves = new Map<string, ReturnType<typeof buildShiftCurve>>();
  for (const [k, scores] of byShift.entries()) {
    curves.set(k, buildShiftCurve(scores, tieRule));
  }

  return candidates.map((c) => {
    const raw5 = parseDecimal(c.rawScore);
    const curve = curves.get(c.shiftKey);
    const p10 = curve?.scoreToPercentile10.get(raw5) ?? 0n;
    const flags: NormalizationGuardFlag[] = [];
    if ((curve?.total ?? 0) < minSample) {
      flags.push("LOW_SAMPLE");
    }

    const score100_10 = p10 * 100n;
    const roundedInternal =
      decimalPlaces < 5
        ? roundDecimalScaled(score100_10, INTERNAL_PLACES, decimalPlaces, mode)
        : score100_10;
    let normalized5 = fromInternalWithRounding(roundedInternal, mode);
    if (floor5 !== null && ceiling5 !== null) {
      normalized5 = clampDecimal(normalized5, floor5, ceiling5);
    } else if (floor5 !== null && normalized5 < floor5) {
      normalized5 = floor5;
    } else if (ceiling5 !== null && normalized5 > ceiling5) {
      normalized5 = ceiling5;
    }

    return {
      id: c.id,
      shiftKey: c.shiftKey,
      rawScore: formatDecimal(raw5),
      percentile: formatPercentileAtPlaces(p10, pctDecimals, mode),
      normalizedScore: formatDecimal(normalized5),
      normalizedScoreScaled: normalized5,
      flags,
    };
  });
}
