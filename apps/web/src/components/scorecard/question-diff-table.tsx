"use client";

import type { QuestionFlipState } from "@repo/shared";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useRef } from "react";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { SampleQuestionDiffRow } from "@/lib/sample-scorecard";

const FLIP_BADGE: Record<QuestionFlipState, BadgeVariant> = {
  WRONG_TO_RIGHT: "safe",
  RIGHT_TO_BONUS: "info",
  WRONG_TO_DROPPED: "borderline",
  RIGHT_TO_WRONG: "reach",
  UNATTEMPTED_TO_BONUS: "safe",
};

export function QuestionDiffTable({ rows }: { rows: SampleQuestionDiffRow[] }) {
  const parentRef = useRef<HTMLDivElement>(null);

  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 44,
    overscan: 8,
  });

  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">
          Question-by-Question Score Diff (Virtualized)
        </h2>
        <Badge variant="neutral">{rows.length} questions</Badge>
      </div>

      <div className="mt-3 grid grid-cols-[72px_92px_72px_72px_1fr_84px] border-b border-border px-3 py-2 text-xs font-medium text-muted-foreground">
        <span>Q.ID</span>
        <span>Subject</span>
        <span>Tent.</span>
        <span>Final</span>
        <span>Flip State</span>
        <span className="text-right">Delta</span>
      </div>

      <section
        ref={parentRef}
        className="h-72 overflow-y-auto"
        aria-label="Question diff virtualized list"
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
                className="grid grid-cols-[72px_92px_72px_72px_1fr_84px] items-center border-b border-border/60 px-3 text-xs"
              >
                <span className="font-mono font-medium">{row.questionId}</span>
                <span>{row.subject}</span>
                <span className="font-mono">{row.tentativeKey}</span>
                <span className="font-mono">{row.finalKey}</span>
                <span className="truncate pr-2">
                  <Badge
                    variant={FLIP_BADGE[row.flipState]}
                    className="text-[10px]"
                  >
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
    </Card>
  );
}
