"use client";

import { VERTICAL_CATEGORIES, type VerticalCategory } from "@repo/shared";
import { AlertCircle, Calculator, Send } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { parseAsStringLiteral, useQueryState, useQueryStates } from "nuqs";
import { useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { type CutoffPreferenceItem, useLiveScorecard } from "@/lib/public-api";
import { useDiagnosticsStore } from "@/stores/diagnostics-store";
import { CutoffSimulator } from "./cutoff-simulator";
import { QuestionDiffTable } from "./question-diff-table";
import { ScorecardActions } from "./scorecard-actions";
import {
  NavyDistributionHistogramCard,
  NavyShiftDifficultyCard,
  NavySubjectComparisonCard,
} from "./scorecard-analytics-cards";
import { scorecardFilterParsers } from "./scorecard-filters";
import {
  CandidateDetailsCard,
  RankBreakdownCard,
  ScorecardBreadcrumb,
  ScoreHeroCard,
} from "./scorecard-hero-cards";
import { SubjectBreakdown } from "./subject-breakdown";
import { TopRankersTable } from "./top-rankers-table";
import { WhatIfPanel } from "./what-if-panel";

export function ScorecardView({ scorecardId }: { scorecardId?: string }) {
  const activeSubmission = useDiagnosticsStore((s) => s.activeSubmission);
  const resolvedId = scorecardId ?? activeSubmission?.submissionId ?? "";

  const [filters] = useQueryStates(scorecardFilterParsers);
  const [histCategory, setHistCategory] = useQueryState(
    "histCat",
    parseAsStringLiteral(["ALL", ...VERTICAL_CATEGORIES] as const).withDefault(
      "ALL",
    ),
  );

  const { data, isLoading, isError, error } = useLiveScorecard(resolvedId, {
    view: filters.view,
    histCat: histCategory,
  });

  const vacancyCatalog: CutoffPreferenceItem[] = useMemo(() => {
    if (!data) return [];
    return data.vacancies
      .filter((v) => v.cutoffLow && v.cutoffMid && v.cutoffHigh)
      .map((v) => ({
        id: v.id,
        label: `${v.postName} (${v.regionCode} · ${v.verticalCategory})`,
        group: v.postCode,
        vacancies: v.vacancies,
        cutoffLow: v.cutoffLow as string,
        cutoffMid: v.cutoffMid as string,
        cutoffHigh: v.cutoffHigh as string,
      }));
  }, [data]);

  const filteredRankers = useMemo(() => {
    if (!data) return [];
    return data.topRankers.filter((row) => {
      if (filters.shift !== "ALL" && row.shiftKey !== filters.shift) {
        return false;
      }
      if (histCategory !== "ALL" && row.verticalCategory !== histCategory) {
        return false;
      }
      if (filters.region !== "ALL" && row.regionCode !== filters.region) {
        return false;
      }
      if (
        filters.language !== "ALL" &&
        row.paperLanguage !== filters.language
      ) {
        return false;
      }
      if (
        filters.horizontal !== "NONE" &&
        row.horizontalCategory !== filters.horizontal
      ) {
        return false;
      }
      if (filters.gender !== "NONE" && row.gender !== filters.gender) {
        return false;
      }
      return true;
    });
  }, [
    data,
    filters.shift,
    histCategory,
    filters.region,
    filters.language,
    filters.horizontal,
    filters.gender,
  ]);

  if (!resolvedId) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="rounded-2xl border border-border bg-surface p-8 shadow-xs">
          <h1 className="text-lg font-bold text-foreground">
            No Scorecard Selected
          </h1>
          <p className="mt-2 text-xs text-muted-foreground">
            Submit an official response-sheet URL or saved HTML file, or log in
            with your Roll Number to load a real scorecard from PostgreSQL.
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
          >
            Browse Active Exams
          </Link>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center text-sm text-muted-foreground">
        Loading live scorecard from database...
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="rounded-2xl border border-border bg-surface p-8 shadow-xs">
          <h1 className="text-lg font-bold text-foreground">
            Scorecard Not Found
          </h1>
          <p className="mt-2 text-xs text-muted-foreground">
            {error instanceof Error
              ? error.message
              : "Could not load this scorecard ID."}
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
          >
            Back to Home
          </Link>
        </div>
      </div>
    );
  }

  const { submission, examCycle, ranks, averages } = data;
  const activeScore =
    filters.view === "normalized"
      ? (submission.normalizedScore ?? submission.score.rawScore)
      : submission.score.rawScore;

  const flaggedObjections = data.objections.filter(
    (item) => item.priority === "HIGH_OBJECTION_PRIORITY",
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:px-6 sm:py-8"
    >
      <ScorecardBreadcrumb
        examName={examCycle.name}
        examSlug={examCycle.slug}
      />

      <CandidateDetailsCard
        metadata={submission.metadata}
        category={submission.verticalCategory}
        horizontal={submission.horizontalCategory}
        gender={submission.gender}
        regionCode={submission.regionCode || "—"}
        language={submission.paperLanguage}
        isPreview={false}
        isQuarantined={submission.isQuarantined}
        parserProfileVersion={submission.parserProfileVersion}
      />

      <ScoreHeroCard
        metadata={submission.metadata}
        score={submission.score}
        maxMarks={examCycle.markingScheme.maxMarks}
        category={submission.verticalCategory}
      />

      <RankBreakdownCard
        rawScore={submission.score.rawScore}
        ranks={ranks}
        averages={averages}
      />

      <WhatIfPanel
        score={submission.score}
        rightMarks={examCycle.markingScheme.rightMarks}
        wrongMarks={examCycle.markingScheme.wrongMarks}
      />

      <SubjectBreakdown
        subjects={submission.subjectBreakdown}
        bonusMarks={submission.score.bonusMarks}
        bonusIncludedInTotal={submission.score.bonusIncludedInTotal}
        actions={
          <ScorecardActions
            submission={{
              submissionId: submission.submissionId,
              quarantineId: null,
              isQuarantined: submission.isQuarantined,
              quarantineReasons: [],
              metadata: submission.metadata,
              score: submission.score,
              subjectBreakdown: submission.subjectBreakdown,
              parserProfileVersion: submission.parserProfileVersion,
            }}
          />
        }
      />

      <div className="overflow-hidden rounded-xl border border-sky-200 bg-sky-50/70 p-4 text-center dark:border-sky-900/60 dark:bg-sky-950/30">
        <p className="text-xs font-bold text-slate-900 dark:text-sky-100">
          Join @Rankmitra for shift-wise PDF analysis, cutoff updates &amp;
          verified wrong-question alerts
        </p>
        <a
          href="https://t.me/Rankmitra"
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-flex w-full max-w-md items-center justify-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-sky-600"
        >
          <Send className="h-3.5 w-3.5" />
          Join @Rankmitra Channel
        </a>
      </div>

      {/* Wrong-Question Detector */}
      <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--navy)] px-5 py-3 text-white">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-amber-300" />
            <h2 className="text-xs font-bold">
              High Objection Priority (Wrong-Question Detector)
            </h2>
          </div>
          {examCycle.challengeFeeInr !== null && (
            <span className="text-[11px] text-blue-100 tabular-nums">
              Challenge Fee: ₹{examCycle.challengeFeeInr}
            </span>
          )}
        </div>

        <div className="space-y-2.5 p-5 text-xs">
          {flaggedObjections.length === 0 ? (
            <p className="py-4 text-center text-muted-foreground">
              No questions currently meet the high-confidence objection
              consensus threshold for this shift.
            </p>
          ) : (
            flaggedObjections.map((item) => (
              <div
                key={item.questionId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 dark:border-amber-900/60 dark:bg-amber-950/35"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-foreground">
                      {item.questionId}
                    </span>
                    <Badge variant="warning">High Objection Priority</Badge>
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                    Top cohort consensus:{" "}
                    <strong>{item.leadingRivalSharePct}%</strong> picked option{" "}
                    <span className="font-mono">{item.leadingRivalKey}</span> (
                    {item.leadMultiple ?? "—"}× lead, {item.topCohortAttempts}{" "}
                    attempts)
                  </p>
                </div>
                {item.challengeFeeInr !== null && (
                  <Badge variant="neutral">₹{item.challengeFeeInr}</Badge>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      <QuestionDiffTable rows={data.questionDiffs} />

      {/* Normalised Score & Stage Card */}
      <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-muted/60 px-5 py-3">
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-rose-500" />
            <h2 className="text-xs font-bold text-foreground">
              Normalised Score &amp; Snapshot Stage
            </h2>
          </div>
          <Badge variant="neutral">{submission.snapshotStage}</Badge>
        </div>

        <div className="space-y-3 p-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-border bg-background p-3 text-center">
              <p className="text-[10px] font-medium text-muted-foreground">
                Raw Score
              </p>
              <p className="mt-0.5 font-mono text-base font-extrabold tabular-nums">
                {submission.score.rawScore}
              </p>
            </div>
            <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 text-center dark:border-blue-900/60 dark:bg-blue-950/40">
              <p className="text-[10px] font-semibold text-blue-700 dark:text-blue-300">
                Normalized Score
              </p>
              <p className="mt-0.5 font-mono text-base font-extrabold text-blue-700 tabular-nums dark:text-blue-300">
                {submission.normalizedScore ?? "Not published"}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-background p-3 text-center">
              <p className="text-[10px] font-medium text-muted-foreground">
                Diff vs Previous Key
              </p>
              <p className="mt-0.5 font-mono text-base font-extrabold tabular-nums">
                {submission.scoreDiffFromPrevious ?? "—"}
              </p>
            </div>
          </div>

          {submission.rankMetrics && (
            <div className="rounded-lg border border-border bg-surface-muted/40 px-3.5 py-2.5 text-[11px] text-muted-foreground tabular-nums">
              <strong className="text-foreground">Tie-Breaker:</strong>{" "}
              shared_score_rank:{" "}
              <span className="font-mono font-bold">
                {submission.rankMetrics.sharedScoreRank ?? "—"}
              </span>{" "}
              &bull; tie_broken_rank:{" "}
              <span className="font-mono font-bold">
                {submission.rankMetrics.tieBrokenRank ?? "—"}
              </span>{" "}
              &bull; deciding_rule:{" "}
              <span className="font-mono font-bold text-foreground">
                {submission.rankMetrics.decidingRule ?? "—"}
              </span>
            </div>
          )}
        </div>
      </section>

      <NavyDistributionHistogramCard
        buckets={data.histogram.buckets}
        stepSize={data.histogram.stepSize}
        totalCandidates={data.histogram.totalCandidates}
        userScore={activeScore}
        activeCategory={histCategory}
        onCategoryChange={(cat: "ALL" | VerticalCategory) =>
          void setHistCategory(cat)
        }
      />

      <NavySubjectComparisonCard
        subjects={submission.subjectBreakdown}
        subjectAverages={data.subjectAverages}
        maxPerSubject={Math.max(
          1,
          Number(examCycle.markingScheme.maxMarks) /
            Math.max(1, submission.subjectBreakdown.length),
        )}
      />

      <NavyShiftDifficultyCard
        shifts={data.shifts}
        userShiftKey={submission.shiftKey}
      />

      <CutoffSimulator candidateScore={activeScore} catalog={vacancyCatalog} />

      <TopRankersTable rows={filteredRankers} view={filters.view} />
    </motion.div>
  );
}
