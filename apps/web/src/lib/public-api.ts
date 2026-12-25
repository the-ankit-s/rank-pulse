import {
  type CutoffLabel,
  cmpDecimal,
  type ExtraFieldDef,
  type Gender,
  type GenericCalcResponse,
  type HorizontalCategory,
  type MarkingScheme,
  type ObjectionItem,
  type PaperLanguage,
  type ParsedStudentMetadata,
  parseDecimal,
  type QuestionFlipState,
  type RankMetrics,
  type RegionType,
  type ShiftDifficultyRow,
  type SubjectScore,
  type VerticalCategory,
} from "@repo/shared";
import { useQuery } from "@tanstack/react-query";
import { apiHttp } from "./http";

export interface PublicExamCycle {
  id: string;
  slug: string;
  name: string;
  examBody: string;
  regionType: RegionType;
  supportedLanguages: PaperLanguage[];
  markingScheme: MarkingScheme;
  extraFieldsSchema: ExtraFieldDef[];
  challengeFeeInr: number | null;
  status: "DRAFT" | "ACTIVE" | "ARCHIVED";
  examStartAt: string | null;
  examEndAt: string | null;
  rankRefreshAt: string | null;
  activeParserProfileId: string | null;
  activeNormalizationFormulaId: string | null;
  activeAnswerKeyReleaseId: string | null;
  candidateCount: number;
}

export interface CutoffPreferenceItem {
  id: string;
  label: string;
  group: string;
  vacancies: number;
  cutoffLow: string;
  cutoffMid: string;
  cutoffHigh: string;
}

export interface RankStat {
  rank: number;
  total: number;
  percentile: string;
}

export interface LiveScorecardResponse {
  examCycle: {
    id: string;
    slug: string;
    name: string;
    examBody: string;
    regionType: RegionType;
    markingScheme: MarkingScheme;
    challengeFeeInr: number | null;
    rankRefreshAt: string | null;
  };
  submission: {
    submissionId: string;
    isQuarantined: boolean;
    parserProfileVersion: number;
    verticalCategory: VerticalCategory;
    horizontalCategory: HorizontalCategory;
    gender: Gender;
    regionCode: string;
    paperLanguage: PaperLanguage;
    shiftKey: string;
    metadata: ParsedStudentMetadata;
    score: GenericCalcResponse;
    normalizedScore: string | null;
    scoreDiffFromPrevious: string | null;
    snapshotStage: "TENTATIVE" | "REVISED" | "FINAL";
    rankMetrics: RankMetrics | null;
    subjectBreakdown: SubjectScore[];
  };
  ranks: {
    overall: RankStat;
    shift: RankStat;
    category: RankStat;
    shiftGender: RankStat;
    categoryGender: RankStat;
  };
  averages: {
    all: { avg: string | null; delta: string | null };
    shift: { avg: string | null; delta: string | null };
    category: { avg: string | null; delta: string | null };
  };
  subjectAverages: Record<string, string | null>;
  shifts: ShiftDifficultyRow[];
  histogram: {
    stepSize: number;
    totalCandidates: number;
    buckets: { start: number; count: number }[];
  };
  questionDiffs: {
    questionId: string;
    flipState: QuestionFlipState;
    tentativeStatus: string;
    finalStatus: string;
    scoreDelta: string;
  }[];
  objections: ObjectionItem[];
  vacancies: {
    id: string;
    postCode: string;
    postName: string;
    regionCode: string;
    verticalCategory: VerticalCategory;
    vacancies: number;
    cutoffLow: string | null;
    cutoffMid: string | null;
    cutoffHigh: string | null;
  }[];
  topRankers: {
    rank: number;
    rollNumber: string;
    candidateName: string;
    shiftKey: string;
    verticalCategory: VerticalCategory;
    horizontalCategory: HorizontalCategory;
    gender: Gender;
    regionCode: string;
    paperLanguage: PaperLanguage;
    rawScore: string;
    normalizedScore: string | null;
    isCurrentCandidate: boolean;
  }[];
  availableShifts: string[];
}

export function evaluateCutoffLabel(
  candidateMidScore: string,
  pref: CutoffPreferenceItem,
): CutoffLabel {
  const score = parseDecimal(candidateMidScore);
  const high = parseDecimal(pref.cutoffHigh);
  const low = parseDecimal(pref.cutoffLow);
  if (cmpDecimal(score, high) >= 0) return "SAFE";
  if (cmpDecimal(score, low) >= 0) return "BORDERLINE";
  return "REACH";
}

export const publicApi = {
  listExamCycles: () =>
    apiHttp<{ examCycles: PublicExamCycle[] }>("/api/public/exam-cycles"),
  getExamCycle: (slugOrId: string) =>
    apiHttp<{ examCycle: PublicExamCycle }>(
      `/api/public/exam-cycles/${encodeURIComponent(slugOrId)}`,
    ),
  getScorecard: (
    submissionId: string,
    params?: { view?: "raw" | "normalized"; histCat?: string },
  ) =>
    apiHttp<LiveScorecardResponse>(
      `/api/public/scorecards/${encodeURIComponent(submissionId)}`,
      { query: params },
    ),
};

export function usePublicExamCycles() {
  return useQuery({
    queryKey: ["public", "exam-cycles"],
    queryFn: publicApi.listExamCycles,
  });
}

export function useLiveScorecard(
  submissionId: string,
  params?: { view?: "raw" | "normalized"; histCat?: string },
) {
  return useQuery({
    queryKey: [
      "public",
      "scorecard",
      submissionId,
      params?.view ?? "raw",
      params?.histCat ?? "ALL",
    ],
    queryFn: () => publicApi.getScorecard(submissionId, params),
    enabled: Boolean(submissionId),
    retry: 1,
  });
}
