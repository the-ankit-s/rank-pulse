"use client";

import { Crown } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { SharedScorecardSummary } from "@/lib/public-api";
import { cn } from "@/lib/utils";
import {
  buildRadarPoint,
  buildRadarPolygonPoints,
  getComparePalette,
  resolveCompareSubjectLabel,
  shortRadarAxisLabel,
} from "./compare-math";

type ArenaMetric = "marks" | "accuracy" | "rw";

function SubjectRadarChart({
  participants,
  subjectOrder,
  subjectLabels,
  activeToken,
  onHoverToken,
}: {
  participants: SharedScorecardSummary[];
  subjectOrder: string[];
  subjectLabels?: Record<string, string>;
  activeToken: string | null;
  onHoverToken: (token: string | null) => void;
}) {
  const prefersReducedMotion = useReducedMotion();
  const size = 280;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 88;
  const totalAxes = subjectOrder.length;

  const axisMax = subjectOrder.map((subjectKey) =>
    Math.max(
      1,
      ...participants.map(
        (p) =>
          Number(
            p.subjects.find((s) => s.subject === subjectKey)?.marks ?? 0,
          ) || 0,
      ),
    ),
  );
  const rings = [0.25, 0.5, 0.75, 1];

  const balanceRows = participants.map((p, idx) => {
    const scored = subjectOrder.map((subjectKey) => ({
      label: resolveCompareSubjectLabel(subjectKey, subjectLabels),
      marks:
        Number(p.subjects.find((s) => s.subject === subjectKey)?.marks ?? 0) ||
        0,
    }));
    const sorted = [...scored].sort((a, b) => b.marks - a.marks);
    return {
      token: p.token,
      name: p.candidate.displayName,
      palette: getComparePalette(idx),
      best: sorted[0] ?? null,
      weak: sorted[sorted.length - 1] ?? null,
    };
  });

  return (
    <Card className="flex h-full min-w-0 flex-col justify-between gap-4 p-5 lg:col-span-5">
      <div>
        <h3 className="text-sm font-bold text-foreground">
          Subject Balance Radar
        </h3>
        <p className="text-[11px] text-muted-foreground">
          Normalized per section to compare strengths &amp; weak spots visually.
        </p>
      </div>

      <div className="mx-auto w-full max-w-[260px] overflow-hidden sm:max-w-[320px]">
        <svg
          viewBox={`-34 -22 ${size + 68} ${size + 44}`}
          role="img"
          aria-label="Subject balance radar comparison chart"
          className="h-auto w-full overflow-visible"
        >
          {/* Concentric grid polygons */}
          {rings.map((r) => {
            const pts = subjectOrder
              .map((_, idx) => {
                const pt = buildRadarPoint(r, idx, totalAxes, radius, cx, cy);
                return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
              })
              .join(" ");
            return (
              <polygon
                key={r}
                points={pts}
                fill="none"
                stroke="var(--border)"
                strokeWidth={r === 1 ? 1.25 : 0.85}
                strokeDasharray={r === 1 ? undefined : "3 3"}
              />
            );
          })}

          {/* Axis spokes + labels */}
          {subjectOrder.map((subjectKey, idx) => {
            const end = buildRadarPoint(1, idx, totalAxes, radius, cx, cy);
            const lbl = buildRadarPoint(1.34, idx, totalAxes, radius, cx, cy);
            const fullName = resolveCompareSubjectLabel(
              subjectKey,
              subjectLabels,
            );
            const shortName = shortRadarAxisLabel(fullName);
            const anchor =
              Math.abs(lbl.x - cx) < 10
                ? "middle"
                : lbl.x > cx
                  ? "start"
                  : "end";
            return (
              <g key={subjectKey}>
                <line
                  x1={cx}
                  y1={cy}
                  x2={end.x}
                  y2={end.y}
                  stroke="var(--border)"
                  strokeWidth={0.85}
                />
                <text
                  x={lbl.x}
                  y={lbl.y + 3}
                  textAnchor={anchor}
                  fill="var(--foreground)"
                  fontSize="10.5"
                  fontWeight="600"
                >
                  {shortName}
                </text>
              </g>
            );
          })}

          {/* Participant polygons */}
          {participants.map((p, idx) => {
            const palette = getComparePalette(idx);
            const values = subjectOrder.map((subjectKey, sIdx) => {
              const raw =
                Number(
                  p.subjects.find((s) => s.subject === subjectKey)?.marks ?? 0,
                ) || 0;
              const denom = axisMax[sIdx] ?? 1;
              return denom > 0 ? Math.max(0, (raw / denom) * 100) : 0;
            });
            const points = buildRadarPolygonPoints(values, 100, radius, cx, cy);
            const isHighlighted = activeToken === p.token;
            const isDimmed = activeToken !== null && activeToken !== p.token;

            return (
              <motion.polygon
                key={p.token}
                points={points}
                fill={palette.svgFill}
                stroke={palette.svgStroke}
                strokeWidth={isHighlighted ? 2.5 : 1.75}
                fillOpacity={isHighlighted ? 0.3 : isDimmed ? 0.04 : 0.14}
                strokeOpacity={isDimmed ? 0.25 : 0.95}
                initial={
                  prefersReducedMotion
                    ? false
                    : {
                        scale: 0.2,
                        opacity: 0,
                        transformOrigin: `${cx}px ${cy}px`,
                      }
                }
                animate={{ scale: 1, opacity: isDimmed ? 0.45 : 1 }}
                transition={{
                  type: "spring",
                  stiffness: 240,
                  damping: 22,
                  delay: prefersReducedMotion ? 0 : 0.08 + idx * 0.07,
                }}
                style={{ cursor: "pointer" }}
                onMouseEnter={() => onHoverToken(p.token)}
                onMouseLeave={() => onHoverToken(null)}
              />
            );
          })}
        </svg>
      </div>

      {/* Balance Snapshot fills card evenly with real strongest/weakest data */}
      <div className="space-y-3 border-t border-border/60 pt-3">
        <div className="flex flex-wrap justify-center gap-1.5">
          {participants.map((p, idx) => {
            const palette = getComparePalette(idx);
            const isDimmed = activeToken !== null && activeToken !== p.token;
            return (
              <button
                key={p.token}
                type="button"
                onMouseEnter={() => onHoverToken(p.token)}
                onMouseLeave={() => onHoverToken(null)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-opacity",
                  isDimmed ? "opacity-45" : "opacity-100",
                  activeToken === p.token
                    ? cn(palette.soft, palette.border, palette.text)
                    : "border-border bg-background text-foreground",
                )}
              >
                <span className={cn("h-2 w-2 rounded-full", palette.dot)} />
                <span className="max-w-[110px] truncate">
                  {p.candidate.displayName}
                </span>
              </button>
            );
          })}
        </div>

        <div className="space-y-1.5 rounded-xl border border-border/70 bg-background/55 p-3">
          <p className="text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
            Strongest vs Focus Area
          </p>
          <div className="space-y-1.5">
            {balanceRows.map((row) => (
              <div
                key={row.token}
                className="flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums"
              >
                <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-foreground">
                  <span
                    className={cn(
                      "h-2 w-2 shrink-0 rounded-full",
                      row.palette.dot,
                    )}
                  />
                  <span className="max-w-[96px] truncate">{row.name}</span>
                </span>
                <span className="text-muted-foreground">
                  {row.best && (
                    <span className="font-semibold text-success-foreground">
                      {row.best.label} ({row.best.marks.toFixed(1)})
                    </span>
                  )}
                  {row.best &&
                    row.weak &&
                    row.best.label !== row.weak.label && (
                      <>
                        <span className="mx-1.5 opacity-50">·</span>
                        <span className="text-warning-foreground">
                          {row.weak.label} ({row.weak.marks.toFixed(1)})
                        </span>
                      </>
                    )}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Card>
  );
}

export function CompareSubjectArena({
  participants,
  subjectOrder,
  subjectLabels,
  activeToken,
  onHoverToken,
}: {
  participants: SharedScorecardSummary[];
  subjectOrder: string[];
  subjectLabels?: Record<string, string>;
  activeToken: string | null;
  onHoverToken: (token: string | null) => void;
}) {
  const prefersReducedMotion = useReducedMotion();
  const [metric, setMetric] = useState<ArenaMetric>("marks");
  const showRadar = subjectOrder.length >= 3;

  if (subjectOrder.length === 0) return null;

  return (
    <div
      className={cn(
        "grid items-stretch gap-5",
        showRadar ? "lg:grid-cols-12" : "grid-cols-1",
      )}
    >
      {/* Section-by-Section Bars */}
      <Card
        className={cn(
          "flex h-full min-w-0 flex-col space-y-4 p-5",
          showRadar ? "lg:col-span-7" : "col-span-1",
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-foreground">
              Section-by-Section Arena
            </h2>
            <p className="text-[11px] text-muted-foreground">
              {metric === "marks"
                ? "Animated marks comparison with per-section leader badge."
                : metric === "accuracy"
                  ? "Percentage accuracy across attempted questions."
                  : "Proportional Right, Wrong & Skipped breakdown."}
            </p>
          </div>

          <div className="inline-flex rounded-lg border border-border bg-background p-0.5">
            {(
              [
                { key: "marks", label: "Marks" },
                { key: "accuracy", label: "Accuracy" },
                { key: "rw", label: "R / W" },
              ] as const
            ).map((tab) => {
              const active = metric === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMetric(tab.key)}
                  className={cn(
                    "relative rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors",
                    active
                      ? "text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="compare-arena-metric-pill"
                      transition={
                        prefersReducedMotion
                          ? { duration: 0 }
                          : { type: "spring", stiffness: 450, damping: 32 }
                      }
                      className="absolute inset-0 rounded-md bg-accent-soft shadow-2xs"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="divide-y divide-border/60">
          {subjectOrder.map((subjectKey) => {
            const label = resolveCompareSubjectLabel(subjectKey, subjectLabels);
            const sectionMarks = participants.map(
              (p) =>
                Number(
                  p.subjects.find((s) => s.subject === subjectKey)?.marks ?? 0,
                ) || 0,
            );
            const sectionMax = Math.max(1, ...sectionMarks);
            const bestAcc = Math.max(
              0,
              ...participants.map(
                (p) =>
                  p.subjects.find((s) => s.subject === subjectKey)
                    ?.accuracyPct ?? 0,
              ),
            );

            return (
              <div
                key={subjectKey}
                className="space-y-2.5 py-3.5 first:pt-1 last:pb-0"
              >
                <p className="text-xs font-bold text-foreground">{label}</p>

                <div className="space-y-2">
                  {participants.map((p, idx) => {
                    const palette = getComparePalette(idx);
                    const sub = p.subjects.find(
                      (s) => s.subject === subjectKey,
                    );
                    const marksVal = sub ? Number(sub.marks) || 0 : 0;
                    const accVal = sub ? Number(sub.accuracyPct) || 0 : 0;
                    const right = sub?.right ?? 0;
                    const wrong = sub?.wrong ?? 0;
                    const skip = sub?.unattempted ?? 0;
                    const totalQ = Math.max(1, right + wrong + skip);
                    const isMarksWinner =
                      participants.length > 1 && marksVal === sectionMax;
                    const isAccWinner =
                      participants.length > 1 && accVal === bestAcc;
                    const isDimmed =
                      activeToken !== null && activeToken !== p.token;

                    return (
                      <button
                        type="button"
                        key={p.token}
                        onMouseEnter={() => onHoverToken(p.token)}
                        onMouseLeave={() => onHoverToken(null)}
                        onFocus={() => onHoverToken(p.token)}
                        onBlur={() => onHoverToken(null)}
                        className={cn(
                          "flex w-full flex-col gap-1.5 rounded-lg px-2 py-2 text-left text-[11px] tabular-nums transition-opacity duration-150 sm:grid sm:grid-cols-[128px_1fr_92px] sm:items-center sm:gap-2.5 sm:px-1.5 sm:py-1.5",
                          isDimmed ? "opacity-40" : "opacity-100",
                          activeToken === p.token && "bg-surface-muted/60",
                        )}
                      >
                        <div className="flex w-full min-w-0 items-center justify-between gap-2 sm:contents">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span
                              className={cn(
                                "h-2 w-2 shrink-0 rounded-full",
                                palette.dot,
                              )}
                            />
                            <span className="truncate font-medium text-foreground">
                              {p.candidate.displayName}
                            </span>
                          </div>
                          <span className="font-mono font-bold whitespace-nowrap text-foreground sm:hidden">
                            {metric === "marks"
                              ? `${marksVal.toFixed(2)}`
                              : metric === "accuracy"
                                ? `${accVal.toFixed(1)}%`
                                : `${right}R · ${wrong}W`}
                          </span>
                        </div>

                        {metric === "rw" ? (
                          <div className="flex h-2.5 overflow-hidden rounded-full bg-surface-muted">
                            <motion.div
                              className="h-full bg-success"
                              initial={
                                prefersReducedMotion ? false : { width: 0 }
                              }
                              animate={{ width: `${(right / totalQ) * 100}%` }}
                              transition={{
                                duration: 0.45,
                                delay: idx * 0.04,
                                ease: [0.22, 1, 0.36, 1],
                              }}
                            />
                            <motion.div
                              className="h-full bg-danger"
                              initial={
                                prefersReducedMotion ? false : { width: 0 }
                              }
                              animate={{ width: `${(wrong / totalQ) * 100}%` }}
                              transition={{
                                duration: 0.45,
                                delay: idx * 0.04 + 0.06,
                                ease: [0.22, 1, 0.36, 1],
                              }}
                            />
                          </div>
                        ) : (
                          <div className="h-2.5 overflow-hidden rounded-full bg-surface-muted">
                            <motion.div
                              className={cn("h-full rounded-full", palette.bar)}
                              initial={
                                prefersReducedMotion ? false : { width: 0 }
                              }
                              animate={{
                                width:
                                  metric === "marks"
                                    ? `${Math.max(3, Math.min(100, (marksVal / sectionMax) * 100))}%`
                                    : `${Math.max(2, Math.min(100, accVal))}%`,
                              }}
                              transition={{
                                duration: 0.5,
                                delay: idx * 0.05,
                                ease: [0.22, 1, 0.36, 1],
                              }}
                            />
                          </div>
                        )}

                        <div className="hidden items-center justify-end gap-1 font-mono font-bold whitespace-nowrap text-foreground sm:flex">
                          {metric === "marks" && (
                            <>
                              {isMarksWinner && (
                                <Crown className="h-3 w-3 shrink-0 text-success-foreground" />
                              )}
                              <span>{marksVal.toFixed(2)}</span>
                              {sub?.subjectRank && (
                                <Badge
                                  variant="neutral"
                                  className="hidden px-1 py-0 text-[9px] sm:inline-flex"
                                >
                                  #{sub.subjectRank}
                                </Badge>
                              )}
                            </>
                          )}
                          {metric === "accuracy" && (
                            <>
                              {isAccWinner && (
                                <Crown className="h-3 w-3 shrink-0 text-info-foreground" />
                              )}
                              <span>{accVal.toFixed(1)}%</span>
                            </>
                          )}
                          {metric === "rw" && (
                            <span className="text-[10.5px]">
                              <span className="text-success-foreground">
                                {right}R
                              </span>
                              ·
                              <span className="text-danger-foreground">
                                {wrong}W
                              </span>
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {showRadar && (
        <SubjectRadarChart
          participants={participants}
          subjectOrder={subjectOrder}
          subjectLabels={subjectLabels}
          activeToken={activeToken}
          onHoverToken={onHoverToken}
        />
      )}
    </div>
  );
}
