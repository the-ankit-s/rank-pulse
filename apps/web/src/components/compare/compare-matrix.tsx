"use client";

import { Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { SharedScorecardSummary } from "@/lib/public-api";
import { cn } from "@/lib/utils";
import {
  formatSignedDelta,
  getComparePalette,
  getParticipantInitials,
  hasAnyNormalizedScore,
} from "./compare-math";

export function CompareMatrix({
  participants,
  maxMarks,
  activeToken,
  onHoverToken,
  onRemoveToken,
}: {
  participants: SharedScorecardSummary[];
  maxMarks: string;
  activeToken: string | null;
  onHoverToken: (token: string | null) => void;
  onRemoveToken: (token: string) => void;
}) {
  const hasNorm = hasAnyNormalizedScore(participants);
  const hasBonus = participants.some(
    (p) => (Number(p.score.bonusMarks) || 0) > 0,
  );
  const hasExamAvg = participants.some((p) => p.averages.all !== null);
  const hasShiftAvg = participants.some((p) => p.averages.shift !== null);
  const hasCatAvg = participants.some((p) => p.averages.category !== null);

  const bestRaw = Math.max(
    ...participants.map((p) => Number(p.score.rawScore) || 0),
  );
  const bestNorm = hasNorm
    ? Math.max(
        ...participants.map((p) =>
          p.score.normalizedScore !== null
            ? Number(p.score.normalizedScore) || -Infinity
            : -Infinity,
        ),
      )
    : -Infinity;
  const bestAcc = Math.max(
    ...participants.map((p) => Number(p.score.accuracyPct) || 0),
  );
  const bestOverallRank = Math.min(
    ...participants.map((p) =>
      p.ranks.overall.total > 0 ? p.ranks.overall.rank : Infinity,
    ),
  );
  const bestNormRank = Math.min(
    ...participants.map((p) =>
      p.ranks.overallNormalized.total > 0
        ? p.ranks.overallNormalized.rank
        : Infinity,
    ),
  );

  const colHighlight = (token: string) =>
    cn(
      "transition-opacity duration-150",
      activeToken !== null && activeToken !== token && "opacity-45",
      activeToken === token && "bg-surface-muted/40",
    );

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-border/70 px-5 py-3.5">
        <h2 className="text-sm font-bold text-foreground">
          Full Head-to-Head Breakdown
        </h2>
        <p className="text-[11px] text-muted-foreground">
          Every raw, normalized, accuracy, rank, and benchmark metric side by
          side.
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[580px] text-left text-xs tabular-nums">
          <thead>
            <tr className="border-b border-border bg-surface-muted/35">
              <th className="sticky left-0 z-10 w-32 bg-surface px-3 py-3 text-[10.5px] font-semibold tracking-wider text-muted-foreground uppercase sm:w-44 sm:px-5">
                Metric
              </th>
              {participants.map((p, idx) => {
                const palette = getComparePalette(idx);
                return (
                  <th
                    key={p.token}
                    onMouseEnter={() => onHoverToken(p.token)}
                    onMouseLeave={() => onHoverToken(null)}
                    className={cn("px-4 py-3", colHighlight(p.token))}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={cn(
                            "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[10px] font-extrabold ring-1",
                            palette.soft,
                            palette.text,
                            palette.ring,
                          )}
                        >
                          {getParticipantInitials(p.candidate.displayName)}
                        </span>
                        <div className="min-w-0">
                          <span className="block truncate font-bold text-foreground">
                            {p.candidate.displayName}
                          </span>
                          <p className="truncate text-[10px] font-normal text-muted-foreground">
                            {p.candidate.category} ·{" "}
                            {p.candidate.shiftKey.replace("|", " · ")}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove ${p.candidate.displayName}`}
                        onClick={() => onRemoveToken(p.token)}
                        className="rounded p-1 text-muted-foreground hover:bg-danger-soft hover:text-danger-foreground"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-border/60">
            <tr>
              <td className="sticky left-0 bg-surface px-5 py-3 font-semibold text-muted-foreground">
                Raw Score
              </td>
              {participants.map((p) => {
                const val = Number(p.score.rawScore) || 0;
                const isLead = participants.length > 1 && val === bestRaw;
                return (
                  <td
                    key={p.token}
                    onMouseEnter={() => onHoverToken(p.token)}
                    onMouseLeave={() => onHoverToken(null)}
                    className={cn("px-4 py-3", colHighlight(p.token))}
                  >
                    <span
                      className={cn(
                        "font-mono text-sm font-extrabold",
                        isLead ? "text-success-foreground" : "text-foreground",
                      )}
                    >
                      {val.toFixed(2)}
                    </span>
                    <span className="ml-1 text-[10.5px] text-muted-foreground">
                      / {Number(maxMarks).toFixed(0)}
                    </span>
                    {isLead && (
                      <Badge
                        variant="safe"
                        className="ml-1.5 px-1.5 py-0 text-[9px]"
                      >
                        Lead
                      </Badge>
                    )}
                  </td>
                );
              })}
            </tr>

            {hasExamAvg && (
              <tr>
                <td className="sticky left-0 bg-surface px-5 py-3 font-medium text-muted-foreground">
                  vs Exam Average
                </td>
                {participants.map((p) => {
                  const avg =
                    p.averages.all !== null ? Number(p.averages.all) : null;
                  const diff =
                    avg !== null ? Number(p.score.rawScore) - avg : null;
                  return (
                    <td
                      key={p.token}
                      onMouseEnter={() => onHoverToken(p.token)}
                      onMouseLeave={() => onHoverToken(null)}
                      className={cn(
                        "px-4 py-3 font-mono font-bold",
                        colHighlight(p.token),
                        diff !== null && diff >= 0
                          ? "text-success-foreground"
                          : "text-danger-foreground",
                      )}
                    >
                      {diff !== null ? formatSignedDelta(diff) : "—"}
                      {avg !== null && (
                        <span className="ml-1.5 text-[10px] font-normal text-muted-foreground">
                          (avg {avg.toFixed(2)})
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            )}

            {hasBonus && (
              <tr>
                <td className="sticky left-0 bg-surface px-5 py-3 font-medium text-muted-foreground">
                  Bonus Marks
                </td>
                {participants.map((p) => (
                  <td
                    key={p.token}
                    onMouseEnter={() => onHoverToken(p.token)}
                    onMouseLeave={() => onHoverToken(null)}
                    className={cn(
                      "px-4 py-3 font-mono font-semibold text-foreground",
                      colHighlight(p.token),
                    )}
                  >
                    +{(Number(p.score.bonusMarks) || 0).toFixed(2)}
                  </td>
                ))}
              </tr>
            )}

            <tr>
              <td className="sticky left-0 bg-surface px-5 py-3 font-medium text-muted-foreground">
                Normalised Score
              </td>
              {participants.map((p) => {
                const n =
                  p.score.normalizedScore !== null
                    ? Number(p.score.normalizedScore)
                    : null;
                const isLead =
                  participants.length > 1 && n !== null && n === bestNorm;
                return (
                  <td
                    key={p.token}
                    onMouseEnter={() => onHoverToken(p.token)}
                    onMouseLeave={() => onHoverToken(null)}
                    className={cn("px-4 py-3", colHighlight(p.token))}
                  >
                    {n !== null ? (
                      <div>
                        <span
                          className={cn(
                            "font-mono text-sm font-extrabold",
                            isLead
                              ? "text-success-foreground"
                              : "text-foreground",
                          )}
                        >
                          {n.toFixed(2)}
                        </span>
                        {isLead && (
                          <Badge
                            variant="safe"
                            className="ml-1.5 px-1.5 py-0 text-[9px]"
                          >
                            Lead
                          </Badge>
                        )}
                        <p className="text-[10px] text-muted-foreground">
                          {p.score.primaryFormulaLabel}
                        </p>
                      </div>
                    ) : (
                      <span className="text-muted-foreground">Pending</span>
                    )}
                  </td>
                );
              })}
            </tr>

            <tr>
              <td className="sticky left-0 bg-surface px-5 py-3 font-medium text-muted-foreground">
                Accuracy
              </td>
              {participants.map((p) => {
                const acc = Number(p.score.accuracyPct) || 0;
                const isLead = participants.length > 1 && acc === bestAcc;
                return (
                  <td
                    key={p.token}
                    onMouseEnter={() => onHoverToken(p.token)}
                    onMouseLeave={() => onHoverToken(null)}
                    className={cn(
                      "px-4 py-3 font-mono font-bold",
                      colHighlight(p.token),
                    )}
                  >
                    <span
                      className={
                        isLead ? "text-info-foreground" : "text-foreground"
                      }
                    >
                      {acc.toFixed(1)}%
                    </span>
                  </td>
                );
              })}
            </tr>

            <tr>
              <td className="sticky left-0 bg-surface px-5 py-3 font-medium text-muted-foreground">
                Attempted · R / W / Skip
              </td>
              {participants.map((p) => (
                <td
                  key={p.token}
                  onMouseEnter={() => onHoverToken(p.token)}
                  onMouseLeave={() => onHoverToken(null)}
                  className={cn(
                    "px-4 py-3 font-mono text-[11.5px]",
                    colHighlight(p.token),
                  )}
                >
                  <span className="font-semibold text-foreground">
                    {p.score.attemptedCount}
                  </span>
                  <span className="mx-1 text-muted-foreground">·</span>
                  <span className="font-bold text-success-foreground">
                    {p.score.rightCount}R
                  </span>{" "}
                  <span className="font-bold text-danger-foreground">
                    {p.score.wrongCount}W
                  </span>{" "}
                  <span className="text-muted-foreground">
                    {p.score.unattemptedCount}S
                  </span>
                </td>
              ))}
            </tr>

            <tr>
              <td className="sticky left-0 bg-surface px-5 py-3 font-medium text-muted-foreground">
                Overall Rank
              </td>
              {participants.map((p) => {
                const isLead =
                  participants.length > 1 &&
                  p.ranks.overall.total > 0 &&
                  p.ranks.overall.rank === bestOverallRank;
                return (
                  <td
                    key={p.token}
                    onMouseEnter={() => onHoverToken(p.token)}
                    onMouseLeave={() => onHoverToken(null)}
                    className={cn(
                      "px-4 py-3 font-mono font-bold",
                      colHighlight(p.token),
                      isLead ? "text-accent-text" : "text-foreground",
                    )}
                  >
                    {p.ranks.overall.total > 0
                      ? `#${p.ranks.overall.rank.toLocaleString("en-IN")} / ${p.ranks.overall.total.toLocaleString("en-IN")}`
                      : "—"}
                  </td>
                );
              })}
            </tr>

            {hasNorm && (
              <tr>
                <td className="sticky left-0 bg-surface px-5 py-3 font-medium text-muted-foreground">
                  Normalised Rank
                </td>
                {participants.map((p) => {
                  const isLead =
                    participants.length > 1 &&
                    p.ranks.overallNormalized.total > 0 &&
                    p.ranks.overallNormalized.rank === bestNormRank;
                  return (
                    <td
                      key={p.token}
                      onMouseEnter={() => onHoverToken(p.token)}
                      onMouseLeave={() => onHoverToken(null)}
                      className={cn(
                        "px-4 py-3 font-mono font-bold",
                        colHighlight(p.token),
                        isLead ? "text-success-foreground" : "text-foreground",
                      )}
                    >
                      {p.ranks.overallNormalized.total > 0
                        ? `#${p.ranks.overallNormalized.rank.toLocaleString("en-IN")} / ${p.ranks.overallNormalized.total.toLocaleString("en-IN")}`
                        : "Pending"}
                    </td>
                  );
                })}
              </tr>
            )}

            <tr>
              <td className="sticky left-0 bg-surface px-5 py-3 font-medium text-muted-foreground">
                Shift Rank {hasShiftAvg ? "· Δ Avg" : ""}
              </td>
              {participants.map((p) => {
                const shiftAvg =
                  p.averages.shift !== null ? Number(p.averages.shift) : null;
                const diff =
                  shiftAvg !== null
                    ? Number(p.score.rawScore) - shiftAvg
                    : null;
                return (
                  <td
                    key={p.token}
                    onMouseEnter={() => onHoverToken(p.token)}
                    onMouseLeave={() => onHoverToken(null)}
                    className={cn("px-4 py-3 font-mono", colHighlight(p.token))}
                  >
                    <span className="font-bold text-foreground">
                      {p.ranks.shift.total > 0
                        ? `#${p.ranks.shift.rank.toLocaleString("en-IN")}`
                        : "—"}
                    </span>
                    {diff !== null && (
                      <span
                        className={cn(
                          "ml-1.5 text-[10.5px] font-semibold",
                          diff >= 0
                            ? "text-success-foreground"
                            : "text-danger-foreground",
                        )}
                      >
                        ({formatSignedDelta(diff)})
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>

            <tr>
              <td className="sticky left-0 bg-surface px-5 py-3 font-medium text-muted-foreground">
                Category Rank {hasCatAvg ? "· Δ Avg" : ""}
              </td>
              {participants.map((p) => {
                const catAvg =
                  p.averages.category !== null
                    ? Number(p.averages.category)
                    : null;
                const diff =
                  catAvg !== null ? Number(p.score.rawScore) - catAvg : null;
                return (
                  <td
                    key={p.token}
                    onMouseEnter={() => onHoverToken(p.token)}
                    onMouseLeave={() => onHoverToken(null)}
                    className={cn("px-4 py-3 font-mono", colHighlight(p.token))}
                  >
                    <span className="font-bold text-foreground">
                      {p.ranks.category.total > 0
                        ? `#${p.ranks.category.rank.toLocaleString("en-IN")}`
                        : "—"}
                    </span>
                    <span className="ml-1 text-[10px] text-muted-foreground">
                      {p.candidate.category}
                    </span>
                    {diff !== null && (
                      <span
                        className={cn(
                          "ml-1 text-[10.5px] font-semibold",
                          diff >= 0
                            ? "text-success-foreground"
                            : "text-danger-foreground",
                        )}
                      >
                        ({formatSignedDelta(diff)})
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>
    </Card>
  );
}
