import {
  formatCompactSubjectLabel,
  parseDecimal,
  type ShiftDifficultyRow,
  type SubjectScore,
  type VerticalCategory,
} from "@repo/shared";

export interface CurvePoint {
  x: number;
  y: number;
}

export interface HistogramBucketItem {
  start: number;
  count: number;
}

/**
 * Generates a monotone cubic-Hermite SVG path (Fritsch-Carlson) so distribution
 * curves stay smooth without overshooting below the baseline or above peaks.
 */
export function buildSmoothCurvePath(
  points: CurvePoint[],
  baselineY: number,
): { linePath: string; areaPath: string } {
  if (points.length === 0) {
    return { linePath: "", areaPath: "" };
  }
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) {
    return { linePath: "", areaPath: "" };
  }
  if (points.length === 1) {
    const linePath = `M ${first.x.toFixed(2)} ${first.y.toFixed(2)}`;
    const areaPath = `${linePath} L ${first.x.toFixed(2)} ${baselineY.toFixed(2)} Z`;
    return { linePath, areaPath };
  }

  const n = points.length;
  const slopes: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    if (!p0 || !p1) continue;
    const dx = p1.x - p0.x;
    slopes.push(dx === 0 ? 0 : (p1.y - p0.y) / dx);
  }

  const tangents: number[] = new Array<number>(n).fill(0);
  tangents[0] = slopes[0] ?? 0;
  tangents[n - 1] = slopes[n - 2] ?? 0;
  for (let i = 1; i < n - 1; i++) {
    const s0 = slopes[i - 1] ?? 0;
    const s1 = slopes[i] ?? 0;
    if (s0 * s1 <= 0) {
      tangents[i] = 0;
    } else {
      tangents[i] = (s0 + s1) / 2;
    }
  }

  // Clamp tangents to preserve monotonicity
  for (let i = 0; i < n - 1; i++) {
    const s = slopes[i] ?? 0;
    if (Math.abs(s) < 1e-9) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
      continue;
    }
    const a = (tangents[i] ?? 0) / s;
    const b = (tangents[i + 1] ?? 0) / s;
    const mag = Math.hypot(a, b);
    if (mag > 3) {
      const t = 3 / mag;
      tangents[i] = t * a * s;
      tangents[i + 1] = t * b * s;
    }
  }

  const segs: string[] = [`M ${first.x.toFixed(2)} ${first.y.toFixed(2)}`];
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    if (!p0 || !p1) continue;
    const dx = p1.x - p0.x;
    const m0 = tangents[i] ?? 0;
    const m1 = tangents[i + 1] ?? 0;
    const cp1x = p0.x + dx / 3;
    const cp1y = Math.min(baselineY, p0.y + (m0 * dx) / 3);
    const cp2x = p1.x - dx / 3;
    const cp2y = Math.min(baselineY, p1.y - (m1 * dx) / 3);
    segs.push(
      `C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    );
  }

  const linePath = segs.join(" ");
  const areaPath = `${linePath} L ${last.x.toFixed(2)} ${baselineY.toFixed(2)} L ${first.x.toFixed(2)} ${baselineY.toFixed(2)} Z`;
  return { linePath, areaPath };
}

/**
 * Computes the weighted mean mark from score-band histogram buckets.
 */
export function computeHistogramMean(
  buckets: HistogramBucketItem[],
  stepSize: number,
): number | null {
  let totalWeight = 0;
  let weightedSum = 0;
  for (const b of buckets) {
    if (b.count <= 0) continue;
    const midpoint = b.start + stepSize / 2;
    weightedSum += midpoint * b.count;
    totalWeight += b.count;
  }
  if (totalWeight <= 0) return null;
  return weightedSum / totalWeight;
}

export interface SubjectEdgeRow {
  subject: string;
  shortLabel: string;
  userScore: number;
  avgScore: number;
  delta: number;
  subjectRank: number | null;
}

export interface SubjectEdgeInsights {
  rows: SubjectEdgeRow[];
  maxAbsDelta: number;
  strongest: SubjectEdgeRow | null;
  weakest: SubjectEdgeRow | null;
  takeaway: string | null;
}

export function shortenSubjectLabel(subject: string): string {
  const cleaned = subject
    .replace(/^PART-[A-Z0-9]+\s*[-:(]?\s*/i, "")
    .replace(/\)$/, "")
    .trim();
  if (cleaned.length <= 16) return cleaned || subject;
  return cleaned
    .replace(/General Intelligence\s*(?:and|&)\s*Reasoning/i, "Reasoning")
    .replace(
      /General Knowledge\s*(?:and|&)\s*General Awareness/i,
      "Gen. Knowledge",
    )
    .replace(/General Awareness/i, "Gen. Awareness")
    .replace(/Quantitative Aptitude/i, "Quant")
    .replace(/English Comprehension/i, "English")
    .replace(/English Language/i, "English")
    .slice(0, 18);
}

export function computeSubjectEdgeInsights(
  subjects: SubjectScore[],
  subjectAverages: Record<string, string | null>,
  subjectLabels?: Record<string, string>,
): SubjectEdgeInsights {
  const rows: SubjectEdgeRow[] = [];
  for (const sub of subjects) {
    const rawAvg = subjectAverages[sub.subject];
    if (rawAvg === null || rawAvg === undefined) continue;
    const avgScore = Number(rawAvg);
    if (!Number.isFinite(avgScore)) continue;
    const userScore = Number(sub.marks) || 0;
    const delta = userScore - avgScore;
    const displayName = subjectLabels?.[sub.subject] ?? sub.subject;
    rows.push({
      subject: sub.subject,
      shortLabel: subjectLabels?.[sub.subject]
        ? formatCompactSubjectLabel(displayName)
        : shortenSubjectLabel(sub.subject),
      userScore,
      avgScore,
      delta,
      subjectRank: sub.subjectRank ?? null,
    });
  }

  // Preserve the exact Subject breakdown order; sort a shallow copy only for takeaway extremes.
  const ranked = [...rows].sort((a, b) => b.delta - a.delta);
  const maxAbsDelta = Math.max(1, ...rows.map((r) => Math.abs(r.delta)));
  const strongest = ranked[0] ?? null;
  const weakest = ranked[ranked.length - 1] ?? null;

  let takeaway: string | null = null;
  if (strongest && weakest && strongest.subject !== weakest.subject) {
    const rankClause = strongest.subjectRank
      ? ` (Rank ${strongest.subjectRank.toLocaleString()})`
      : "";
    if (weakest.delta < -0.05) {
      const gap = Math.abs(weakest.delta).toFixed(2);
      takeaway = `${strongest.shortLabel} is your strongest edge (${strongest.delta >= 0 ? "+" : ""}${strongest.delta.toFixed(2)} vs avg)${rankClause}. Lifting ${weakest.shortLabel} to the ${weakest.avgScore.toFixed(2)} average adds ${gap} marks.`;
    } else {
      takeaway = `You are ahead of average in every section, led by ${strongest.shortLabel} (+${strongest.delta.toFixed(2)} vs avg)${rankClause}.`;
    }
  } else if (strongest) {
    takeaway = `${strongest.shortLabel} is ${strongest.delta >= 0 ? "+" : ""}${strongest.delta.toFixed(2)} marks relative to the serious-candidate average.`;
  }

  return { rows, maxAbsDelta, strongest, weakest, takeaway };
}

export interface CategoryCutoffBand {
  low: number;
  mid: number;
  high: number;
  postCount: number;
}

/**
 * Applies gentle Gaussian kernel smoothing for sparse cohorts (so small sample
 * sizes render a clean, legible bell-like density curve instead of sharp spikes).
 * Exact real bucket counts remain untouched for tooltips and metric tiles.
 */
export function smoothHistogramForCurve(
  buckets: HistogramBucketItem[],
  stepSize: number,
  totalCandidates: number,
): { curveBuckets: HistogramBucketItem[]; isSmoothed: boolean } {
  if (buckets.length < 4) {
    return { curveBuckets: buckets, isSmoothed: false };
  }
  const interiorZeros = buckets.filter((b) => b.count === 0).length;
  const shouldSmooth =
    totalCandidates < 250 || interiorZeros / buckets.length > 0.2;
  if (!shouldSmooth) {
    return { curveBuckets: buckets, isSmoothed: false };
  }

  // Spread sparsely populated marks into a contiguous density grid with Gaussian sigma ~2.4 steps.
  const minS = buckets[0]?.start ?? 0;
  const maxS = buckets[buckets.length - 1]?.start ?? 0;
  const spanSteps = Math.max(1, Math.round((maxS - minS) / stepSize));
  const sampleCount = Math.min(28, Math.max(10, spanSteps + 1));
  const stride = Math.max(stepSize, (maxS - minS) / (sampleCount - 1));
  const sigma = stride * 1.45;

  const curveBuckets: HistogramBucketItem[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const center = minS + i * stride;
    let density = 0;
    for (const b of buckets) {
      if (b.count <= 0) continue;
      const dist = (b.start + stepSize / 2 - center) / sigma;
      density += b.count * Math.exp(-0.5 * dist * dist);
    }
    curveBuckets.push({ start: center, count: density });
  }
  return { curveBuckets, isSmoothed: true };
}

/**
 * Formats candidate subtitle without duplicating examDate when shiftKey already contains it.
 */
export function dedupeExamSubtitle(
  rollNumber: string,
  examDate: string,
  shiftKey: string,
): string {
  const prettyShift = shiftKey.replace("|", " · ").trim();
  const normalizedDate = examDate.trim();
  const shiftIncludesDate =
    Boolean(normalizedDate) &&
    prettyShift.toLowerCase().includes(normalizedDate.toLowerCase());
  const trimmedRoll = rollNumber.trim();
  const parts: string[] = trimmedRoll ? [`Roll ${trimmedRoll}`] : [];
  if (normalizedDate && !shiftIncludesDate) {
    parts.push(normalizedDate);
  }
  if (prettyShift) {
    parts.push(prettyShift);
  }
  return parts.join(" · ");
}

/**
 * Aggregates real vacancy cutoff thresholds for the candidate's vertical category.
 * Returns null when no cutoff rows exist in Postgres for that category.
 */
export function computeCategoryCutoffBand(
  vacancies: Array<{
    verticalCategory: VerticalCategory;
    cutoffLow: string | null;
    cutoffMid: string | null;
    cutoffHigh: string | null;
  }>,
  verticalCategory: VerticalCategory,
): CategoryCutoffBand | null {
  const matching = vacancies.filter(
    (v) =>
      v.verticalCategory === verticalCategory &&
      v.cutoffLow !== null &&
      v.cutoffMid !== null &&
      v.cutoffHigh !== null,
  );
  if (matching.length === 0) return null;

  const lows = matching
    .map((v) => Number(v.cutoffLow))
    .filter((n) => Number.isFinite(n));
  const mids = matching
    .map((v) => Number(v.cutoffMid))
    .filter((n) => Number.isFinite(n));
  const highs = matching
    .map((v) => Number(v.cutoffHigh))
    .filter((n) => Number.isFinite(n));

  if (lows.length === 0 || mids.length === 0 || highs.length === 0) return null;
  mids.sort((a, b) => a - b);
  const midIdx = Math.floor(mids.length / 2);

  return {
    low: Math.min(...lows),
    mid: mids[midIdx] ?? mids[0] ?? 0,
    high: Math.max(...highs),
    postCount: matching.length,
  };
}

export interface RankedShiftEntry {
  shift: ShiftDifficultyRow;
  /** Zero-based index inside the hardest -> easiest sorted list. */
  idx: number;
  /** Tie-aware competition rank (1 = lowest mean = hardest). */
  displayRank: number;
}

export interface ShiftDisplaySummary {
  sorted: RankedShiftEntry[];
  hardest: RankedShiftEntry | undefined;
  easiest: RankedShiftEntry | undefined;
  userEntry: RankedShiftEntry | undefined;
  harderCount: number;
  easierCount: number;
  tiedCount: number;
  subtitle: string | null;
}

/**
 * Computes tie-aware competition ranks (1 = hardest / lowest mean) using exact
 * fixed-point BigInt decimals so Shift Difficulty subtitles never suffer from
 * floating-point drift or ambiguous "#9 hardest" phrasing.
 */
export function computeShiftDisplaySummary(
  shifts: ShiftDifficultyRow[],
  userShiftKey: string,
): ShiftDisplaySummary {
  const withMean = shifts
    .map((shift) => ({
      shift,
      mean5: parseDecimal(shift.meanRawScore),
    }))
    .sort((a, b) =>
      a.mean5 < b.mean5
        ? -1
        : a.mean5 > b.mean5
          ? 1
          : a.shift.shiftKey.localeCompare(b.shift.shiftKey),
    );

  const sorted: RankedShiftEntry[] = [];
  for (let i = 0; i < withMean.length; i++) {
    const item = withMean[i];
    if (!item) continue;
    const prev = withMean[i - 1];
    const displayRank =
      prev && prev.mean5 === item.mean5
        ? (sorted[i - 1]?.displayRank ?? i + 1)
        : i + 1;
    sorted.push({
      shift: item.shift,
      idx: i,
      displayRank,
    });
  }

  const userIdx = withMean.findIndex(
    (item) => item.shift.shiftKey === userShiftKey,
  );
  const userItem = userIdx >= 0 ? withMean[userIdx] : undefined;
  const userEntry = userIdx >= 0 ? sorted[userIdx] : undefined;

  let harderCount = 0;
  let easierCount = 0;
  let tiedCount = 0;
  let subtitle: string | null = null;

  if (withMean.length === 1) {
    subtitle = "Only 1 shift available yet";
  } else if (userItem && userEntry) {
    for (let i = 0; i < withMean.length; i++) {
      if (i === userIdx) continue;
      const other = withMean[i];
      if (!other) continue;
      if (other.mean5 < userItem.mean5) harderCount++;
      else if (other.mean5 > userItem.mean5) easierCount++;
      else tiedCount++;
    }
    const total = withMean.length;
    if (harderCount === 0 && tiedCount === 0) {
      subtitle = `Your shift is the hardest of ${total} (${easierCount} easier)`;
    } else if (easierCount === 0 && tiedCount === 0) {
      subtitle = `Your shift is the easiest of ${total} (${harderCount} harder)`;
    } else if (tiedCount > 0) {
      subtitle = `Your shift ties at #${userEntry.displayRank} of ${total} (${harderCount} harder, ${easierCount} easier, ${tiedCount} tied)`;
    } else {
      subtitle = `Your shift ranks #${userEntry.displayRank} of ${total} (${harderCount} harder, ${easierCount} easier)`;
    }
  }

  return {
    sorted,
    hardest: sorted[0],
    easiest: sorted[sorted.length - 1],
    userEntry,
    harderCount,
    easierCount,
    tiedCount,
    subtitle,
  };
}

export interface CumulativeBandPoint {
  start: number;
  count: number;
  cumCount: number;
  /** Fraction of candidates strictly below or within this band (0..100). */
  cumPct: number;
}

/**
 * Finds the highest score band where at least `topFraction` (e.g. 0.1 for Top 10%,
 * 0.25 for Top 25%, 0.5 for Median) of candidates sit at or above that band.
 */
export function computePercentileScoreBand(
  buckets: HistogramBucketItem[],
  totalCandidates: number,
  topFraction: number,
): number | null {
  if (buckets.length === 0 || totalCandidates <= 0) return null;
  const targetCount = totalCandidates * topFraction;
  let running = 0;
  for (let i = buckets.length - 1; i >= 0; i--) {
    const b = buckets[i];
    if (!b) continue;
    running += b.count;
    if (running >= targetCount) return b.start;
  }
  return buckets[0]?.start ?? null;
}

/**
 * Builds an ascending cumulative distribution (CDF) series for the interactive
 * percentile view ("At mark X, what % of candidates are at or below X?").
 */
export function computeCumulativeDistributionSeries(
  buckets: HistogramBucketItem[],
  totalCandidates: number,
): CumulativeBandPoint[] {
  if (buckets.length === 0 || totalCandidates <= 0) return [];
  const sorted = [...buckets].sort((a, b) => a.start - b.start);
  let cum = 0;
  return sorted.map((b) => {
    cum += b.count;
    return {
      start: b.start,
      count: b.count,
      cumCount: cum,
      cumPct: Math.max(0, Math.min(100, (cum / totalCandidates) * 100)),
    };
  });
}
