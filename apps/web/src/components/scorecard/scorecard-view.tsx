"use client";

import { motion } from "motion/react";
import { useQueryStates } from "nuqs";
import { useMemo } from "react";
import { getExamCycleConfig } from "@/lib/exam-configs";
import {
  generateSampleQuestionDiffs,
  generateSampleRankers,
  SAMPLE_MARKING_SCHEME,
  SAMPLE_NORMALIZED_BAND,
  SAMPLE_SUBMISSION,
} from "@/lib/sample-scorecard";
import { useDiagnosticsStore } from "@/stores/diagnostics-store";
import { CutoffSimulator } from "./cutoff-simulator";
import { DistributionSlider } from "./distribution-slider";
import { MetadataSummary } from "./metadata-summary";
import { QuestionDiffTable } from "./question-diff-table";
import { ScoreSummaryCard } from "./score-summary-card";
import { ScorecardActions } from "./scorecard-actions";
import { ScorecardFilters, scorecardFilterParsers } from "./scorecard-filters";
import { SubjectBreakdown } from "./subject-breakdown";
import { TopRankersTable } from "./top-rankers-table";
import { WhatIfPanel } from "./what-if-panel";

export function ScorecardView() {
  const activeSubmission = useDiagnosticsStore((s) => s.activeSubmission);
  const activeExamCycleId = useDiagnosticsStore((s) => s.activeExamCycleId);
  const [filters] = useQueryStates(scorecardFilterParsers);

  const isPreview = activeSubmission === null;
  const submission = activeSubmission ?? SAMPLE_SUBMISSION;
  const cycleConfig = activeExamCycleId
    ? getExamCycleConfig(activeExamCycleId)
    : null;

  const allRankers = useMemo(() => generateSampleRankers(500), []);
  const questionDiffs = useMemo(() => generateSampleQuestionDiffs(100), []);

  const filteredRankers = useMemo(() => {
    return allRankers.filter((row) => {
      if (filters.shift !== "ALL" && row.shiftKey !== filters.shift) {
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
    allRankers,
    filters.shift,
    filters.region,
    filters.language,
    filters.horizontal,
    filters.gender,
  ]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          {isPreview
            ? "Showing sample scorecard preview — submit a real URL or .html file from Submit & Calc."
            : "Showing parsed candidate scorecard."}
        </p>
        <ScorecardActions submission={submission} />
      </div>

      <MetadataSummary
        metadata={submission.metadata}
        isPreview={isPreview}
        isQuarantined={submission.isQuarantined}
        parserProfileVersion={submission.parserProfileVersion}
      />

      <ScorecardFilters />

      <ScoreSummaryCard
        score={submission.score}
        normalizedBand={SAMPLE_NORMALIZED_BAND}
        view={filters.view}
      />

      <SubjectBreakdown subjects={submission.subjectBreakdown} />

      <WhatIfPanel
        score={submission.score}
        rightMarks={cycleConfig?.rightMarks ?? SAMPLE_MARKING_SCHEME.rightMarks}
        wrongMarks={cycleConfig?.wrongMarks ?? SAMPLE_MARKING_SCHEME.wrongMarks}
      />

      <DistributionSlider
        rankers={allRankers}
        view={filters.view}
        examCycleId={activeExamCycleId}
        shiftKey={filters.shift}
        verticalCategory={filters.category}
        initialScore={
          filters.view === "normalized"
            ? SAMPLE_NORMALIZED_BAND.mid
            : submission.score.rawScore
        }
      />

      <CutoffSimulator candidateNormalizedMid={SAMPLE_NORMALIZED_BAND.mid} />

      <div className="grid gap-6 lg:grid-cols-2">
        <TopRankersTable rows={filteredRankers} view={filters.view} />
        <QuestionDiffTable rows={questionDiffs} />
      </div>
    </motion.div>
  );
}
