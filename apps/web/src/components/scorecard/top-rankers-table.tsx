"use client";

import type {
  Gender,
  HorizontalCategory,
  PaperLanguage,
  VerticalCategory,
} from "@repo/shared";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Trophy } from "lucide-react";
import { useRef } from "react";
import { cn } from "@/lib/utils";

export interface LiveRankerRow {
  rank: number;
  rollNumber: string;
  candidateName: string;
  shiftKey: string;
  verticalCategory: VerticalCategory;
  horizontalCategory: HorizontalCategory;
  gender: Gender;
  regionCode: string;
  paperLanguage: PaperLanguage;
  rawScore: string;
  normalizedScore: string | null;
  isCurrentCandidate: boolean;
}

function medalStyle(rank: number): string {
  if (rank === 1) return "bg-amber-400 text-amber-950";
  if (rank === 2) return "bg-slate-300 text-slate-900";
  if (rank === 3) return "bg-orange-300 text-orange-950";
  return "bg-surface-muted text-muted-foreground";
}

export function TopRankersTable({
  rows,
  view,
}: {
  rows: LiveRankerRow[];
  view: "raw" | "normalized";
}) {
  const parentRef = useRef<HTMLDivElement>(null);

  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 52,
    overscan: 8,
  });

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--navy)] px-5 py-3 text-white">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-amber-300" />
          <h2 className="text-xs font-bold">Top Rankers</h2>
        </div>
        <span className="text-[11px] text-blue-100 tabular-nums">
          {rows.length} Candidate{rows.length === 1 ? "" : "s"} · Virtualized
        </span>
      </div>

      {rows.length === 0 ? (
        <div className="px-5 py-8 text-center text-xs text-muted-foreground">
          No clean candidates match the selected filter yet.
        </div>
      ) : (
        <section
          ref={parentRef}
          className="h-80 overflow-y-auto"
          aria-label="Top rankers virtualized medal table"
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
              const rank = virtualRow.index + 1;
              const displayedScore =
                view === "normalized"
                  ? (row.normalizedScore ?? row.rawScore)
                  : row.rawScore;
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
                    "flex items-center justify-between gap-3 border-b border-border/70 px-5 text-xs tabular-nums",
                    row.isCurrentCandidate && "bg-emerald-500/10 font-semibold",
                  )}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={cn(
                        "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold",
                        medalStyle(rank),
                      )}
                    >
                      {rank}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-bold text-foreground">
                        {row.candidateName}
                        {row.isCurrentCandidate ? " (You)" : ""}
                      </p>
                      <p className="truncate text-[10px] text-muted-foreground">
                        {row.rollNumber} &bull;{" "}
                        {row.shiftKey.replace("|", " · ")}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300">
                      {row.verticalCategory}
                    </span>
                    <div className="w-16 text-right">
                      <p className="font-mono text-xs font-extrabold text-foreground">
                        {Number(displayedScore).toFixed(2)}
                      </p>
                      <p className="font-mono text-[9px] text-muted-foreground">
                        {view === "normalized" && row.normalizedScore
                          ? "norm"
                          : "raw"}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </section>
  );
}
