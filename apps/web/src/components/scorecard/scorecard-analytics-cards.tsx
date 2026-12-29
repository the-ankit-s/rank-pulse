"use client";

import {
  type ShiftDifficultyRow,
  type SubjectScore,
  VERTICAL_CATEGORIES,
  type VerticalCategory,
} from "@repo/shared";
import { Lightbulb, Minus, Plus } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useId, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";
import {
  buildSmoothCurvePath,
  computeHistogramMean,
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

export function DistributionCurveCard({
  buckets,
  stepSize,
  totalCandidates,
  userScore,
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
  activeCategory: string;
  activeGender: "ALL" | "MALE" | "FEMALE";
  snapshotBuiltAt?: string;
  onCategoryChange: (cat: "ALL" | VerticalCategory) => void;
  onGenderChange: (gender: "ALL" | "MALE" | "FEMALE") => void;
}) {
  const clipTailId = useId();
  const fillGradId = useId();
  const numericUserScore = Number(userScore) || 0;
  const userBucket = Math.floor(numericUserScore / stepSize) * stepSize;
  const [selectedStart, setSelectedStart] = useState<number | null>(null);
  const activeStart = selectedStart ?? userBucket;

  const minBucket =
    buckets.length > 0 ? Math.min(buckets[0]?.start ?? 0, userBucket) : 0;
  const maxBucket =
    buckets.length > 0
      ? Math.max(buckets[buckets.length - 1]?.start ?? 100, userBucket)
      : Math.max(100, userBucket);

  const clampedStart = Math.max(minBucket, Math.min(maxBucket, activeStart));
  const exactBucketCount =
    buckets.find((b) => b.start === clampedStart)?.count ?? 0;
  const atOrAbove = buckets
    .filter((b) => b.start >= clampedStart)
    .reduce((acc, b) => acc + b.count, 0);
  const below = Math.max(0, totalCandidates - atOrAbove);
  const topPct =
    totalCandidates > 0 ? (atOrAbove / totalCandidates) * 100 : null;

  const meanScore = useMemo(
    () => computeHistogramMean(buckets, stepSize),
    [buckets, stepSize],
  );

  // Smooth sparse cohorts visually while keeping tooltips & tiles strictly exact.
  const { curveBuckets, isSmoothed } = useMemo(
    () => smoothHistogramForCurve(buckets, stepSize, totalCandidates),
    [buckets, stepSize, totalCandidates],
  );

  // SVG plot geometry
  const W = 720;
  const H = 224;
  const padL = 24;
  const padR = 24;
  const padT = 40;
  const padB = 34;
  const baselineY = H - padB;
  const plotW = W - padL - padR;
  const plotH = baselineY - padT;

  const span = Math.max(stepSize, maxBucket + stepSize - minBucket);
  const curveMaxCount = Math.max(1, ...curveBuckets.map((b) => b.count));

  const xForScore = (val: number) =>
    padL + Math.max(0, Math.min(1, (val - minBucket) / span)) * plotW;

  const curveData = useMemo(() => {
    if (curveBuckets.length === 0) return null;
    const toX = (val: number) =>
      padL + Math.max(0, Math.min(1, (val - minBucket) / span)) * plotW;
    const pts = curveBuckets.map((b) => ({
      x: toX(b.start + (isSmoothed ? 0 : stepSize / 2)),
      y: baselineY - (b.count / curveMaxCount) * plotH,
      bucket: b,
    }));
    const padded = [
      { x: padL, y: baselineY },
      ...pts,
      { x: W - padR, y: baselineY },
    ];
    const paths = buildSmoothCurvePath(padded, baselineY);
    return { pts, ...paths };
  }, [
    curveBuckets,
    curveMaxCount,
    minBucket,
    span,
    stepSize,
    isSmoothed,
    baselineY,
    plotH,
    plotW,
  ]);

  const markerX = xForScore(
    selectedStart !== null ? clampedStart + stepSize / 2 : numericUserScore,
  );
  const avgX = meanScore !== null ? xForScore(meanScore) : null;

  const markerY = useMemo(() => {
    if (!curveData || curveData.pts.length === 0) return baselineY;
    let best = curveData.pts[0];
    let bestDist = Infinity;
    for (const pt of curveData.pts) {
      const d = Math.abs(pt.x - markerX);
      if (d < bestDist) {
        bestDist = d;
        best = pt;
      }
    }
    return best ? best.y : baselineY;
  }, [curveData, markerX, baselineY]);

  const rawTicks =
    buckets.length <= 6
      ? buckets.map((b) => b.start)
      : Array.from({ length: 6 }, (_, i) => {
          const idx = Math.round((i / 5) * (buckets.length - 1));
          return buckets[idx]?.start ?? 0;
        });
  const xTicks = [...new Set(rawTicks)];
  const markerSpring = {
    type: "spring" as const,
    stiffness: 260,
    damping: 30,
    mass: 0.7,
  };
  const pillX = Math.max(padL, Math.min(W - padR - 96, markerX - 48));
  const pillY = Math.max(6, markerY - 32);
  const isViewingCustom = selectedStart !== null;

  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-surface p-4 shadow-xs sm:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-foreground">
            Where everyone scored
          </h2>
          <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
            Distribution of {totalCandidates.toLocaleString()} checked
            candidates
            {topPct !== null && (
              <>
                {" "}
                — you are in the{" "}
                <strong className="text-success-foreground">
                  Top {topPct.toFixed(2)}%
                </strong>
              </>
            )}
          </p>
        </div>

        {/* Clearly Labeled Category & Gender Filter Controls */}
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2.5 sm:w-auto sm:gap-3">
          <div className="flex w-full min-w-0 items-center gap-1.5 sm:w-auto">
            <span className="shrink-0 text-[10.5px] font-semibold text-muted-foreground">
              Category:
            </span>
            <div className="flex min-w-0 flex-nowrap items-center gap-1 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0">
              {CATEGORY_PILLS.map((cat) => {
                const active = activeCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => onCategoryChange(cat)}
                    className={cn(
                      "relative shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors",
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
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[10.5px] font-semibold text-muted-foreground">
              Gender:
            </span>
            <div className="inline-flex rounded-full border border-border bg-background p-0.5 text-[11px] font-semibold">
              {GENDER_OPTIONS.map((opt) => {
                const active = activeGender === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => onGenderChange(opt.key)}
                    className={cn(
                      "relative rounded-full px-2.5 py-0.5 transition-colors",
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
      </div>

      <div className="grid items-stretch gap-4 lg:grid-cols-12">
        {/* Left: Smooth SVG Area Curve */}
        <div className="flex min-w-0 flex-col justify-between rounded-xl border border-border bg-background/60 p-3 lg:col-span-9">
          {buckets.length === 0 || !curveData ? (
            <div className="flex h-52 items-center justify-center text-xs text-muted-foreground">
              No candidates match{" "}
              {activeCategory === "ALL" ? "this view" : activeCategory}
              {activeGender !== "ALL" ? ` · ${activeGender.toLowerCase()}` : ""}{" "}
              yet.
            </div>
          ) : (
            <div className="relative w-full overflow-hidden">
              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="h-auto w-full select-none"
                role="img"
                aria-label="Smooth score distribution curve"
              >
                <defs>
                  <linearGradient
                    id={fillGradId}
                    x1="0"
                    y1={padT}
                    x2="0"
                    y2={baselineY}
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop
                      offset="0%"
                      stopColor="var(--muted-foreground)"
                      stopOpacity="0.18"
                    />
                    <stop
                      offset="100%"
                      stopColor="var(--muted-foreground)"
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

                <line
                  x1={padL}
                  y1={baselineY}
                  x2={W - padR}
                  y2={baselineY}
                  stroke="var(--border)"
                  strokeWidth="1.5"
                />

                <motion.path
                  key={`base-${activeCategory}-${activeGender}`}
                  d={curveData.areaPath}
                  fill={`url(#${fillGradId})`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.5 }}
                />

                <motion.path
                  key={`tail-${activeCategory}-${activeGender}`}
                  d={curveData.areaPath}
                  fill="var(--accent)"
                  fillOpacity="0.24"
                  clipPath={`url(#${clipTailId})`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.55, delay: 0.15 }}
                />

                <motion.path
                  key={`line-${activeCategory}-${activeGender}`}
                  d={curveData.linePath}
                  fill="none"
                  stroke="var(--foreground)"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
                />

                {avgX !== null && meanScore !== null && (
                  <g>
                    <line
                      x1={avgX}
                      y1={padT - 8}
                      x2={avgX}
                      y2={baselineY}
                      stroke="var(--muted-foreground)"
                      strokeWidth="1.3"
                      strokeDasharray="4 4"
                    />
                    <rect
                      x={Math.max(padL, Math.min(W - padR - 86, avgX - 43))}
                      y={8}
                      width={86}
                      height={20}
                      rx={10}
                      fill="var(--surface)"
                      stroke="var(--border)"
                    />
                    <text
                      x={Math.max(padL + 43, Math.min(W - padR - 43, avgX))}
                      y={21.5}
                      textAnchor="middle"
                      fontSize="10.5"
                      fontWeight="700"
                      fill="var(--muted-foreground)"
                    >
                      Avg: {meanScore.toFixed(2)}
                    </text>
                  </g>
                )}

                <g>
                  <motion.line
                    initial={false}
                    animate={{ x1: markerX, x2: markerX }}
                    transition={markerSpring}
                    y1={padT + 14}
                    y2={baselineY}
                    stroke="var(--accent)"
                    strokeWidth="2"
                  />
                  <motion.g
                    initial={false}
                    animate={{ x: markerX, y: markerY }}
                    transition={markerSpring}
                  >
                    {!isViewingCustom && (
                      <motion.circle
                        cx={0}
                        cy={0}
                        r={6}
                        fill="var(--warning)"
                        initial={{ scale: 1, opacity: 0.55 }}
                        animate={{
                          scale: [1, 2.5, 1],
                          opacity: [0.55, 0, 0.55],
                        }}
                        transition={{
                          duration: 2.2,
                          repeat: Number.POSITIVE_INFINITY,
                          ease: "easeInOut",
                        }}
                      />
                    )}
                    <motion.circle
                      cx={0}
                      cy={0}
                      r="5.5"
                      fill="var(--warning)"
                      stroke="var(--surface)"
                      strokeWidth="2"
                      initial={{ scale: 0 }}
                      animate={{ scale: isViewingCustom ? 1.1 : 1 }}
                      transition={{
                        type: "spring",
                        stiffness: 320,
                        damping: 20,
                      }}
                    />
                  </motion.g>
                  <motion.g
                    initial={false}
                    animate={{ x: pillX, y: pillY }}
                    transition={markerSpring}
                  >
                    <rect
                      x={0}
                      y={0}
                      width={96}
                      height={22}
                      rx={7}
                      fill="var(--warning-soft)"
                      stroke="var(--warning-border)"
                    />
                    <text
                      x={48}
                      y={14.5}
                      textAnchor="middle"
                      fontSize="10.5"
                      fontWeight="800"
                      fill="var(--warning-foreground)"
                    >
                      {isViewingCustom
                        ? `Sel: ${clampedStart.toFixed(1)}`
                        : `You: ${numericUserScore.toFixed(2)}`}
                    </text>
                  </motion.g>
                </g>

                {xTicks.map((t) => (
                  <text
                    key={`xtick-${t}`}
                    x={xForScore(t)}
                    y={H - 12}
                    textAnchor="middle"
                    fontSize="10"
                    fontFamily="ui-monospace, monospace"
                    fill="var(--muted-foreground)"
                  >
                    {t}
                  </text>
                ))}
              </svg>

              {/* Accessible transparent overlay hit-buttons for exact bucket selection */}
              <div
                className="pointer-events-none absolute inset-x-0 top-[14%] bottom-[16%] flex"
                style={{
                  paddingLeft: `${(padL / W) * 100}%`,
                  paddingRight: `${(padR / W) * 100}%`,
                }}
              >
                {buckets.map((b) => (
                  <button
                    key={`hit-${b.start}`}
                    type="button"
                    aria-label={`Select marks ${b.start} to ${b.start + stepSize}: ${b.count.toLocaleString()} student(s)`}
                    title={`${b.start}–${b.start + stepSize}: ${b.count.toLocaleString()} student(s)`}
                    onClick={() => setSelectedStart(b.start)}
                    className="pointer-events-auto flex-1 cursor-pointer bg-transparent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
                  />
                ))}
              </div>
            </div>
          )}

          {buckets.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-border/60 pt-2.5">
              <motion.button
                type="button"
                aria-label="Decrease selected marks"
                disabled={clampedStart <= minBucket}
                whileHover={{ scale: 1.07 }}
                whileTap={{ scale: 0.92 }}
                onClick={() =>
                  setSelectedStart(Math.max(minBucket, clampedStart - stepSize))
                }
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
              >
                <Minus className="h-3.5 w-3.5" />
              </motion.button>
              <Slider
                value={[clampedStart]}
                min={minBucket}
                max={Math.max(minBucket + stepSize, maxBucket)}
                step={stepSize}
                onValueChange={(vals) => {
                  if (typeof vals[0] === "number") setSelectedStart(vals[0]);
                }}
                aria-label="Select marks range"
                className="min-w-[140px] flex-1"
              />
              <motion.button
                type="button"
                aria-label="Increase selected marks"
                disabled={clampedStart >= maxBucket}
                whileHover={{ scale: 1.07 }}
                whileTap={{ scale: 0.92 }}
                onClick={() =>
                  setSelectedStart(Math.min(maxBucket, clampedStart + stepSize))
                }
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
              </motion.button>
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.95 }}
                animate={
                  isViewingCustom ? { scale: [1, 1.035, 1] } : { scale: 1 }
                }
                transition={
                  isViewingCustom
                    ? {
                        duration: 1.6,
                        repeat: Number.POSITIVE_INFINITY,
                        ease: "easeInOut",
                      }
                    : { duration: 0.15 }
                }
                onClick={() => setSelectedStart(null)}
                className={cn(
                  "w-full rounded-md border px-2.5 py-1.5 text-[11px] font-bold transition-all sm:ml-auto sm:w-auto sm:py-1",
                  isViewingCustom
                    ? "border-success bg-success-soft text-success-foreground shadow-xs ring-2 ring-success-border/60"
                    : "border-success-border bg-success-soft text-success-foreground hover:opacity-90",
                )}
              >
                Go To My Marks ({numericUserScore.toFixed(2)})
              </motion.button>
            </div>
          )}
        </div>

        {/* Right: 3 Compact Equal-Height Metric Cards on Mobile / Stacked on Desktop */}
        <div className="grid grid-cols-3 items-stretch gap-2 lg:col-span-3 lg:flex lg:flex-col lg:justify-between lg:gap-2.5">
          <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-background/70 px-2 py-2.5 text-center sm:items-start sm:p-3.5 sm:text-left">
            <p className="truncate text-[10px] text-muted-foreground tabular-nums sm:text-[11px]">
              <span className="sm:hidden">Same band</span>
              <span className="hidden sm:inline">
                In your band ({clampedStart}–{clampedStart + stepSize})
              </span>
            </p>
            <motion.p
              key={`band-${clampedStart}-${exactBucketCount}`}
              initial={{ opacity: 0.4, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="mt-0.5 font-mono text-base font-extrabold leading-tight text-foreground tabular-nums sm:mt-1 sm:text-xl"
            >
              {exactBucketCount.toLocaleString()}
            </motion.p>
            <p className="mt-0.5 text-[9.5px] leading-none text-muted-foreground sm:hidden">
              students
            </p>
            <p className="hidden text-[10.5px] text-muted-foreground sm:block">
              Students in this mark range
            </p>
          </div>

          <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-background/70 px-2 py-2.5 text-center sm:items-start sm:p-3.5 sm:text-left">
            <p className="truncate text-[10px] text-muted-foreground tabular-nums sm:text-[11px]">
              <span className="sm:hidden">&ge;{clampedStart}</span>
              <span className="hidden sm:inline">
                {clampedStart} marks or more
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
                <span className="hidden text-xs font-semibold sm:inline">
                  ({topPct.toFixed(2)}%)
                </span>
              )}
            </motion.p>
            <p className="mt-0.5 font-mono text-[9.5px] font-semibold leading-none text-success-foreground tabular-nums sm:hidden">
              {topPct !== null ? `Top ${topPct.toFixed(1)}%` : "ahead"}
            </p>
            <p className="hidden text-[10.5px] text-muted-foreground sm:block">
              At or ahead of this band
            </p>
          </div>

          <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-background/70 px-2 py-2.5 text-center sm:items-start sm:p-3.5 sm:text-left">
            <p className="truncate text-[10px] text-muted-foreground tabular-nums sm:text-[11px]">
              <span className="sm:hidden">&lt;{clampedStart}</span>
              <span className="hidden sm:inline">
                Below {clampedStart} marks
              </span>
            </p>
            <motion.p
              key={`below-${clampedStart}-${below}`}
              initial={{ opacity: 0.4, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="mt-0.5 font-mono text-base font-extrabold leading-tight text-foreground tabular-nums sm:mt-1 sm:text-xl"
            >
              {below.toLocaleString()}
            </motion.p>
            <p className="mt-0.5 text-[9.5px] leading-none text-muted-foreground sm:hidden">
              behind
            </p>
            <p className="hidden text-[10.5px] text-muted-foreground sm:block">
              Students behind this band
            </p>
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
  categoryStats = [],
  userCategory,
  genderStats = [],
  userGender,
}: {
  shifts: ShiftDifficultyRow[];
  userShiftKey: string;
  overallAvgRaw?: string | null;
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
  const minAvg = means.length > 0 ? Math.min(...means) - 5 : 0;
  const maxAvg = means.length > 0 ? Math.max(...means) + 5 : 100;
  const span = Math.max(1, maxAvg - minAvg);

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
  const maxCatAvg = Math.max(
    1,
    ...sortedCats.map((c) => Number(c.avgRawScore) || 0),
  );
  const maxGenAvg = Math.max(
    1,
    ...sortedGenders.map((g) => Number(g.avgRawScore) || 0),
  );

  return (
    <section className="flex h-full flex-col justify-between rounded-2xl border border-border bg-surface p-4 shadow-xs sm:p-5">
      <div>
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-foreground">
              Shift difficulty &amp; averages
            </h2>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              {shiftSummary.subtitle ??
                `Overall avg: ${overallAvgRaw ? Number(overallAvgRaw).toFixed(2) : "—"}`}
            </p>
          </div>

          <div className="inline-flex rounded-lg border border-border bg-background p-0.5 text-[11px] font-semibold">
            {(
              [
                ["shift", "Shift wise"],
                ["category", "Category"],
                ["gender", "Gender"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={cn(
                  "rounded-md px-2.5 py-1 transition-colors",
                  activeTab === key
                    ? "bg-surface-muted text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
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
                <div className="space-y-3.5">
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
                      <p className="shrink-0 font-mono text-base font-extrabold text-success-foreground tabular-nums sm:mt-0.5 sm:text-lg">
                        {userShift
                          ? Number(userShift.meanRawScore).toFixed(2)
                          : "—"}
                      </p>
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
                      <p className="shrink-0 font-mono text-base font-extrabold text-warning-foreground tabular-nums sm:mt-0.5 sm:text-lg">
                        {hardest
                          ? Number(hardest.shift.meanRawScore).toFixed(2)
                          : "—"}
                      </p>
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
                      <p className="shrink-0 font-mono text-base font-extrabold text-accent-text tabular-nums sm:mt-0.5 sm:text-lg">
                        {easiest
                          ? Number(easiest.shift.meanRawScore).toFixed(2)
                          : "—"}
                      </p>
                      <p className="hidden truncate text-[10px] text-muted-foreground sm:block">
                        {easiest
                          ? easiest.shift.shiftKey.replace("|", " · ")
                          : "—"}
                      </p>
                    </div>
                  </div>

                  <div
                    className={cn(
                      "rounded-xl border border-border sm:overflow-x-auto",
                      showAllShifts && "max-h-[290px] overflow-y-auto",
                    )}
                  >
                    <table className="w-full text-left text-[11px] tabular-nums sm:min-w-[460px]">
                      <thead className="sticky top-0 z-10 bg-surface-muted">
                        <tr className="border-b border-border text-[10px] font-semibold text-muted-foreground">
                          <th className="w-7 px-2 py-2 sm:w-auto sm:px-3">#</th>
                          <th className="px-2 py-2 sm:px-3">
                            Shift (Hardest → Easiest)
                          </th>
                          <th className="hidden px-3 py-2 sm:table-cell">
                            Distribution
                          </th>
                          <th className="px-2.5 py-2 text-right whitespace-nowrap sm:px-3">
                            Avg
                          </th>
                          <th className="hidden px-3 py-2 text-right sm:table-cell">
                            Students
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {visibleRows.map(({ shift: s, displayRank }) => {
                          const isUser = s.shiftKey === userShiftKey;
                          const val = Number(s.meanRawScore) || 0;
                          const barPct = Math.max(
                            8,
                            ((val - minAvg) / span) * 100,
                          );
                          return (
                            <tr
                              key={s.shiftKey}
                              className={cn(isUser && "bg-success-soft/60")}
                            >
                              <td className="px-2 py-2 font-mono text-muted-foreground sm:px-3 sm:py-2.5">
                                {displayRank}
                              </td>
                              <td className="min-w-0 px-2 py-2 font-medium text-foreground sm:px-3 sm:py-2.5">
                                <div className="flex flex-wrap items-center gap-1">
                                  <span className="leading-snug">
                                    {s.shiftKey.replace("|", " · ")}
                                  </span>
                                  {isUser && (
                                    <Badge
                                      variant="safe"
                                      className="px-1.5 py-0 text-[9px]"
                                    >
                                      You
                                    </Badge>
                                  )}
                                </div>
                                <p className="mt-0.5 text-[9.5px] font-normal text-muted-foreground sm:hidden">
                                  {s.candidateCount.toLocaleString()} student
                                  {s.candidateCount === 1 ? "" : "s"}
                                </p>
                              </td>
                              <td className="hidden w-28 px-3 py-2.5 sm:table-cell">
                                <div className="h-1.5 overflow-hidden rounded-full bg-surface-hover">
                                  <motion.div
                                    className={cn(
                                      "h-full rounded-full",
                                      isUser ? "bg-success" : "bg-accent",
                                    )}
                                    initial={{ width: 0 }}
                                    whileInView={{ width: `${barPct}%` }}
                                    viewport={{ once: true, amount: 0.2 }}
                                    transition={{ duration: 0.55 }}
                                  />
                                </div>
                              </td>
                              <td className="px-2.5 py-2 text-right font-mono font-bold whitespace-nowrap text-foreground sm:px-3 sm:py-2.5">
                                {val.toFixed(2)}
                              </td>
                              <td className="hidden px-3 py-2.5 text-right font-mono text-muted-foreground sm:table-cell">
                                {s.candidateCount.toLocaleString()}
                              </td>
                            </tr>
                          );
                        })}
                        {pinnedUserRow && (
                          <>
                            {pinnedUserRow.idx > 5 && (
                              <tr className="bg-surface-muted/50">
                                <td
                                  colSpan={5}
                                  className="px-2 py-1 text-center text-[10px] font-medium text-muted-foreground sm:px-3"
                                >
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
                                </td>
                              </tr>
                            )}
                            {(() => {
                              const s = pinnedUserRow.shift;
                              const val = Number(s.meanRawScore) || 0;
                              const barPct = Math.max(
                                8,
                                ((val - minAvg) / span) * 100,
                              );
                              return (
                                <tr
                                  key={`pinned-${s.shiftKey}`}
                                  className="bg-success-soft/60"
                                >
                                  <td className="px-2 py-2 font-mono text-muted-foreground sm:px-3 sm:py-2.5">
                                    {pinnedUserRow.displayRank}
                                  </td>
                                  <td className="min-w-0 px-2 py-2 font-medium text-foreground sm:px-3 sm:py-2.5">
                                    <div className="flex flex-wrap items-center gap-1">
                                      <span className="leading-snug">
                                        {s.shiftKey.replace("|", " · ")}
                                      </span>
                                      <Badge
                                        variant="safe"
                                        className="px-1.5 py-0 text-[9px]"
                                      >
                                        You
                                      </Badge>
                                    </div>
                                    <p className="mt-0.5 text-[9.5px] font-normal text-muted-foreground sm:hidden">
                                      {s.candidateCount.toLocaleString()}{" "}
                                      student
                                      {s.candidateCount === 1 ? "" : "s"}
                                    </p>
                                  </td>
                                  <td className="hidden w-28 px-3 py-2.5 sm:table-cell">
                                    <div className="h-1.5 overflow-hidden rounded-full bg-surface-hover">
                                      <motion.div
                                        className="h-full rounded-full bg-success"
                                        initial={{ width: 0 }}
                                        whileInView={{ width: `${barPct}%` }}
                                        viewport={{ once: true, amount: 0.2 }}
                                        transition={{ duration: 0.55 }}
                                      />
                                    </div>
                                  </td>
                                  <td className="px-2.5 py-2 text-right font-mono font-bold whitespace-nowrap text-foreground sm:px-3 sm:py-2.5">
                                    {val.toFixed(2)}
                                  </td>
                                  <td className="hidden px-3 py-2.5 text-right font-mono text-muted-foreground sm:table-cell">
                                    {s.candidateCount.toLocaleString()}
                                  </td>
                                </tr>
                              );
                            })()}
                          </>
                        )}
                        {!showAllShifts &&
                          !pinnedUserRow &&
                          rankedShifts.length > 5 && (
                            <tr className="bg-surface-muted/50">
                              <td
                                colSpan={5}
                                className="px-3 py-1.5 text-center text-[10px] font-medium text-muted-foreground"
                              >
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
                              </td>
                            </tr>
                          )}
                      </tbody>
                    </table>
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
                sortedCats.map((item) => {
                  const isUser = item.category === userCategory;
                  const val = Number(item.avgRawScore) || 0;
                  const pct = Math.max(8, (val / maxCatAvg) * 100);
                  return (
                    <div
                      key={item.category}
                      className={cn(
                        "rounded-xl border border-border p-3 text-xs tabular-nums",
                        isUser && "border-success-border bg-success-soft/60",
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-foreground">
                          {item.category}
                          {isUser && (
                            <Badge
                              variant="safe"
                              className="ml-1.5 px-1.5 py-0 text-[9px]"
                            >
                              You
                            </Badge>
                          )}
                        </span>
                        <span className="font-mono font-bold text-foreground">
                          {val.toFixed(2)}{" "}
                          <span className="text-[10px] font-normal text-muted-foreground">
                            ({item.candidateCount.toLocaleString()})
                          </span>
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-hover">
                        <motion.div
                          className={cn(
                            "h-full rounded-full",
                            isUser ? "bg-success" : "bg-accent",
                          )}
                          initial={{ width: 0 }}
                          animate={{ width: `${pct}%` }}
                          transition={{ duration: 0.5 }}
                        />
                      </div>
                    </div>
                  );
                })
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
                sortedGenders.map((item) => {
                  const isUser = item.gender === userGender;
                  const val = Number(item.avgRawScore) || 0;
                  const pct = Math.max(8, (val / maxGenAvg) * 100);
                  return (
                    <div
                      key={item.gender}
                      className={cn(
                        "rounded-xl border border-border p-3 text-xs tabular-nums",
                        isUser && "border-success-border bg-success-soft/60",
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-foreground">
                          {item.gender}
                          {isUser && (
                            <Badge
                              variant="safe"
                              className="ml-1.5 px-1.5 py-0 text-[9px]"
                            >
                              You
                            </Badge>
                          )}
                        </span>
                        <span className="font-mono font-bold text-foreground">
                          {val.toFixed(2)}{" "}
                          <span className="text-[10px] font-normal text-muted-foreground">
                            ({item.candidateCount.toLocaleString()})
                          </span>
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-hover">
                        <motion.div
                          className={cn(
                            "h-full rounded-full",
                            isUser ? "bg-success" : "bg-accent",
                          )}
                          initial={{ width: 0 }}
                          animate={{ width: `${pct}%` }}
                          transition={{ duration: 0.5 }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {activeTab === "shift" && shifts.length > 5 && (
        <button
          type="button"
          onClick={() => setShowAllShifts((v) => !v)}
          className="mt-3 w-full rounded-xl border border-border bg-background py-2 text-xs font-semibold text-foreground transition-colors hover:bg-surface-muted"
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
