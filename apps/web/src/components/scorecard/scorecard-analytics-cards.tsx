"use client";

import {
  type ShiftDifficultyRow,
  type SubjectScore,
  VERTICAL_CATEGORIES,
  type VerticalCategory,
} from "@repo/shared";
import { BarChart3, Layers3, TrendingUp } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

const CATEGORY_PILLS: ("ALL" | VerticalCategory)[] = [
  "ALL",
  ...VERTICAL_CATEGORIES,
];

export function NavyDistributionHistogramCard({
  buckets,
  stepSize,
  totalCandidates,
  userScore,
  activeCategory,
  onCategoryChange,
}: {
  buckets: { start: number; count: number }[];
  stepSize: number;
  totalCandidates: number;
  userScore: string;
  activeCategory: string;
  onCategoryChange: (cat: "ALL" | VerticalCategory) => void;
}) {
  const numericUserScore = Number(userScore) || 0;
  const userBucket = Math.floor(numericUserScore / stepSize) * stepSize;
  const [selectedStart, setSelectedStart] = useState<number | null>(null);
  const activeStart = selectedStart ?? userBucket;

  const maxCount = Math.max(1, ...buckets.map((b) => b.count));
  const exactBucketCount =
    buckets.find((b) => b.start === activeStart)?.count ?? 0;
  const atOrAbove = buckets
    .filter((b) => b.start >= activeStart)
    .reduce((acc, b) => acc + b.count, 0);
  const below = Math.max(0, totalCandidates - atOrAbove);

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--navy)] px-5 py-3 text-white">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-sky-300" />
          <h2 className="text-xs font-bold">Candidates On Each Mark</h2>
        </div>
        <span className="text-[11px] text-blue-100 tabular-nums">
          Based On {totalCandidates.toLocaleString()} Candidates
        </span>
      </div>

      <div className="space-y-4 p-5">
        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORY_PILLS.map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => onCategoryChange(cat)}
                className={cn(
                  "rounded-md border px-2.5 py-1 text-[11px] font-bold transition-colors",
                  active
                    ? "border-slate-900 bg-slate-900 text-white dark:border-blue-500 dark:bg-blue-600"
                    : "border-border bg-background text-muted-foreground hover:bg-surface-muted",
                )}
              >
                {cat}
              </button>
            );
          })}
        </div>

        <div className="grid gap-2.5 sm:grid-cols-3">
          <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 text-center dark:border-blue-900/60 dark:bg-blue-950/40">
            <p className="text-[10px] font-semibold text-blue-700 dark:text-blue-300">
              Marks {activeStart} – {activeStart + stepSize}
            </p>
            <p className="mt-0.5 font-mono text-lg font-extrabold text-blue-700 tabular-nums dark:text-blue-300">
              {exactBucketCount}
            </p>
            <p className="text-[10px] text-muted-foreground">Candidates</p>
          </div>
          <div className="rounded-lg border border-border bg-background p-3 text-center">
            <p className="text-[10px] font-semibold text-muted-foreground">
              Marks {activeStart} Or More
            </p>
            <p className="mt-0.5 font-mono text-lg font-extrabold text-foreground tabular-nums">
              {atOrAbove}
            </p>
            <p className="text-[10px] text-muted-foreground">
              {totalCandidates > 0
                ? `Top ${((atOrAbove / totalCandidates) * 100).toFixed(1)}%`
                : "—"}
            </p>
          </div>
          <div className="rounded-lg border border-border bg-background p-3 text-center">
            <p className="text-[10px] font-semibold text-muted-foreground">
              Below {activeStart} Marks
            </p>
            <p className="mt-0.5 font-mono text-lg font-extrabold text-foreground tabular-nums">
              {below}
            </p>
            <p className="text-[10px] text-muted-foreground">Candidates</p>
          </div>
        </div>

        {buckets.length === 0 ? (
          <div className="rounded-lg border border-border bg-slate-50/70 py-8 text-center text-xs text-muted-foreground dark:bg-slate-900/40">
            No candidates in this category filter yet.
          </div>
        ) : (
          <div className="flex h-36 items-end gap-1 rounded-lg border border-border bg-slate-50/70 px-3 pt-4 pb-1 dark:bg-slate-900/40">
            {buckets.map((b) => {
              const heightPct = Math.max(8, (b.count / maxCount) * 100);
              const isUser = b.start === userBucket;
              const isSelected = b.start === activeStart;
              return (
                <button
                  key={b.start}
                  type="button"
                  onClick={() => setSelectedStart(b.start)}
                  title={`${b.start}–${b.start + stepSize}: ${b.count} candidate(s)`}
                  className={cn(
                    "flex-1 rounded-t-xs transition-all",
                    isUser
                      ? "bg-emerald-600"
                      : isSelected
                        ? "bg-blue-600"
                        : "bg-sky-300/90 hover:bg-blue-400 dark:bg-sky-500/50",
                  )}
                  style={{ height: `${heightPct}%` }}
                />
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted-foreground">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-sky-300" /> Candidates
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" /> Selected
              Marks
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" /> Your
              Marks ({numericUserScore.toFixed(2)})
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSelectedStart(userBucket)}
            className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300"
          >
            Go To My Marks ({numericUserScore.toFixed(2)})
          </button>
        </div>
      </div>
    </section>
  );
}

export function NavySubjectComparisonCard({
  subjects,
  subjectAverages,
  maxPerSubject,
}: {
  subjects: SubjectScore[];
  subjectAverages: Record<string, string | null>;
  maxPerSubject: number;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--navy)] px-5 py-3 text-white">
        <div className="flex items-center gap-2">
          <Layers3 className="h-4 w-4 text-sky-300" />
          <h2 className="text-xs font-bold">Subject Wise Comparison</h2>
        </div>
        <span className="text-[11px] text-blue-100">
          You vs Live Database Average
        </span>
      </div>

      <div className="divide-y divide-border p-5">
        {subjects.map((sub) => {
          const scoreVal = Number(sub.marks) || 0;
          const rawAvg = subjectAverages[sub.subject];
          const avgVal =
            rawAvg !== null && rawAvg !== undefined ? Number(rawAvg) : null;
          const delta = avgVal !== null ? scoreVal - avgVal : null;
          const above = delta === null || delta >= 0;
          const denom = Math.max(1, maxPerSubject);
          const scorePct = Math.max(0, Math.min(100, (scoreVal / denom) * 100));
          const avgPct =
            avgVal !== null
              ? Math.max(0, Math.min(100, (avgVal / denom) * 100))
              : null;

          return (
            <div key={sub.subject} className="py-3.5 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-foreground">{sub.subject}</span>
                <div className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums">
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 font-bold",
                      above
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : "bg-rose-500/15 text-rose-700 dark:text-rose-300",
                    )}
                  >
                    You {scoreVal.toFixed(2)}
                  </span>
                  {delta !== null && (
                    <span
                      className={cn(
                        "font-bold",
                        above ? "text-emerald-600" : "text-rose-600",
                      )}
                    >
                      {above ? `+${delta.toFixed(2)}` : delta.toFixed(2)}
                    </span>
                  )}
                </div>
              </div>

              <div className="relative mt-2 h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className={cn(
                    "h-full rounded-full transition-all",
                    above ? "bg-emerald-600" : "bg-rose-500",
                  )}
                  style={{ width: `${scorePct}%` }}
                />
                {avgPct !== null && (
                  <span
                    className="absolute -top-1 h-4.5 w-0.5 bg-slate-900 dark:bg-white"
                    style={{ left: `${avgPct}%` }}
                    title={`Live Avg: ${avgVal?.toFixed(2)}`}
                  />
                )}
              </div>

              <div className="mt-1 flex items-center justify-between text-[10px] text-muted-foreground tabular-nums">
                <span>
                  Right: {sub.right} · Wrong: {sub.wrong}
                </span>
                <span>Avg {avgVal !== null ? avgVal.toFixed(2) : "—"}</span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function NavyShiftDifficultyCard({
  shifts,
  userShiftKey,
}: {
  shifts: ShiftDifficultyRow[];
  userShiftKey: string;
}) {
  const userShift = shifts.find((s) => s.shiftKey === userShiftKey);
  const hardest = shifts[0];
  const easiest = shifts[shifts.length - 1];
  const means = shifts.map((s) => Number(s.meanRawScore) || 0);
  const minAvg = means.length > 0 ? Math.min(...means) - 5 : 0;
  const maxAvg = means.length > 0 ? Math.max(...means) + 5 : 100;
  const span = Math.max(1, maxAvg - minAvg);

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--navy)] px-5 py-3 text-white">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-sky-300" />
          <h2 className="text-xs font-bold">
            Average Marks &amp; Shift Difficulty
          </h2>
        </div>
        <span className="text-[11px] text-blue-100 tabular-nums">
          {shifts.length} Shift{shifts.length === 1 ? "" : "s"} · Hardest →
          Easiest
        </span>
      </div>

      <div className="space-y-4 p-5">
        {shifts.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">
            Not enough shift data in the database yet.
          </p>
        ) : (
          <>
            <div className="grid gap-2.5 sm:grid-cols-3">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-center dark:border-emerald-900/60 dark:bg-emerald-950/40">
                <p className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                  Your Shift
                </p>
                <p className="mt-0.5 font-mono text-base font-extrabold text-emerald-800 tabular-nums dark:text-emerald-200">
                  {userShift ? Number(userShift.meanRawScore).toFixed(2) : "—"}
                </p>
                <p className="truncate text-[10px] text-muted-foreground">
                  {userShiftKey.replace("|", " · ")}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-background p-3 text-center">
                <p className="text-[10px] font-semibold text-muted-foreground">
                  Hardest Shift
                </p>
                <p className="mt-0.5 font-mono text-base font-extrabold text-foreground tabular-nums">
                  {hardest ? Number(hardest.meanRawScore).toFixed(2) : "—"}
                </p>
                <p className="truncate text-[10px] text-muted-foreground">
                  {hardest ? hardest.shiftKey.replace("|", " · ") : "—"}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-background p-3 text-center">
                <p className="text-[10px] font-semibold text-muted-foreground">
                  Easiest Shift
                </p>
                <p className="mt-0.5 font-mono text-base font-extrabold text-foreground tabular-nums">
                  {easiest ? Number(easiest.meanRawScore).toFixed(2) : "—"}
                </p>
                <p className="truncate text-[10px] text-muted-foreground">
                  {easiest ? easiest.shiftKey.replace("|", " · ") : "—"}
                </p>
              </div>
            </div>

            <div className="flex h-32 items-end gap-2 rounded-lg border border-border bg-slate-50/70 px-3 pt-4 pb-2 dark:bg-slate-900/40">
              {shifts.map((s) => {
                const val = Number(s.meanRawScore) || 0;
                const pct = Math.max(15, ((val - minAvg) / span) * 100);
                const isUser = s.shiftKey === userShiftKey;
                return (
                  <div
                    key={s.shiftKey}
                    className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                  >
                    <div
                      className={cn(
                        "w-full rounded-t-md transition-all",
                        isUser
                          ? "bg-emerald-600"
                          : "bg-sky-300/90 dark:bg-sky-500/50",
                      )}
                      style={{ height: `${pct}%` }}
                      title={`${s.shiftKey}: avg ${val.toFixed(2)} (n=${s.candidateCount})`}
                    />
                    <span className="font-mono text-[9px] text-muted-foreground tabular-nums">
                      {val.toFixed(1)}
                    </span>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
