import type {
  ExtraFieldDef,
  Gender,
  GenericCalcResponse,
  HorizontalCategory,
  MarkingScheme,
  ObjectionItem,
  PaperLanguage,
  ParsedStudentMetadata,
  ProfileDetailsSnapshot,
  QuestionFlipState,
  RankMetrics,
  RegionType,
  ShiftDifficultyRow,
  SubjectScore,
  SubmissionPartialProgress,
  VerticalCategory,
} from "@repo/shared";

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
  eligibleShiftCount?: number;
  totalShiftCount?: number;
  overallUnweightedShiftAvgRaw?: string | null;
  primaryFormulaMeta?: {
    strategyType: string;
    tieRule: string | null;
    percentileDecimals: number | null;
    baseShiftRule: string | null;
    minSampleCount: number;
  } | null;
  userShiftPercentileInclusive?: string | null;
  exactOverallAtOrAbove?: number;
  exactOverallBelow?: number;
  exactOverallBand?: number;
  normScheduleSummary?: string;
  viewerAccess?: {
    isAuthenticated: boolean;
    isOwner: boolean;
    isClaimed: boolean;
    isAdmin: boolean;
    canMutate: boolean;
  };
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
    shareToken?: string | null;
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

export interface SharedScorecardSummary {
  token: string;
  viewerAccess?: {
    isClaimed: boolean;
    isOwner: boolean;
    ownerSubmissionId: string | null;
  };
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
