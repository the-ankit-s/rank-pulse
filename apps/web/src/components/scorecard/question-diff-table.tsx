"use client";

import type { QuestionFlipState } from "@repo/shared";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useRef } from "react";
import { Badge, type BadgeVariant } from "@/components/ui/badge";

export interface LiveQuestionDiffRow {
  questionId: string;
  flipState: QuestionFlipState;
  tentativeStatus: string;
  finalStatus: string;
  scoreDelta: string;
}

const FLIP_BADGE: Record<QuestionFlipState, BadgeVariant> = {
  WRONG_TO_RIGHT: "safe",
  RIGHT_TO_BONUS: "info",
  WRONG_TO_DROPPED: "borderline",
  RIGHT_TO_WRONG: "reach",
  UNATTEMPTED_TO_BONUS: "safe",
};

export function QuestionDiffTable({ rows }: { rows: LiveQuestionDiffRow[] }) {
  const parentRef = useRef<HTMLDivElement>(null);

  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 44,
    overscan: 8,
  });

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
      <div className="flex items-center justify-between gap-2 bg-navy px-5 py-3 text-on-solid">
        <h2 className="text-xs font-bold">
          Live Tentative-to-Final Score Diff
        </h2>
        <span className="text-[11px] text-on-solid/80 tabular-nums">
          {rows.length} Flipped Question{rows.length === 1 ? "" : "s"}
        </span>
      </div>

      {rows.length === 0 ? (
        <div className="px-4 py-4 text-center text-xs text-muted-foreground sm:px-5 sm:py-8">
          No revised or final answer-key question flips recorded for this
          submission yet.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-[84px_86px_86px_1fr_84px] border-b border-border bg-surface-muted/40 px-3 py-2 text-[11px] font-medium text-muted-foreground">
            <span>Q.ID</span>
            <span>Tentative</span>
            <span>Final</span>
            <span>Flip State</span>
            <span className="text-right">Delta</span>
          </div>

          <section
            ref={parentRef}
            className="h-72 overflow-y-auto"
            aria-label="Question score diff list"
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
                    key={row.questionId}
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "100%",
                      height: `${virtualRow.size}px`,
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                    className="grid grid-cols-[84px_86px_86px_1fr_84px] items-center border-b border-border/60 px-3 text-xs tabular-nums"
                  >
                    <span className="font-mono font-medium">
                      {row.questionId}
                    </span>
                    <span className="text-muted-foreground">
                      {row.tentativeStatus}
                    </span>
                    <span className="font-medium">{row.finalStatus}</span>
                    <span>
                      <Badge variant={FLIP_BADGE[row.flipState]}>
                        {row.flipState}
                      </Badge>
                    </span>
                    <span className="text-right font-mono font-semibold">
                      {row.scoreDelta}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </section>
  );
}
