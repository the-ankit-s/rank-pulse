"use client";

import type { MeSubmissionSummaryDto } from "@repo/shared";
import {
  ArrowUpRight,
  GitCompareArrows,
  Share2,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useMemo } from "react";
import { toast } from "sonner";
import { cn, interactivePressClass } from "@/lib/utils";

function formatScore(val: string | number | null): string {
  if (val === null || val === undefined) return "—";
  const num = Number(val);
  if (!Number.isFinite(num)) return String(val);
  return num.toFixed(2).replace(/\.00$/, "");
}

function formatSigned(val: number): string {
  const fixed = val.toFixed(2).replace(/\.00$/, "");
  return val > 0 ? `+${fixed}` : fixed;
}

const RING_RADIUS = 44;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function ProfileInsightsPanel({
  submissions,
}: {
  submissions: MeSubmissionSummaryDto[];
}) {
  const data = useMemo(() => {
    const withPercentile = submissions
      .filter((s) => s.overallPercentile !== null)
      .map((s) => ({ sub: s, pct: Number(s.overallPercentile) }))
      .filter((x) => Number.isFinite(x.pct))
      .sort((a, b) => b.pct - a.pct);

    const spotlight = withPercentile[0]?.sub ?? submissions[0] ?? null;
    const spotlightPct =
      withPercentile[0]?.pct ??
      (spotlight?.accuracyPct ? Number(spotlight.accuracyPct) : 0);
    const hasPercentile = Boolean(withPercentile[0]);

    let totalRight = 0;
    let totalWrong = 0;
    let totalSkipped = 0;
    for (const s of submissions) {
      totalRight += s.rightCount ?? 0;
      totalWrong += s.wrongCount ?? 0;
      totalSkipped += s.unattemptedCount ?? 0;
    }
    const attempts = totalRight + totalWrong;
    const totalQuestions = attempts + totalSkipped;
    const accuracy = attempts > 0 ? (totalRight / attempts) * 100 : null;

    const latestWithSubjects =
      submissions.find((s) => s.strongestSubject || s.weakestSubject) ?? null;

    return {
      spotlight,
      spotlightPct: Math.max(0, Math.min(100, spotlightPct)),
      hasPercentile,
      totalRight,
      totalWrong,
      totalSkipped,
      totalQuestions,
      accuracy,
      latestWithSubjects,
    };
  }, [submissions]);

  if (!data.spotlight) return null;

  const sp = data.spotlight;
  const strokeOffset =
    RING_CIRCUMFERENCE - (data.spotlightPct / 100) * RING_CIRCUMFERENCE;
  const deltaNum =
    sp.deltaVsOverallAvg !== null ? Number(sp.deltaVsOverallAvg) : null;

  const rightPct =
    data.totalQuestions > 0 ? (data.totalRight / data.totalQuestions) * 100 : 0;
  const wrongPct =
    data.totalQuestions > 0 ? (data.totalWrong / data.totalQuestions) * 100 : 0;
  const skipPct = Math.max(0, 100 - rightPct - wrongPct);

  const bestDelta = data.latestWithSubjects?.strongestSubject
    ? Number(data.latestWithSubjects.strongestSubject.delta)
    : 0;
  const worstDelta = data.latestWithSubjects?.weakestSubject
    ? Number(data.latestWithSubjects.weakestSubject.delta)
    : 0;
  const maxAbsDelta = Math.max(1, Math.abs(bestDelta), Math.abs(worstDelta));

  const shareSpotlight = async () => {
    if (!sp.shareToken) return;
    const url = `${window.location.origin}/s/${sp.shareToken}`;
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: `${sp.examCycleName} Preview`,
          url,
        });
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Privacy-safe share link copied!");
    } catch {
      toast.error("Could not copy link");
    }
  };

  return (
    <section className="grid gap-3.5 lg:grid-cols-12">
      {/* Left: Single Eye-Catching Deep-Indigo Spotlight Card */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-brand-bar via-brand-bar-end to-accent p-5 text-on-solid shadow-sm sm:p-6 lg:col-span-7"
      >
        {/* Soft ambient depth */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-16 h-56 w-56 rounded-full bg-on-solid/12 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-8 h-48 w-48 rounded-full bg-success/20 blur-3xl"
        />

        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-on-solid/75 uppercase">
              <span className="h-1.5 w-1.5 rounded-full bg-success" />
              {data.hasPercentile ? "Best Standing" : "Latest Exam"}
            </div>
            <h2 className="line-clamp-2 text-lg leading-snug font-extrabold tracking-tight text-on-solid sm:text-xl">
              {sp.examCycleName}
            </h2>
            <p className="truncate text-xs text-on-solid/80 tabular-nums">
              {sp.shiftKey.replace("|", " · ")} · {sp.verticalCategory}
            </p>

            {/* Primary numbers row */}
            <div className="flex flex-wrap items-end gap-x-7 gap-y-3 pt-2.5">
              <div>
                <div className="mb-1 text-[10px] font-semibold tracking-wide text-on-solid/65 uppercase">
                  Raw Score
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-2xl leading-none font-extrabold text-on-solid tabular-nums">
                    {formatScore(sp.rawScore)}
                  </span>
                  {deltaNum !== null && Number.isFinite(deltaNum) && (
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums",
                        deltaNum >= 0
                          ? "bg-success/25 text-on-solid ring-1 ring-success/40"
                          : "bg-on-solid/14 text-on-solid/90",
                      )}
                    >
                      {formatSigned(deltaNum)} avg
                    </span>
                  )}
                </div>
              </div>

              {sp.overallRank && (
                <div>
                  <div className="mb-1 text-[10px] font-semibold tracking-wide text-on-solid/65 uppercase">
                    Overall Rank
                  </div>
                  <div className="font-mono text-2xl leading-none font-extrabold text-on-solid tabular-nums">
                    #{sp.overallRank}
                    <span className="ml-0.5 text-sm font-medium text-on-solid/60">
                      /{sp.overallTotal}
                    </span>
                  </div>
                </div>
              )}

              {sp.shiftRank && (
                <div>
                  <div className="mb-1 text-[10px] font-semibold tracking-wide text-on-solid/65 uppercase">
                    Shift Rank
                  </div>
                  <div className="font-mono text-2xl leading-none font-extrabold text-on-solid tabular-nums">
                    #{sp.shiftRank}
                    <span className="ml-0.5 text-sm font-medium text-on-solid/60">
                      /{sp.shiftTotal}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Animated SVG Percentile Ring */}
          <div className="relative flex h-[112px] w-[112px] shrink-0 items-center justify-center self-start sm:self-center">
            <svg
              viewBox="0 0 112 112"
              className="h-full w-full -rotate-90"
              aria-hidden="true"
            >
              <circle
                cx="56"
                cy="56"
                r={RING_RADIUS}
                fill="none"
                stroke="currentColor"
                strokeWidth="7"
                className="text-on-solid/14"
              />
              <motion.circle
                cx="56"
                cy="56"
                r={RING_RADIUS}
                fill="none"
                stroke="currentColor"
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                initial={{ strokeDashoffset: RING_CIRCUMFERENCE }}
                animate={{ strokeDashoffset: strokeOffset }}
                transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
                className="text-success"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-mono text-xl leading-none font-extrabold text-on-solid tabular-nums">
                {data.spotlightPct.toFixed(data.hasPercentile ? 1 : 0)}%
              </span>
              <span className="mt-0.5 text-[9.5px] font-semibold tracking-wide text-on-solid/75 uppercase">
                {data.hasPercentile ? "Percentile" : "Accuracy"}
              </span>
            </div>
          </div>
        </div>

        {/* Crisp Action Row */}
        <div className="relative mt-5 flex flex-wrap items-center gap-2">
          <Link
            href={`/scorecard/${sp.id}`}
            className={cn(
              "inline-flex h-8.5 items-center gap-1.5 rounded-lg bg-on-solid px-3.5 text-xs font-bold text-brand-bar shadow-xs transition-opacity hover:opacity-92",
              interactivePressClass,
            )}
          >
            Open Scorecard
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
          {sp.shareToken && (
            <>
              <button
                type="button"
                onClick={() => void shareSpotlight()}
                className={cn(
                  "inline-flex h-8.5 items-center gap-1.5 rounded-lg bg-on-solid/15 px-3 text-xs font-semibold text-on-solid ring-1 ring-on-solid/20 backdrop-blur-xs transition-colors hover:bg-on-solid/25",
                  interactivePressClass,
                )}
              >
                <Share2 className="h-3.5 w-3.5" />
                Share
              </button>
              <Link
                href={`/compare?t=${encodeURIComponent(sp.shareToken)}`}
                className={cn(
                  "inline-flex h-8.5 items-center gap-1.5 rounded-lg bg-on-solid/15 px-3 text-xs font-semibold text-on-solid ring-1 ring-on-solid/20 backdrop-blur-xs transition-colors hover:bg-on-solid/25",
                  interactivePressClass,
                )}
              >
                <GitCompareArrows className="h-3.5 w-3.5" />
                Compare
              </Link>
            </>
          )}
        </div>
      </motion.div>

      {/* Right Stack: Calm Minimal Stat Cards */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:col-span-5 lg:grid-cols-1">
        {/* Accuracy & Attempts */}
        <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-5 shadow-xs">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-semibold text-muted-foreground">
              Attempt Accuracy
            </span>
            <span className="font-mono text-xl leading-none font-extrabold text-foreground tabular-nums">
              {data.accuracy !== null ? `${data.accuracy.toFixed(1)}%` : "—"}
            </span>
          </div>

          <div
            className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-surface-muted"
            role="img"
            aria-label={`Right ${rightPct.toFixed(0)}%, Wrong ${wrongPct.toFixed(0)}%, Skipped ${skipPct.toFixed(0)}%`}
          >
            {rightPct > 0 && (
              <div
                className="h-full bg-success transition-all"
                style={{ width: `${rightPct}%` }}
              />
            )}
            {wrongPct > 0 && (
              <div
                className="h-full bg-danger transition-all"
                style={{ width: `${wrongPct}%` }}
              />
            )}
            {skipPct > 0 && (
              <div
                className="h-full bg-muted-foreground/25 transition-all"
                style={{ width: `${skipPct}%` }}
              />
            )}
          </div>

          <div className="mt-2.5 flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-success" />
              <strong className="font-mono text-foreground">
                {data.totalRight}
              </strong>{" "}
              Right
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-danger" />
              <strong className="font-mono text-foreground">
                {data.totalWrong}
              </strong>{" "}
              Wrong
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-muted-foreground/35" />
              <strong className="font-mono text-foreground">
                {data.totalSkipped}
              </strong>{" "}
              Skip
            </span>
          </div>
        </div>

        {/* Section Edge */}
        <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-muted-foreground">
              Section Edge
            </span>
            {data.latestWithSubjects && (
              <span className="truncate text-[10.5px] text-muted-foreground/80">
                vs cohort avg
              </span>
            )}
          </div>

          {data.latestWithSubjects ? (
            <div className="mt-3 space-y-2.5 text-xs">
              {data.latestWithSubjects.strongestSubject && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-semibold text-foreground">
                      <TrendingUp className="h-3.5 w-3.5 shrink-0 text-success" />
                      <span className="truncate">
                        {data.latestWithSubjects.strongestSubject.label}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[11px] font-bold text-success-foreground tabular-nums">
                      {formatSigned(bestDelta)}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-surface-muted">
                    <div
                      className="h-full rounded-full bg-success"
                      style={{
                        width: `${Math.max(12, Math.round((Math.abs(bestDelta) / maxAbsDelta) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              )}
              {data.latestWithSubjects.weakestSubject && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-semibold text-foreground">
                      <TrendingDown className="h-3.5 w-3.5 shrink-0 text-danger" />
                      <span className="truncate">
                        {data.latestWithSubjects.weakestSubject.label}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[11px] font-bold text-danger-foreground tabular-nums">
                      {formatSigned(worstDelta)}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-surface-muted">
                    <div
                      className="h-full rounded-full bg-danger"
                      style={{
                        width: `${Math.max(12, Math.round((Math.abs(worstDelta) / maxAbsDelta) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          ) : (
            <p className="mt-2.5 text-xs text-muted-foreground">
              Unlocks once cohort averages build for your exam.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
