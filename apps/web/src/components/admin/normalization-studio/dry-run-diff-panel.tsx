"use client";

import type { ShadowDryRunResult } from "@repo/shared";
import { Database, Download, FlaskConical, Play } from "lucide-react";
import { escapeCsvCell } from "@/components/admin/data/data-csv-utils";
import { VirtualTable } from "@/components/admin/virtual-table";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { downloadTextFile } from "@/lib/download";
import { cn } from "@/lib/utils";

export function DryRunDiffPanel({
  source,
  onSourceChange,
  examCycleName,
  syntheticJson,
  onSyntheticJsonChange,
  dryRunResult,
  running,
  onRunDryRun,
}: {
  source: "live" | "synthetic";
  onSourceChange: (next: "live" | "synthetic") => void;
  examCycleName: string;
  syntheticJson: string;
  onSyntheticJsonChange: (next: string) => void;
  dryRunResult: ShadowDryRunResult | null;
  running: boolean;
  onRunDryRun: () => void;
}) {
  const maxAbsMeanDelta = dryRunResult
    ? Math.max(
        0.00001,
        ...dryRunResult.shiftDiffs.map((s) =>
          Math.abs(Number(s.meanDelta) || 0),
        ),
      )
    : 1;

  const handleExportCsv = () => {
    if (!dryRunResult) return;
    const header =
      "shiftKey,candidateCount,activeMean,draftMean,meanDelta,minNormalizedDelta,maxNormalizedDelta,lowSample";
    const lines = dryRunResult.shiftDiffs.map((s) =>
      [
        s.shiftKey,
        s.candidateCount,
        s.activeMean,
        s.draftMean,
        s.meanDelta,
        s.minNormalizedDelta,
        s.maxNormalizedDelta,
        s.lowSample,
      ]
        .map(escapeCsvCell)
        .join(","),
    );
    downloadTextFile(
      "normalization-dry-run-diff.csv",
      [header, ...lines].join("\r\n"),
    );
  };

  return (
    <Card className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">
            3. Preview Impact (Read-Only Simulation)
          </h2>
          <p className="text-[11px] text-muted-foreground">
            Compares the live method against your draft without changing saved
            scorecards. Quarantined sheets are excluded.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {dryRunResult && dryRunResult.shiftDiffs.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={handleExportCsv}
              className="gap-1.5"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
          )}
          <Button size="sm" onClick={onRunDryRun} disabled={running}>
            <Play className="h-3.5 w-3.5" />
            {running ? "Previewing..." : "Run Impact Preview"}
          </Button>
        </div>
      </div>

      <Tabs
        value={source}
        onValueChange={(v) => onSourceChange(v as "live" | "synthetic")}
      >
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="live" className="gap-1.5 text-xs">
            <Database className="h-3.5 w-3.5" />
            Live Cycle Shifts (Postgres)
          </TabsTrigger>
          <TabsTrigger value="synthetic" className="gap-1.5 text-xs">
            <FlaskConical className="h-3.5 w-3.5" />
            Synthetic JSON
          </TabsTrigger>
        </TabsList>

        <TabsContent value="live" className="mt-2">
          <p className="rounded-lg border border-border bg-surface-muted/30 px-3 py-2 text-[11px] text-muted-foreground">
            Queries non-quarantined submissions for{" "}
            <strong className="text-foreground">
              {examCycleName || "selected cycle"}
            </strong>{" "}
            directly from Postgres without mutating saved scorecards.
          </p>
        </TabsContent>

        <TabsContent value="synthetic" className="mt-2">
          <Textarea
            aria-label="Synthetic dry-run candidates JSON"
            className="min-h-36 font-mono text-[11px]"
            value={syntheticJson}
            onChange={(e) => onSyntheticJsonChange(e.target.value)}
          />
        </TabsContent>
      </Tabs>

      {!dryRunResult ? (
        <div className="rounded-lg border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
          Click{" "}
          <span className="font-semibold text-foreground">
            Run Impact Preview
          </span>{" "}
          to see shift average changes, rank movement, and order changes before
          going live.
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2">
              <Badge variant="safe">
                {dryRunResult.source === "live" ? "LIVE POSTGRES" : "SYNTHETIC"}
              </Badge>
              <span className="tabular-nums text-muted-foreground">
                {dryRunResult.totalCandidates} clean candidate(s)
              </span>
            </div>
            <ActionTooltip content="Snapshot verification digest required when going live">
              <span className="font-mono text-[10px] text-muted-foreground">
                Preview ID: {dryRunResult.snapshotDigest.slice(0, 12)}…
              </span>
            </ActionTooltip>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-4">
            <Card className="p-3">
              <div className="text-[11px] text-muted-foreground">
                Top 10 Ranks Changed
              </div>
              <div className="mt-1 font-mono text-base font-semibold tabular-nums">
                {dryRunResult.top10RankChurn}
              </div>
            </Card>
            <Card className="p-3">
              <div className="text-[11px] text-muted-foreground">
                Top 100 Ranks Changed
              </div>
              <div className="mt-1 font-mono text-base font-semibold tabular-nums">
                {dryRunResult.top100RankChurn}
              </div>
            </Card>
            <Card className="p-3">
              <div className="text-[11px] text-muted-foreground">
                Largest Rank Move
              </div>
              <div className="mt-1 font-mono text-base font-semibold tabular-nums">
                {dryRunResult.maxRankDelta}
              </div>
            </Card>
            <Card className="p-3">
              <div className="text-[11px] text-muted-foreground">
                Order Changes
              </div>
              <div className="mt-1 font-mono text-base font-semibold tabular-nums">
                {dryRunResult.percentileFlips}
              </div>
            </Card>
          </div>

          <VirtualTable
            rows={dryRunResult.shiftDiffs}
            getRowKey={(s) => s.shiftKey}
            ariaLabel="Shadow dry-run shift diffs"
            heightClassName="h-60"
            emptyMessage="No non-quarantined submissions found for this exam cycle."
            columns={[
              {
                key: "shift",
                header: "Shift",
                width: "1fr",
                render: (s) => (
                  <span className="truncate font-mono text-[11px]">
                    {s.shiftKey}
                  </span>
                ),
              },
              {
                key: "count",
                header: "n",
                width: "52px",
                render: (s) => (
                  <span className="tabular-nums">{s.candidateCount}</span>
                ),
              },
              {
                key: "activeMean",
                header: "Active Mean",
                width: "96px",
                render: (s) => (
                  <span className="font-mono tabular-nums">{s.activeMean}</span>
                ),
              },
              {
                key: "draftMean",
                header: "Draft Mean",
                width: "96px",
                render: (s) => (
                  <span className="font-mono tabular-nums">{s.draftMean}</span>
                ),
              },
              {
                key: "meanDelta",
                header: "Mean Δ",
                width: "136px",
                render: (s) => {
                  const delta = Number(s.meanDelta) || 0;
                  const pct = Math.min(
                    100,
                    Math.round((Math.abs(delta) / maxAbsMeanDelta) * 100),
                  );
                  return (
                    <div className="space-y-1">
                      <span
                        className={cn(
                          "inline-flex rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums",
                          delta > 0
                            ? "bg-success-soft text-success-foreground"
                            : delta < 0
                              ? "bg-danger-soft text-danger-foreground"
                              : "bg-surface-muted text-muted-foreground",
                        )}
                      >
                        {delta > 0 ? `+${s.meanDelta}` : s.meanDelta}
                      </span>
                      <div className="h-1 w-full overflow-hidden rounded-full bg-surface-muted">
                        <div
                          className={cn(
                            "h-full rounded-full",
                            delta > 0
                              ? "bg-success"
                              : delta < 0
                                ? "bg-danger"
                                : "bg-muted-foreground/40",
                          )}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                },
              },
              {
                key: "range",
                header: "Min / Max Δ",
                width: "130px",
                render: (s) => (
                  <span className="font-mono text-[10px] tabular-nums">
                    {s.minNormalizedDelta} / {s.maxNormalizedDelta}
                  </span>
                ),
              },
              {
                key: "sample",
                header: "Status",
                width: "136px",
                render: (s) => (
                  <Badge variant={s.lowSample ? "warning" : "safe"}>
                    {s.lowSample ? "Needs More Sheets" : "Ready"}
                  </Badge>
                ),
              },
            ]}
          />
        </div>
      )}
    </Card>
  );
}
