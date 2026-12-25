"use client";

import {
  formatDecimal,
  type HistogramResponse,
  parseDecimal,
  type VerticalCategory,
} from "@repo/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { apiHttp } from "@/lib/http";
import type { SampleRankerRow } from "@/lib/sample-scorecard";

export function DistributionSlider({
  rankers,
  view,
  initialScore,
  examCycleId,
  shiftKey,
  verticalCategory,
}: {
  rankers: SampleRankerRow[];
  view: "raw" | "normalized";
  initialScore: string;
  examCycleId: string | null;
  shiftKey?: string;
  verticalCategory?: VerticalCategory;
}) {
  const initialRounded = Math.round(Number(initialScore) * 2) / 2;
  const [selectedHalfMarks, setSelectedHalfMarks] = useState(
    Math.max(100, Math.min(200, initialRounded)),
  );

  const selectedStr = formatDecimal(
    BigInt(Math.round(selectedHalfMarks * 100_000)),
  );
  const target5 = parseDecimal(selectedStr);
  const step5 = parseDecimal("0.50000");

  const histogramQuery = useQuery({
    queryKey: [
      "histogram",
      examCycleId,
      view,
      selectedStr,
      shiftKey ?? "ALL",
      verticalCategory ?? "ALL",
    ],
    enabled: Boolean(examCycleId),
    queryFn: () =>
      apiHttp<HistogramResponse>(`/api/analytics/${examCycleId}/histogram`, {
        query: {
          mode: view,
          score: selectedStr,
          step: "0.50000",
          ...(shiftKey && shiftKey !== "ALL" ? { shiftKey } : {}),
          ...(verticalCategory ? { verticalCategory } : {}),
        },
      }),
    retry: 0,
  });

  let exactCount = 0;
  let atOrAboveCount = 0;
  let belowCount = 0;

  if (histogramQuery.data) {
    exactCount = histogramQuery.data.exactCount;
    atOrAboveCount = histogramQuery.data.atOrAboveCount;
    belowCount = histogramQuery.data.belowCount;
  } else {
    for (const row of rankers) {
      const score5 = parseDecimal(
        view === "normalized" ? row.normalizedScore : row.rawScore,
      );
      if (score5 >= target5 && score5 < target5 + step5) {
        exactCount++;
      }
      if (score5 >= target5) {
        atOrAboveCount++;
      } else {
        belowCount++;
      }
    }
  }

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold">
              Mark-by-Mark Distribution (
              {view === "normalized" ? "Normalized" : "Raw"})
            </h2>
            <Badge variant={histogramQuery.data ? "safe" : "neutral"}>
              {histogramQuery.data ? "Live API" : "Preview"}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Slide in <code className="text-foreground">0.50000</code> mark
            buckets to inspect exact, at-or-above, and below counts.
          </p>
        </div>
        <span className="rounded-lg bg-surface-muted px-3 py-1 font-mono text-sm font-semibold">
          {selectedStr}
        </span>
      </div>

      <div className="mt-4">
        <Slider
          min={100}
          max={195}
          step={0.5}
          value={[selectedHalfMarks]}
          onValueChange={([v]) => setSelectedHalfMarks(v ?? initialRounded)}
        />
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-border bg-surface-muted/40 p-3">
          <p className="text-xs text-muted-foreground">Exact Bucket</p>
          <p className="font-mono text-lg font-semibold">{exactCount}</p>
        </div>
        <div className="rounded-lg border border-border bg-surface-muted/40 p-3">
          <p className="text-xs text-muted-foreground">At or Above</p>
          <p className="font-mono text-lg font-semibold">{atOrAboveCount}</p>
        </div>
        <div className="rounded-lg border border-border bg-surface-muted/40 p-3">
          <p className="text-xs text-muted-foreground">Below Score</p>
          <p className="font-mono text-lg font-semibold">{belowCount}</p>
        </div>
      </div>
    </Card>
  );
}
