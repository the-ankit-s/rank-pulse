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
  type ProfileChangeRequestInput,
  type ProfileDetailsSnapshot,
  type PublicSiteConfigDto,
  parseDecimal,
  type QuestionFlipState,
  type RankMetrics,
  type RegionType,
  type ShiftDifficultyRow,
  type SubjectScore,
  type SubmissionPartialProgress,
  type VerticalCategory,
} from "@repo/shared";
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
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
  createdAt?: string | null;
  updatedAt?: string | null;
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

export interface LiveScorecardRankSet {
  overall: RankStat;
  shift: RankStat;
  category: RankStat;
  overallGender: RankStat;
  shiftGender: RankStat;
  categoryGender: RankStat;
}

export interface LiveScorecardResponse {
  provisional?: boolean;
  snapshotBuiltAt?: string;
  minShiftSamplesForNorm?: number;
  shiftSampleCount?: number;
  normScheduleSummary?: string;
  flags?: {
    chartsEnabled: boolean;
    championsEnabled: boolean;
  };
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
    shareToken?: string;
    isQuarantined: boolean;
    isVerified?: boolean;
    isPartial?: boolean;
    partialProgress?: SubmissionPartialProgress | null;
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
    primaryFormulaLabel?: string;
    secondaryNormalizedScores?: {
      slot: "SECONDARY_1" | "SECONDARY_2";
      label: string;
      strategyType: string;
      score: string | null;
    }[];
    scoreDiffFromPrevious: string | null;
    snapshotStage: "TENTATIVE" | "REVISED" | "FINAL";
    rankMetrics: RankMetrics | null;
    subjectBreakdown: SubjectScore[];
    subjectLabels?: Record<string, string>;
  };
  ranks: LiveScorecardRankSet;
  normalizedRanks?: LiveScorecardRankSet;
  averages: {
    all: { avg: string | null; delta: string | null };
    shift: { avg: string | null; delta: string | null };
    category: { avg: string | null; delta: string | null };
  };
  categoryStats?: {
    category: string;
    avgRawScore: string;
    candidateCount: number;
  }[];
  genderStats?: {
    gender: string;
    avgRawScore: string;
    candidateCount: number;
  }[];
  subjectAverages: Record<string, string | null>;
  subjectAccuracyAverages?: Record<string, string | null>;
  seriousCandidateCount?: number;
  seriousThresholdMarks?: string;
  seriousFallbackUsed?: boolean;
  shifts: ShiftDifficultyRow[];
  histogram: {
    stepSize: number;
    totalCandidates: number;
    buckets: { start: number; count: number }[];
    byCategory?: Record<string, { start: number; count: number }[]>;
    byCategoryGender?: Record<string, { start: number; count: number }[]>;
  };
  pendingProfileChangeRequest?: {
    id: string;
    requestedDetails: ProfileDetailsSnapshot;
    reasonNote: string | null;
    createdAt: string;
  } | null;
  latestResolvedProfileChange?: {
    id: string;
    status: "AUTO_APPROVED" | "APPROVED" | "REJECTED";
    currentDetails: ProfileDetailsSnapshot;
    requestedDetails: ProfileDetailsSnapshot;
    resolutionNote: string | null;
    reviewedAt: string;
  } | null;
  usedProfileCorrections?: number;
  hasPasscode?: boolean;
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
  topRankersTotal?: number;
  recentBroadcasts?: {
    id: string;
    channel: string;
    title: string;
    body: string;
    categoryTag: string;
    publishedAt: string;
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

export interface SharedScorecardSummary {
  token: string;
  examCycle: {
    id: string;
    slug: string;
    name: string;
    maxMarks: string;
    challengeFeeInr: number | null;
  };
  candidate: {
    displayName: string;
    category: VerticalCategory;
    regionCode: string;
    gender: Gender;
    shiftKey: string;
    shiftMeanRawScore: string | null;
    isVerified: boolean;
    isPartial: boolean;
    snapshotStage: "TENTATIVE" | "REVISED" | "FINAL";
  };
  score: {
    rawScore: string;
    normalizedScore: string | null;
    primaryFormulaLabel: string;
    bonusMarks: string;
    accuracyPct: string;
    attemptedCount: number;
    unattemptedCount: number;
    rightCount: number;
    wrongCount: number;
  };
  ranks: {
    overall: RankStat;
    shift: RankStat;
    category: RankStat;
    overallNormalized: RankStat;
    categoryNormalized: RankStat;
  };
  subjects: Array<{
    subject: string;
    attempted: number;
    unattempted: number;
    right: number;
    wrong: number;
    marks: string;
    accuracyPct: number;
    subjectRank: number | null;
  }>;
  subjectLabels?: Record<string, string>;
  averages: {
    all: string | null;
    shift: string | null;
    category: string | null;
  };
  snapshotBuiltAt: string;
}

export interface CompareScorecardsResponse {
  examCycle: SharedScorecardSummary["examCycle"];
  participants: SharedScorecardSummary[];
  subjectOrder: string[];
  subjectLabels?: Record<string, string>;
  invalidCount: number;
}

export interface LeaderboardRowDto {
  rank: number;
  displayRank: number;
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
}

export interface LeaderboardPageResponse {
  rows: LeaderboardRowDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNormalized: boolean;
  availableShifts: string[];
  snapshotBuiltAt: string;
  paused: boolean;
}

/** Extracts a signed `v1.<payload>.<sig>` token from either a full `/s/...` URL or raw code. */
export function extractShareToken(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const match = /(?:\/s\/)?(v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/.exec(trimmed);
  return match?.[1] ?? null;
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
    params?: {
      view?: "raw" | "normalized";
    },
  ) =>
    apiHttp<LiveScorecardResponse>(
      `/api/public/scorecards/${encodeURIComponent(submissionId)}`,
      { query: params },
    ),
  getSharedScorecard: (token: string) =>
    apiHttp<SharedScorecardSummary>(
      `/api/public/shared/${encodeURIComponent(token)}`,
    ),
  compareSharedScorecards: (tokens: string[]) =>
    apiHttp<CompareScorecardsResponse>("/api/public/compare", {
      query: { tokens: tokens.join(",") },
    }),
  getLeaderboard: (
    slugOrId: string,
    params: {
      page?: number;
      limit?: number;
      category?: string;
      shift?: string;
      q?: string;
      view?: "raw" | "normalized";
      selfId?: string;
    },
  ) =>
    apiHttp<LeaderboardPageResponse>(
      `/api/public/leaderboard/${encodeURIComponent(slugOrId)}`,
      { query: params },
    ),
  requestProfileChange: (
    submissionId: string,
    body: ProfileChangeRequestInput,
    idempotencyKey?: string,
  ) =>
    apiHttp<
      | {
          status: "AUTO_APPROVED";
          reason: string;
          updatedDetails: ProfileDetailsSnapshot;
        }
      | {
          status: "PENDING";
          requestId: string;
          reason: string;
        }
    >(
      `/api/submissions/${encodeURIComponent(submissionId)}/request-profile-change`,
      {
        method: "POST",
        body,
        ...(idempotencyKey
          ? { headers: { "Idempotency-Key": idempotencyKey } }
          : {}),
      },
    ),
};

export function usePublicExamCycles() {
  return useQuery({
    queryKey: ["public", "exam-cycles"],
    queryFn: publicApi.listExamCycles,
    staleTime: 5 * 60_000,
    gcTime: 10 * 60_000,
  });
}

export function usePublicLeaderboard(
  slugOrId: string,
  params: {
    page: number;
    limit: number;
    category: string;
    shift: string;
    q: string;
    view: "raw" | "normalized";
    selfId?: string;
  },
  enabled: boolean,
) {
  return useQuery({
    queryKey: ["public", "leaderboard", slugOrId, params],
    queryFn: () => publicApi.getLeaderboard(slugOrId, params),
    enabled: Boolean(slugOrId) && enabled,
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  });
}

export function useInfinitePublicLeaderboard(
  slugOrId: string,
  params: {
    limit: number;
    category: string;
    shift: string;
    q: string;
    view: "raw" | "normalized";
    selfId?: string;
  },
  enabled: boolean,
) {
  return useInfiniteQuery({
    queryKey: ["public", "leaderboard-infinite", slugOrId, params],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      publicApi.getLeaderboard(slugOrId, {
        ...params,
        page: pageParam,
      }),
    getNextPageParam: (lastPage) =>
      lastPage.page < lastPage.totalPages ? lastPage.page + 1 : undefined,
    enabled: Boolean(slugOrId) && enabled,
    staleTime: 30_000,
    gcTime: 5 * 60_000,
  });
}

export function usePublicSiteConfig() {
  return useQuery({
    queryKey: ["public", "site-config"],
    queryFn: () => apiHttp<PublicSiteConfigDto>("/api/public/site-config"),
    staleTime: 5 * 60_000,
  });
}

export function useLiveScorecard(
  submissionId: string,
  params?: {
    view?: "raw" | "normalized";
  },
) {
  return useQuery({
    queryKey: ["public", "scorecard", submissionId, params?.view ?? "raw"],
    queryFn: () => publicApi.getScorecard(submissionId, params),
    enabled: Boolean(submissionId),
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    retry: 1,
    refetchIntervalInBackground: false,
    refetchInterval: (query) => {
      const d = query.state.data;
      if (d?.submission?.isPartial) {
        return query.state.dataUpdateCount < 4 ? 3_000 : 5_000;
      }
      if (d?.pendingProfileChangeRequest) {
        return 15_000;
      }
      return false;
    },
  });
}
