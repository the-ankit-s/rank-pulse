import {
  addDecimal,
  clampDecimal,
  divDecimalScaled,
  formatDecimal,
  formatDecimalScaled,
  fromInternalRoundHalfUp,
  INTERNAL_SCALE,
  mulDecimalScaled,
  type NormalizationGuardFlag,
  parseDecimal,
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
  /** 10-decimal percentile score P = m / N in [0, 1] (exceeds SSC PDF's 8-decimal recommendation). */
  percentile: string;
  normalizedScore: string;
  normalizedScoreScaled: bigint;
  flags: NormalizationGuardFlag[];
}

interface ShiftCurvePoint {
  percentile10: bigint;
  score10: bigint;
}

function buildShiftCurve(scores5: bigint[]): {
  total: number;
  scoreToPercentile10: Map<bigint, bigint>;
  pointsAsc: ShiftCurvePoint[];
} {
  const n = scores5.length;
  const sortedAsc = [...scores5].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const scoreToPercentile10 = new Map<bigint, bigint>();

  // Step 1 (SSC June 2025 PDF): m = count of candidates with raw score <= T; P = m / N
  for (let i = 0; i < sortedAsc.length; i++) {
    const score = sortedAsc[i] as bigint;
    const isLastOfTie =
      i === sortedAsc.length - 1 || sortedAsc[i + 1] !== score;
    if (isLastOfTie) {
      const m = BigInt(i + 1);
      const p10 = divDecimalScaled(
        m * INTERNAL_SCALE,
        BigInt(n) * INTERNAL_SCALE,
        INTERNAL_SCALE,
      );
      scoreToPercentile10.set(score, p10);
    }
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

  return { total: n, scoreToPercentile10, pointsAsc };
}

/**
 * Step 2 (SSC June 2025 PDF): Pull-back percentile P into a shift's marks scale.
 * Exact match returns actual score; interior gap uses linear interpolation:
 *   X = x1 + ((x2 - x1) / (p2 - p1)) * (P - p1)
 * Boundary values beyond observed [p_min, p_max] clamp cleanly and mark EXTRAPOLATED_BOUNDARY.
 */
function interpolateShiftScore(
  pointsAsc: ShiftCurvePoint[],
  targetP10: bigint,
): { score10: bigint; extrapolated: boolean } {
  const first = pointsAsc[0];
  const last = pointsAsc[pointsAsc.length - 1];
  if (!first || !last) return { score10: 0n, extrapolated: true };

  if (targetP10 < first.percentile10) {
    return { score10: first.score10, extrapolated: true };
  }
  if (targetP10 > last.percentile10) {
    return { score10: last.score10, extrapolated: true };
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

/**
 * Exact fixed-point BigInt implementation of the official
 * "Normalization procedure for SSC exams from June 2025" PDF (Steps 1–3).
 *
 * Step 1: P = m / N per shift (computed at 10 decimal places).
 * Step 2: Combine all shifts sorted by P and interpolate blank raw scores linearly.
 * Step 3: Z = average(u_1, u_2, ..., u_t) across all t shifts, rounded once to NUMERIC(12,5).
 */
export function runSsc2025Equipercentile(
  candidates: EquipercentileCandidate[],
  options?: {
    minSampleCount?: number;
    scoreFloor?: string | null;
    scoreCeiling?: string | null;
  },
): EquipercentileResult[] {
  if (candidates.length === 0) return [];
  const minSample = options?.minSampleCount ?? 1;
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
    curves.set(key, buildShiftCurve(byShift.get(key) ?? []));
  }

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

    let sum10 = 0n;
    let extrapolated = false;

    for (const shiftKey of shiftKeys) {
      const curve = curves.get(shiftKey);
      if (!curve) continue;
      if (shiftKey === c.shiftKey) {
        sum10 = addDecimal(sum10, toInternal(raw5));
      } else {
        const interp = interpolateShiftScore(curve.pointsAsc, p10);
        sum10 = addDecimal(sum10, interp.score10);
        if (interp.extrapolated) extrapolated = true;
      }
    }

    if (extrapolated) {
      flags.push("EXTRAPOLATED_BOUNDARY");
    }

    // Step 3: Average across all t sessions
    const avg10 = divDecimalScaled(
      sum10,
      shiftCount * INTERNAL_SCALE,
      INTERNAL_SCALE,
    );
    let normalized5 = fromInternalRoundHalfUp(avg10);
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
      percentile: formatDecimalScaled(p10, 10),
      normalizedScore: formatDecimal(normalized5),
      normalizedScoreScaled: normalized5,
      flags,
    });
  }

  return results;
}
