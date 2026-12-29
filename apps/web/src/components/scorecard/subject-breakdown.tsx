"use client";

import type { SubjectScore } from "@repo/shared";
import { Loader2 } from "lucide-react";
import { motion } from "motion/react";
import { type ReactNode, useState } from "react";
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
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 px-5 py-3.5">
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
              onClick={() => setLayout("table")}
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
              onClick={() => setLayout("cards")}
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
        <div className="relative grid gap-3 p-5 sm:grid-cols-2">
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
            const barColor =
              acc >= 80 ? "bg-success" : acc >= 60 ? "bg-accent" : "bg-danger";
            return (
              <motion.div
                key={sub.subject}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.04, duration: 0.25 }}
                className="rounded-xl border border-border bg-background/70 p-3.5 text-xs tabular-nums"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-bold text-foreground">
                    {resolveLabel(sub.subject)}
                  </span>
                  <span className="font-mono text-sm font-extrabold text-foreground">
                    {isPending ? "…" : Number(sub.marks).toFixed(2)}
                  </span>
                </div>
                {isPending ? (
                  <div className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-accent-text">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Loading…
                  </div>
                ) : (
                  <>
                    <div className="mt-2 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-hover">
                        <motion.div
                          className={cn("h-full rounded-full", barColor)}
                          initial={{ width: 0 }}
                          animate={{ width: `${Math.max(4, acc)}%` }}
                          transition={{ duration: 0.55, delay: idx * 0.05 }}
                        />
                      </div>
                      <span className="text-[10px] font-semibold text-muted-foreground">
                        {acc}% acc
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[10.5px] text-muted-foreground">
                      <span>
                        <span className="font-bold text-success-foreground">
                          {sub.right}R
                        </span>{" "}
                        /{" "}
                        <span className="font-bold text-danger-foreground">
                          {sub.wrong}W
                        </span>{" "}
                        · {sub.unattempted} skip
                      </span>
                      <span className="font-mono font-semibold text-foreground">
                        Rank{" "}
                        {sub.subjectRank
                          ? sub.subjectRank.toLocaleString()
                          : "—"}
                      </span>
                    </div>
                  </>
                )}
              </motion.div>
            );
          })}
        </div>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[540px] text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-border bg-surface-muted/40 text-[10.5px] font-semibold text-muted-foreground">
                <th className="px-5 py-2.5">Section</th>
                <th className="px-3 py-2.5 text-center">Att. / Skip</th>
                <th className="px-3 py-2.5 text-center">R / W</th>
                <th className="px-3 py-2.5">Accuracy</th>
                <th className="px-3 py-2.5 text-right">
                  Marks (/{sectionMax.toFixed(0)})
                </th>
                <th className="px-5 py-2.5 text-right">Rank</th>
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
                      <td className="px-5 py-3">
                        <p className="font-bold text-foreground">
                          {resolveLabel(sub.subject)}
                        </p>
                        <div className="mt-1 flex items-center gap-1.5 text-[10.5px] font-medium text-accent-text">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          Loading section…
                        </div>
                      </td>
                      <td className="px-3 py-3 text-center text-muted-foreground">
                        —
                      </td>
                      <td className="px-3 py-3 text-center text-muted-foreground">
                        —
                      </td>
                      <td className="px-3 py-3">
                        <div className="h-2 w-28 animate-pulse rounded-full bg-surface-hover" />
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-muted-foreground">
                        …
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-muted-foreground">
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
                    <td className="px-5 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="font-bold text-foreground"
                          title={subjectLabels?.[sub.subject] ?? sub.subject}
                        >
                          {resolveLabel(sub.subject)}
                        </span>
                        {isFocus && (
                          <Badge variant="reach" className="text-[9.5px]">
                            Focus area
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3.5 text-center font-mono text-[11px] text-muted-foreground">
                      <span className="font-semibold text-foreground">
                        {sub.attempted}
                      </span>{" "}
                      / {sub.unattempted}
                    </td>
                    <td className="px-3 py-3.5 text-center font-mono text-xs font-bold">
                      <span className="text-success-foreground">
                        {sub.right}
                      </span>
                      <span className="mx-1 text-muted-foreground">/</span>
                      <span className="text-danger-foreground">
                        {sub.wrong}
                      </span>
                    </td>
                    <td className="px-3 py-3.5">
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
                    <td className="px-3 py-3.5 text-right font-mono text-xs font-extrabold text-foreground">
                      {marksNum.toFixed(2)}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs font-extrabold">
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
              <tr className="border-t border-border bg-surface-muted/50 text-xs font-bold">
                <td className="px-5 py-3 text-foreground">Total</td>
                <td className="px-3 py-3 text-center font-mono text-[11px] text-muted-foreground">
                  <span className="text-foreground">{totals.attempted}</span> /{" "}
                  {totals.unattempted}
                </td>
                <td className="px-3 py-3 text-center font-mono">
                  <span className="text-foreground">{totals.right}</span>
                  <span className="mx-1 text-muted-foreground">/</span>
                  <span className="text-muted-foreground">{totals.wrong}</span>
                </td>
                <td className="px-3 py-3 font-mono text-foreground">
                  {totalAcc}% acc
                </td>
                <td className="px-3 py-3 text-right font-mono text-foreground">
                  {totals.marks.toFixed(2)}
                  {maxMarks ? (
                    <span className="ml-1 font-normal text-muted-foreground">
                      /{Number(maxMarks).toFixed(0)}
                    </span>
                  ) : null}
                </td>
                <td className="px-5 py-3 text-right font-mono text-foreground">
                  {overallRank ? `#${overallRank.toLocaleString()}` : "—"}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      <div className="relative space-y-2 border-t border-border/60 px-5 py-3">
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
