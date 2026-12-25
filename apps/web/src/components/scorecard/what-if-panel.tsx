"use client";

import type { GenericCalcResponse } from "@repo/shared";
import { RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import {
  computeWhatIfScore,
  useDiagnosticsStore,
} from "@/stores/diagnostics-store";

export function WhatIfPanel({
  score,
  rightMarks,
  wrongMarks,
}: {
  score: GenericCalcResponse;
  rightMarks: string;
  wrongMarks: string;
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

  const adjusted = computeWhatIfScore({
    baseRawScore: score.rawScore,
    baseRightCount: score.rightCount,
    baseWrongCount: score.wrongCount,
    baseUnattemptedCount: score.unattemptedCount,
    rightMarks,
    wrongMarks,
    guessesSkipped,
    sillyMistakesFlipped,
  });

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold">What-If Sliders</h2>
          <Badge variant="info">Non-destructive preview</Badge>
        </div>
        <Button variant="ghost" size="sm" onClick={resetWhatIf}>
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </Button>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Ephemeral <code className="text-foreground">zustand + immer</code>{" "}
        simulation using fixed-point{" "}
        <code className="text-foreground">BigInt</code> math — saved scorecards
        are never modified.
      </p>

      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium">
              Guesses Skipped (wrong → unattempted)
            </span>
            <span className="font-mono font-semibold">
              {guessesSkipped} / {maxSkips}
            </span>
          </div>
          <Slider
            min={0}
            max={maxSkips}
            step={1}
            value={[guessesSkipped]}
            onValueChange={([v]) => setGuessesSkipped(v ?? 0)}
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium">
              Silly Mistakes Flipped (wrong → right)
            </span>
            <span className="font-mono font-semibold">
              {Math.min(sillyMistakesFlipped, maxFlips)} / {maxFlips}
            </span>
          </div>
          <Slider
            min={0}
            max={maxFlips}
            step={1}
            value={[Math.min(sillyMistakesFlipped, maxFlips)]}
            onValueChange={([v]) => setSillyMistakesFlipped(v ?? 0)}
          />
        </div>
      </div>

      <div className="mt-5 grid gap-3 rounded-lg border border-border bg-surface-muted/50 p-4 sm:grid-cols-4">
        <div>
          <p className="text-xs text-muted-foreground">Simulated Raw Score</p>
          <p className="font-mono text-lg font-semibold">{adjusted.rawScore}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Score Delta</p>
          <p className="font-mono text-lg font-semibold text-emerald-700 dark:text-emerald-300">
            {adjusted.scoreDelta}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Simulated Accuracy</p>
          <p className="font-mono text-lg font-semibold">
            {adjusted.accuracyPct}%
          </p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Counts (R / W / N/A)</p>
          <p className="font-mono text-sm font-semibold">
            {adjusted.rightCount} / {adjusted.wrongCount} /{" "}
            {adjusted.unattemptedCount}
          </p>
        </div>
      </div>
    </Card>
  );
}
