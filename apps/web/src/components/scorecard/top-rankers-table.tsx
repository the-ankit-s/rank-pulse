"use client";

import { useVirtualizer } from "@tanstack/react-virtual";
import { useRef } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { SampleRankerRow } from "@/lib/sample-scorecard";
import { cn } from "@/lib/utils";

export function TopRankersTable({
  rows,
  view,
}: {
  rows: SampleRankerRow[];
  view: "raw" | "normalized";
}) {
  const parentRef = useRef<HTMLDivElement>(null);

  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 40,
    overscan: 8,
  });

  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">
          Top Rankers Board (Virtualized)
        </h2>
        <Badge variant="neutral">{rows.length} candidates</Badge>
      </div>

      <div className="mt-3 grid grid-cols-[56px_110px_1fr_80px_100px] border-b border-border px-3 py-2 text-xs font-medium text-muted-foreground">
        <span>Rank</span>
        <span>Roll No.</span>
        <span>Candidate</span>
        <span>Cat.</span>
        <span className="text-right">
          {view === "normalized" ? "Normalized" : "Raw"}
        </span>
      </div>

      <section
        ref={parentRef}
        className="h-72 overflow-y-auto"
        aria-label="Top rankers virtualized list"
      >
        <div
          style={{
            height: `${rowVirtualizer.getTotalSize()}px`,
            position: "relative",
            width: "100%",
          }}
        >
          {rowVirtualizer.getVirtualItems().map((virtualRow) => {
            const row = rows[virtualRow.index];
            if (!row) return null;
            return (
              <div
                key={row.rollNumber}
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  width: "100%",
                  height: `${virtualRow.size}px`,
                  transform: `translateY(${virtualRow.start}px)`,
                }}
                className={cn(
                  "grid grid-cols-[56px_110px_1fr_80px_100px] items-center border-b border-border/60 px-3 text-xs",
                  row.isCurrentCandidate &&
                    "bg-emerald-500/10 font-semibold text-foreground",
                )}
              >
                <span className="font-mono">#{virtualRow.index + 1}</span>
                <span className="font-mono">{row.rollNumber}</span>
                <span className="truncate">
                  {row.candidateName}
                  {row.isCurrentCandidate ? " (You)" : ""}
                </span>
                <span>{row.verticalCategory}</span>
                <span className="text-right font-mono">
                  {view === "normalized" ? row.normalizedScore : row.rawScore}
                </span>
              </div>
            );
          })}
        </div>
      </section>
    </Card>
  );
}
