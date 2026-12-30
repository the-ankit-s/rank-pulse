"use client";

import type {
  GenericCalcResponse,
  MarkingScheme,
  ParsedStudentMetadata,
  VerticalCategory,
} from "@repo/shared";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  GitCompareArrows,
  MinusCircle,
  PencilLine,
  ShieldCheck,
  SlidersHorizontal,
  Target,
  TrendingUp,
  User2,
  XCircle,
} from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  type LiveScorecardRankSet,
  usePublicExamCycles,
} from "@/lib/public-api";
import { cn } from "@/lib/utils";
import {
  type CategoryCutoffBand,
  dedupeExamSubtitle,
} from "./scorecard-visual-math";

function initials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

function formatGenderChip(gender: string): string {
  if (gender === "MALE") return "Male";
  if (gender === "FEMALE") return "Female";
  return "";
}

function formatShiftPretty(shiftKey: string): string {
  return shiftKey.replace("|", " · ");
}

export function ScorecardActionBar({
  examName,
  examSlug,
  stage,
  snapshotBuiltAt,
  onOpenWhatIf,
  onOpenCompare,
  refreshKeyAction,
  exportActions,
}: {
  examName: string;
  examSlug: string;
  stage: "TENTATIVE" | "REVISED" | "FINAL";
  snapshotBuiltAt?: string;
  onOpenWhatIf?: () => void;
  onOpenCompare?: () => void;
  refreshKeyAction?: ReactNode;
  exportActions?: ReactNode;
}) {
  const { data: cyclesData } = usePublicExamCycles();
  const examCycles = cyclesData?.examCycles ?? [];

  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-3 shadow-xs sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2.5 sm:px-3.5 sm:py-2.5">
      <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-2 sm:w-auto sm:flex-1 sm:justify-start">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="group inline-flex max-w-full min-w-0 items-center gap-2 overflow-hidden rounded-lg px-2 py-1 text-left transition-colors hover:bg-surface-muted"
            >
              <span className="truncate text-sm font-extrabold tracking-tight text-foreground">
                {examName}
              </span>
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-border bg-background px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground transition-colors group-hover:border-accent-border group-hover:text-accent-text">
                Switch
                <ChevronDown className="h-3 w-3" />
              </span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-72">
            <DropdownMenuLabel className="text-[10px] text-muted-foreground uppercase">
              Active Exam Cycles
            </DropdownMenuLabel>
            <DropdownMenuItem asChild>
              <Link
                href={`/exam/${examSlug}`}
                className="flex items-center justify-between text-xs font-semibold text-accent-text"
              >
                <span>Submit another sheet for this exam</span>
              </Link>
            </DropdownMenuItem>
            {examCycles.length > 0 && <DropdownMenuSeparator />}
            {examCycles.map((cycle) => {
              const isCurrent = cycle.slug === examSlug;
              return (
                <DropdownMenuItem key={cycle.id} asChild>
                  <Link
                    href={`/exam/${cycle.slug}`}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">
                        {cycle.name}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {cycle.examBody} ·{" "}
                        {cycle.candidateCount.toLocaleString()} checked
                      </p>
                    </div>
                    {isCurrent && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-success" />
                    )}
                  </Link>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>

        <Badge
          variant={stage === "FINAL" ? "safe" : "borderline"}
          className="text-[10px]"
        >
          {stage === "FINAL" ? "Final Key Applied" : "Provisional"}
        </Badge>

        {snapshotBuiltAt && (
          <span className="hidden text-[11px] text-muted-foreground tabular-nums xl:inline">
            Updated{" "}
            {new Date(snapshotBuiltAt).toLocaleString("en-IN", {
              day: "2-digit",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
        )}
      </div>

      <div className="grid w-full grid-cols-3 gap-1.5 border-t border-border/60 pt-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:border-t-0 sm:pt-0">
        {onOpenWhatIf && (
          <motion.div
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.95 }}
            transition={{ type: "spring", stiffness: 520, damping: 28 }}
            className="min-w-0"
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="group h-8.5 w-full justify-center gap-1.5 px-2 text-xs font-semibold hover:border-accent-border hover:bg-accent-soft/45 hover:text-accent-text sm:h-8 sm:w-auto sm:px-2.5"
              tooltip="Open interactive What-If sliders right over your scorecard"
              onClick={onOpenWhatIf}
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-accent transition-transform duration-200 group-hover:scale-110 group-hover:rotate-6" />
              <span>What-If</span>
            </Button>
          </motion.div>
        )}
        {onOpenCompare && (
          <motion.div
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.95 }}
            transition={{ type: "spring", stiffness: 520, damping: 28 }}
            className="min-w-0"
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="group h-8.5 w-full justify-center gap-1.5 px-2 text-xs font-semibold hover:border-success-border hover:bg-success-soft/50 hover:text-success-foreground sm:h-8 sm:w-auto sm:px-2.5"
              tooltip="Compare your scores side-by-side with up to 3 friends"
              onClick={onOpenCompare}
            >
              <GitCompareArrows className="h-3.5 w-3.5 text-success transition-transform duration-200 group-hover:scale-110 group-hover:translate-x-0.5" />
              <span>Compare</span>
            </Button>
          </motion.div>
        )}
        {refreshKeyAction}
        {exportActions}
      </div>
    </div>
  );
}

/** Backwards-compatible alias. */
export function ScorecardBreadcrumb({
  examName,
  examSlug,
}: {
  examName: string;
  examSlug: string;
}) {
  return (
    <ScorecardActionBar
      examName={examName}
      examSlug={examSlug}
      stage="TENTATIVE"
    />
  );
}

export function CandidateHeroBentoCard({
  metadata,
  score,
  markingScheme,
  category,
  regionCode,
  gender,
  shiftKey,
  totalChecked,
  overallDelta,
  normalizedScore,
  scoreDiffFromPrevious,
  cutoffBand,
  shiftPositionNote,
  isPartial,
}: {
  metadata: ParsedStudentMetadata;
  score: GenericCalcResponse;
  markingScheme: MarkingScheme;
  category: VerticalCategory;
  regionCode: string;
  gender: string;
  shiftKey: string;
  totalChecked: number;
  overallDelta: string | null;
  normalizedScore: string | null;
  scoreDiffFromPrevious: string | null;
  cutoffBand: CategoryCutoffBand | null;
  shiftPositionNote: string | null;
  isPartial?: boolean;
}) {
  const rightMarksNum = Number(markingScheme.rightMarks) || 0;
  const wrongMarksNum = Number(markingScheme.wrongMarks) || 0;
  const earnedMarks = score.rightCount * rightMarksNum;
  const lostMarks = score.wrongCount * Math.abs(wrongMarksNum);
  const deltaNum = overallDelta !== null ? Number(overallDelta) : null;
  const activeScoreNum = Number(normalizedScore ?? score.rawScore) || 0;
  const hasDiff =
    Boolean(scoreDiffFromPrevious) && scoreDiffFromPrevious !== "0.00000";

  let calloutTone: "safe" | "warning" | "danger" | "info" = "info";
  let calloutTitle = "Provisional standing summary";
  if (isPartial) {
    calloutTone = "info";
    calloutTitle = "Partial preview loaded — fetching remaining sections";
  } else if (cutoffBand) {
    if (activeScoreNum >= cutoffBand.high) {
      calloutTone = "safe";
      calloutTitle = `Safe zone: above expected ${category} cut-off (${cutoffBand.low.toFixed(1)} – ${cutoffBand.high.toFixed(1)})`;
    } else if (activeScoreNum >= cutoffBand.low) {
      calloutTone = "warning";
      calloutTitle = `Close call: inside expected ${category} cut-off (${cutoffBand.low.toFixed(1)} – ${cutoffBand.high.toFixed(1)})`;
    } else {
      calloutTone = "danger";
      calloutTitle = `Reach zone: below expected ${category} cut-off (${cutoffBand.low.toFixed(1)} – ${cutoffBand.high.toFixed(1)})`;
    }
  } else if (deltaNum !== null) {
    calloutTone = deltaNum >= 0 ? "safe" : "warning";
    calloutTitle =
      deltaNum >= 0
        ? `Strong standing: +${deltaNum.toFixed(2)} marks above the overall average`
        : `${Math.abs(deltaNum).toFixed(2)} marks below the overall average`;
  }

  const calloutClass =
    calloutTone === "safe"
      ? "border-success-border bg-success-soft/65 text-success-foreground"
      : calloutTone === "warning"
        ? "border-warning-border bg-warning-soft/70 text-warning-foreground"
        : calloutTone === "danger"
          ? "border-danger-border bg-danger-soft/65 text-danger-foreground"
          : "border-accent-border bg-accent-soft/65 text-accent-text";

  const chipParts = [
    category,
    regionCode && regionCode !== "ALL" ? regionCode : "",
    formatGenderChip(gender),
  ].filter(Boolean);

  return (
    <section className="flex flex-col justify-between gap-3.5 rounded-2xl border border-border bg-surface p-4 shadow-xs sm:gap-4 sm:p-5">
      <div className="space-y-3.5">
        {/* Candidate header */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:gap-3">
          <div className="flex min-w-0 items-start gap-3 sm:items-center">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-muted text-sm font-extrabold text-foreground">
              {initials(metadata.candidateName)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <h1 className="truncate text-base font-extrabold tracking-tight text-foreground sm:text-lg">
                  {metadata.candidateName || "Candidate"}
                </h1>
                {chipParts.length > 0 && (
                  <span className="shrink-0 rounded-md border border-border bg-surface-muted/80 px-2 py-0.5 text-[10.5px] font-semibold text-muted-foreground">
                    {chipParts.join(" · ")}
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] leading-snug text-muted-foreground tabular-nums">
                {metadata.rollNumber && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-muted/70 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold whitespace-nowrap text-foreground">
                    <span className="font-sans text-[10px] font-normal text-muted-foreground">
                      Roll
                    </span>
                    {metadata.rollNumber}
                  </span>
                )}
                <span className="min-w-0 truncate">
                  {dedupeExamSubtitle("", metadata.examDate, shiftKey)}
                </span>
              </div>
              <span className="mt-1.5 inline-flex items-center gap-1.5 rounded-full border border-success-border bg-success-soft px-2.5 py-0.5 text-[10.5px] font-bold text-success-foreground tabular-nums sm:hidden">
                <span className="h-1.5 w-1.5 rounded-full bg-success" />
                {totalChecked.toLocaleString()} checked here
              </span>
            </div>
          </div>

          <span className="hidden shrink-0 items-center gap-1.5 rounded-full border border-success-border bg-success-soft px-3 py-1 text-[11px] font-bold text-success-foreground tabular-nums sm:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-success" />
            {totalChecked.toLocaleString()} checked here
          </span>
        </div>

        {/* Dynamic Insight Callout */}
        <div
          className={cn(
            "rounded-xl border px-3.5 py-2.5 text-xs",
            calloutClass,
          )}
        >
          <p className="flex items-center gap-1.5 font-bold">
            {calloutTone === "safe" ? (
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>{calloutTitle}</span>
          </p>
          <p className="mt-1 text-[11.5px] leading-relaxed text-foreground/85 tabular-nums">
            {normalizedScore !== null ? (
              <>
                Your estimated normalised score is{" "}
                <strong className="font-mono text-foreground">
                  {Number(normalizedScore).toFixed(2)} /{" "}
                  {Number(markingScheme.maxMarks).toFixed(0)}
                </strong>
                .{" "}
                {shiftPositionNote
                  ? `Your shift was ${shiftPositionNote.toLowerCase()}, adjusting your raw score (${Number(score.rawScore).toFixed(2)}) by `
                  : `Adjusted from raw score (${Number(score.rawScore).toFixed(2)}) by `}
                <strong
                  className={cn(
                    "font-mono",
                    Number(normalizedScore) - Number(score.rawScore) >= 0
                      ? "text-success-foreground"
                      : "text-danger-foreground",
                  )}
                >
                  {Number(normalizedScore) - Number(score.rawScore) >= 0
                    ? "+"
                    : ""}
                  {(Number(normalizedScore) - Number(score.rawScore)).toFixed(
                    2,
                  )}
                </strong>
                .
              </>
            ) : (
              <>
                Raw score is{" "}
                <strong className="font-mono text-foreground">
                  {Number(score.rawScore).toFixed(2)} /{" "}
                  {Number(markingScheme.maxMarks).toFixed(0)}
                </strong>
                {deltaNum !== null
                  ? ` (${deltaNum >= 0 ? "+" : ""}${deltaNum.toFixed(2)} vs overall avg). `
                  : ". "}
                Normalisation unlocks automatically once your shift reaches the
                minimum verified sample count.
              </>
            )}
          </p>
          {hasDiff && scoreDiffFromPrevious && (
            <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-success-foreground tabular-nums">
              <TrendingUp className="h-3 w-3" />
              Answer key update:{" "}
              {Number(scoreDiffFromPrevious) > 0
                ? `+${Number(scoreDiffFromPrevious).toFixed(2)}`
                : Number(scoreDiffFromPrevious).toFixed(2)}{" "}
              marks
            </p>
          )}
        </div>
      </div>

      {/* 4 Attempt KPI Tiles */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-background/60 p-3">
          <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
            <span>Right</span>
            <CheckCircle2 className="h-3.5 w-3.5 text-success" />
          </div>
          <p className="mt-1 font-mono text-xl font-extrabold text-success-foreground tabular-nums">
            {score.rightCount}
          </p>
          <p className="mt-0.5 text-[10.5px] text-muted-foreground tabular-nums">
            +{earnedMarks.toFixed(2)} marks
          </p>
        </div>

        <div className="rounded-xl border border-border bg-background/60 p-3">
          <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
            <span>Wrong</span>
            <XCircle className="h-3.5 w-3.5 text-danger" />
          </div>
          <p className="mt-1 font-mono text-xl font-extrabold text-danger-foreground tabular-nums">
            {score.wrongCount}
          </p>
          <p className="mt-0.5 text-[10.5px] text-muted-foreground tabular-nums">
            −{lostMarks.toFixed(2)} negative
          </p>
        </div>

        <div className="rounded-xl border border-border bg-background/60 p-3">
          <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
            <span>Skipped</span>
            <MinusCircle className="h-3.5 w-3.5 text-muted-foreground" />
          </div>
          <p className="mt-1 font-mono text-xl font-extrabold text-foreground tabular-nums">
            {score.unattemptedCount}
          </p>
          <p className="mt-0.5 text-[10.5px] text-muted-foreground tabular-nums">
            {score.attemptedCount} attempted
          </p>
        </div>

        <div className="rounded-xl border border-border bg-background/60 p-3">
          <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
            <span>Accuracy</span>
            <Target className="h-3.5 w-3.5 text-accent" />
          </div>
          <p className="mt-1 font-mono text-xl font-extrabold text-accent-text tabular-nums">
            {Number(score.accuracyPct).toFixed(0)}%
          </p>
          <p className="mt-0.5 text-[10.5px] text-muted-foreground tabular-nums">
            {score.rightCount} of {score.attemptedCount} right
          </p>
        </div>
      </div>
    </section>
  );
}

export function NormalisedGaugeBentoCard({
  score,
  maxMarks,
  category,
  overallRank,
  normalizedScore,
  primaryFormulaLabel,
  primaryFormulaMeta,
  secondaryNormalizedScores,
  normalizedRanks,
  minShiftSamplesForNorm,
  shiftSampleCount,
  eligibleShiftCount,
  totalShiftCount,
  userShiftPercentileInclusive,
  cutoffBand,
  overallAvg,
  normScheduleSummary,
}: {
  score: GenericCalcResponse;
  maxMarks: string;
  category: VerticalCategory;
  overallRank: { rank: number; total: number; percentile: string };
  normalizedScore: string | null;
  primaryFormulaLabel?: string;
  primaryFormulaMeta?: {
    strategyType: string;
    tieRule: string | null;
    percentileDecimals: number | null;
    baseShiftRule: string | null;
    minSampleCount: number;
  } | null;
  secondaryNormalizedScores?: {
    slot: "SECONDARY_1" | "SECONDARY_2";
    label: string;
    strategyType: string;
    score: string | null;
  }[];
  normalizedRanks?: LiveScorecardRankSet;
  minShiftSamplesForNorm?: number;
  shiftSampleCount?: number;
  eligibleShiftCount?: number;
  totalShiftCount?: number;
  userShiftPercentileInclusive?: string | null;
  cutoffBand: CategoryCutoffBand | null;
  overallAvg: string | null;
  normScheduleSummary?: string;
}) {
  const numericRaw = Math.max(0, Number(score.rawScore) || 0);
  const numericMax = Math.max(1, Number(maxMarks) || 100);
  const rawPct = Math.max(0, Math.min(100, (numericRaw / numericMax) * 100));
  const topPct =
    overallRank.total > 0
      ? Math.max(0.01, (overallRank.rank / overallRank.total) * 100)
      : null;

  // Semi-circle SVG arc geometry (180 degrees)
  const r = 54;
  const halfCirc = Math.PI * r;
  const dashOffset = halfCirc - (rawPct / 100) * halfCirc;

  const activeCutoffScore = Number(normalizedScore ?? score.rawScore) || 0;
  const cutoffSpanMin = cutoffBand
    ? Math.max(0, Math.floor(cutoffBand.low - 6))
    : 0;
  const cutoffSpanMax = cutoffBand ? Math.ceil(cutoffBand.high + 6) : 100;
  const cutoffSpan = Math.max(1, cutoffSpanMax - cutoffSpanMin);
  const bandLeftPct = cutoffBand
    ? Math.max(
        0,
        Math.min(100, ((cutoffBand.low - cutoffSpanMin) / cutoffSpan) * 100),
      )
    : 0;
  const bandWidthPct = cutoffBand
    ? Math.max(
        4,
        Math.min(
          100 - bandLeftPct,
          ((cutoffBand.high - cutoffBand.low) / cutoffSpan) * 100,
        ),
      )
    : 0;
  const markerPct = cutoffBand
    ? Math.max(
        4,
        Math.min(96, ((activeCutoffScore - cutoffSpanMin) / cutoffSpan) * 100),
      )
    : 50;
  const midDiff = cutoffBand ? activeCutoffScore - cutoffBand.mid : null;

  return (
    <section className="flex flex-col justify-between gap-3.5 rounded-2xl border border-border bg-surface p-4 shadow-xs sm:gap-4 sm:p-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[152px_1fr] sm:items-center">
        {/* Semi-circle raw score gauge */}
        <div className="flex flex-col items-center rounded-xl border border-border bg-background/60 px-3 pt-4 pb-3">
          <div className="relative h-[86px] w-[132px]">
            <svg
              viewBox="0 0 132 82"
              className="h-full w-full overflow-visible"
              aria-hidden="true"
            >
              <path
                d="M 12 70 A 54 54 0 0 1 120 70"
                fill="none"
                strokeWidth="10"
                strokeLinecap="round"
                className="stroke-surface-hover"
              />
              <motion.path
                d="M 12 70 A 54 54 0 0 1 120 70"
                fill="none"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={halfCirc}
                initial={{ strokeDashoffset: halfCirc }}
                animate={{ strokeDashoffset: dashOffset }}
                transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
                className="stroke-success"
              />
            </svg>
            <div className="absolute inset-x-0 bottom-1 flex flex-col items-center text-center leading-tight">
              <span className="font-mono text-xl font-extrabold text-foreground tabular-nums">
                {numericRaw.toFixed(2)}
              </span>
              <span className="text-[9.5px] text-muted-foreground tabular-nums">
                Raw score / {numericMax.toFixed(0)}
              </span>
            </div>
          </div>
          {topPct !== null && (
            <span className="mt-1.5 rounded-full border border-success-border bg-success-soft px-2.5 py-0.5 text-[10px] font-bold text-success-foreground tabular-nums">
              Top {topPct.toFixed(2)}%
            </span>
          )}
        </div>

        {/* Estimated normalised score & compact rank pills */}
        <div className="min-w-0 space-y-2.5">
          <div>
            <p className="text-[11px] font-medium text-muted-foreground">
              Estimated normalised score
            </p>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5">
              <span className="font-mono text-3xl font-extrabold tracking-tight text-foreground tabular-nums">
                {normalizedScore !== null
                  ? Number(normalizedScore).toFixed(2)
                  : "Pending"}
              </span>
              <span className="text-[11px] font-medium text-muted-foreground">
                {primaryFormulaLabel ?? "Formula-1"}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
              {secondaryNormalizedScores && secondaryNormalizedScores.length > 0
                ? `${secondaryNormalizedScores[0]?.label}: ${secondaryNormalizedScores[0]?.score !== null ? Number(secondaryNormalizedScores[0]?.score).toFixed(2) : "—"} · `
                : ""}
              Bonus:{" "}
              <strong className="font-mono text-success-foreground">
                +{Number(score.bonusMarks).toFixed(2)}
              </strong>
            </p>
            {primaryFormulaMeta?.strategyType === "equipercentile" && (
              <p className="mt-1 text-[10.5px] text-muted-foreground">
                {primaryFormulaMeta.baseShiftRule === "all_shifts_mean"
                  ? "Equal shift weight"
                  : primaryFormulaMeta.baseShiftRule?.replaceAll("_", " ")}{" "}
                ·{" "}
                {primaryFormulaMeta.tieRule === "inclusive"
                  ? "Inclusive P = m/N"
                  : `${primaryFormulaMeta.tieRule ?? "inclusive"} ties`}{" "}
                ({primaryFormulaMeta.percentileDecimals ?? 7}dp)
              </p>
            )}
          </div>

          {normalizedRanks ? (
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-border bg-background/70 px-2.5 py-2">
                <p className="text-[10px] text-muted-foreground">
                  Norm. overall
                </p>
                <p className="font-mono text-xs font-extrabold text-foreground tabular-nums">
                  {normalizedRanks.overall.total > 0
                    ? normalizedRanks.overall.rank.toLocaleString()
                    : "—"}
                </p>
                <p className="text-[10px] font-semibold text-success-foreground tabular-nums">
                  {normalizedRanks.overall.total > 0
                    ? `${Number(normalizedRanks.overall.percentile).toFixed(2)}%ile`
                    : "—"}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-background/70 px-2.5 py-2">
                <p className="text-[10px] text-muted-foreground">
                  Norm. {category} rank
                </p>
                <p className="font-mono text-xs font-extrabold text-foreground tabular-nums">
                  {normalizedRanks.category.total > 0
                    ? normalizedRanks.category.rank.toLocaleString()
                    : "—"}
                </p>
                <p className="text-[10px] font-semibold text-success-foreground tabular-nums">
                  {normalizedRanks.category.total > 0
                    ? `${Number(normalizedRanks.category.percentile).toFixed(2)}%ile`
                    : "—"}
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-1 rounded-lg border border-border bg-surface-muted/50 px-3 py-2 text-[11px] text-muted-foreground tabular-nums">
              <p>
                {minShiftSamplesForNorm && minShiftSamplesForNorm > 0
                  ? totalShiftCount && totalShiftCount > 0
                    ? `${eligibleShiftCount ?? 0} of ${totalShiftCount} shifts ready (${minShiftSamplesForNorm}+ needed per shift) · Your shift: ${shiftSampleCount ?? 0}/${minShiftSamplesForNorm}.`
                    : `Needs ${minShiftSamplesForNorm}+ verified candidates in your shift (${shiftSampleCount ?? 0}/${minShiftSamplesForNorm}).`
                  : normScheduleSummary
                    ? `Auto-updates: ${normScheduleSummary}`
                    : "Normalised ranks publish automatically when ready."}
              </p>
              {userShiftPercentileInclusive &&
                primaryFormulaMeta?.strategyType === "equipercentile" && (
                  <p className="text-[10.5px]">
                    Provisional shift P ={" "}
                    <strong className="font-mono text-foreground">
                      {userShiftPercentileInclusive}
                    </strong>{" "}
                    (needs 2+ eligible shifts)
                  </p>
                )}
            </div>
          )}
        </div>
      </div>

      {/* Real Expected Cutoff Range Bar (only when DB vacancies exist) */}
      {cutoffBand ? (
        <div className="rounded-xl border border-border bg-background/70 px-3.5 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-foreground">
              Expected {category} cut-off ({cutoffBand.low.toFixed(1)}–
              {cutoffBand.high.toFixed(1)})
            </span>
            {midDiff !== null && (
              <span
                className={cn(
                  "font-semibold tabular-nums",
                  midDiff >= 0
                    ? "text-success-foreground"
                    : "text-warning-foreground",
                )}
              >
                {midDiff >= 0 ? "+" : ""}
                {midDiff.toFixed(2)} vs {cutoffBand.mid.toFixed(1)} midpoint
              </span>
            )}
          </div>
          <div className="relative mt-6 h-2 rounded-full bg-surface-hover">
            <div
              className="absolute top-0 h-2 rounded-full bg-warning/45"
              style={{ left: `${bandLeftPct}%`, width: `${bandWidthPct}%` }}
            />
            <div
              className="absolute -top-5 -translate-x-1/2 rounded bg-warning px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-on-solid shadow-2xs tabular-nums"
              style={{ left: `${markerPct}%` }}
            >
              You {activeCutoffScore.toFixed(2)}
            </div>
            <span
              className="absolute -top-1 h-4 w-0.5 bg-foreground"
              style={{ left: `${markerPct}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between font-mono text-[9.5px] text-muted-foreground tabular-nums">
            <span>{cutoffSpanMin}</span>
            <span>{cutoffBand.low.toFixed(0)}</span>
            <span>{cutoffBand.mid.toFixed(0)}</span>
            <span>{cutoffBand.high.toFixed(0)}</span>
            <span>{cutoffSpanMax}</span>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background/70 px-3.5 py-2.5 text-[11px] text-muted-foreground tabular-nums">
          <span>
            {overallAvg !== null
              ? `Overall raw avg: ${Number(overallAvg).toFixed(2)} marks`
              : "Overall raw comparison updates automatically"}
          </span>
          {normScheduleSummary && (
            <span className="truncate font-medium text-foreground">
              {normScheduleSummary}
            </span>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * Unstripped Candidate Details strip — NEVER masks, redacts, or omits student metadata.
 */
export function CandidateMetadataStrip({
  metadata,
  category,
  horizontal,
  gender,
  regionCode,
  language,
  isPreview,
  isQuarantined,
  onRequestChange,
}: {
  metadata: ParsedStudentMetadata;
  category: string;
  horizontal: string;
  gender: string;
  regionCode: string;
  language: string;
  isPreview: boolean;
  isQuarantined: boolean;
  onRequestChange?: () => void;
}) {
  const fields: Array<[string, string, boolean?]> = [
    ["Candidate Name", metadata.candidateName],
    ["Roll Number", metadata.rollNumber],
    ["Date of Birth", metadata.dob],
    [
      "Category",
      `${category}${horizontal !== "NONE" ? ` (${horizontal})` : ""}`,
    ],
    ["State / Zone", regionCode === "ALL" ? "All Regions" : regionCode],
    ["Gender / Lang", `${gender} · ${language}`],
    [
      "Exam Date & Time",
      [metadata.examDate, metadata.examTime].filter(Boolean).join(" · "),
      true,
    ],
    ["Venue Name", metadata.venue, true],
    ["Subject / Exam", metadata.examSubject, true],
  ];

  return (
    <section className="rounded-2xl border border-border bg-surface px-4 py-3.5 shadow-xs sm:px-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <User2 className="h-3.5 w-3.5 text-accent" />
          Candidate Details
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isPreview && <Badge variant="info">Demo Preview</Badge>}
          {isQuarantined && <Badge variant="warning">Quarantined</Badge>}
          {onRequestChange && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRequestChange}
              tooltip="Fix a wrong category, gender, state, or paper language"
              className="h-8 gap-1.5 border-accent-border bg-background px-3 text-xs font-semibold text-accent-text shadow-2xs transition-all hover:border-accent hover:bg-accent-soft"
            >
              <PencilLine className="h-3.5 w-3.5" />
              Request Change
            </Button>
          )}
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-[11px] sm:grid-cols-3 sm:gap-x-5 sm:gap-y-2 lg:grid-cols-5">
        {fields.map(([label, value, wideOnMobile]) => {
          const isRoll = label === "Roll Number";
          const isEmptyDob = label === "Date of Birth" && !value;
          return (
            <div
              key={label}
              className={cn(
                "min-w-0",
                wideOnMobile && "col-span-2 sm:col-span-1",
              )}
            >
              <dt className="text-[10px] font-medium text-muted-foreground">
                {label}
              </dt>
              <dd
                className={cn(
                  "leading-snug font-semibold text-foreground tabular-nums",
                  isRoll && "font-mono tracking-tight",
                  isEmptyDob && "font-normal text-muted-foreground",
                  wideOnMobile ? "line-clamp-2 sm:truncate" : "truncate",
                )}
                title={
                  isEmptyDob ? "Not included in this answer key" : value || "—"
                }
              >
                {isEmptyDob ? "Not in sheet" : value || "—"}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

export function RankBreakdownBentoRow({
  ranks,
  normalizedRanks,
  averages,
  category,
  shiftKey,
  minSampleThreshold = 30,
}: {
  ranks: LiveScorecardRankSet;
  normalizedRanks?: LiveScorecardRankSet;
  averages: {
    all: { avg: string | null; delta: string | null };
    shift: { avg: string | null; delta: string | null };
    category: { avg: string | null; delta: string | null };
  };
  category: VerticalCategory;
  shiftKey: string;
  minSampleThreshold?: number;
}) {
  const formatTopPill = (r: { rank: number; total: number }) =>
    r.total > 0 ? `Top ${((r.rank / r.total) * 100).toFixed(2)}%` : "—";

  const cards = [
    {
      title: "Overall raw rank",
      rank: ranks.overall,
      genderRank: ranks.overallGender,
      pill: formatTopPill(ranks.overall),
      pillVariant: "safe" as const,
      barClass: "bg-success",
      subLeft:
        ranks.overall.total > 0
          ? `${Number(ranks.overall.percentile).toFixed(2)}%ile · ahead of ${Math.max(0, ranks.overall.total - ranks.overall.rank).toLocaleString()}`
          : "No verified cohort yet",
      delta: averages.all.delta,
    },
    {
      title: "Your shift rank",
      rank: ranks.shift,
      genderRank: ranks.shiftGender,
      pill: formatTopPill(ranks.shift),
      pillVariant: "info" as const,
      barClass: "bg-accent",
      subLeft:
        ranks.shift.total > 0
          ? `${Number(ranks.shift.percentile).toFixed(2)}%ile · ${formatShiftPretty(shiftKey)}`
          : formatShiftPretty(shiftKey),
      delta: averages.shift.delta,
    },
    {
      title: `${category} category rank`,
      rank: ranks.category,
      genderRank: ranks.categoryGender,
      pill: formatTopPill(ranks.category),
      pillVariant: "safe" as const,
      barClass: "bg-success",
      subLeft:
        ranks.category.total > 0
          ? normalizedRanks && normalizedRanks.category.total > 0
            ? `${Number(ranks.category.percentile).toFixed(2)}%ile · Norm. #${normalizedRanks.category.rank.toLocaleString()}`
            : `${Number(ranks.category.percentile).toFixed(2)}%ile · ${category} standing`
          : `${category} raw standing`,
      delta: averages.category.delta,
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3 lg:gap-4">
      {cards.map((card, idx) => {
        const pctWidth =
          card.rank.total > 0
            ? Math.max(4, Math.min(100, Number(card.rank.percentile) || 0))
            : 0;
        const deltaNum = card.delta !== null ? Number(card.delta) : null;
        const isLowSample =
          card.rank.total > 0 && card.rank.total < minSampleThreshold;
        return (
          <section
            key={card.title}
            className={cn(
              "flex flex-col justify-between gap-2.5 rounded-2xl border border-border bg-surface p-3.5 shadow-xs sm:gap-3 sm:p-4",
              idx === 2 && "sm:col-span-2 lg:col-span-1",
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="truncate text-xs font-semibold text-foreground">
                  {card.title}
                </span>
                {isLowSample && (
                  <span
                    title={`Only ${card.rank.total} verified candidate(s); ${minSampleThreshold}+ recommended for stable percentiles`}
                    className="shrink-0 rounded-full bg-warning-soft px-1.5 py-0.5 text-[9.5px] font-semibold text-warning-foreground"
                  >
                    Low sample
                  </span>
                )}
              </div>
              <Badge
                variant={card.pillVariant}
                className="shrink-0 text-[10px] tabular-nums"
              >
                {card.pill}
              </Badge>
            </div>

            <div>
              <div className="flex items-baseline justify-between gap-2">
                <p className="font-mono text-xl font-extrabold tracking-tight text-foreground tabular-nums sm:text-2xl">
                  {card.rank.total > 0 ? card.rank.rank.toLocaleString() : "—"}
                  <span className="ml-1 text-xs font-normal text-muted-foreground">
                    / {card.rank.total.toLocaleString()}
                  </span>
                </p>
                {deltaNum !== null && (
                  <span
                    className={cn(
                      "shrink-0 font-mono text-[11px] font-semibold tabular-nums sm:hidden",
                      deltaNum >= 0
                        ? "text-success-foreground"
                        : "text-danger-foreground",
                    )}
                  >
                    {deltaNum >= 0 ? "+" : ""}
                    {deltaNum.toFixed(2)} vs avg
                  </span>
                )}
              </div>

              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-hover sm:mt-2.5">
                <motion.div
                  className={cn("h-full rounded-full", card.barClass)}
                  initial={{ width: 0 }}
                  animate={{ width: `${pctWidth}%` }}
                  transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                />
              </div>

              <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-[11px] tabular-nums">
                <span className="min-w-0 truncate text-muted-foreground">
                  {card.subLeft}
                </span>
                {deltaNum !== null && (
                  <span
                    className={cn(
                      "hidden shrink-0 font-mono font-semibold sm:inline",
                      deltaNum >= 0
                        ? "text-success-foreground"
                        : "text-danger-foreground",
                    )}
                  >
                    {deltaNum >= 0 ? "+" : ""}
                    {deltaNum.toFixed(2)} vs avg
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2 text-[11px] text-muted-foreground tabular-nums">
              <span>
                Gender rank:{" "}
                <strong className="font-mono text-foreground">
                  {card.genderRank.total > 0
                    ? `${card.genderRank.rank.toLocaleString()} / ${card.genderRank.total.toLocaleString()}`
                    : "—"}
                </strong>
              </span>
              <span className="font-mono font-semibold text-foreground">
                {card.genderRank.total > 0
                  ? `${Number(card.genderRank.percentile).toFixed(2)}%ile`
                  : "—"}
              </span>
            </div>
          </section>
        );
      })}
    </div>
  );
}
