"use client";

import {
  type ShiftDifficultyRow,
  type SubjectScore,
  VERTICAL_CATEGORIES,
  type VerticalCategory,
} from "@repo/shared";
import {
  Activity,
  BarChart3,
  Lightbulb,
  Minus,
  Plus,
  RotateCcw,
  TrendingUp,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useId, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";
import {
  buildSmoothCurvePath,
  type CategoryCutoffBand,
  computeCumulativeDistributionSeries,
  computeHistogramMean,
  computePercentileScoreBand,
  computeShiftDisplaySummary,
  computeSubjectEdgeInsights,
  smoothHistogramForCurve,
} from "./scorecard-visual-math";

const CATEGORY_PILLS: ("ALL" | VerticalCategory)[] = [
  "ALL",
  ...VERTICAL_CATEGORIES,
];

const GENDER_OPTIONS: Array<{
  key: "ALL" | "MALE" | "FEMALE";
  label: string;
}> = [
  { key: "ALL", label: "All" },
  { key: "MALE", label: "Male" },
  { key: "FEMALE", label: "Female" },
];

function computeNiceTicks(
  minVal: number,
  maxVal: number,
  targetCount: number,
): number[] {
  const range = Math.max(1, maxVal - minVal);
  const rawStep = range / Math.max(1, targetCount - 1);
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const residual = rawStep / magnitude;
  const niceFactor =
    residual <= 1
      ? 1
      : residual <= 2
        ? 2
        : residual <= 2.5
          ? 2.5
          : residual <= 5
            ? 5
            : 10;
  const step = Math.max(1, niceFactor * magnitude);
  const start = Math.ceil(minVal / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= maxVal; v += step) {
    ticks.push(Math.round(v * 100) / 100);
  }
  return ticks;
}

type DistributionViewMode = "curve" | "bars" | "cdf";

const DIST_VIEW_MODES: Array<{
  key: DistributionViewMode;
  label: string;
  icon: typeof Activity;
}> = [
  { key: "curve", label: "Curve", icon: Activity },
  { key: "bars", label: "Bars", icon: BarChart3 },
  { key: "cdf", label: "CDF %", icon: TrendingUp },
];

export function DistributionCurveCard({
  buckets,
  stepSize,
  totalCandidates,
  userScore,
  exactMeanScore,
  exactOverallAtOrAbove,
  exactOverallBelow,
  exactOverallBand,
  cutoffBand,
  userCategory,
  activeCategory,
  activeGender,
  snapshotBuiltAt,
  onCategoryChange,
  onGenderChange,
}: {
  buckets: { start: number; count: number }[];
  stepSize: number;
  totalCandidates: number;
  userScore: string;
  exactMeanScore?: string | null;
  exactOverallAtOrAbove?: number;
  exactOverallBelow?: number;
  exactOverallBand?: number;
  cutoffBand?: CategoryCutoffBand | null;
  userCategory?: VerticalCategory;
  activeCategory: string;
  activeGender: "ALL" | "MALE" | "FEMALE";
  snapshotBuiltAt?: string;
  onCategoryChange: (cat: "ALL" | VerticalCategory) => void;
  onGenderChange: (gender: "ALL" | "MALE" | "FEMALE") => void;
}) {
  const clipTailId = useId();
  const baseFillGradId = useId();
  const tailFillGradId = useId();
  const cdfFillGradId = useId();
  const dragPointerRef = useRef<number | null>(null);
  const didDragMoveRef = useRef(false);
  const dragOriginXRef = useRef(0);
  const dragOriginYRef = useRef(0);
  const touchLockRef = useRef<"none" | "x" | "y">("none");

  const numericUserScore = Number(userScore) || 0;
  const userBucket = Math.floor(numericUserScore / stepSize) * stepSize;
  const [selectedStart, setSelectedStart] = useState<number | null>(null);
  const [hoveredStart, setHoveredStart] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<DistributionViewMode>("curve");

  const isHovering = hoveredStart !== null;
  const isPinned = selectedStart !== null;
  // Live hover previews immediately; leaving smoothly returns to pinned band or You.
  const activeStart = hoveredStart ?? selectedStart ?? userBucket;

  const minBucket =
    buckets.length > 0 ? Math.min(buckets[0]?.start ?? 0, userBucket) : 0;
  const maxBucket =
    buckets.length > 0
      ? Math.max(buckets[buckets.length - 1]?.start ?? 100, userBucket)
      : Math.max(100, userBucket);

  const clampBucket = (val: number) =>
    Math.max(
      minBucket,
      Math.min(maxBucket, Math.floor(val / stepSize) * stepSize),
    );

  const clampedStart = Math.max(minBucket, Math.min(maxBucket, activeStart));
  const useExactUserCounts =
    hoveredStart === null &&
    selectedStart === null &&
    activeCategory === "ALL" &&
    activeGender === "ALL" &&
    exactOverallAtOrAbove !== undefined &&
    exactOverallBelow !== undefined &&
    totalCandidates > 0;
  const exactBucketCount = useExactUserCounts
    ? (exactOverallBand ??
      buckets.find((b) => b.start === clampedStart)?.count ??
      0)
    : (buckets.find((b) => b.start === clampedStart)?.count ?? 0);
  const atOrAbove = useExactUserCounts
    ? exactOverallAtOrAbove
    : buckets
        .filter((b) => b.start >= clampedStart)
        .reduce((acc, b) => acc + b.count, 0);
  const below = useExactUserCounts
    ? exactOverallBelow
    : Math.max(0, totalCandidates - atOrAbove);
  const topPct =
    totalCandidates > 0 ? (atOrAbove / totalCandidates) * 100 : null;
  const bandSharePct =
    totalCandidates > 0 ? (exactBucketCount / totalCandidates) * 100 : 0;
  const belowSharePct =
    totalCandidates > 0 ? (below / totalCandidates) * 100 : 0;
  const cdfAtBandPct =
    totalCandidates > 0
      ? Math.min(100, ((below + exactBucketCount) / totalCandidates) * 100)
      : 0;

  // Baseline counts for the user's real standing so other bands show crisp delta vs You.
  const userBandAtOrAbove = useMemo(() => {
    if (
      activeCategory === "ALL" &&
      activeGender === "ALL" &&
      exactOverallAtOrAbove !== undefined
    ) {
      return exactOverallAtOrAbove;
    }
    return buckets
      .filter((b) => b.start >= userBucket)
      .reduce((acc, b) => acc + b.count, 0);
  }, [
    activeCategory,
    activeGender,
    exactOverallAtOrAbove,
    buckets,
    userBucket,
  ]);
  const userBandTopPct =
    totalCandidates > 0 ? (userBandAtOrAbove / totalCandidates) * 100 : null;
  const estRankAtBand =
    totalCandidates > 0 ? Math.max(1, Math.min(totalCandidates, atOrAbove)) : 0;
  const isViewingCustom = hoveredStart !== null || selectedStart !== null;
  const bandMidScore = clampedStart + stepSize / 2;
  const markDeltaVsUser = isViewingCustom ? bandMidScore - numericUserScore : 0;
  const rankDeltaVsUser =
    isViewingCustom && totalCandidates > 0
      ? userBandAtOrAbove - estRankAtBand
      : 0;

  // Prefer exact DB/BigInt mean when available so this matches Shift Difficulty identically.
  const meanScore = useMemo(() => {
    if (
      exactMeanScore !== null &&
      exactMeanScore !== undefined &&
      exactMeanScore !== ""
    ) {
      const parsed = Number(exactMeanScore);
      if (Number.isFinite(parsed)) return parsed;
    }
    return computeHistogramMean(buckets, stepSize);
  }, [exactMeanScore, buckets, stepSize]);

  // Smooth sparse cohorts visually while keeping raw bars & KPI tiles strictly exact.
  const { curveBuckets, isSmoothed } = useMemo(
    () => smoothHistogramForCurve(buckets, stepSize, totalCandidates),
    [buckets, stepSize, totalCandidates],
  );

  // Ascending CDF points for percentile curve mode.
  const cdfSeries = useMemo(
    () => computeCumulativeDistributionSeries(buckets, totalCandidates),
    [buckets, totalCandidates],
  );

  // Quick-jump milestone bands computed strictly from real histogram counts.
  const top10Band = useMemo(
    () => computePercentileScoreBand(buckets, totalCandidates, 0.1),
    [buckets, totalCandidates],
  );
  const top25Band = useMemo(
    () => computePercentileScoreBand(buckets, totalCandidates, 0.25),
    [buckets, totalCandidates],
  );
  const medianBand = useMemo(
    () => computePercentileScoreBand(buckets, totalCandidates, 0.5),
    [buckets, totalCandidates],
  );

  // Softly pad curve domain so both ends taper cleanly to 0 (no vertical cliff wall).
  const W = 720;
  const H = 212;
  const padT = 22;
  const baselineY = H;
  const plotH = baselineY - padT;

  const domainPad = Math.max(stepSize * 2, (maxBucket - minBucket) * 0.045);
  const domainMin = Math.max(0, minBucket - domainPad);
  const domainMax = maxBucket + stepSize + domainPad;
  const span = Math.max(stepSize, domainMax - domainMin);
  const rawMaxCount = Math.max(1, ...buckets.map((b) => b.count));
  const curveMaxCount = Math.max(1, ...curveBuckets.map((b) => b.count));

  const pctForScore = (val: number) =>
    Math.max(0, Math.min(100, ((val - domainMin) / span) * 100));

  const curveData = useMemo(() => {
    if (curveBuckets.length === 0) return null;
    const toX = (val: number) =>
      Math.max(0, Math.min(1, (val - domainMin) / span)) * W;
    const pts = curveBuckets.map((b) => ({
      x: toX(b.start + (isSmoothed ? 0 : stepSize / 2)),
      y: baselineY - (b.count / curveMaxCount) * plotH,
      bucket: b,
    }));
    const firstPt = pts[0];
    const lastPt = pts[pts.length - 1];
    const leftAnchorX = firstPt ? Math.max(0, firstPt.x - 28) : 0;
    const rightAnchorX = lastPt ? Math.min(W, lastPt.x + 28) : W;
    const padded = [
      { x: leftAnchorX, y: baselineY },
      ...pts,
      { x: rightAnchorX, y: baselineY },
    ];
    const paths = buildSmoothCurvePath(padded, baselineY);
    return { pts, ...paths };
  }, [
    curveBuckets,
    curveMaxCount,
    domainMin,
    span,
    stepSize,
    isSmoothed,
    plotH,
  ]);

  const cdfCurveData = useMemo(() => {
    if (cdfSeries.length === 0) return null;
    const toX = (val: number) =>
      Math.max(0, Math.min(1, (val - domainMin) / span)) * W;
    const pts = cdfSeries.map((pt) => ({
      x: toX(pt.start + stepSize / 2),
      y: baselineY - (pt.cumPct / 100) * plotH,
      pt,
    }));
    const paths = buildSmoothCurvePath(pts, baselineY);
    return { pts, ...paths };
  }, [cdfSeries, domainMin, span, stepSize, plotH]);

  const markerScore = isViewingCustom
    ? clampedStart + stepSize / 2
    : numericUserScore;
  const markerPct = pctForScore(markerScore);
  const markerX = (markerPct / 100) * W;
  const userPct = pctForScore(numericUserScore);
  const avgPct = meanScore !== null ? pctForScore(meanScore) : null;
  const showCutoffLine =
    Boolean(cutoffBand) &&
    (activeCategory === "ALL" || activeCategory === userCategory) &&
    cutoffBand !== null &&
    cutoffBand !== undefined &&
    cutoffBand.mid >= domainMin &&
    cutoffBand.mid <= domainMax;
  const cutoffPct =
    showCutoffLine && cutoffBand ? pctForScore(cutoffBand.mid) : null;

  const markerYPct = useMemo(() => {
    if (viewMode === "bars") {
      const cnt = buckets.find((b) => b.start === clampedStart)?.count ?? 0;
      const barH = (cnt / rawMaxCount) * (plotH * 0.9);
      return ((baselineY - barH) / H) * 100;
    }
    if (viewMode === "cdf") {
      return ((baselineY - (cdfAtBandPct / 100) * plotH) / H) * 100;
    }
    if (!curveData || curveData.pts.length === 0) return 100;
    let best = curveData.pts[0];
    let bestDist = Infinity;
    for (const pt of curveData.pts) {
      const d = Math.abs(pt.x - markerX);
      if (d < bestDist) {
        bestDist = d;
        best = pt;
      }
    }
    return best ? (best.y / H) * 100 : 100;
  }, [
    viewMode,
    buckets,
    clampedStart,
    rawMaxCount,
    plotH,
    cdfAtBandPct,
    curveData,
    markerX,
  ]);

  const desktopTicks = useMemo(
    () => computeNiceTicks(domainMin, domainMax, 7),
    [domainMin, domainMax],
  );
  const mobileTicks = useMemo(
    () => computeNiceTicks(domainMin, domainMax, 5),
    [domainMin, domainMax],
  );

  const markerSpring = {
    type: "spring" as const,
    stiffness: 320,
    damping: 32,
    mass: 0.65,
  };
  const activeLabel = isViewingCustom
    ? `Band: ${clampedStart}–${clampedStart + stepSize}`
    : `You: ${numericUserScore.toFixed(2)}`;
  const tooltipLeftPct = Math.max(15, Math.min(85, markerPct));
  const showTooltipBelow = markerYPct < 34;

  // Map click/hover/drag coordinates cleanly back to the exact score band.
  const bucketFromClientX = (
    el: HTMLElement,
    clientX: number,
  ): number | null => {
    if (buckets.length === 0) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return clampBucket(domainMin + ratio * span);
  };

  const quickJumps = useMemo(() => {
    const snap = (val: number) =>
      Math.max(
        minBucket,
        Math.min(maxBucket, Math.floor(val / stepSize) * stepSize),
      );
    const items: Array<{
      id: string;
      label: string;
      target: number | null;
      isUser?: boolean;
      isCutoff?: boolean;
    }> = [
      {
        id: "you",
        label: `You (${numericUserScore.toFixed(2)})`,
        target: null,
        isUser: true,
      },
    ];
    if (meanScore !== null) {
      items.push({
        id: "avg",
        label: `Avg (${meanScore.toFixed(1)})`,
        target: snap(meanScore),
      });
    }
    if (medianBand !== null) {
      items.push({
        id: "median",
        label: `Median (${medianBand})`,
        target: medianBand,
      });
    }
    if (top25Band !== null) {
      items.push({
        id: "top25",
        label: `Top 25% (${top25Band}+)`,
        target: top25Band,
      });
    }
    if (top10Band !== null) {
      items.push({
        id: "top10",
        label: `Top 10% (${top10Band}+)`,
        target: top10Band,
      });
    }
    if (showCutoffLine && cutoffBand) {
      items.push({
        id: "cutoff",
        label: `${userCategory ?? "Cutoff"} (~${cutoffBand.mid.toFixed(1)})`,
        target: snap(cutoffBand.mid),
        isCutoff: true,
      });
    }
    return items;
  }, [
    numericUserScore,
    meanScore,
    medianBand,
    top25Band,
    top10Band,
    showCutoffLine,
    cutoffBand,
    userCategory,
    minBucket,
    maxBucket,
    stepSize,
  ]);

  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-surface p-3.5 shadow-xs sm:p-5">
      {/* Row 1: Calm Title + View Mode Switcher */}
      <div className="mb-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-foreground">
            Where everyone scored
          </h2>
          <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
            Distribution of {totalCandidates.toLocaleString()} checked
            candidates
            {userBandTopPct !== null && (
              <>
                {" "}
                — you are in the{" "}
                <strong className="text-success-foreground">
                  Top {userBandTopPct.toFixed(2)}%
                </strong>
              </>
            )}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Chart view mode"
          className="grid w-full shrink-0 grid-cols-3 rounded-full border border-border bg-background p-0.5 text-[11px] font-semibold sm:inline-flex sm:w-auto"
        >
          {DIST_VIEW_MODES.map((m) => {
            const Icon = m.icon;
            const active = viewMode === m.key;
            return (
              <button
                key={m.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setViewMode(m.key)}
                className={cn(
                  "relative inline-flex items-center justify-center gap-1.5 rounded-full px-2.5 py-1.5 transition-colors sm:py-1",
                  active
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {active && (
                  <motion.span
                    layoutId="dist-view-mode-pill"
                    transition={{
                      type: "spring",
                      stiffness: 400,
                      damping: 32,
                    }}
                    className="absolute inset-0 rounded-full bg-surface shadow-2xs ring-1 ring-border/70"
                  />
                )}
                <Icon className="relative z-10 h-3 w-3 shrink-0" />
                <span className="relative z-10">{m.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Row 2: Single Balanced Filter Strip (scrollable single-line on mobile) */}
      <div className="mb-3 flex flex-col gap-2 border-y border-border/65 py-2.5 sm:mb-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2.5">
        <div className="flex w-full items-center gap-1.5 overflow-x-auto [scrollbar-width:none] sm:w-auto sm:flex-wrap sm:overflow-visible [&::-webkit-scrollbar]:hidden">
          <span className="mr-0.5 shrink-0 text-[10.5px] font-semibold text-muted-foreground">
            Category
          </span>
          {CATEGORY_PILLS.map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => onCategoryChange(cat)}
                className={cn(
                  "relative shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors sm:px-2.5 sm:py-0.5",
                  active
                    ? "border-transparent text-accent-foreground"
                    : "border-border bg-background text-muted-foreground hover:bg-surface-muted hover:text-foreground",
                )}
              >
                {active && (
                  <motion.span
                    layoutId="dist-category-pill"
                    transition={{
                      type: "spring",
                      stiffness: 380,
                      damping: 30,
                    }}
                    className="absolute inset-0 rounded-full bg-accent shadow-2xs"
                  />
                )}
                <span className="relative z-10">
                  {cat === "ALL" ? "All" : cat}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-start sm:gap-1.5">
          <span className="shrink-0 text-[10.5px] font-semibold text-muted-foreground">
            Gender
          </span>
          <div className="grid flex-1 grid-cols-3 rounded-full border border-border bg-background p-0.5 text-[11px] font-semibold sm:inline-flex sm:flex-none">
            {GENDER_OPTIONS.map((opt) => {
              const active = activeGender === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => onGenderChange(opt.key)}
                  className={cn(
                    "relative flex items-center justify-center rounded-full px-2.5 py-1.5 transition-colors sm:py-0.5",
                    active
                      ? "text-accent-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="dist-gender-pill"
                      transition={{
                        type: "spring",
                        stiffness: 380,
                        damping: 30,
                      }}
                      className="absolute inset-0 rounded-full bg-accent shadow-2xs"
                    />
                  )}
                  <span className="relative z-10">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="grid items-stretch gap-3 sm:gap-3.5 lg:grid-cols-12">
        {/* Left: Interactive Density Curve / Bars / Cumulative CDF */}
        <div className="flex min-w-0 flex-col justify-between rounded-xl border border-border bg-background/55 p-3 sm:px-4 sm:py-3.5 lg:col-span-9">
          {buckets.length === 0 || !curveData ? (
            <div className="flex h-48 items-center justify-center text-center text-xs text-muted-foreground sm:h-52">
              No candidates match{" "}
              {activeCategory === "ALL" ? "this view" : activeCategory}
              {activeGender !== "ALL" ? ` · ${activeGender.toLowerCase()}` : ""}{" "}
              yet.
            </div>
          ) : (
            <div className="space-y-1.5">
              {/* Quiet Legend (mobile gets compact single-row live readout; desktop avoids duplicate Avg!) */}
              <div className="flex items-center justify-between gap-2 text-[10.5px] text-muted-foreground">
                <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
                  <span
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-bold tabular-nums sm:hidden",
                      viewMode === "cdf"
                        ? "border-accent-border bg-accent-soft/70 text-accent-text"
                        : "border-success-border bg-success-soft text-success-foreground",
                    )}
                  >
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full",
                        viewMode === "cdf" ? "bg-accent" : "bg-success",
                      )}
                    />
                    {activeLabel}
                  </span>
                  {isViewingCustom && (
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums sm:hidden",
                        markDeltaVsUser >= 0
                          ? "bg-success-soft text-success-foreground"
                          : "bg-danger-soft text-danger-foreground",
                      )}
                    >
                      {markDeltaVsUser >= 0 ? "+" : ""}
                      {markDeltaVsUser.toFixed(1)}
                    </span>
                  )}
                  {!isViewingCustom && viewMode === "cdf" && (
                    <span className="shrink-0 font-mono text-[10px] font-semibold text-accent-text tabular-nums sm:hidden">
                      {cdfAtBandPct.toFixed(0)}%ile
                    </span>
                  )}
                  {viewMode === "cdf" ? (
                    <span className="hidden items-center gap-1.5 sm:inline-flex">
                      <span className="h-2 w-2 rounded-full bg-accent" />
                      Cumulative % of candidates at or below mark
                    </span>
                  ) : (
                    <>
                      <span className="hidden items-center gap-1.5 sm:inline-flex">
                        <span className="h-2 w-2 rounded-full bg-accent" />
                        Behind band
                      </span>
                      <span className="hidden items-center gap-1.5 sm:inline-flex">
                        <span className="h-2 w-2 rounded-full bg-success" />
                        At or ahead
                      </span>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {meanScore !== null && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2 py-0.5 font-mono text-[10px] font-semibold text-foreground tabular-nums sm:hidden">
                      Avg {meanScore.toFixed(2)}
                    </span>
                  )}
                  {showCutoffLine && cutoffBand && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-warning-border bg-warning-soft px-2 py-0.5 font-mono text-[10px] font-bold text-warning-foreground tabular-nums">
                      Cutoff ~{cutoffBand.mid.toFixed(1)}
                    </span>
                  )}
                </div>
              </div>

              {/* Plot Area */}
              <div className="relative px-0.5 pt-1 sm:px-1 sm:pt-7">
                <div className="relative h-[180px] w-full border-b border-border sm:h-[208px]">
                  {/* Horizontal hairline gridlines aligned to exact SVG coordinates */}
                  {viewMode === "cdf"
                    ? [100, 75, 50, 25].map((lvl) => {
                        const topPctLine =
                          ((baselineY - (lvl / 100) * plotH) / H) * 100;
                        return (
                          <div
                            key={`cdf-grid-${lvl}`}
                            aria-hidden="true"
                            style={{ top: `${topPctLine}%` }}
                            className="pointer-events-none absolute inset-x-0 border-t border-dashed border-border/65"
                          >
                            <span className="absolute -top-2.5 left-0 rounded bg-background/90 px-1 font-mono text-[9.5px] font-semibold text-muted-foreground tabular-nums">
                              {lvl}%
                            </span>
                          </div>
                        );
                      })
                    : [25, 50, 75].map((pct) => (
                        <div
                          key={`grid-${pct}`}
                          aria-hidden="true"
                          style={{ top: `${pct}%` }}
                          className="pointer-events-none absolute inset-x-0 border-t border-dashed border-border/65"
                        />
                      ))}

                  {/* SVG Canvas: Curve / Bars / Cumulative CDF */}
                  <svg
                    viewBox={`0 0 ${W} ${H}`}
                    preserveAspectRatio="none"
                    className="h-full w-full overflow-visible select-none"
                    role="img"
                    aria-label="Interactive score distribution chart"
                  >
                    <defs>
                      <linearGradient
                        id={baseFillGradId}
                        x1="0"
                        y1={padT}
                        x2="0"
                        y2={baselineY}
                        gradientUnits="userSpaceOnUse"
                      >
                        <stop
                          offset="0%"
                          stopColor="var(--accent)"
                          stopOpacity="0.15"
                        />
                        <stop
                          offset="100%"
                          stopColor="var(--accent)"
                          stopOpacity="0.01"
                        />
                      </linearGradient>
                      <linearGradient
                        id={tailFillGradId}
                        x1="0"
                        y1={padT}
                        x2="0"
                        y2={baselineY}
                        gradientUnits="userSpaceOnUse"
                      >
                        <stop
                          offset="0%"
                          stopColor="var(--success)"
                          stopOpacity="0.32"
                        />
                        <stop
                          offset="100%"
                          stopColor="var(--success)"
                          stopOpacity="0.04"
                        />
                      </linearGradient>
                      <linearGradient
                        id={cdfFillGradId}
                        x1="0"
                        y1={padT}
                        x2="0"
                        y2={baselineY}
                        gradientUnits="userSpaceOnUse"
                      >
                        <stop
                          offset="0%"
                          stopColor="var(--accent)"
                          stopOpacity="0.22"
                        />
                        <stop
                          offset="100%"
                          stopColor="var(--accent)"
                          stopOpacity="0.02"
                        />
                      </linearGradient>
                      <clipPath id={clipTailId}>
                        <motion.rect
                          initial={false}
                          animate={{
                            x: markerX,
                            width: Math.max(0, W - markerX),
                          }}
                          transition={markerSpring}
                          y={0}
                          height={H}
                        />
                      </clipPath>
                    </defs>

                    {viewMode === "curve" && (
                      <>
                        {/* Faint exact histogram bars underneath curve; active band glows */}
                        {buckets.map((b) => {
                          if (b.count <= 0) return null;
                          const barX = ((b.start - domainMin) / span) * W;
                          const barW = Math.max(
                            2,
                            (stepSize / span) * W * 0.78,
                          );
                          const barH = (b.count / rawMaxCount) * (plotH * 0.85);
                          const isSelected = b.start === clampedStart;
                          return (
                            <rect
                              key={`bar-${b.start}`}
                              x={barX + ((stepSize / span) * W - barW) / 2}
                              y={baselineY - barH}
                              width={barW}
                              height={barH}
                              rx={2}
                              fill={
                                isSelected
                                  ? "var(--success)"
                                  : "var(--foreground)"
                              }
                              fillOpacity={isSelected ? 0.32 : 0.06}
                            />
                          );
                        })}

                        <motion.path
                          key={`base-${activeCategory}-${activeGender}`}
                          d={curveData.areaPath}
                          fill={`url(#${baseFillGradId})`}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          transition={{ duration: 0.35 }}
                        />
                        <motion.path
                          key={`tail-${activeCategory}-${activeGender}`}
                          d={curveData.areaPath}
                          fill={`url(#${tailFillGradId})`}
                          clipPath={`url(#${clipTailId})`}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          transition={{ duration: 0.4, delay: 0.05 }}
                        />
                        <motion.path
                          key={`line-base-${activeCategory}-${activeGender}`}
                          d={curveData.linePath}
                          fill="none"
                          stroke="var(--accent)"
                          strokeWidth="2.3"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          vectorEffect="non-scaling-stroke"
                          initial={{ pathLength: 0 }}
                          animate={{ pathLength: 1 }}
                          transition={{
                            duration: 0.65,
                            ease: [0.22, 1, 0.36, 1],
                          }}
                        />
                        <motion.path
                          key={`line-tail-${activeCategory}-${activeGender}`}
                          d={curveData.linePath}
                          fill="none"
                          stroke="var(--success)"
                          strokeWidth="2.4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          vectorEffect="non-scaling-stroke"
                          clipPath={`url(#${clipTailId})`}
                          initial={{ pathLength: 0 }}
                          animate={{ pathLength: 1 }}
                          transition={{
                            duration: 0.65,
                            ease: [0.22, 1, 0.36, 1],
                          }}
                        />
                      </>
                    )}

                    {viewMode === "bars" &&
                      buckets.map((b) => {
                        if (b.count <= 0) return null;
                        const slotW = (stepSize / span) * W;
                        const barW = Math.max(3, slotW * 0.8);
                        const barX =
                          ((b.start - domainMin) / span) * W +
                          (slotW - barW) / 2;
                        const barH = Math.max(
                          3,
                          (b.count / rawMaxCount) * (plotH * 0.9),
                        );
                        const isSelected = b.start === clampedStart;
                        const isAhead = b.start >= clampedStart;
                        return (
                          <rect
                            key={`hist-bar-${b.start}`}
                            x={barX}
                            y={baselineY - barH}
                            width={barW}
                            height={barH}
                            rx={3}
                            fill={
                              isSelected || isAhead
                                ? "var(--success)"
                                : "var(--accent)"
                            }
                            fillOpacity={
                              isSelected ? 0.92 : isAhead ? 0.58 : 0.36
                            }
                            stroke={isSelected ? "var(--foreground)" : "none"}
                            strokeOpacity={isSelected ? 0.35 : 0}
                            strokeWidth={1.2}
                            vectorEffect="non-scaling-stroke"
                          />
                        );
                      })}

                    {viewMode === "cdf" && cdfCurveData && (
                      <>
                        <motion.path
                          key={`cdf-area-${activeCategory}-${activeGender}`}
                          d={cdfCurveData.areaPath}
                          fill={`url(#${cdfFillGradId})`}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          transition={{ duration: 0.35 }}
                        />
                        <motion.path
                          key={`cdf-line-${activeCategory}-${activeGender}`}
                          d={cdfCurveData.linePath}
                          fill="none"
                          stroke="var(--accent)"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          vectorEffect="non-scaling-stroke"
                          initial={{ pathLength: 0 }}
                          animate={{ pathLength: 1 }}
                          transition={{
                            duration: 0.65,
                            ease: [0.22, 1, 0.36, 1],
                          }}
                        />
                      </>
                    )}
                  </svg>

                  {/* Interactive Hover / Drag-Scrub / Click-to-Pin Surface */}
                  <button
                    type="button"
                    aria-label={`Interactive distribution chart. Band ${clampedStart} to ${clampedStart + stepSize}. Use left or right arrows to step, Shift+Arrow to jump 5 bands, Escape to reset to your marks.`}
                    onPointerMove={(e) => {
                      const next = bucketFromClientX(
                        e.currentTarget,
                        e.clientX,
                      );
                      if (next === null) return;
                      if (dragPointerRef.current === e.pointerId) {
                        const dx = Math.abs(e.clientX - dragOriginXRef.current);
                        const dy = Math.abs(e.clientY - dragOriginYRef.current);
                        if (e.pointerType === "touch") {
                          if (touchLockRef.current === "none") {
                            if (dx > 8 && dx > dy * 1.2) {
                              touchLockRef.current = "x";
                            } else if (dy > 8) {
                              touchLockRef.current = "y";
                              return;
                            } else {
                              return;
                            }
                          } else if (touchLockRef.current === "y") {
                            return;
                          }
                        }
                        if (dx > 4) didDragMoveRef.current = true;
                        setHoveredStart(next);
                        setSelectedStart(next);
                      } else if (e.pointerType === "mouse") {
                        setHoveredStart(next);
                      }
                    }}
                    onPointerDown={(e) => {
                      dragPointerRef.current = e.pointerId;
                      dragOriginXRef.current = e.clientX;
                      dragOriginYRef.current = e.clientY;
                      didDragMoveRef.current = false;
                      touchLockRef.current = "none";
                      if (e.pointerType === "mouse") {
                        e.currentTarget.setPointerCapture(e.pointerId);
                      }
                    }}
                    onPointerUp={(e) => {
                      if (dragPointerRef.current === e.pointerId) {
                        if (e.pointerType === "mouse") {
                          e.currentTarget.releasePointerCapture(e.pointerId);
                        }
                        dragPointerRef.current = null;
                        touchLockRef.current = "none";
                        if (e.pointerType !== "mouse") {
                          setHoveredStart(null);
                        }
                      }
                    }}
                    onPointerCancel={() => {
                      dragPointerRef.current = null;
                      touchLockRef.current = "none";
                      setHoveredStart(null);
                    }}
                    onPointerLeave={(e) => {
                      if (e.pointerType === "mouse") {
                        setHoveredStart(null);
                      }
                    }}
                    onClick={(e) => {
                      if (didDragMoveRef.current) {
                        didDragMoveRef.current = false;
                        return;
                      }
                      const next = bucketFromClientX(
                        e.currentTarget,
                        e.clientX,
                      );
                      if (next === null) return;
                      setSelectedStart((prev) => (prev === next ? null : next));
                    }}
                    onKeyDown={(e) => {
                      const step = e.shiftKey ? stepSize * 5 : stepSize;
                      if (e.key === "ArrowLeft") {
                        e.preventDefault();
                        setSelectedStart(
                          Math.max(minBucket, clampedStart - step),
                        );
                      } else if (e.key === "ArrowRight") {
                        e.preventDefault();
                        setSelectedStart(
                          Math.min(maxBucket, clampedStart + step),
                        );
                      } else if (e.key === "Home") {
                        e.preventDefault();
                        setSelectedStart(minBucket);
                      } else if (e.key === "End") {
                        e.preventDefault();
                        setSelectedStart(maxBucket);
                      } else if (e.key === "Escape") {
                        e.preventDefault();
                        setSelectedStart(null);
                        setHoveredStart(null);
                      }
                    }}
                    className="absolute inset-0 cursor-crosshair touch-pan-y bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                  />

                  {/* Subtle "You" Reference Pin when inspecting a different band */}
                  {isViewingCustom && (
                    <div
                      className="pointer-events-none absolute inset-y-0"
                      style={{ left: `${userPct}%` }}
                    >
                      <div className="h-full border-l border-dotted border-success/60" />
                      <span className="absolute bottom-1 -translate-x-1/2 whitespace-nowrap rounded bg-success-soft px-1 py-0.5 font-mono text-[9px] font-bold text-success-foreground">
                        You
                      </span>
                    </div>
                  )}

                  {/* Crisp HTML Avg Reference Line */}
                  {avgPct !== null && meanScore !== null && (
                    <div
                      className="pointer-events-none absolute inset-y-0"
                      style={{ left: `${avgPct}%` }}
                    >
                      <div className="h-full border-l border-dashed border-muted-foreground/65" />
                      <span
                        className={cn(
                          "absolute -top-6 hidden -translate-x-1/2 whitespace-nowrap rounded-full border border-border bg-surface px-2 py-0.5 font-mono text-[10px] font-bold text-muted-foreground shadow-2xs tabular-nums sm:inline-flex",
                          avgPct < 10 && "translate-x-0",
                          avgPct > 90 && "-translate-x-full",
                        )}
                      >
                        Avg: {meanScore.toFixed(2)}
                      </span>
                    </div>
                  )}

                  {/* Cutoff Overlay Marker (when real DB cutoff lies inside visible domain) */}
                  {cutoffPct !== null && cutoffBand && (
                    <div
                      className="pointer-events-none absolute inset-y-0"
                      style={{ left: `${cutoffPct}%` }}
                    >
                      <div className="h-full border-l border-dashed border-warning-foreground/60" />
                      <span className="absolute top-1 hidden -translate-x-1/2 whitespace-nowrap rounded border border-warning-border bg-warning-soft px-1.5 py-0.5 font-mono text-[9px] font-bold text-warning-foreground sm:inline-flex">
                        Cutoff {cutoffBand.mid.toFixed(1)}
                      </span>
                    </div>
                  )}

                  {/* CDF Horizontal Projection Hairline */}
                  {viewMode === "cdf" && (
                    <motion.div
                      initial={false}
                      animate={{
                        top: `${markerYPct}%`,
                        width: `${markerPct}%`,
                      }}
                      transition={markerSpring}
                      className="pointer-events-none absolute left-0 border-t border-dashed border-accent/70"
                    />
                  )}

                  {/* Grounded Active Marker Vertical Stem */}
                  <motion.div
                    initial={false}
                    animate={{
                      left: `${markerPct}%`,
                      top: `${markerYPct}%`,
                    }}
                    transition={markerSpring}
                    className={cn(
                      "pointer-events-none absolute bottom-0 w-0.5 -translate-x-1/2",
                      viewMode === "cdf" ? "bg-accent" : "bg-success",
                    )}
                  />

                  {/* Active Crosshair Dot */}
                  <motion.div
                    initial={false}
                    animate={{
                      left: `${markerPct}%`,
                      top: `${markerYPct}%`,
                    }}
                    transition={markerSpring}
                    className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
                  >
                    {!isViewingCustom && (
                      <motion.span
                        className="absolute inset-0 rounded-full bg-success"
                        initial={{ scale: 1, opacity: 0.45 }}
                        animate={{
                          scale: [1, 2.4, 1],
                          opacity: [0.45, 0, 0.45],
                        }}
                        transition={{
                          duration: 2.2,
                          repeat: Number.POSITIVE_INFINITY,
                          ease: "easeInOut",
                        }}
                      />
                    )}
                    <span
                      className={cn(
                        "relative block h-3 w-3 rounded-full border-2 border-surface shadow-xs ring-2",
                        viewMode === "cdf"
                          ? "bg-accent ring-accent/25"
                          : "bg-success ring-success/25",
                      )}
                    />
                  </motion.div>

                  {/* Hover-only compact tooltip (never obscures the chart when pinned!) */}
                  <AnimatePresence>
                    {isHovering && (
                      <motion.div
                        key="chart-tooltip"
                        initial={{ opacity: 0, y: 4, scale: 0.97 }}
                        animate={{
                          opacity: 1,
                          y: 0,
                          scale: 1,
                          left: `${tooltipLeftPct}%`,
                          top: showTooltipBelow
                            ? `${Math.min(64, markerYPct + 9)}%`
                            : `${Math.max(4, markerYPct - 6)}%`,
                        }}
                        exit={{ opacity: 0, y: 4, scale: 0.97 }}
                        transition={{
                          duration: 0.12,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                        className={cn(
                          "pointer-events-none absolute z-20 hidden w-[168px] -translate-x-1/2 rounded-xl border border-border bg-surface/95 px-2.5 py-2 text-[10.5px] shadow-md backdrop-blur-sm sm:block",
                          !showTooltipBelow && "-translate-y-full",
                        )}
                      >
                        <div className="flex items-center justify-between gap-1 font-mono font-bold text-foreground tabular-nums">
                          <span>
                            {clampedStart}–{clampedStart + stepSize}
                          </span>
                          <span
                            className={cn(
                              "text-[10px]",
                              markDeltaVsUser >= 0
                                ? "text-success-foreground"
                                : "text-danger-foreground",
                            )}
                          >
                            {markDeltaVsUser >= 0 ? "+" : ""}
                            {markDeltaVsUser.toFixed(1)}
                          </span>
                        </div>
                        <div className="mt-1 space-y-0.5 font-mono text-[10px] text-muted-foreground tabular-nums">
                          <div className="flex justify-between">
                            <span className="font-sans">In band</span>
                            <span className="font-semibold text-foreground">
                              {exactBucketCount.toLocaleString()} (
                              {bandSharePct.toFixed(1)}%)
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="font-sans">
                              {viewMode === "cdf" ? "CDF" : "Standing"}
                            </span>
                            <span className="font-semibold text-success-foreground">
                              {viewMode === "cdf"
                                ? `${cdfAtBandPct.toFixed(1)}%`
                                : `~#${estRankAtBand.toLocaleString()}`}
                            </span>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Sleek single-line floating pill when NOT actively hovering */}
                  {!isHovering && (
                    <motion.div
                      initial={false}
                      animate={{
                        left: `${Math.max(9, Math.min(91, markerPct))}%`,
                        top: `${avgPct !== null && Math.abs(avgPct - markerPct) < 16 ? Math.max(18, markerYPct) : Math.max(4, markerYPct)}%`,
                      }}
                      transition={markerSpring}
                      className="pointer-events-none absolute hidden -translate-x-1/2 -translate-y-[calc(100%+12px)] sm:block"
                    >
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border bg-surface px-2.5 py-0.5 font-mono text-[10.5px] font-extrabold shadow-xs tabular-nums",
                          viewMode === "cdf"
                            ? "border-accent-border text-accent-text"
                            : "border-success-border text-success-foreground",
                        )}
                      >
                        <span
                          className={cn(
                            "h-1.5 w-1.5 rounded-full",
                            viewMode === "cdf" ? "bg-accent" : "bg-success",
                          )}
                        />
                        {isPinned
                          ? `${clampedStart}–${clampedStart + stepSize} · ${viewMode === "cdf" ? `${cdfAtBandPct.toFixed(1)}%` : `${markDeltaVsUser >= 0 ? "+" : ""}${markDeltaVsUser.toFixed(1)} vs You`}`
                          : `You: ${numericUserScore.toFixed(2)}${viewMode === "cdf" ? ` · ${cdfAtBandPct.toFixed(1)}%` : ""}`}
                      </span>
                    </motion.div>
                  )}
                </div>

                {/* Clean Uniform X-Axis Tick Labels */}
                <div className="relative mt-2 h-4 font-mono text-[10.5px] text-muted-foreground tabular-nums sm:hidden">
                  {mobileTicks.map((t) => (
                    <span
                      key={`mtick-${t}`}
                      style={{ left: `${pctForScore(t)}%` }}
                      className="absolute top-0 -translate-x-1/2 whitespace-nowrap"
                    >
                      {t}
                    </span>
                  ))}
                </div>
                <div className="relative mt-2 hidden h-4 font-mono text-[10.5px] text-muted-foreground tabular-nums sm:block">
                  {desktopTicks.map((t) => (
                    <span
                      key={`dtick-${t}`}
                      style={{ left: `${pctForScore(t)}%` }}
                      className="absolute top-0 -translate-x-1/2 whitespace-nowrap"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {buckets.length > 0 && (
            <div className="mt-2.5 space-y-2 border-t border-border/60 pt-2.5">
              {/* Constant-width scrubber row so the thumb stays aligned with the chart dot */}
              <div className="flex items-center gap-2">
                <motion.button
                  type="button"
                  aria-label="Decrease selected marks"
                  disabled={clampedStart <= minBucket}
                  whileHover={{ scale: 1.07 }}
                  whileTap={{ scale: 0.92 }}
                  onClick={() =>
                    setSelectedStart(
                      Math.max(minBucket, clampedStart - stepSize),
                    )
                  }
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40 sm:h-7 sm:w-7 sm:rounded-md"
                >
                  <Minus className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                </motion.button>
                <Slider
                  value={[clampedStart]}
                  min={minBucket}
                  max={Math.max(minBucket + stepSize, maxBucket)}
                  step={stepSize}
                  onValueChange={(vals) => {
                    if (typeof vals[0] === "number") {
                      setHoveredStart(null);
                      setSelectedStart(vals[0]);
                    }
                  }}
                  aria-label="Select marks range"
                  className="min-w-0 flex-1"
                />
                <motion.button
                  type="button"
                  aria-label="Increase selected marks"
                  disabled={clampedStart >= maxBucket}
                  whileHover={{ scale: 1.07 }}
                  whileTap={{ scale: 0.92 }}
                  onClick={() =>
                    setSelectedStart(
                      Math.min(maxBucket, clampedStart + stepSize),
                    )
                  }
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40 sm:h-7 sm:w-7 sm:rounded-md"
                >
                  <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                </motion.button>
              </div>

              {/* Single clean milestone chip strip (You doubles as Reset when pinned) */}
              <div className="flex snap-x items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {quickJumps.map((chip) => {
                  const isActive = chip.isUser
                    ? !isPinned
                    : selectedStart === chip.target;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => {
                        setHoveredStart(null);
                        setSelectedStart(chip.target);
                      }}
                      className={cn(
                        "inline-flex shrink-0 snap-start items-center gap-1 rounded-full border px-3 py-1.5 font-mono text-[11px] font-semibold tabular-nums transition-colors sm:px-2.5 sm:py-0.5 sm:text-[10.5px]",
                        isActive
                          ? chip.isCutoff
                            ? "border-warning-border bg-warning-soft text-warning-foreground"
                            : "border-success-border bg-success-soft text-success-foreground"
                          : chip.isUser && isPinned
                            ? "border-success-border/80 bg-background text-success-foreground hover:bg-success-soft/60"
                            : chip.isCutoff
                              ? "border-warning-border/70 bg-background text-warning-foreground hover:bg-warning-soft/50"
                              : "border-border bg-background text-muted-foreground hover:bg-surface-muted hover:text-foreground",
                      )}
                    >
                      {chip.isUser && isPinned && (
                        <RotateCcw className="h-2.5 w-2.5" />
                      )}
                      {chip.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right: 3 Compact Proportion Cards */}
        <div className="grid grid-cols-3 items-stretch gap-1.5 sm:gap-2 lg:col-span-3 lg:flex lg:flex-col lg:justify-between lg:gap-2.5">
          <div className="flex min-w-0 flex-col justify-between rounded-xl border border-border bg-background/60 px-2 py-2.5 text-center sm:px-3.5 sm:py-3 sm:text-left">
            <div>
              <p className="truncate text-[10px] font-medium text-muted-foreground tabular-nums sm:text-[11px]">
                <span className="sm:hidden">
                  {useExactUserCounts
                    ? `At ${numericUserScore.toFixed(2)}`
                    : `Band ${clampedStart}`}
                </span>
                <span className="hidden sm:inline">
                  {useExactUserCounts
                    ? `At exact mark (${numericUserScore.toFixed(2)})`
                    : `In band (${clampedStart}–${clampedStart + stepSize})`}
                </span>
              </p>
              <motion.p
                key={`band-${clampedStart}-${exactBucketCount}`}
                initial={{ opacity: 0.4, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="mt-0.5 flex flex-wrap items-baseline justify-center gap-1.5 font-mono text-base font-extrabold leading-tight text-foreground tabular-nums sm:mt-1 sm:justify-start sm:text-xl"
              >
                <span>{exactBucketCount.toLocaleString()}</span>
                <span className="hidden text-[11px] font-semibold text-muted-foreground sm:inline">
                  ({bandSharePct.toFixed(1)}%)
                </span>
              </motion.p>
            </div>
            <div className="mt-1.5 space-y-1">
              <div className="h-1.5 overflow-hidden rounded-full bg-surface-muted">
                <div
                  className="h-full rounded-full bg-foreground/45 transition-all duration-300"
                  style={{
                    width: `${Math.max(bandSharePct > 0 ? 4 : 0, Math.min(100, bandSharePct))}%`,
                  }}
                />
              </div>
              <p className="text-[9.5px] leading-none text-muted-foreground sm:text-[10.5px]">
                <span className="sm:hidden">{bandSharePct.toFixed(1)}%</span>
                <span className="hidden sm:inline">
                  Students in this mark range
                </span>
              </p>
            </div>
          </div>

          <div className="flex min-w-0 flex-col justify-between rounded-xl border border-success-border/75 bg-success-soft/40 px-2 py-2.5 text-center sm:px-3.5 sm:py-3 sm:text-left">
            <div>
              <p className="truncate text-[10px] font-medium text-success-foreground/85 tabular-nums sm:text-[11px]">
                <span className="sm:hidden">
                  &ge;
                  {useExactUserCounts
                    ? numericUserScore.toFixed(2)
                    : clampedStart}
                </span>
                <span className="hidden sm:inline">
                  {useExactUserCounts
                    ? `${numericUserScore.toFixed(2)} marks or more`
                    : `${clampedStart} marks or more (band)`}
                </span>
              </p>
              <motion.p
                key={`above-${clampedStart}-${atOrAbove}`}
                initial={{ opacity: 0.4, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="mt-0.5 flex flex-wrap items-baseline justify-center gap-1 font-mono text-base font-extrabold leading-tight text-success-foreground tabular-nums sm:mt-1 sm:justify-start sm:gap-1.5 sm:text-xl"
              >
                <span>{atOrAbove.toLocaleString()}</span>
                {topPct !== null && (
                  <span className="hidden text-[11px] font-semibold sm:inline">
                    ({topPct.toFixed(2)}%)
                  </span>
                )}
              </motion.p>
            </div>
            <div className="mt-1.5 space-y-1">
              <div className="h-1.5 overflow-hidden rounded-full bg-surface-muted/80">
                <div
                  className="h-full rounded-full bg-success transition-all duration-300"
                  style={{
                    width: `${Math.max(topPct && topPct > 0 ? 4 : 0, Math.min(100, topPct ?? 0))}%`,
                  }}
                />
              </div>
              <p className="font-mono text-[9.5px] leading-none font-semibold text-success-foreground tabular-nums sm:font-sans sm:text-[10.5px] sm:font-normal sm:text-muted-foreground">
                <span className="sm:hidden">
                  {isViewingCustom && rankDeltaVsUser !== 0
                    ? `${rankDeltaVsUser > 0 ? "↑" : "↓"}${Math.abs(rankDeltaVsUser).toLocaleString()}`
                    : topPct !== null
                      ? `Top ${topPct.toFixed(1)}%`
                      : "ahead"}
                </span>
                <span className="hidden sm:inline">
                  {isViewingCustom && rankDeltaVsUser !== 0
                    ? `${rankDeltaVsUser > 0 ? "↑" : "↓"} ${Math.abs(rankDeltaVsUser).toLocaleString()} ranks vs You`
                    : "At or ahead of this band"}
                </span>
              </p>
            </div>
          </div>

          <div className="flex min-w-0 flex-col justify-between rounded-xl border border-border bg-background/60 px-2 py-2.5 text-center sm:px-3.5 sm:py-3 sm:text-left">
            <div>
              <p className="truncate text-[10px] font-medium text-muted-foreground tabular-nums sm:text-[11px]">
                <span className="sm:hidden">
                  &lt;
                  {useExactUserCounts
                    ? numericUserScore.toFixed(2)
                    : clampedStart}
                </span>
                <span className="hidden sm:inline">
                  {useExactUserCounts
                    ? `Below ${numericUserScore.toFixed(2)} marks`
                    : `Below ${clampedStart} marks (band)`}
                </span>
              </p>
              <motion.p
                key={`below-${clampedStart}-${below}`}
                initial={{ opacity: 0.4, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="mt-0.5 flex flex-wrap items-baseline justify-center gap-1.5 font-mono text-base font-extrabold leading-tight text-foreground tabular-nums sm:mt-1 sm:justify-start sm:text-xl"
              >
                <span>{below.toLocaleString()}</span>
                <span className="hidden text-[11px] font-semibold text-muted-foreground sm:inline">
                  ({belowSharePct.toFixed(1)}%)
                </span>
              </motion.p>
            </div>
            <div className="mt-1.5 space-y-1">
              <div className="h-1.5 overflow-hidden rounded-full bg-surface-muted">
                <div
                  className="h-full rounded-full bg-accent/65 transition-all duration-300"
                  style={{
                    width: `${Math.max(belowSharePct > 0 ? 4 : 0, Math.min(100, belowSharePct))}%`,
                  }}
                />
              </div>
              <p className="text-[9.5px] leading-none text-muted-foreground sm:text-[10.5px]">
                <span className="sm:hidden">{belowSharePct.toFixed(1)}%</span>
                <span className="hidden sm:inline">
                  Students behind this band
                </span>
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-muted-foreground tabular-nums">
        <span>
          {snapshotBuiltAt
            ? `Snapshot updated ${new Date(snapshotBuiltAt).toLocaleString(
                "en-IN",
                {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                },
              )}`
            : ""}
        </span>
        {isSmoothed && (
          <span>
            Curve lightly smoothed for readability · counts on right are exact
          </span>
        )}
      </div>
    </section>
  );
}

/**
 * Dedicated home for section-by-section average comparisons (score delta +
 * accuracy vs average accuracy + dynamic takeaway). Zero clipping at any width.
 */
export function SubjectEdgeCard({
  subjects,
  subjectLabels,
  subjectAverages,
  subjectAccuracyAverages = {},
  seriousCandidateCount = 0,
  seriousFallbackUsed = false,
}: {
  subjects: SubjectScore[];
  subjectLabels?: Record<string, string>;
  subjectAverages: Record<string, string | null>;
  subjectAccuracyAverages?: Record<string, string | null>;
  seriousCandidateCount?: number;
  seriousThresholdMarks?: string;
  seriousFallbackUsed?: boolean;
  maxPerSubject?: number;
}) {
  const insights = useMemo(
    () => computeSubjectEdgeInsights(subjects, subjectAverages, subjectLabels),
    [subjects, subjectAverages, subjectLabels],
  );
  const subjectMap = useMemo(
    () => new Map<string, SubjectScore>(subjects.map((s) => [s.subject, s])),
    [subjects],
  );

  return (
    <section className="flex h-full flex-col justify-between gap-4 rounded-2xl border border-border bg-surface p-5 shadow-xs">
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-foreground">
              Your edge vs. average
            </h2>
            <p className="text-[11px] text-muted-foreground">
              Score &amp; accuracy gap vs. cohort average
              {seriousCandidateCount > 0 && !seriousFallbackUsed
                ? ` (${seriousCandidateCount.toLocaleString()} serious)`
                : ""}
            </p>
          </div>
          <div className="flex items-center gap-2.5 text-[10.5px] font-medium text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-xs bg-success" />
              Above
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-xs bg-danger" />
              Below
            </span>
          </div>
        </div>

        {insights.rows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border py-10 text-center text-xs text-muted-foreground">
            Section averages will appear once enough verified candidates are
            recorded.
          </div>
        ) : (
          <div className="space-y-3.5 pt-1">
            {insights.rows.map((row, idx) => {
              const positive = row.delta >= 0;
              const barPct = Math.max(
                8,
                Math.min(
                  100,
                  (Math.abs(row.delta) / insights.maxAbsDelta) * 100,
                ),
              );
              const subObj = subjectMap.get(row.subject);
              const userAcc =
                subObj && subObj.attempted > 0
                  ? Math.round((subObj.right / subObj.attempted) * 100)
                  : null;
              const rawAvgAcc = subjectAccuracyAverages[row.subject];
              const avgAcc =
                rawAvgAcc !== null && rawAvgAcc !== undefined
                  ? Math.round(Number(rawAvgAcc))
                  : null;

              return (
                <div key={row.subject} className="space-y-1 text-xs">
                  <div className="flex items-baseline justify-between gap-2">
                    <span
                      className="truncate font-semibold text-foreground"
                      title={subjectLabels?.[row.subject] ?? row.subject}
                    >
                      {row.shortLabel}
                    </span>
                    <div className="flex shrink-0 items-center gap-2 font-mono text-[10.5px] tabular-nums">
                      <span className="text-muted-foreground">
                        Avg {row.avgScore.toFixed(2)}
                      </span>
                      <span
                        className={cn(
                          "rounded px-1.5 py-0.5 font-bold",
                          positive
                            ? "bg-success-soft text-success-foreground"
                            : "bg-danger-soft text-danger-foreground",
                        )}
                      >
                        {positive ? "+" : ""}
                        {row.delta.toFixed(2)}
                      </span>
                    </div>
                  </div>

                  {/* Diverging bar inside safe clipped track (delta pill sits cleanly in header above — zero overflow!) */}
                  <div className="grid h-4 grid-cols-2 items-center overflow-hidden rounded-full bg-surface-muted/70">
                    <div className="flex h-full justify-end border-r border-border">
                      {!positive && (
                        <motion.div
                          className="h-full rounded-l-full bg-danger"
                          initial={{ width: 0 }}
                          whileInView={{ width: `${barPct}%` }}
                          viewport={{ once: true, amount: 0.2 }}
                          transition={{
                            duration: 0.55,
                            delay: idx * 0.06,
                            ease: [0.22, 1, 0.36, 1],
                          }}
                        />
                      )}
                    </div>
                    <div className="flex h-full justify-start">
                      {positive && (
                        <motion.div
                          className="h-full rounded-r-full bg-success"
                          initial={{ width: 0 }}
                          whileInView={{ width: `${barPct}%` }}
                          viewport={{ once: true, amount: 0.2 }}
                          transition={{
                            duration: 0.55,
                            delay: idx * 0.06,
                            ease: [0.22, 1, 0.36, 1],
                          }}
                        />
                      )}
                    </div>
                  </div>

                  {(userAcc !== null || avgAcc !== null) && (
                    <p className="text-[10px] text-muted-foreground tabular-nums">
                      Accuracy:{" "}
                      <strong className="text-foreground">
                        {userAcc !== null ? `${userAcc}%` : "—"}
                      </strong>
                      {avgAcc !== null && (
                        <>
                          {" "}
                          vs avg{" "}
                          <strong className="text-foreground">{avgAcc}%</strong>
                        </>
                      )}
                    </p>
                  )}
                </div>
              );
            })}

            <div className="flex items-center justify-between font-mono text-[10px] text-muted-foreground tabular-nums">
              <span>−{insights.maxAbsDelta.toFixed(0)}</span>
              <span className="font-sans font-semibold text-foreground">
                Avg (0)
              </span>
              <span>+{insights.maxAbsDelta.toFixed(0)}</span>
            </div>
          </div>
        )}
      </div>

      {insights.takeaway && (
        <div className="rounded-xl border border-border bg-surface-muted/45 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-muted-foreground">
          <strong className="inline-flex items-center gap-1 text-foreground">
            <Lightbulb className="h-3.5 w-3.5 text-warning" />
            Takeaway:
          </strong>{" "}
          {insights.takeaway}
        </div>
      )}
    </section>
  );
}

export function ShiftDifficultyBentoCard({
  shifts,
  userShiftKey,
  overallAvgRaw,
  overallUnweightedShiftAvgRaw,
  eligibleShiftCount,
  totalShiftCount,
  minShiftSamplesForNorm = 30,
  primaryFormulaMeta,
  categoryStats = [],
  userCategory,
  genderStats = [],
  userGender,
}: {
  shifts: ShiftDifficultyRow[];
  userShiftKey: string;
  overallAvgRaw?: string | null;
  overallUnweightedShiftAvgRaw?: string | null;
  eligibleShiftCount?: number;
  totalShiftCount?: number;
  minShiftSamplesForNorm?: number;
  primaryFormulaMeta?: {
    strategyType: string;
    tieRule: string | null;
    percentileDecimals: number | null;
    baseShiftRule: string | null;
    minSampleCount: number;
  } | null;
  categoryStats?: {
    category: string;
    avgRawScore: string;
    candidateCount: number;
  }[];
  userCategory?: string;
  genderStats?: {
    gender: string;
    avgRawScore: string;
    candidateCount: number;
  }[];
  userGender?: string;
}) {
  const [activeTab, setActiveTab] = useState<"shift" | "category" | "gender">(
    "shift",
  );
  const [showAllShifts, setShowAllShifts] = useState(false);

  const shiftSummary = useMemo(
    () => computeShiftDisplaySummary(shifts, userShiftKey),
    [shifts, userShiftKey],
  );
  const { sorted: rankedShifts, hardest, easiest, userEntry } = shiftSummary;
  const userShift = userEntry?.shift;
  const means = rankedShifts.map((r) => Number(r.shift.meanRawScore) || 0);
  const cohortAvgNum =
    overallAvgRaw !== null &&
    overallAvgRaw !== undefined &&
    Number.isFinite(Number(overallAvgRaw))
      ? Number(overallAvgRaw)
      : null;
  const useEqualShiftLine =
    primaryFormulaMeta?.strategyType === "equipercentile" &&
    primaryFormulaMeta.baseShiftRule === "all_shifts_mean" &&
    overallUnweightedShiftAvgRaw !== null &&
    overallUnweightedShiftAvgRaw !== undefined &&
    Number.isFinite(Number(overallUnweightedShiftAvgRaw));
  const overallAvgNum = useEqualShiftLine
    ? Number(overallUnweightedShiftAvgRaw)
    : (cohortAvgNum ??
      (means.length > 0
        ? means.reduce((acc, v) => acc + v, 0) / means.length
        : null));
  const refLineLabel = useEqualShiftLine
    ? `Shift mean (eq. wt) ${overallAvgNum?.toFixed(2) ?? "—"}`
    : `Cohort avg ${overallAvgNum?.toFixed(2) ?? "—"}`;

  const domainVals = overallAvgNum !== null ? [...means, overallAvgNum] : means;
  const rawMin = domainVals.length > 0 ? Math.min(...domainVals) : 0;
  const rawMax = domainVals.length > 0 ? Math.max(...domainVals) : 100;
  const domainPad = Math.max(2, (rawMax - rawMin) * 0.14);
  const domainMin = Math.max(0, Math.floor(rawMin - domainPad));
  const domainMax = Math.ceil(rawMax + domainPad);
  const span = Math.max(1, domainMax - domainMin);
  const shiftPctFor = (val: number) =>
    Math.max(4, Math.min(100, ((val - domainMin) / span) * 100));
  const avgMarkerPct =
    overallAvgNum !== null
      ? Math.max(0, Math.min(100, ((overallAvgNum - domainMin) / span) * 100))
      : null;

  const visibleRows = useMemo(() => {
    if (showAllShifts || rankedShifts.length <= 5) {
      return rankedShifts;
    }
    return rankedShifts.slice(0, 5);
  }, [rankedShifts, showAllShifts]);

  const pinnedUserRow =
    !showAllShifts && userEntry && userEntry.idx >= 5 ? userEntry : null;

  const sortedCats = [...categoryStats].sort(
    (a, b) => Number(b.avgRawScore) - Number(a.avgRawScore),
  );
  const sortedGenders = [...genderStats].sort(
    (a, b) => Number(b.avgRawScore) - Number(a.avgRawScore),
  );
  const maxCatScale = Math.max(
    1,
    overallAvgNum ?? 0,
    ...sortedCats.map((c) => Number(c.avgRawScore) || 0),
  );
  const maxGenScale = Math.max(
    1,
    overallAvgNum ?? 0,
    ...sortedGenders.map((g) => Number(g.avgRawScore) || 0),
  );

  const formatDeltaVsAvg = (val: number) => {
    if (overallAvgNum === null) return null;
    const diff = val - overallAvgNum;
    return `${diff >= 0 ? "+" : ""}${diff.toFixed(2)} vs avg`;
  };

  const renderShiftBarRow = (
    entry: (typeof rankedShifts)[number],
    keyPrefix = "",
  ) => {
    const s = entry.shift;
    const isUser = s.shiftKey === userShiftKey;
    const val = Number(s.meanRawScore) || 0;
    const isHarder = overallAvgNum !== null && val < overallAvgNum;
    const barPct = shiftPctFor(val);
    const diff = overallAvgNum !== null ? val - overallAvgNum : null;

    return (
      <div
        key={`${keyPrefix}${s.shiftKey}`}
        className={cn(
          "space-y-1.5 px-3 py-2.5 transition-colors sm:px-4 sm:py-3",
          isUser ? "bg-success-soft/55" : "hover:bg-surface-muted/35",
        )}
      >
        {/* Row Header: Rank + Shift Label + Score */}
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex min-w-0 items-start gap-2">
            <span
              className={cn(
                "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold tabular-nums",
                isUser
                  ? "bg-success text-on-solid"
                  : isHarder
                    ? "bg-warning-soft text-warning-foreground"
                    : "bg-surface-muted text-muted-foreground",
              )}
            >
              {entry.displayRank}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11.5px] leading-snug font-semibold text-foreground sm:text-xs">
                  {s.shiftKey.replace("|", " · ")}
                </span>
                {isUser && (
                  <Badge variant="safe" className="px-1.5 py-0 text-[9px]">
                    You
                  </Badge>
                )}
              </div>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] text-muted-foreground tabular-nums">
                <span>
                  {s.candidateCount.toLocaleString()} student
                  {s.candidateCount === 1 ? "" : "s"}
                </span>
                {diff !== null && (
                  <span
                    className={cn(
                      "font-mono font-semibold",
                      diff < 0 ? "text-warning-foreground" : "text-accent-text",
                    )}
                  >
                    ({diff >= 0 ? "+" : ""}
                    {diff.toFixed(1)})
                  </span>
                )}
                {s.candidateCount < minShiftSamplesForNorm && (
                  <span className="rounded bg-warning-soft px-1 py-0 text-[9px] font-semibold text-warning-foreground">
                    Low sample
                  </span>
                )}
              </p>
            </div>
          </div>

          <span className="shrink-0 font-mono text-xs font-extrabold text-foreground tabular-nums sm:text-sm">
            {val.toFixed(2)}
          </span>
        </div>

        {/* Full-Width Visual Bar with Overall Average Reference Marker */}
        <div className="relative ml-7 h-2 rounded-full bg-surface-muted/90 sm:h-2.5">
          <motion.div
            className={cn(
              "h-full rounded-full",
              isUser
                ? "bg-success"
                : isHarder
                  ? "bg-warning/85"
                  : "bg-accent/90",
            )}
            initial={{ width: 0 }}
            whileInView={{ width: `${barPct}%` }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          />
          {avgMarkerPct !== null && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-0.5 -bottom-0.5 w-0 -translate-x-1/2 border-l border-dashed border-foreground/45"
              style={{ left: `${avgMarkerPct}%` }}
            />
          )}
        </div>
      </div>
    );
  };

  return (
    <section className="flex h-full flex-col justify-between rounded-2xl border border-border bg-surface p-3.5 shadow-xs sm:p-5">
      <div>
        <div className="mb-3.5 flex flex-col gap-2.5 sm:mb-4 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
          <div>
            <h2 className="text-sm font-bold text-foreground">
              Shift difficulty &amp; averages
            </h2>
            <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
              {shiftSummary.subtitle ??
                `Overall avg: ${overallAvgNum !== null ? overallAvgNum.toFixed(2) : "—"}`}
              {useEqualShiftLine && cohortAvgNum !== null && (
                <> · Cohort avg: {cohortAvgNum.toFixed(2)}</>
              )}
              {totalShiftCount !== undefined && totalShiftCount > 0 && (
                <>
                  {" "}
                  · {eligibleShiftCount ?? 0}/{totalShiftCount} shifts ready (
                  {minShiftSamplesForNorm}+)
                </>
              )}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Average comparison mode"
            className="grid w-full grid-cols-3 gap-0.5 rounded-xl border border-border/70 bg-surface-muted/85 p-1 text-[11px] font-semibold sm:inline-flex sm:w-auto"
          >
            {(
              [
                ["shift", "Shift wise"],
                ["category", "Category"],
                ["gender", "Gender"],
              ] as const
            ).map(([key, label]) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(key)}
                  className={cn(
                    "relative whitespace-nowrap rounded-lg px-2.5 py-1.5 transition-colors sm:py-1",
                    active
                      ? "text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="shift-diff-active-tab"
                      transition={{
                        type: "spring",
                        stiffness: 460,
                        damping: 34,
                      }}
                      className="absolute inset-0 rounded-lg bg-surface shadow-xs ring-1 ring-border/60"
                    />
                  )}
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <AnimatePresence mode="wait">
          {activeTab === "shift" && (
            <motion.div
              key="tab-shift"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2 }}
            >
              {shifts.length === 0 ? (
                <p className="py-8 text-center text-xs text-muted-foreground">
                  Not enough shift data yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {/* 3 Highlight KPI Cards */}
                  <div className="grid gap-2 sm:grid-cols-3 sm:gap-2.5">
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-success-border bg-success-soft/60 px-3.5 py-2.5 text-left sm:block sm:p-3 sm:text-center">
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-success-foreground sm:text-[10.5px]">
                          Your shift
                        </p>
                        <p className="truncate text-[10px] text-muted-foreground sm:hidden">
                          {userShiftKey.replace("|", " · ")}
                        </p>
                      </div>
                      <div className="shrink-0 text-right sm:text-center">
                        <p className="font-mono text-base font-extrabold text-success-foreground tabular-nums sm:mt-0.5 sm:text-lg">
                          {userShift
                            ? Number(userShift.meanRawScore).toFixed(2)
                            : "—"}
                        </p>
                        {userShift && overallAvgNum !== null && (
                          <p className="text-[9.5px] font-semibold text-success-foreground/80 tabular-nums sm:hidden">
                            {formatDeltaVsAvg(Number(userShift.meanRawScore))}
                          </p>
                        )}
                      </div>
                      <p className="hidden truncate text-[10px] text-muted-foreground sm:block">
                        {userShiftKey.replace("|", " · ")}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-3 rounded-xl border border-warning-border bg-warning-soft/55 px-3.5 py-2.5 text-left sm:block sm:p-3 sm:text-center">
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-warning-foreground sm:text-[10.5px]">
                          Hardest shift
                        </p>
                        <p className="truncate text-[10px] text-muted-foreground sm:hidden">
                          {hardest
                            ? hardest.shift.shiftKey.replace("|", " · ")
                            : "—"}
                        </p>
                      </div>
                      <div className="shrink-0 text-right sm:text-center">
                        <p className="font-mono text-base font-extrabold text-warning-foreground tabular-nums sm:mt-0.5 sm:text-lg">
                          {hardest
                            ? Number(hardest.shift.meanRawScore).toFixed(2)
                            : "—"}
                        </p>
                        {hardest && overallAvgNum !== null && (
                          <p className="text-[9.5px] font-semibold text-warning-foreground/80 tabular-nums sm:hidden">
                            {formatDeltaVsAvg(
                              Number(hardest.shift.meanRawScore),
                            )}
                          </p>
                        )}
                      </div>
                      <p className="hidden truncate text-[10px] text-muted-foreground sm:block">
                        {hardest
                          ? hardest.shift.shiftKey.replace("|", " · ")
                          : "—"}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-3 rounded-xl border border-accent-border bg-accent-soft/55 px-3.5 py-2.5 text-left sm:block sm:p-3 sm:text-center">
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-accent-text sm:text-[10.5px]">
                          Easiest shift
                        </p>
                        <p className="truncate text-[10px] text-muted-foreground sm:hidden">
                          {easiest
                            ? easiest.shift.shiftKey.replace("|", " · ")
                            : "—"}
                        </p>
                      </div>
                      <div className="shrink-0 text-right sm:text-center">
                        <p className="font-mono text-base font-extrabold text-accent-text tabular-nums sm:mt-0.5 sm:text-lg">
                          {easiest
                            ? Number(easiest.shift.meanRawScore).toFixed(2)
                            : "—"}
                        </p>
                        {easiest && overallAvgNum !== null && (
                          <p className="text-[9.5px] font-semibold text-accent-text/80 tabular-nums sm:hidden">
                            {formatDeltaVsAvg(
                              Number(easiest.shift.meanRawScore),
                            )}
                          </p>
                        )}
                      </div>
                      <p className="hidden truncate text-[10px] text-muted-foreground sm:block">
                        {easiest
                          ? easiest.shift.shiftKey.replace("|", " · ")
                          : "—"}
                      </p>
                    </div>
                  </div>

                  {/* Chart Legend & Scale */}
                  <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-[10.5px] text-muted-foreground">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-warning" />
                        Harder
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-accent" />
                        Easier
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-success" />
                        Your shift
                      </span>
                    </div>
                    {overallAvgNum !== null && (
                      <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-foreground tabular-nums">
                        <span className="h-3 w-0 border-l border-dashed border-foreground/55" />
                        {refLineLabel}
                      </span>
                    )}
                  </div>

                  {/* Visual Horizontal Bar Chart (identical clarity on mobile & desktop) */}
                  <div className="overflow-hidden rounded-xl border border-border bg-background/40">
                    <div
                      className={cn(
                        "divide-y divide-border/70",
                        showAllShifts &&
                          "max-h-[340px] overflow-y-auto overscroll-contain",
                      )}
                    >
                      {visibleRows.map((entry) => renderShiftBarRow(entry))}

                      {pinnedUserRow && (
                        <>
                          {pinnedUserRow.idx > 5 && (
                            <div className="bg-surface-muted/55 px-3 py-1.5 text-center text-[10.5px] font-medium text-muted-foreground">
                              <button
                                type="button"
                                onClick={() => setShowAllShifts(true)}
                                className="cursor-pointer transition-colors hover:text-accent-text"
                              >
                                ⋯ {pinnedUserRow.idx - 5}{" "}
                                {pinnedUserRow.idx - 5 === 1
                                  ? "shift"
                                  : "shifts"}{" "}
                                between #5 and your shift · Show all
                              </button>
                            </div>
                          )}
                          {renderShiftBarRow(pinnedUserRow, "pinned-")}
                        </>
                      )}

                      {!showAllShifts &&
                        !pinnedUserRow &&
                        rankedShifts.length > 5 && (
                          <div className="bg-surface-muted/55 px-3 py-1.5 text-center text-[10.5px] font-medium text-muted-foreground">
                            <button
                              type="button"
                              onClick={() => setShowAllShifts(true)}
                              className="cursor-pointer transition-colors hover:text-accent-text"
                            >
                              ↓ {rankedShifts.length - 5} easier{" "}
                              {rankedShifts.length - 5 === 1
                                ? "shift"
                                : "shifts"}{" "}
                              hidden · Show all
                            </button>
                          </div>
                        )}
                    </div>

                    {/* Explicit Scale Footer */}
                    <div className="flex items-center justify-between border-t border-border/70 bg-surface-muted/40 py-1.5 pr-3 pl-10 font-mono text-[10px] text-muted-foreground tabular-nums sm:pr-4 sm:pl-11">
                      <span>{domainMin}</span>
                      <span>Hardest → Easiest (avg marks)</span>
                      <span>{domainMax}</span>
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {activeTab === "category" && (
            <motion.div
              key="tab-category"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2 }}
              className="space-y-2.5"
            >
              {sortedCats.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No category averages computed yet.
                </p>
              ) : (
                <div className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border bg-background/40">
                  {sortedCats.map((item) => {
                    const isUser = item.category === userCategory;
                    const val = Number(item.avgRawScore) || 0;
                    const pct = Math.max(6, (val / maxCatScale) * 100);
                    const avgLinePct =
                      overallAvgNum !== null
                        ? Math.max(
                            0,
                            Math.min(100, (overallAvgNum / maxCatScale) * 100),
                          )
                        : null;
                    const deltaLabel = formatDeltaVsAvg(val);
                    return (
                      <div
                        key={item.category}
                        className={cn(
                          "space-y-1.5 px-3.5 py-3 text-xs tabular-nums",
                          isUser && "bg-success-soft/55",
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-foreground">
                              {item.category}
                            </span>
                            {isUser && (
                              <Badge
                                variant="safe"
                                className="px-1.5 py-0 text-[9px]"
                              >
                                You
                              </Badge>
                            )}
                            <span className="text-[10.5px] text-muted-foreground">
                              ({item.candidateCount.toLocaleString()})
                            </span>
                          </div>
                          <div className="flex items-baseline gap-2 font-mono">
                            {deltaLabel && (
                              <span
                                className={cn(
                                  "hidden text-[10px] font-semibold sm:inline",
                                  overallAvgNum !== null && val >= overallAvgNum
                                    ? "text-success-foreground"
                                    : "text-warning-foreground",
                                )}
                              >
                                {deltaLabel}
                              </span>
                            )}
                            <span className="text-sm font-extrabold text-foreground">
                              {val.toFixed(2)}
                            </span>
                          </div>
                        </div>
                        <div className="relative h-2 rounded-full bg-surface-muted/90 sm:h-2.5">
                          <motion.div
                            className={cn(
                              "h-full rounded-full",
                              isUser ? "bg-success" : "bg-accent",
                            )}
                            initial={{ width: 0 }}
                            animate={{ width: `${pct}%` }}
                            transition={{ duration: 0.5 }}
                          />
                          {avgLinePct !== null && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute -top-0.5 -bottom-0.5 w-0 -translate-x-1/2 border-l border-dashed border-foreground/45"
                              style={{ left: `${avgLinePct}%` }}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </motion.div>
          )}

          {activeTab === "gender" && (
            <motion.div
              key="tab-gender"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2 }}
              className="space-y-2.5"
            >
              {sortedGenders.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No gender averages computed yet.
                </p>
              ) : (
                <div className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border bg-background/40">
                  {sortedGenders.map((item) => {
                    const isUser = item.gender === userGender;
                    const val = Number(item.avgRawScore) || 0;
                    const pct = Math.max(6, (val / maxGenScale) * 100);
                    const avgLinePct =
                      overallAvgNum !== null
                        ? Math.max(
                            0,
                            Math.min(100, (overallAvgNum / maxGenScale) * 100),
                          )
                        : null;
                    const deltaLabel = formatDeltaVsAvg(val);
                    return (
                      <div
                        key={item.gender}
                        className={cn(
                          "space-y-1.5 px-3.5 py-3 text-xs tabular-nums",
                          isUser && "bg-success-soft/55",
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-foreground">
                              {item.gender}
                            </span>
                            {isUser && (
                              <Badge
                                variant="safe"
                                className="px-1.5 py-0 text-[9px]"
                              >
                                You
                              </Badge>
                            )}
                            <span className="text-[10.5px] text-muted-foreground">
                              ({item.candidateCount.toLocaleString()})
                            </span>
                          </div>
                          <div className="flex items-baseline gap-2 font-mono">
                            {deltaLabel && (
                              <span
                                className={cn(
                                  "hidden text-[10px] font-semibold sm:inline",
                                  overallAvgNum !== null && val >= overallAvgNum
                                    ? "text-success-foreground"
                                    : "text-warning-foreground",
                                )}
                              >
                                {deltaLabel}
                              </span>
                            )}
                            <span className="text-sm font-extrabold text-foreground">
                              {val.toFixed(2)}
                            </span>
                          </div>
                        </div>
                        <div className="relative h-2 rounded-full bg-surface-muted/90 sm:h-2.5">
                          <motion.div
                            className={cn(
                              "h-full rounded-full",
                              isUser ? "bg-success" : "bg-accent",
                            )}
                            initial={{ width: 0 }}
                            animate={{ width: `${pct}%` }}
                            transition={{ duration: 0.5 }}
                          />
                          {avgLinePct !== null && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute -top-0.5 -bottom-0.5 w-0 -translate-x-1/2 border-l border-dashed border-foreground/45"
                              style={{ left: `${avgLinePct}%` }}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {activeTab === "shift" && shifts.length > 5 && (
        <button
          type="button"
          onClick={() => setShowAllShifts((v) => !v)}
          className="mt-3 h-9 w-full rounded-xl border border-border bg-background text-xs font-semibold text-foreground transition-colors hover:bg-surface-muted sm:h-auto sm:py-2"
        >
          {showAllShifts
            ? "Show top 5 shifts"
            : `Show all ${shifts.length} shifts`}
        </button>
      )}
    </section>
  );
}

/** Backwards-compatible aliases */
export const NavyDistributionHistogramCard = DistributionCurveCard;
export const NavySubjectComparisonCard = SubjectEdgeCard;
export const NavyShiftDifficultyCard = ShiftDifficultyBentoCard;
