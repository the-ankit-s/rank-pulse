"use client";

import type { SubjectScore } from "@repo/shared";
import { Loader2 } from "lucide-react";
import { motion } from "motion/react";
import { type ReactNode, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { shortenSubjectLabel } from "./scorecard-visual-math";

/**
 * Pure personal section breakdown (Attempt / R / W / Accuracy bar / Marks / Rank).
 * Average-comparison deltas and takeaways live exclusively in SubjectEdgeCard.
 */
export function SubjectBreakdown({
  subjects,
  subjectLabels,
  bonusMarks = "0.00000",
  bonusIncludedInTotal = false,
  pendingSections = [],
  subjectAverages = {},
  maxMarks,
  overallRank,
  actions,
}: {
  subjects: SubjectScore[];
  subjectLabels?: Record<string, string>;
  bonusMarks?: string;
  bonusIncludedInTotal?: boolean;
  pendingSections?: string[];
  subjectAverages?: Record<string, string | null>;
  maxMarks?: string;
  overallRank?: number | null;
  actions?: ReactNode;
}) {
  const resolveLabel = (key: string) =>
    subjectLabels?.[key] ?? shortenSubjectLabel(key);
  const [layout, setLayout] = useState<"cards" | "table">("table");
  const [userChoseLayout, setUserChoseLayout] = useState(false);

  // Default to readable stacked cards on narrow mobile (< 640px) while keeping Table on desktop.
  useEffect(() => {
    if (userChoseLayout || typeof window === "undefined") return;
    if (window.matchMedia("(max-width: 639px)").matches) {
      setLayout("cards");
    }
  }, [userChoseLayout]);
  const pendingSet = new Set(pendingSections);

  const sectionMax =
    maxMarks && subjects.length > 0
      ? Math.max(1, Number(maxMarks) / subjects.length)
      : Math.max(25, ...subjects.map((s) => Number(s.marks) || 0));

  const totals = subjects.reduce(
    (acc, s) => ({
      attempted: acc.attempted + s.attempted,
      unattempted: acc.unattempted + s.unattempted,
      right: acc.right + s.right,
      wrong: acc.wrong + s.wrong,
      bonus: acc.bonus + s.bonus,
      marks: acc.marks + (Number(s.marks) || 0),
    }),
    { attempted: 0, unattempted: 0, right: 0, wrong: 0, bonus: 0, marks: 0 },
  );

  const totalAcc =
    totals.attempted > 0
      ? ((totals.right / totals.attempted) * 100).toFixed(0)
      : "0";

  // Flag weakest subject strictly below its average (no avg numbers duplicated here).
  let focusSubject: string | null = null;
  let worstDelta = -0.5;
  for (const sub of subjects) {
    const rawAvg = subjectAverages[sub.subject];
    if (rawAvg === null || rawAvg === undefined) continue;
    const avg = Number(rawAvg);
    if (!Number.isFinite(avg)) continue;
    const d = (Number(sub.marks) || 0) - avg;
    if (d < worstDelta) {
      worstDelta = d;
      focusSubject = sub.subject;
    }
  }

  return (
    <section className="relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-border bg-surface shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 px-4 py-3 sm:px-5 sm:py-3.5">
        <div>
          <h2 className="text-sm font-bold text-foreground">
            Subject breakdown
          </h2>
          <p className="text-[11px] text-muted-foreground tabular-nums">
            Your attempts, accuracy, marks out of {sectionMax.toFixed(0)}, and
            section rank
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant="neutral" className="text-[10px] tabular-nums">
            {subjects.length} section{subjects.length === 1 ? "" : "s"}
          </Badge>
          <div className="inline-flex rounded-lg border border-border bg-background p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => {
                setUserChoseLayout(true);
                setLayout("table");
              }}
              className={cn(
                "rounded-md px-2.5 py-0.5 transition-colors",
                layout === "table"
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Table
            </button>
            <button
              type="button"
              onClick={() => {
                setUserChoseLayout(true);
                setLayout("cards");
              }}
              className={cn(
                "rounded-md px-2.5 py-0.5 transition-colors",
                layout === "cards"
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Cards
            </button>
          </div>
        </div>
      </div>

      {/* Subtle RankPulse watermark */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex select-none items-center justify-center overflow-hidden"
      >
        <span className="-rotate-12 text-3xl font-extrabold tracking-widest text-foreground/[0.03] sm:text-4xl">
          RankPulse
        </span>
      </div>

      {layout === "cards" ? (
        <div className="relative space-y-2.5 p-3.5 sm:space-y-3 sm:p-5">
          <div className="grid gap-2.5 sm:grid-cols-2 sm:gap-3">
            {subjects.map((sub, idx) => {
              const isPending =
                pendingSet.has(sub.subject) &&
                sub.attempted === 0 &&
                sub.unattempted === 0 &&
                sub.bonus === 0;
              const acc =
                sub.attempted > 0
                  ? Math.round((sub.right / sub.attempted) * 100)
                  : 0;
              const isFocus = focusSubject === sub.subject;
              const barColor =
                isFocus || acc < 60
                  ? "bg-danger"
                  : acc >= 80
                    ? "bg-success"
                    : "bg-accent";
              return (
                <motion.div
                  key={sub.subject}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.04, duration: 0.25 }}
                  className={cn(
                    "rounded-xl border p-3.5 text-xs tabular-nums",
                    isPending
                      ? "border-accent-border bg-accent-soft/40"
                      : isFocus
                        ? "border-danger-border/70 bg-danger-soft/20"
                        : "border-border bg-background/70",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <span
                        className="block font-bold leading-snug text-foreground"
                        title={subjectLabels?.[sub.subject] ?? sub.subject}
                      >
                        {resolveLabel(sub.subject)}
                      </span>
                      {isFocus && !isPending && (
                        <Badge variant="reach" className="text-[9.5px]">
                          Focus area
                        </Badge>
                      )}
                    </div>
                    <div className="shrink-0 text-right font-mono">
                      <span className="text-sm font-extrabold text-foreground">
                        {isPending ? "…" : Number(sub.marks).toFixed(2)}
                      </span>
                      {!isPending && (
                        <span className="ml-0.5 text-[10px] font-medium text-muted-foreground">
                          /{sectionMax.toFixed(0)}
                        </span>
                      )}
                    </div>
                  </div>
                  {isPending ? (
                    <div className="mt-2.5 flex items-center gap-1.5 text-[11px] font-medium text-accent-text">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Loading section…
                    </div>
                  ) : (
                    <>
                      <div className="mt-2.5 flex items-center gap-2">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-hover">
                          <motion.div
                            className={cn("h-full rounded-full", barColor)}
                            initial={{ width: 0 }}
                            animate={{ width: `${Math.max(4, acc)}%` }}
                            transition={{ duration: 0.55, delay: idx * 0.05 }}
                          />
                        </div>
                        <span className="shrink-0 font-mono text-[10.5px] font-semibold text-foreground">
                          {acc}% acc
                        </span>
                      </div>

                      <div className="mt-2.5 grid grid-cols-3 gap-1.5 border-t border-border/60 pt-2 text-[10.5px]">
                        <div>
                          <p className="text-[9.5px] text-muted-foreground">
                            Att. / Skip
                          </p>
                          <p className="font-mono font-semibold text-muted-foreground">
                            <span className="text-foreground">
                              {sub.attempted}
                            </span>{" "}
                            / {sub.unattempted}
                          </p>
                        </div>
                        <div className="text-center">
                          <p className="text-[9.5px] text-muted-foreground">
                            R / W
                          </p>
                          <p className="font-mono font-bold">
                            <span className="text-success-foreground">
                              {sub.right}
                            </span>
                            <span className="mx-0.5 text-muted-foreground">
                              /
                            </span>
                            <span className="text-danger-foreground">
                              {sub.wrong}
                            </span>
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-[9.5px] text-muted-foreground">
                            Rank
                          </p>
                          <p
                            className={cn(
                              "font-mono font-extrabold",
                              isFocus
                                ? "text-danger-foreground"
                                : "text-foreground",
                            )}
                          >
                            {sub.subjectRank
                              ? `#${sub.subjectRank.toLocaleString()}`
                              : "—"}
                          </p>
                        </div>
                      </div>
                    </>
                  )}
                </motion.div>
              );
            })}
          </div>

          {/* Full Total Summary Card (exact parity with Table footer row) */}
          <div className="rounded-xl border border-border bg-surface-muted/55 p-3.5 text-xs tabular-nums">
            <div className="flex items-center justify-between gap-2">
              <span className="font-extrabold text-foreground">Total</span>
              <span className="font-mono text-sm font-extrabold text-foreground">
                {totals.marks.toFixed(2)}
                {maxMarks ? (
                  <span className="ml-0.5 text-[10.5px] font-medium text-muted-foreground">
                    /{Number(maxMarks).toFixed(0)}
                  </span>
                ) : null}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-4 gap-1.5 border-t border-border/60 pt-2 text-[10.5px]">
              <div>
                <p className="text-[9.5px] text-muted-foreground">Att./Skip</p>
                <p className="font-mono font-bold text-muted-foreground">
                  <span className="text-foreground">{totals.attempted}</span> /{" "}
                  {totals.unattempted}
                </p>
              </div>
              <div className="text-center">
                <p className="text-[9.5px] text-muted-foreground">R / W</p>
                <p className="font-mono font-bold">
                  <span className="text-success-foreground">
                    {totals.right}
                  </span>
                  <span className="mx-0.5 text-muted-foreground">/</span>
                  <span className="text-danger-foreground">{totals.wrong}</span>
                </p>
              </div>
              <div className="text-center">
                <p className="text-[9.5px] text-muted-foreground">Accuracy</p>
                <p className="font-mono font-bold text-foreground">
                  {totalAcc}%
                </p>
              </div>
              <div className="text-right">
                <p className="text-[9.5px] text-muted-foreground">Rank</p>
                <p className="font-mono font-extrabold text-foreground">
                  {overallRank ? `#${overallRank.toLocaleString()}` : "—"}
                </p>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="relative sm:overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums sm:min-w-[540px]">
            <thead>
              <tr className="border-b border-border bg-surface-muted/40 text-[10px] font-semibold text-muted-foreground sm:text-[10.5px]">
                <th className="px-3 py-2 sm:px-5 sm:py-2.5">Section</th>
                <th className="hidden px-3 py-2.5 text-center sm:table-cell">
                  Att. / Skip
                </th>
                <th className="px-2 py-2 text-center whitespace-nowrap sm:px-3 sm:py-2.5">
                  <span className="sm:hidden">R/W · Acc</span>
                  <span className="hidden sm:inline">R / W</span>
                </th>
                <th className="hidden px-3 py-2.5 sm:table-cell">Accuracy</th>
                <th className="px-2 py-2 text-right whitespace-nowrap sm:px-3 sm:py-2.5">
                  <span className="sm:hidden">Marks</span>
                  <span className="hidden sm:inline">
                    Marks (/{sectionMax.toFixed(0)})
                  </span>
                </th>
                <th className="px-3 py-2 text-right whitespace-nowrap sm:px-5 sm:py-2.5">
                  Rank
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {subjects.map((sub, idx) => {
                const isPending =
                  pendingSet.has(sub.subject) &&
                  sub.attempted === 0 &&
                  sub.unattempted === 0 &&
                  sub.bonus === 0;
                const marksNum = Number(sub.marks) || 0;
                const acc =
                  sub.attempted > 0
                    ? Math.round((sub.right / sub.attempted) * 100)
                    : 0;
                const isFocus = focusSubject === sub.subject;
                const barTone =
                  isFocus || acc < 60
                    ? "bg-danger"
                    : acc >= 80
                      ? "bg-success"
                      : "bg-accent";

                if (isPending) {
                  return (
                    <tr key={sub.subject} className="bg-accent-soft/40">
                      <td className="px-3 py-2.5 sm:px-5 sm:py-3">
                        <p className="font-bold leading-snug text-foreground">
                          {resolveLabel(sub.subject)}
                        </p>
                        <div className="mt-1 flex items-center gap-1.5 text-[10px] font-medium text-accent-text sm:text-[10.5px]">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          Loading…
                        </div>
                      </td>
                      <td className="hidden px-3 py-3 text-center text-muted-foreground sm:table-cell">
                        —
                      </td>
                      <td className="px-2 py-2.5 text-center text-muted-foreground sm:px-3 sm:py-3">
                        —
                      </td>
                      <td className="hidden px-3 py-3 sm:table-cell">
                        <div className="h-2 w-28 animate-pulse rounded-full bg-surface-hover" />
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono text-muted-foreground sm:px-3 sm:py-3">
                        …
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-muted-foreground sm:px-5 sm:py-3">
                        —
                      </td>
                    </tr>
                  );
                }

                return (
                  <tr
                    key={sub.subject}
                    className="transition-colors hover:bg-surface-muted/35"
                  >
                    <td className="min-w-0 px-3 py-2.5 sm:px-5 sm:py-3.5">
                      <div className="flex flex-wrap items-center gap-1">
                        <span
                          className="font-bold leading-snug text-foreground"
                          title={subjectLabels?.[sub.subject] ?? sub.subject}
                        >
                          {resolveLabel(sub.subject)}
                        </span>
                        {isFocus && (
                          <Badge
                            variant="reach"
                            className="px-1.5 py-0 text-[9px] sm:px-2 sm:py-0.5 sm:text-[9.5px]"
                          >
                            Focus area
                          </Badge>
                        )}
                      </div>
                      <p className="mt-0.5 font-mono text-[10px] whitespace-nowrap text-muted-foreground sm:hidden">
                        <span className="font-semibold text-foreground">
                          {sub.attempted}
                        </span>{" "}
                        att · {sub.unattempted} skip
                      </p>
                    </td>
                    <td className="hidden px-3 py-3.5 text-center font-mono text-[11px] whitespace-nowrap text-muted-foreground sm:table-cell">
                      <span className="font-semibold text-foreground">
                        {sub.attempted}
                      </span>{" "}
                      / {sub.unattempted}
                    </td>
                    <td className="px-2 py-2.5 text-center align-middle whitespace-nowrap sm:px-3 sm:py-3.5">
                      <div className="font-mono text-[11px] font-bold sm:text-xs">
                        <span className="text-success-foreground">
                          {sub.right}
                        </span>
                        <span className="mx-0.5 text-muted-foreground sm:mx-1">
                          /
                        </span>
                        <span className="text-danger-foreground">
                          {sub.wrong}
                        </span>
                      </div>
                      <div className="mx-auto mt-1 flex w-16 items-center gap-1 sm:hidden">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-hover">
                          <motion.div
                            className={cn("h-full rounded-full", barTone)}
                            initial={{ width: 0 }}
                            whileInView={{ width: `${Math.max(4, acc)}%` }}
                            viewport={{ once: true, amount: 0.2 }}
                            transition={{
                              duration: 0.55,
                              delay: idx * 0.06,
                              ease: [0.22, 1, 0.36, 1],
                            }}
                          />
                        </div>
                        <span className="font-mono text-[9.5px] font-semibold text-foreground">
                          {acc}%
                        </span>
                      </div>
                    </td>
                    <td className="hidden px-3 py-3.5 sm:table-cell">
                      <div className="flex w-28 items-center gap-2">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-hover">
                          <motion.div
                            className={cn("h-full rounded-full", barTone)}
                            initial={{ width: 0 }}
                            whileInView={{ width: `${Math.max(4, acc)}%` }}
                            viewport={{ once: true, amount: 0.2 }}
                            transition={{
                              duration: 0.55,
                              delay: idx * 0.06,
                              ease: [0.22, 1, 0.36, 1],
                            }}
                          />
                        </div>
                        <span className="w-8 text-right font-mono text-[10.5px] font-semibold text-foreground">
                          {acc}%
                        </span>
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono whitespace-nowrap sm:px-3 sm:py-3.5">
                      <span className="text-[11.5px] font-extrabold text-foreground sm:text-xs">
                        {marksNum.toFixed(2)}
                      </span>
                      <span className="block text-[9.5px] font-medium text-muted-foreground sm:hidden">
                        /{sectionMax.toFixed(0)}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-[11.5px] font-extrabold whitespace-nowrap sm:px-5 sm:py-3.5 sm:text-xs">
                      <span
                        className={
                          isFocus ? "text-danger-foreground" : "text-foreground"
                        }
                      >
                        {sub.subjectRank
                          ? sub.subjectRank.toLocaleString()
                          : "—"}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-border bg-surface-muted/50 text-[11px] font-bold sm:text-xs">
                <td className="px-3 py-2.5 text-foreground sm:px-5 sm:py-3">
                  <span>Total</span>
                  <span className="mt-0.5 block font-mono text-[10px] font-medium whitespace-nowrap text-muted-foreground sm:hidden">
                    <span className="font-semibold text-foreground">
                      {totals.attempted}
                    </span>{" "}
                    att · {totals.unattempted} skip
                  </span>
                </td>
                <td className="hidden px-3 py-3 text-center font-mono text-[11px] whitespace-nowrap text-muted-foreground sm:table-cell">
                  <span className="text-foreground">{totals.attempted}</span> /{" "}
                  {totals.unattempted}
                </td>
                <td className="px-2 py-2.5 text-center font-mono whitespace-nowrap sm:px-3 sm:py-3">
                  <div>
                    <span className="text-foreground">{totals.right}</span>
                    <span className="mx-0.5 text-muted-foreground sm:mx-1">
                      /
                    </span>
                    <span className="text-muted-foreground">
                      {totals.wrong}
                    </span>
                  </div>
                  <span className="block text-[9.5px] font-semibold text-muted-foreground sm:hidden">
                    {totalAcc}% acc
                  </span>
                </td>
                <td className="hidden px-3 py-3 font-mono text-foreground sm:table-cell">
                  {totalAcc}% acc
                </td>
                <td className="px-2 py-2.5 text-right font-mono whitespace-nowrap text-foreground sm:px-3 sm:py-3">
                  <span>{totals.marks.toFixed(2)}</span>
                  {maxMarks ? (
                    <span className="block text-[9.5px] font-normal text-muted-foreground sm:ml-1 sm:inline sm:text-xs">
                      /{Number(maxMarks).toFixed(0)}
                    </span>
                  ) : null}
                </td>
                <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap text-foreground sm:px-5 sm:py-3">
                  {overallRank ? `#${overallRank.toLocaleString()}` : "—"}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      <div className="relative space-y-2 border-t border-border/60 px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground tabular-nums">
          <span>
            Bonus Marks:{" "}
            <strong className="font-mono text-foreground">
              {Number(bonusMarks).toFixed(2)}
            </strong>{" "}
            {bonusIncludedInTotal
              ? "(included in total score)"
              : "(tracked separately)"}
          </span>
          <Badge variant={bonusIncludedInTotal ? "safe" : "warning"}>
            {bonusIncludedInTotal ? "Included" : "Separate"}
          </Badge>
        </div>
        {actions}
      </div>
    </section>
  );
}
