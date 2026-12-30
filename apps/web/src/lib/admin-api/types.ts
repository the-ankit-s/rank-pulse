import type {
  ExtraFieldDef,
  GoldenTestCase,
  MarkingScheme,
  NormalizationFormulaConfig,
  NormalizationFormulaSlot,
  NormalizationStrategyType,
  ObjectionThresholds,
  PaperLanguage,
  ParsedQuestion,
  ParsedStudentMetadata,
  ParserFingerprint,
  ParserProfileConfig,
  ParserStrategyType,
  ProfileChangeStatus,
  ProfileDetailsSnapshot,
  QuarantineExistingSubmissionSummary,
  QuarantineReason,
  QuarantineStatus,
  RegionType,
  SectionValidationIssue,
  SelectorTraceEntry,
  TieBreakerRule,
  VariantRouteDiagnostic,
} from "@repo/shared";

export interface AdminExamCycle {
  id: string;
  slug: string;
  name: string;
  examBody: string;
  regionType: RegionType;
  supportedLanguages: PaperLanguage[];
  markingScheme: MarkingScheme;
  tieBreakerSequence: TieBreakerRule[];
  extraFieldsSchema: ExtraFieldDef[];
  allowedHosts: string[];
  challengeFeeInr: number | null;
  parseFailureThresholdPct: string;
  activeParserProfileId: string | null;
  activeNormalizationFormulaId: string | null;
  activeAnswerKeyReleaseId: string | null;
  objectionThresholds: ObjectionThresholds | null;
  status: "DRAFT" | "ACTIVE" | "ARCHIVED";
  examStartAt: string | null;
  examEndAt: string | null;
  rankRefreshAt: string | null;
  createdAt: string;
  updatedAt: string;
  activeParserSummary?: {
    id: string;
    version: number;
    variantKey: string;
    strategyType: ParserStrategyType;
  } | null;
  submissionCount?: number;
}

export interface ParserVersionRow {
  id: string;
  examCycleId: string;
  version: number;
  strategyType?: ParserStrategyType;
  variantKey?: string;
  checksum: string;
  fixturePassCount: number;
  fixtureTotalCount: number;
  notes: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface ParserSandboxResult {
  ok: boolean;
  metadata?: ParsedStudentMetadata;
  questionCount?: number;
  declaredChecksum?: string | null;
  answerDigestSha256?: string;
  warnings?: SectionValidationIssue[];
  sampleQuestions?: ParsedQuestion[];
  trace?: SelectorTraceEntry[];
  durationMs?: number;
  error?: string;
  code?: string;
  failedFields?: string[];
  watermarkRollHint?: string | null;
}

export interface ParserPresetRow {
  id: string;
  label: string;
  board: "SSC" | "RRB" | "EDUQUITY";
  description: string;
  profile: ParserProfileConfig;
}

export interface ParserVersionDetailRow extends ParserVersionRow {
  profileJson: ParserProfileConfig;
}

export interface ParserFetchTestResult {
  ok: boolean;
  status?: number;
  finalUrl?: string;
  byteLength?: number;
  contentType?: string;
  durationMs: number;
  html?: string;
  error?: string;
  code?: string;
}

export interface ParserSkeletonResult {
  skeleton: string;
  lineCount: number;
}

export interface ParserRegressionResult {
  passCount: number;
  totalCount: number;
  allPassed: boolean;
  results: {
    id: string;
    passed: boolean;
    questionCount: number;
    expectedQuestionCount: number;
    rollNumber: string | null;
    candidateName: string | null;
    error: string | null;
  }[];
}

export interface NormalizationVersionRow {
  id: string;
  examCycleId: string;
  version: number;
  strategyType: NormalizationStrategyType;
  formulaSlot: NormalizationFormulaSlot;
  displayLabel: string | null;
  presetName: string | null;
  expression: string;
  config: NormalizationFormulaConfig | null;
  scoreFloor: string | null;
  scoreCeiling: string | null;
  minSampleCount: number;
  goldenTestsPassed: boolean;
  shadowDryRunPassed: boolean;
  dryRunVerifiedAt: string | null;
  dryRunSnapshotDigest: string | null;
  notes: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface GlobalFormulaTemplateRow {
  id: string;
  slugKey: string;
  displayLabel: string;
  board: string;
  description: string;
  priority: number;
  config: NormalizationFormulaConfig;
  goldenCases: GoldenTestCase[];
  seededInDb: boolean;
}

export interface AnswerKeyReleaseRow {
  id: string;
  examCycleId: string;
  version: number;
  stage: string;
  status: "DRAFT" | "FROZEN" | "PUBLISHED" | "ROLLED_BACK";
  notes?: string | null;
  impactSummary: Record<string, unknown> | null;
  tentativeFrozenAt: string | null;
  publishedAt: string | null;
  rolledBackAt: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface QuarantineRow {
  id: string;
  examCycleId: string;
  submissionId: string | null;
  rollNumber: string | null;
  reason: QuarantineReason;
  details: Record<string, unknown>;
  rawHtmlStorageKey: string | null;
  rawPayload: Record<string, unknown>;
  status: QuarantineStatus;
  reviewedBy: string | null;
  reviewedAt: string | null;
  resolutionNote: string | null;
  createdAt: string;
  existingSubmission?: QuarantineExistingSubmissionSummary | null;
}

export interface ObjectionReviewRow {
  id: string;
  examCycleId: string;
  shiftKey: string;
  questionId: string;
  decision: "OPEN" | "VERIFIED" | "DISMISSED";
  pinnedNote: string | null;
  moderatorId: string | null;
  updatedAt: string;
}

export interface CandidateLookupRow {
  id: string;
  examCycleId: string;
  rollNumber: string;
  candidateName: string;
  dob: string | null;
  examDate: string | null;
  examTime: string | null;
  shiftKey: string;
  venue: string | null;
  examSubject: string | null;
  verticalCategory: string;
  horizontalCategory: string;
  gender: string;
  regionCode: string | null;
  paperLanguage: string;
  extraFields: Record<string, unknown>;
  sourceType: string;
  isQuarantined: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AttendanceRowDb {
  id: string;
  examCycleId: string;
  shiftKey: string;
  verticalCategory: "UR" | "OBC" | "EWS" | "SC" | "ST";
  expectedCount: number;
  updatedBy: string | null;
  updatedAt: string;
}

export interface VacancyRowDb {
  id: string;
  examCycleId: string;
  postCode: string;
  postName: string;
  regionCode: string;
  verticalCategory: "UR" | "OBC" | "EWS" | "SC" | "ST";
  vacancies: number;
  cutoffLow: string | null;
  cutoffMid: string | null;
  cutoffHigh: string | null;
  updatedBy: string | null;
  updatedAt: string;
}

export interface BroadcastNoteRow {
  id: string;
  examCycleId: string;
  channel: string;
  title: string;
  body: string;
  categoryTag: string;
  status: "DRAFT" | "SCHEDULED" | "PUBLISHED";
  scheduledAt: string | null;
  publishedAt: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogRow {
  id: string;
  actorUserId: string;
  actorName?: string | null;
  actorEmail?: string | null;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  beforeJson: Record<string, unknown> | null;
  afterJson: Record<string, unknown> | null;
  requestId: string | null;
  ipAddress: string | null;
  createdAt: string;
}

export interface NormalizationPresetMap {
  presets: Record<string, NormalizationFormulaConfig>;
}

export interface AdminOverviewResponse {
  examCycleId: string;
  rankRefreshAt: string | null;
  parseFailureThresholdPct: string;
  submissions: {
    activeCount: number;
    partialCount: number;
    quarantinedCount: number;
    claimedCount?: number;
    unclaimedCount?: number;
    totalCount: number;
  };
  velocity?: {
    last5m: number;
    last15m: number;
    last12hTotal: number;
    buckets: Array<{ hourIso: string; count: number }>;
  };
  parseWindow: {
    total: number;
    failed: number;
    failureRatePct: string;
    shouldCapture: boolean;
  };
  readiness: {
    activeParserProfile: {
      id: string;
      version: number;
      fixturePassCount: number;
      fixtureTotalCount: number;
      createdAt: string;
    } | null;
    activeNormalizationFormula: {
      id: string;
      version: number;
      presetName: string | null;
      goldenTestsPassed: boolean;
      createdAt: string;
    } | null;
    activeAnswerKeyRelease: {
      id: string;
      version: number;
      stage: string;
      status: "DRAFT" | "FROZEN" | "PUBLISHED" | "ROLLED_BACK";
    } | null;
    attendanceRowCount: number;
    vacancyRowCount: number;
  };
  counts: {
    quarantinePendingCount: number;
    objectionsOpenCount: number;
    profileChangePendingCount?: number;
    failedCapturesCount: number;
    pendingModerationTotal: number;
    queueActiveCount: number;
    queueFailedCount: number;
    dlqOpenCount?: number;
    discoveryPendingCount?: number;
    discoveryNewCount?: number;
    openBreakersCount: number;
    registeredUsersCount?: number;
    claims24hCount?: number;
    blockedClaims24hCount?: number;
  };
  needsAttention: {
    quarantine: {
      id: string;
      rollNumber: string | null;
      reason: QuarantineReason;
      status: QuarantineStatus;
      createdAt: string;
    }[];
    objections: {
      id: string;
      shiftKey: string;
      questionId: string;
      decision: "OPEN" | "VERIFIED" | "DISMISSED";
      pinnedNote: string | null;
      updatedAt: string;
    }[];
    failedCaptures: {
      id: string;
      rollNumber: string | null;
      reason: QuarantineReason;
      status: QuarantineStatus;
      createdAt: string;
    }[];
    profileChanges?: {
      id: string;
      submissionId: string;
      rollNumber: string;
      reasonNote: string | null;
      createdAt: string;
    }[];
    blockedClaims?: {
      id: string;
      actorEmail: string | null;
      targetId: string;
      riskScore: number | null;
      riskSignals: string[];
      source: string | null;
      createdAt: string;
    }[];
  };
  recentAuditLogs: {
    id: string;
    actorUserId: string;
    actorRole: string;
    action: string;
    targetType: string;
    targetId: string;
    createdAt: string;
  }[];
}

export interface ParserVariantRow {
  id: string;
  examCycleId: string;
  variantKey: string;
  label: string;
  activeParserProfileId: string;
  priority: number;
  enabled: boolean;
  updatedAt: string;
  version: number;
  strategyType: ParserStrategyType;
  fingerprint: ParserFingerprint;
  profileJson: ParserProfileConfig;
}

export interface GlobalParserTemplateRow {
  id: string;
  strategyType: ParserStrategyType;
  variantKey: string;
  priority: number;
  fingerprint: ParserFingerprint;
  profileJson: ParserProfileConfig;
  notes: string | null;
}

export interface ParserRouterTestResult {
  ok: boolean;
  winner: {
    variantId: string;
    profileId: string;
    version: number;
    variantKey: string;
    label: string;
    strategyType: ParserStrategyType;
  } | null;
  diagnostics: VariantRouteDiagnostic[];
  totalDurationMs: number;
  questionCount: number;
  metadata: ParsedStudentMetadata | null;
  trace: SelectorTraceEntry[];
}

export interface ProfileChangeRequestRow {
  id: string;
  examCycleId: string;
  submissionId: string;
  rollNumber: string;
  candidateName: string;
  shiftKey: string;
  sourceType: "URL" | "HTML_UPLOAD" | "MANUAL";
  hasPasscode: boolean;
  currentDetails: ProfileDetailsSnapshot;
  requestedDetails: ProfileDetailsSnapshot;
  reasonNote: string | null;
  status: ProfileChangeStatus;
  autoApprovalReason: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  resolutionNote: string | null;
  createdAt: string;
}

export interface ProfileChangeRequestsResponse {
  items: ProfileChangeRequestRow[];
  counts: {
    pending: number;
    autoApproved: number;
    approved: number;
    rejected: number;
  };
}
