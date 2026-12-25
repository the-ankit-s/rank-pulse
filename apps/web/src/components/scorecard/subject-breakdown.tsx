"use client";

import type { SubjectScore } from "@repo/shared";
import { BarChart3 } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function SubjectBreakdown({
  subjects,
  bonusMarks = "0.00000",
  bonusIncludedInTotal = false,
  actions,
}: {
  subjects: SubjectScore[];
  bonusMarks?: string;
  bonusIncludedInTotal?: boolean;
  actions?: ReactNode;
}) {
  const [mode, setMode] = useState<"detailed" | "simple">("detailed");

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

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-muted/60 px-5 py-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-blue-600" />
          <h2 className="text-xs font-bold text-foreground">
            Subject Wise Marks
          </h2>
        </div>

        <div className="inline-flex rounded-lg border border-border bg-background p-0.5 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => setMode("simple")}
            className={cn(
              "rounded-md px-2.5 py-1 transition-colors",
              mode === "simple"
                ? "bg-slate-900 text-white dark:bg-blue-600"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Simple
          </button>
          <button
            type="button"
            onClick={() => setMode("detailed")}
            className={cn(
              "rounded-md px-2.5 py-1 transition-colors",
              mode === "detailed"
                ? "bg-slate-900 text-white dark:bg-blue-600"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Detailed
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs tabular-nums">
          <thead>
            <tr className="border-b border-border text-[10px] font-semibold text-muted-foreground uppercase">
              <th className="px-5 py-2.5">Subject</th>
              {mode === "detailed" && (
                <>
                  <th className="px-3 py-2.5 text-center">Attempt</th>
                  <th className="px-3 py-2.5 text-center">N/A</th>
                  <th className="px-3 py-2.5 text-center text-emerald-700 dark:text-emerald-400">
                    R
                  </th>
                  <th className="px-3 py-2.5 text-center text-rose-700 dark:text-rose-400">
                    W
                  </th>
                </>
              )}
              <th className="px-3 py-2.5 text-right">Marks</th>
              {mode === "detailed" && (
                <th className="px-5 py-2.5 text-right">Rank</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {subjects.map((sub) => {
              const acc =
                sub.attempted > 0
                  ? Math.round((sub.right / sub.attempted) * 100)
                  : 0;
              return (
                <tr key={sub.subject} className="hover:bg-surface-muted/40">
                  <td className="px-5 py-3">
                    <p className="font-bold text-foreground">{sub.subject}</p>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1.5 w-24 rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-emerald-600"
                          style={{ width: `${acc}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                        {acc}% acc.
                      </span>
                    </div>
                  </td>
                  {mode === "detailed" && (
                    <>
                      <td className="px-3 py-3 text-center font-mono">
                        {sub.attempted}
                      </td>
                      <td className="px-3 py-3 text-center font-mono text-muted-foreground">
                        {sub.unattempted}
                      </td>
                      <td className="px-3 py-3 text-center font-mono font-bold text-emerald-700 dark:text-emerald-400">
                        {sub.right}
                      </td>
                      <td className="px-3 py-3 text-center font-mono font-bold text-rose-700 dark:text-rose-400">
                        {sub.wrong}
                      </td>
                    </>
                  )}
                  <td className="px-3 py-3 text-right font-mono font-extrabold text-foreground">
                    {Number(sub.marks).toFixed(2)}
                  </td>
                  {mode === "detailed" && (
                    <td className="px-5 py-3 text-right font-mono text-muted-foreground">
                      {sub.subjectRank ? sub.subjectRank.toLocaleString() : "—"}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-slate-900 text-white dark:bg-slate-800">
              <td className="px-5 py-2.5 font-bold">
                Overall{" "}
                <span className="ml-1.5 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold">
                  {totalAcc}% acc.
                </span>
              </td>
              {mode === "detailed" && (
                <>
                  <td className="px-3 py-2.5 text-center font-mono font-bold">
                    {totals.attempted}
                  </td>
                  <td className="px-3 py-2.5 text-center font-mono">
                    {totals.unattempted}
                  </td>
                  <td className="px-3 py-2.5 text-center font-mono font-bold text-emerald-300">
                    {totals.right}
                  </td>
                  <td className="px-3 py-2.5 text-center font-mono font-bold text-rose-300">
                    {totals.wrong}
                  </td>
                </>
              )}
              <td className="px-3 py-2.5 text-right font-mono font-extrabold">
                {totals.marks.toFixed(2)}
              </td>
              {mode === "detailed" && (
                <td className="px-5 py-2.5 text-right">—</td>
              )}
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2 text-[11px] text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
          <span>
            Bonus Marks:{" "}
            <strong className="font-mono tabular-nums">
              {Number(bonusMarks).toFixed(2)}
            </strong>{" "}
            {bonusIncludedInTotal
              ? "(already included in total score)"
              : "(tracked separately from raw score)"}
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
