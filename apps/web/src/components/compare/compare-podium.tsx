"use client";

import { Award, Crown, Sparkles, Target, TrendingUp } from "lucide-react";
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";
import { useEffect } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { SharedScorecardSummary } from "@/lib/public-api";
import { cn } from "@/lib/utils";
import {
  type CompareScoreMode,
  computeCompareInsights,
  formatSignedDelta,
  getComparePalette,
  getParticipantInitials,
  hasAnyNormalizedScore,
  rankParticipants,
} from "./compare-math";

function CountUpScore({ value }: { value: number }) {
  const prefersReducedMotion = useReducedMotion();
  const motionVal = useMotionValue(prefersReducedMotion ? value : 0);
  const rounded = useTransform(motionVal, (latest) => latest.toFixed(2));

  useEffect(() => {
    if (prefersReducedMotion) {
      motionVal.set(value);
      return;
    }
    const ctrl = animate(motionVal, value, {
      duration: 0.65,
      ease: [0.22, 1, 0.36, 1],
    });
    return () => ctrl.stop();
  }, [value, motionVal, prefersReducedMotion]);

  return <motion.span>{rounded}</motion.span>;
}

export function ComparePodium({
  participants,
  subjectOrder,
  subjectLabels,
  maxMarks,
  scoreMode,
  onScoreModeChange,
  activeToken,
  onHoverToken,
}: {
  participants: SharedScorecardSummary[];
  subjectOrder: string[];
  subjectLabels?: Record<string, string>;
  maxMarks: string;
  scoreMode: CompareScoreMode;
  onScoreModeChange: (mode: CompareScoreMode) => void;
  activeToken: string | null;
  onHoverToken: (token: string | null) => void;
}) {
  const prefersReducedMotion = useReducedMotion();
  const hasNorm = hasAnyNormalizedScore(participants);
  const ranked = rankParticipants(participants, scoreMode);
  const insights = computeCompareInsights(
    participants,
    subjectOrder,
    subjectLabels,
  );
  const distinctShifts = new Set(participants.map((p) => p.candidate.shiftKey));
  const maxMarksNum = Number(maxMarks) || 0;

  const bestAccEntry = [...participants].sort(
    (a, b) =>
      (Number(b.score.accuracyPct) || 0) - (Number(a.score.accuracyPct) || 0),
  )[0];
  const bestRankEntry = [...participants]
    .filter((p) => p.ranks.overall.total > 0)
    .sort((a, b) => a.ranks.overall.rank - b.ranks.overall.rank)[0];
  const fewestWrongEntry = [...participants].sort(
    (a, b) => a.score.wrongCount - b.score.wrongCount,
  )[0];

  const highlights = [
    {
      label: "Highest Score",
      name: ranked[0]?.participant.candidate.displayName ?? "—",
      value: ranked[0] ? ranked[0].score.toFixed(2) : "—",
      icon: Crown,
      tone: "text-success-foreground",
    },
    {
      label: "Best Accuracy",
      name: bestAccEntry?.candidate.displayName ?? "—",
      value: bestAccEntry
        ? `${(Number(bestAccEntry.score.accuracyPct) || 0).toFixed(1)}%`
        : "—",
      icon: Target,
      tone: "text-info-foreground",
    },
    {
      label: "Top Overall Rank",
      name: bestRankEntry?.candidate.displayName ?? "—",
      value: bestRankEntry
        ? `#${bestRankEntry.ranks.overall.rank.toLocaleString("en-IN")}`
        : "—",
      icon: Award,
      tone: "text-accent-text",
    },
    {
      label: "Fewest Mistakes",
      name: fewestWrongEntry?.candidate.displayName ?? "—",
      value: fewestWrongEntry
        ? `${fewestWrongEntry.score.wrongCount} wrong`
        : "—",
      icon: Sparkles,
      tone: "text-warning-foreground",
    },
  ];

  return (
    <section className="space-y-4">
      {/* Mode Switch + Cross-Shift Fairness Hint */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-bold text-foreground">
            Head-to-Head Standings
          </h2>
          {distinctShifts.size > 1 && (
            <Badge variant="warning" className="text-[10px]">
              Different shifts
              {hasNorm ? " — try Normalised" : " (norm pending)"}
            </Badge>
          )}
        </div>

        {hasNorm && (
          <div className="inline-flex rounded-lg border border-border bg-surface p-0.5 shadow-2xs">
            {(["raw", "normalized"] as const).map((m) => {
              const active = scoreMode === m;
              return (
                <button
                  key={m}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onScoreModeChange(m)}
                  className={cn(
                    "relative rounded-md px-3 py-1 text-[11px] font-semibold transition-colors",
                    active
                      ? "text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="compare-score-mode-pill"
                      transition={
                        prefersReducedMotion
                          ? { duration: 0 }
                          : { type: "spring", stiffness: 450, damping: 32 }
                      }
                      className="absolute inset-0 rounded-md bg-accent-soft shadow-2xs"
                    />
                  )}
                  <span className="relative z-10">
                    {m === "raw" ? "Raw Score" : "Normalised"}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Animated Podium Cards */}
      <div
        className={cn(
          "grid gap-3",
          ranked.length === 1
            ? "grid-cols-1"
            : ranked.length === 2
              ? "sm:grid-cols-2"
              : ranked.length === 3
                ? "md:grid-cols-3"
                : "sm:grid-cols-2 lg:grid-cols-4",
        )}
      >
        {ranked.map((entry, idx) => {
          const p = entry.participant;
          const palette = getComparePalette(entry.originalIndex);
          const isLeader = entry.placement === 1 && ranked.length > 1;
          const isHighlighted = activeToken !== null && activeToken === p.token;
          const isDimmed = activeToken !== null && activeToken !== p.token;
          const examAvg =
            p.averages.all !== null ? Number(p.averages.all) : null;
          const vsAvg =
            examAvg !== null && Number.isFinite(examAvg)
              ? Number(p.score.rawScore) - examAvg
              : null;

          return (
            <motion.div
              key={p.token}
              initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
              animate={{
                opacity: isDimmed ? 0.5 : 1,
                y: isLeader && !prefersReducedMotion ? -2 : 0,
              }}
              transition={{
                duration: 0.3,
                delay: prefersReducedMotion ? 0 : idx * 0.06,
                ease: [0.22, 1, 0.36, 1],
              }}
              onMouseEnter={() => onHoverToken(p.token)}
              onMouseLeave={() => onHoverToken(null)}
              className={cn(
                "relative overflow-hidden rounded-2xl border bg-surface p-4 shadow-xs transition-all duration-150",
                isLeader
                  ? "border-border bg-gradient-to-b from-success-soft/35 via-surface to-surface shadow-sm"
                  : "border-border",
                isHighlighted &&
                  cn("shadow-md ring-2", palette.border, palette.ring),
              )}
            >
              {/* Cohesive top accent bar (emerald on leader for zero color clash) */}
              <span
                aria-hidden="true"
                className={cn(
                  "absolute inset-x-0 top-0 h-[3px]",
                  isLeader ? "bg-success" : palette.bar,
                )}
              />

              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={cn(
                      "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold ring-1",
                      palette.soft,
                      palette.text,
                      palette.ring,
                    )}
                  >
                    {getParticipantInitials(p.candidate.displayName)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-extrabold text-foreground">
                      {p.candidate.displayName}
                    </p>
                    <p className="truncate text-[10.5px] text-muted-foreground">
                      {p.candidate.category} ·{" "}
                      {p.candidate.shiftKey.replace("|", " · ")}
                    </p>
                  </div>
                </div>

                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold tabular-nums",
                    isLeader
                      ? "bg-success-soft text-success-foreground ring-1 ring-success-border"
                      : "bg-surface-muted text-muted-foreground",
                  )}
                >
                  {isLeader && <Crown className="h-3 w-3" />}#{entry.placement}
                </span>
              </div>

              <div className="mt-4 flex items-baseline justify-between gap-2">
                <p className="font-mono text-2xl font-extrabold text-foreground tabular-nums">
                  <CountUpScore value={entry.score} />
                  {maxMarksNum > 0 && (
                    <span className="ml-1 text-xs font-semibold text-muted-foreground">
                      / {maxMarksNum.toFixed(0)}
                    </span>
                  )}
                </p>
                {ranked.length > 1 && (
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 font-mono text-[10.5px] font-bold tabular-nums",
                      isLeader
                        ? "bg-success-soft text-success-foreground"
                        : "bg-surface-muted text-muted-foreground",
                    )}
                  >
                    {isLeader
                      ? entry.gapToNext !== null
                        ? `+${entry.gapToNext.toFixed(2)} lead`
                        : "Tied #1"
                      : `${entry.gapToLeader.toFixed(2)}`}
                  </span>
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2.5 text-[10.5px] text-muted-foreground tabular-nums">
                <span>
                  Acc{" "}
                  <strong className="text-foreground">
                    {(Number(p.score.accuracyPct) || 0).toFixed(1)}%
                  </strong>
                </span>
                <span>·</span>
                <span>
                  <strong className="text-success-foreground">
                    {p.score.rightCount}R
                  </strong>{" "}
                  /{" "}
                  <strong className="text-danger-foreground">
                    {p.score.wrongCount}W
                  </strong>
                </span>
                {vsAvg !== null && (
                  <span
                    className={cn(
                      "ml-auto inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-mono font-semibold",
                      vsAvg >= 0
                        ? "bg-success-soft/75 text-success-foreground"
                        : "bg-danger-soft/75 text-danger-foreground",
                    )}
                  >
                    <TrendingUp className="h-2.5 w-2.5" />
                    {formatSignedDelta(vsAvg)} avg
                  </span>
                )}
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* 4-Tile Winner Highlights Strip */}
      {participants.length > 1 && (
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {highlights.map((h, i) => {
            const Icon = h.icon;
            return (
              <motion.div
                key={h.label}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.25,
                  delay: prefersReducedMotion ? 0 : 0.14 + i * 0.05,
                }}
                className="rounded-xl border border-border/80 bg-surface px-3.5 py-2.5"
              >
                <p className="inline-flex items-center gap-1 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                  <Icon className={cn("h-3 w-3", h.tone)} />
                  {h.label}
                </p>
                <p className="mt-1 truncate text-xs font-extrabold text-foreground">
                  {h.name}
                </p>
                <p
                  className={cn(
                    "font-mono text-[11px] font-bold tabular-nums",
                    h.tone,
                  )}
                >
                  {h.value}
                </p>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Auto-Computed Factual Insights */}
      {insights.length > 0 && (
        <Card className="flex flex-wrap items-center gap-2 bg-surface-muted/35 px-4 py-2.5">
          <span className="text-[10.5px] font-bold tracking-wider text-muted-foreground uppercase">
            Key Takeaways
          </span>
          {insights.map((ins) => (
            <Badge
              key={ins.key}
              variant={
                ins.tone === "safe"
                  ? "safe"
                  : ins.tone === "info"
                    ? "info"
                    : "neutral"
              }
              className="text-[11px] font-medium"
            >
              <strong className="mr-1 font-bold">{ins.label}:</strong>
              {ins.detail}
            </Badge>
          ))}
        </Card>
      )}
    </section>
  );
}
