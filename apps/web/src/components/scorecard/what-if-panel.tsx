"use client";

import type { GenericCalcResponse } from "@repo/shared";
import { Minus, Plus, RotateCcw, Sparkles, TrendingUp } from "lucide-react";
import { useMemo } from "react";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { cn, interactivePressClass } from "@/lib/utils";
import {
  computeWhatIfScore,
  useDiagnosticsStore,
} from "@/stores/diagnostics-store";

interface HistogramBucket {
  start: number;
  count: number;
}

/**
 * Instant client-side rank estimate derived from the already-loaded score-band
 * histogram (zero API calls, monotonic — higher simulated scores never give a worse rank).
 */
export function estimateRankFromHistogram(params: {
  simulatedScore: number;
  buckets: HistogramBucket[];
  stepSize: number;
  totalCandidates: number;
  baseRank: number;
}): { estimatedRank: number; rankGain: number } | null {
  const { simulatedScore, buckets, stepSize, totalCandidates, baseRank } =
    params;
  if (!Number.isFinite(simulatedScore) || totalCandidates <= 0) return null;
  if (buckets.length === 0 || stepSize <= 0) return null;

  let strictlyAbove = 0;
  for (const b of buckets) {
    const end = b.start + stepSize;
    if (b.start >= simulatedScore) {
      strictlyAbove += b.count;
    } else if (end > simulatedScore) {
      const fracAbove = Math.max(
        0,
        Math.min(1, (end - simulatedScore) / stepSize),
      );
      strictlyAbove += Math.round(b.count * fracAbove);
    }
  }
  const estimatedRank = Math.max(
    1,
    Math.min(totalCandidates, strictlyAbove + 1),
  );
  const clamped = Math.min(baseRank, estimatedRank);
  return { estimatedRank: clamped, rankGain: Math.max(0, baseRank - clamped) };
}

export function WhatIfPanel({
  score,
  rightMarks,
  wrongMarks,
  baseOverallRank,
  totalCandidates,
  allBuckets,
  stepSize = 1,
  embedded = false,
}: {
  score: GenericCalcResponse;
  rightMarks: string;
  wrongMarks: string;
  baseOverallRank?: number;
  totalCandidates?: number;
  allBuckets?: HistogramBucket[];
  stepSize?: number;
  embedded?: boolean;
}) {
  const guessesSkipped = useDiagnosticsStore((s) => s.guessesSkipped);
  const sillyMistakesFlipped = useDiagnosticsStore(
    (s) => s.sillyMistakesFlipped,
  );
  const setGuessesSkipped = useDiagnosticsStore((s) => s.setGuessesSkipped);
  const setSillyMistakesFlipped = useDiagnosticsStore(
    (s) => s.setSillyMistakesFlipped,
  );
  const resetWhatIf = useDiagnosticsStore((s) => s.resetWhatIf);

  const maxSkips = score.wrongCount;
  const maxFlips = Math.max(0, score.wrongCount - guessesSkipped);
  const clampedFlips = Math.min(sillyMistakesFlipped, maxFlips);
  const isModified = guessesSkipped > 0 || clampedFlips > 0;

  const adjusted = computeWhatIfScore({
    baseRawScore: score.rawScore,
    baseRightCount: score.rightCount,
    baseWrongCount: score.wrongCount,
    baseUnattemptedCount: score.unattemptedCount,
    rightMarks,
    wrongMarks,
    guessesSkipped,
    sillyMistakesFlipped: clampedFlips,
  });

  const simScoreNum = Number(adjusted.rawScore);
  const deltaNum = Number(adjusted.scoreDelta);
  const accNum = Number(adjusted.accuracyPct);

  const rankEstimate = useMemo(() => {
    if (
      !isModified ||
      !baseOverallRank ||
      !totalCandidates ||
      !allBuckets?.length
    ) {
      return null;
    }
    return estimateRankFromHistogram({
      simulatedScore: simScoreNum,
      buckets: allBuckets,
      stepSize,
      totalCandidates,
      baseRank: baseOverallRank,
    });
  }, [
    allBuckets,
    baseOverallRank,
    isModified,
    simScoreNum,
    stepSize,
    totalCandidates,
  ]);

  const applyPreset = (skips: number, flips: number) => {
    const safeSkips = Math.min(skips, maxSkips);
    const safeFlips = Math.min(flips, Math.max(0, maxSkips - safeSkips));
    setGuessesSkipped(safeSkips);
    setSillyMistakesFlipped(safeFlips);
  };

  const Wrapper = embedded ? "div" : Card;

  return (
    <Wrapper className={cn("space-y-4", embedded ? "p-5" : "p-5")}>
      <div
        className={cn(
          "flex flex-wrap items-start justify-between gap-3",
          embedded && "pr-8",
        )}
      >
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
              <Sparkles className="h-3.5 w-3.5" />
            </span>
            <h2 className="text-sm font-semibold text-foreground">
              What-If Score Simulator
            </h2>
            <Badge
              variant={isModified ? "safe" : "neutral"}
              className="text-[10px]"
            >
              {isModified ? "Simulating" : "Practice Only"}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Explore &ldquo;what if&rdquo; scenarios safely — your saved marks
            and official rank never change.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={!isModified}
          tooltip={
            isModified
              ? "Reset both sliders back to your actual score"
              : "Adjust a slider or preset first"
          }
          onClick={resetWhatIf}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </Button>
      </div>

      {/* Quick Scenario Preset Chips */}
      {maxSkips > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-medium text-muted-foreground">
            Try scenario:
          </span>
          {(
            [
              { label: "Actual (0)", skips: 0, flips: 0, ok: isModified },
              {
                label: "Skip 2 Guesses",
                skips: 2,
                flips: 0,
                ok: maxSkips >= 2,
              },
              {
                label: "Fix 2 Mistakes",
                skips: 0,
                flips: 2,
                ok: maxSkips >= 2,
              },
              {
                label: "Fix 5 Mistakes",
                skips: 0,
                flips: 5,
                ok: maxSkips >= 5,
              },
            ] as const
          ).map((preset) => {
            const active =
              guessesSkipped === preset.skips && clampedFlips === preset.flips;
            return (
              <button
                key={preset.label}
                type="button"
                disabled={!preset.ok && !active}
                onClick={() => applyPreset(preset.skips, preset.flips)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[11px] font-medium disabled:cursor-not-allowed disabled:opacity-45",
                  interactivePressClass,
                  active
                    ? "border-accent bg-accent text-accent-foreground"
                    : "border-border bg-background text-foreground hover:border-accent/50",
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Interactive Slider Cards with +/- Steppers */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-border bg-background p-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-foreground">
                Guesses Skipped
              </p>
              <p className="text-[11px] text-muted-foreground">
                Wrong → Skipped · avoids negative marks
              </p>
            </div>
            <Badge
              variant="neutral"
              className="font-mono text-[10px] tabular-nums"
            >
              {guessesSkipped} / {maxSkips}
            </Badge>
          </div>
          <div className="flex items-center gap-2.5">
            <Button
              size="sm"
              variant="outline"
              className="h-7 w-7 shrink-0 p-0"
              aria-label="Decrease guesses skipped"
              disabled={guessesSkipped <= 0}
              tooltip="Decrease by 1"
              onClick={() => setGuessesSkipped(Math.max(0, guessesSkipped - 1))}
            >
              <Minus className="h-3.5 w-3.5" />
            </Button>
            <Slider
              min={0}
              max={maxSkips}
              step={1}
              value={[guessesSkipped]}
              onValueChange={([v]) => setGuessesSkipped(v ?? 0)}
              className="flex-1"
            />
            <Button
              size="sm"
              variant="outline"
              className="h-7 w-7 shrink-0 p-0"
              aria-label="Increase guesses skipped"
              disabled={guessesSkipped >= maxSkips}
              tooltip="Increase by 1"
              onClick={() =>
                setGuessesSkipped(Math.min(maxSkips, guessesSkipped + 1))
              }
            >
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-border bg-background p-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-foreground">
                Silly Mistakes Fixed
              </p>
              <p className="text-[11px] text-muted-foreground">
                Wrong → Right · turns into full marks
              </p>
            </div>
            <Badge
              variant="neutral"
              className="font-mono text-[10px] tabular-nums"
            >
              {clampedFlips} / {maxFlips}
            </Badge>
          </div>
          <div className="flex items-center gap-2.5">
            <Button
              size="sm"
              variant="outline"
              className="h-7 w-7 shrink-0 p-0"
              aria-label="Decrease silly mistakes fixed"
              disabled={clampedFlips <= 0}
              tooltip="Decrease by 1"
              onClick={() =>
                setSillyMistakesFlipped(Math.max(0, clampedFlips - 1))
              }
            >
              <Minus className="h-3.5 w-3.5" />
            </Button>
            <Slider
              min={0}
              max={maxFlips}
              step={1}
              value={[clampedFlips]}
              onValueChange={([v]) => setSillyMistakesFlipped(v ?? 0)}
              className="flex-1"
            />
            <Button
              size="sm"
              variant="outline"
              className="h-7 w-7 shrink-0 p-0"
              aria-label="Increase silly mistakes fixed"
              disabled={clampedFlips >= maxFlips}
              tooltip="Increase by 1"
              onClick={() =>
                setSillyMistakesFlipped(Math.min(maxFlips, clampedFlips + 1))
              }
            >
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>

      {/* Live Impact KPI Strip */}
      <div className="grid gap-3 rounded-xl border border-border bg-surface-muted/45 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <ActionTooltip content={`Exact value: ${adjusted.rawScore}`}>
          <div>
            <p className="text-[11px] font-medium text-muted-foreground">
              Simulated Score
            </p>
            <p className="mt-0.5 text-xl font-bold text-foreground tabular-nums">
              {Number.isFinite(simScoreNum)
                ? simScoreNum.toFixed(2)
                : adjusted.rawScore}
            </p>
          </div>
        </ActionTooltip>

        <ActionTooltip content={`Exact change: ${adjusted.scoreDelta}`}>
          <div>
            <p className="text-[11px] font-medium text-muted-foreground">
              Score Change
            </p>
            <div className="mt-1">
              <Badge
                variant={deltaNum > 0 ? "safe" : "neutral"}
                className="px-2 py-0.5 text-sm font-bold tabular-nums"
              >
                {deltaNum > 0 ? `+${deltaNum.toFixed(2)}` : deltaNum.toFixed(2)}{" "}
                marks
              </Badge>
            </div>
          </div>
        </ActionTooltip>

        <div>
          <p className="text-[11px] font-medium text-muted-foreground">
            Est. Overall Rank
          </p>
          {rankEstimate ? (
            <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5">
              <span className="text-xl font-bold text-foreground tabular-nums">
                ~{rankEstimate.estimatedRank.toLocaleString()}
              </span>
              {rankEstimate.rankGain > 0 && (
                <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-success-foreground tabular-nums">
                  <TrendingUp className="h-3 w-3" />↑ ~
                  {rankEstimate.rankGain.toLocaleString()}
                </span>
              )}
            </div>
          ) : (
            <p className="mt-0.5 text-xl font-bold text-foreground tabular-nums">
              {baseOverallRank ? baseOverallRank.toLocaleString() : "—"}
            </p>
          )}
          <p className="text-[10px] text-muted-foreground">
            {rankEstimate ? "Estimated from score bands" : "Current rank"}
          </p>
        </div>

        <div>
          <p className="text-[11px] font-medium text-muted-foreground">
            Accuracy &amp; Counts
          </p>
          <p className="mt-0.5 text-xl font-bold text-foreground tabular-nums">
            {Number.isFinite(accNum)
              ? `${accNum.toFixed(1)}%`
              : `${adjusted.accuracyPct}%`}
          </p>
          <div className="mt-1 flex flex-wrap gap-1 text-[10px] font-semibold tabular-nums">
            <span className="rounded bg-success-soft px-1.5 py-0.5 text-success-foreground">
              {adjusted.rightCount}R
            </span>
            <span className="rounded bg-danger-soft px-1.5 py-0.5 text-danger-foreground">
              {adjusted.wrongCount}W
            </span>
            <span className="rounded bg-surface-muted px-1.5 py-0.5 text-muted-foreground">
              {adjusted.unattemptedCount}S
            </span>
          </div>
        </div>
      </div>
    </Wrapper>
  );
}
