"use client";

import type { GenericCalcResponse, ParsedStudentMetadata } from "@repo/shared";
import {
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Layers,
  TrendingUp,
  User2,
} from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";

function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function ScorecardBreadcrumb({
  examName,
  examSlug,
}: {
  examName: string;
  examSlug: string;
}) {
  return (
    <Link
      href={`/exam/${examSlug}`}
      className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 shadow-xs transition-colors hover:bg-surface-muted/60"
    >
      <div className="flex items-center gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
          <BarChart3 className="h-4 w-4" />
        </span>
        <div>
          <p className="text-xs font-bold text-foreground">
            {examName} Rank Predictor
          </p>
          <p className="text-[11px] text-muted-foreground">
            Check marks with another answer key
          </p>
        </div>
      </div>
      <ChevronRight className="h-4 w-4 text-muted-foreground" />
    </Link>
  );
}

/**
 * Unstripped Candidate Details card — NEVER masks, redacts, or omits student metadata.
 */
export function CandidateDetailsCard({
  metadata,
  category,
  horizontal,
  gender,
  regionCode,
  language,
  isPreview,
  isQuarantined,
  parserProfileVersion,
}: {
  metadata: ParsedStudentMetadata;
  category: string;
  horizontal: string;
  gender: string;
  regionCode: string;
  language: string;
  isPreview: boolean;
  isQuarantined: boolean;
  parserProfileVersion: number;
}) {
  const rows: [string, string][] = [
    ["Candidate Name", metadata.candidateName],
    ["Roll Number", metadata.rollNumber],
    ["Date of Birth", metadata.dob],
    [
      "Category",
      `${category}${horizontal !== "NONE" ? ` (${horizontal})` : ""}`,
    ],
    ["Exam Date", metadata.examDate],
    ["Exam Time", metadata.examTime],
    ["Venue Name", metadata.venue],
    ["Subject / Exam Name", metadata.examSubject],
    ["State / Zone", regionCode === "ALL" ? "All Regions" : regionCode],
    ["Gender / Language", `${gender} · ${language}`],
  ];

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-muted/60 px-5 py-3">
        <div className="flex items-center gap-2">
          <User2 className="h-4 w-4 text-blue-600" />
          <h2 className="text-xs font-bold text-foreground">
            Candidate Details
          </h2>
        </div>
        <div className="flex items-center gap-1.5">
          {isPreview && <Badge variant="info">Demo Preview</Badge>}
          {isQuarantined && <Badge variant="warning">Quarantined</Badge>}
          <Badge variant="neutral">Parser v{parserProfileVersion}</Badge>
        </div>
      </div>

      <dl className="grid gap-x-6 gap-y-3 p-5 text-xs sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="space-y-0.5">
            <dt className="text-[10px] font-medium text-muted-foreground">
              {label}
            </dt>
            <dd className="font-bold text-foreground break-words tabular-nums">
              {value || "—"}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function ScoreHeroCard({
  metadata,
  score,
  maxMarks,
  category,
}: {
  metadata: ParsedStudentMetadata;
  score: GenericCalcResponse;
  maxMarks: string;
  category: string;
}) {
  const numericRaw = Math.max(0, Number(score.rawScore) || 0);
  const numericMax = Math.max(1, Number(maxMarks) || 100);
  const pct = Math.max(0, Math.min(100, (numericRaw / numericMax) * 100));
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (pct / 100) * circumference;

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
      <div className="flex items-center gap-3 border-b border-border bg-blue-50/60 px-5 py-3.5 dark:bg-blue-950/30">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-xs font-bold text-white">
          {initials(metadata.candidateName)}
        </div>
        <div className="min-w-0">
          <h2 className="truncate text-sm font-extrabold text-foreground">
            {metadata.candidateName}
          </h2>
          <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
            Roll No. {metadata.rollNumber}
          </p>
        </div>
      </div>

      <div className="space-y-5 p-5">
        <div className="flex flex-wrap items-center gap-6">
          {/* Circular SVG Raw-Score Ring */}
          <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
            <svg
              className="h-24 w-24 -rotate-90"
              viewBox="0 0 92 92"
              aria-hidden="true"
            >
              <circle
                cx="46"
                cy="46"
                r={radius}
                strokeWidth="8"
                className="fill-none stroke-slate-200 dark:stroke-slate-700"
              />
              <circle
                cx="46"
                cy="46"
                r={radius}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="fill-none stroke-blue-500 transition-all duration-500"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-[9px] font-bold tracking-wider text-muted-foreground uppercase">
                Score
              </span>
              <span className="font-mono text-base font-extrabold leading-tight text-foreground tabular-nums">
                {Number(score.rawScore).toFixed(2)}
              </span>
              <span className="text-[9px] text-muted-foreground tabular-nums">
                /{Number(maxMarks).toFixed(0)}
              </span>
            </div>
          </div>

          <div className="grid flex-1 gap-3 text-xs sm:grid-cols-3">
            <div className="flex items-start gap-2">
              <Calendar className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
              <div>
                <p className="font-bold text-foreground tabular-nums">
                  {metadata.examDate}
                </p>
                <p className="text-[10px] text-muted-foreground">Exam Date</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
              <div>
                <p className="font-bold text-foreground tabular-nums">
                  {metadata.examTime}
                </p>
                <p className="text-[10px] text-muted-foreground">Exam Time</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Layers className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
              <div>
                <p className="font-bold text-foreground">{category}</p>
                <p className="text-[10px] text-muted-foreground">Category</p>
              </div>
            </div>
          </div>
        </div>

        {/* 4 KPI Tiles: Right / Wrong / Unattempted / Accuracy */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 text-center dark:border-emerald-900/60 dark:bg-emerald-950/40">
            <p className="font-mono text-base font-extrabold text-emerald-700 tabular-nums dark:text-emerald-300">
              {score.rightCount}
            </p>
            <p className="text-[10px] font-semibold text-emerald-700/80 dark:text-emerald-300/80">
              ● Right
            </p>
          </div>
          <div className="rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2.5 text-center dark:border-rose-900/60 dark:bg-rose-950/40">
            <p className="font-mono text-base font-extrabold text-rose-700 tabular-nums dark:text-rose-300">
              {score.wrongCount}
            </p>
            <p className="text-[10px] font-semibold text-rose-700/80 dark:text-rose-300/80">
              ● Wrong
            </p>
          </div>
          <div className="rounded-lg border border-border bg-surface-muted/70 px-3 py-2.5 text-center">
            <p className="font-mono text-base font-extrabold text-foreground tabular-nums">
              {score.unattemptedCount}
            </p>
            <p className="text-[10px] font-semibold text-muted-foreground">
              ● Skipped
            </p>
          </div>
          <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2.5 text-center dark:border-blue-900/60 dark:bg-blue-950/40">
            <p className="font-mono text-base font-extrabold text-blue-700 tabular-nums dark:text-blue-300">
              {Number(score.accuracyPct).toFixed(1)}%
            </p>
            <p className="text-[10px] font-semibold text-blue-700/80 dark:text-blue-300/80">
              Accuracy
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

export function RankBreakdownCard({
  rawScore,
  ranks,
  averages,
}: {
  rawScore: string;
  ranks: {
    overall: { rank: number; total: number; percentile: string };
    shift: { rank: number; total: number; percentile: string };
    category: { rank: number; total: number; percentile: string };
    shiftGender: { rank: number; total: number; percentile: string };
    categoryGender: { rank: number; total: number; percentile: string };
  };
  averages: {
    all: { avg: string | null; delta: string | null };
    shift: { avg: string | null; delta: string | null };
    category: { avg: string | null; delta: string | null };
  };
}) {
  const rankTiles = [
    { label: "Overall Rank", ...ranks.overall },
    { label: "Shift Rank", ...ranks.shift },
    { label: "Category Rank", ...ranks.category },
    { label: "Shift Rank (Gender)", ...ranks.shiftGender },
    { label: "Category Rank (Gender)", ...ranks.categoryGender },
  ];

  const avgItems = [
    { label: "All Candidates", ...averages.all },
    { label: "Your Shift", ...averages.shift },
    { label: "Your Category", ...averages.category },
  ];

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
      <div className="flex items-center justify-between gap-2 border-b border-border bg-surface-muted/60 px-5 py-3">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-blue-600" />
          <h2 className="text-xs font-bold text-foreground">
            Your Rank Among All Candidates
          </h2>
        </div>
        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
      </div>

      <div className="space-y-4 p-5">
        <div className="grid gap-2.5 sm:grid-cols-3">
          {rankTiles.map((tile) => (
            <div
              key={tile.label}
              className="rounded-lg border border-border bg-background p-3 text-center"
            >
              <p className="text-[10px] font-medium text-muted-foreground">
                {tile.label}
              </p>
              <p className="mt-0.5 font-mono text-base font-extrabold text-foreground tabular-nums">
                {tile.total > 0 ? tile.rank.toLocaleString() : "—"}
                <span className="ml-0.5 text-[10px] font-normal text-muted-foreground">
                  /{tile.total.toLocaleString()}
                </span>
              </p>
              <span className="mt-1 inline-flex rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 tabular-nums dark:text-emerald-300">
                {tile.total > 0
                  ? `${Number(tile.percentile).toFixed(1)}%ile`
                  : "—"}
              </span>
            </div>
          ))}
        </div>

        <div className="space-y-2 border-t border-border pt-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-foreground">
              You vs Average Candidate
            </span>
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold text-blue-700 tabular-nums dark:bg-blue-950/60 dark:text-blue-300">
              Your marks {Number(rawScore).toFixed(2)}
            </span>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3">
            {avgItems.map((item) => {
              const deltaNum = item.delta !== null ? Number(item.delta) : null;
              const positive = deltaNum !== null && deltaNum >= 0;
              return (
                <div
                  key={item.label}
                  className="rounded-lg border border-border bg-surface-muted/40 p-3 text-center"
                >
                  <p className="text-[10px] font-medium text-muted-foreground">
                    {item.label}
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-extrabold text-foreground tabular-nums">
                    {item.avg !== null ? Number(item.avg).toFixed(2) : "—"}
                  </p>
                  <p className="text-[9px] text-muted-foreground">
                    average marks
                  </p>
                  {deltaNum !== null && (
                    <span
                      className={
                        positive
                          ? "mt-1.5 inline-flex rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 tabular-nums dark:text-emerald-300"
                          : "mt-1.5 inline-flex rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-700 tabular-nums dark:text-rose-300"
                      }
                    >
                      {positive
                        ? `↑ +${deltaNum.toFixed(2)}`
                        : `↓ ${deltaNum.toFixed(2)}`}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
