"use client";

import type { ConfidenceBand, GenericCalcResponse } from "@repo/shared";
import { Info } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export function ScoreSummaryCard({
  score,
  normalizedBand,
  view,
}: {
  score: GenericCalcResponse;
  normalizedBand: ConfidenceBand;
  view: "raw" | "normalized";
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Card className="p-4">
        <p className="text-xs text-muted-foreground">Raw Score</p>
        <p className="mt-1 font-mono text-2xl font-semibold">
          {score.rawScore}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          R: {score.rightCount} &bull; W: {score.wrongCount} &bull; N/A:{" "}
          {score.unattemptedCount}
        </p>
      </Card>

      <Card className="p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            Normalized Band ({view === "normalized" ? "Active" : "Ref"})
          </p>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label="Confidence interval info"
                className="text-muted-foreground hover:text-foreground"
              >
                <Info className="h-3.5 w-3.5" />
              </button>
            </TooltipTrigger>
            <TooltipContent>
              95% confidence band from shift SD and n=
              {normalizedBand.sampleCount}.
            </TooltipContent>
          </Tooltip>
        </div>
        <p className="mt-1 font-mono text-2xl font-semibold">
          {normalizedBand.mid}
        </p>
        <p className="mt-1 font-mono text-xs text-muted-foreground">
          Low {normalizedBand.low} – High {normalizedBand.high}
        </p>
        {normalizedBand.lowSample && (
          <Badge variant="warning" className="mt-2">
            Low Sample
          </Badge>
        )}
      </Card>

      <Card className="p-4">
        <p className="text-xs text-muted-foreground">Accuracy</p>
        <p className="mt-1 font-mono text-2xl font-semibold">
          {score.accuracyPct}%
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {score.attemptedCount} attempted questions
        </p>
      </Card>

      <Card className="p-4">
        <p className="text-xs text-muted-foreground">Bonus Marks</p>
        <p className="mt-1 font-mono text-2xl font-semibold">
          {score.bonusMarks}
        </p>
        <Badge
          variant={score.bonusIncludedInTotal ? "safe" : "warning"}
          className="mt-2"
        >
          {score.bonusIncludedInTotal
            ? "Already included in total"
            : "Excluded from total"}
        </Badge>
      </Card>
    </div>
  );
}
