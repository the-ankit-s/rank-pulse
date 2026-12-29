import type {
  AnswerKeySyncStatusDto,
  ApproveDiscoveryInput,
  AttendanceBatchInput,
  AuditLogFacetsResponse,
  AuditLogQuery,
  BroadcastNoteInput,
  BroadcastNoteUpdateInput,
  CandidateBulkActionInput,
  CandidateBulkActionResult,
  CandidateExplorerFilter,
  CandidateExplorerQuery,
  CandidateExplorerResponse,
  CandidateHtmlPreviewResponse,
  CandidateInspectResponse,
  CandidateProfileUpdateInput,
  CandidateQuarantineToggleInput,
  CandidateRescoreResult,
  CandidateTagUpdateInput,
  CreateExamBlueprintInput,
  CreateExamCycleInput,
  CycleShiftSummary,
  DeadLetterListResponse,
  DiscoveryItemDto,
  DiscoveryListFilter,
  DiscoverySettingsDto,
  DismissDiscoveryInput,
  DlqBulkReplayInput,
  DlqBulkReplayResult,
  DlqJobsQuery,
  ExamBlueprintDto,
  ExtraFieldDef,
  FetchQueueAdminStatus,
  FetchQueueBulkRetryInput,
  FetchQueueBulkRetryResult,
  FetchQueueJobDetailResponse,
  FetchQueueJobsQuery,
  FetchQueueJobsResponse,
  FinalKeyAlertResolveInput,
  FinalKeyImpactPreview,
  FinalKeyReleaseInput,
  FinalKeyRescoreResult,
  GoldenRunResult,
  GoldenTestCase,
  HostControllerSnapshot,
  ImportDiscoveryUrlInput,
  LatestExamDetailDto,
  LatestExamLifecycle,
  LatestExamScanMode,
  LatestExamStatus,
  LatestExamsKpiCountsDto,
  LatestExamsScanStatusDto,
  LatestExamsSettingsDto,
  MarkingScheme,
  NormalizationFormulaConfig,
  NormalizationFormulaSlot,
  NormalizationStrategyType,
  ObjectionSummary,
  ObjectionThresholds,
  PaperLanguage,
  ParsedQuestion,
  ParsedStudentMetadata,
  ParserAssignInput,
  ParserFingerprint,
  ParserFixtureCase,
  ParserProfileConfig,
  ParserStrategyType,
  ParserTestFetchRequest,
  ProfileChangeResolveInput,
  ProfileChangeStatus,
  ProfileDetailsSnapshot,
  QuarantineAction,
  QuarantineBulkActionInput,
  QuarantineBulkActionResult,
  QuarantineCounts,
  QuarantineDecisionReason,
  QuarantineDuplicateResolution,
  QuarantineExistingSubmissionSummary,
  QuarantineHtmlPreviewResponse,
  QuarantineReason,
  QuarantineRetryParseResult,
  QuarantineStatus,
  RegionType,
  RuntimeSettingsDto,
  RuntimeSettingsUpdateInput,
  SectionValidationIssue,
  SelectorTraceEntry,
  ShadowDryRunRequest,
  ShadowDryRunResult,
  TelegramSettingsDto,
  TelegramSettingsUpdateInput,
  TelegramVerifyTokenResult,
  TieBreakerRule,
  UpdateDiscoverySettingsInput,
  UpdateExamBlueprintInput,
  UpdateExamCycleInput,
  UpdateLatestExamInput,
  UpdateLatestExamsSettingsInput,
  VacancyBatchInput,
  VariantRouteDiagnostic,
} from "@repo/shared";
import { useQuery } from "@tanstack/react-query";
import { apiHttp } from "./http";

function cleanQueryParams(
  input: Record<string, unknown>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(input)) {
    if (v !== undefined && v !== null && String(v).trim() !== "") {
      out[k] = String(v);
    }
  }
  return out;
}

function extractFilename(disposition: string | null, fallback: string): string {
  if (!disposition) return fallback;
  const match = /filename="([^"]+)"/.exec(disposition);
  return match?.[1] ?? fallback;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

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

export const adminApi = {
  getOverview: (examCycleId: string) =>
    apiHttp<AdminOverviewResponse>(`/api/admin/overview/${examCycleId}`),
  refreshRanks: (examCycleId: string) =>
    apiHttp<{ examCycleId: string; rankRefreshAt: string | null }>(
      `/api/admin/exam-cycles/${examCycleId}/refresh-ranks`,
      { method: "POST" },
    ),
  listExamCycles: () =>
    apiHttp<{ examCycles: AdminExamCycle[] }>("/api/admin/exam-cycles"),
  createExamCycle: (body: CreateExamCycleInput) =>
    apiHttp<{ examCycle: AdminExamCycle }>("/api/admin/exam-cycles", {
      method: "POST",
      body,
    }),
  updateExamCycle: (id: string, body: UpdateExamCycleInput) =>
    apiHttp<{ examCycle: AdminExamCycle }>(`/api/admin/exam-cycles/${id}`, {
      method: "PATCH",
      body,
    }),
  deleteExamCycle: (id: string, confirmSlug: string) =>
    apiHttp<{
      deleted: boolean;
      examCycleId: string;
      slug: string;
      deletedCounts: Record<string, number>;
    }>(`/api/admin/exam-cycles/${id}`, {
      method: "DELETE",
      query: { confirmSlug },
    }),

  listParserVariants: (examCycleId: string) =>
    apiHttp<{ examCycleId: string; variants: ParserVariantRow[] }>(
      `/api/admin/parser/variants/${examCycleId}`,
    ),
  updateParserVariant: (
    variantId: string,
    body: { enabled?: boolean; priority?: number; label?: string },
  ) =>
    apiHttp<{ variant: ParserVariantRow }>(
      `/api/admin/parser/variants/${variantId}`,
      { method: "PATCH", body },
    ),
  reorderParserVariants: (examCycleId: string, orderedVariantIds: string[]) =>
    apiHttp<{ ok: boolean }>(
      `/api/admin/parser/variants/${examCycleId}/reorder`,
      { method: "POST", body: { orderedVariantIds } },
    ),
  rollbackParserVariant: (
    examCycleId: string,
    variantKey: string,
    targetVersion: number,
  ) =>
    apiHttp<{ profile: ParserVersionDetailRow }>(
      `/api/admin/parser/variants/${examCycleId}/${encodeURIComponent(variantKey)}/rollback`,
      { method: "POST", body: { targetVersion } },
    ),
  listGlobalParserTemplates: () =>
    apiHttp<{ templates: GlobalParserTemplateRow[] }>(
      "/api/admin/parser/global-templates",
    ),
  createGlobalParserTemplate: (body: {
    variantKey: string;
    notes?: string | null;
    priority?: number;
    profile: ParserProfileConfig;
  }) =>
    apiHttp<{ template: GlobalParserTemplateRow }>(
      "/api/admin/parser/global-templates",
      { method: "POST", body },
    ),
  updateGlobalParserTemplate: (
    templateId: string,
    body: {
      variantKey?: string;
      notes?: string | null;
      priority?: number;
      profile?: ParserProfileConfig;
    },
  ) =>
    apiHttp<{ template: GlobalParserTemplateRow }>(
      `/api/admin/parser/global-templates/${templateId}`,
      { method: "PATCH", body },
    ),
  deleteGlobalParserTemplate: (templateId: string) =>
    apiHttp<{ deleted: boolean; templateId: string; variantKey: string }>(
      `/api/admin/parser/global-templates/${templateId}`,
      { method: "DELETE" },
    ),
  cloneGlobalParserTemplate: (
    templateId: string,
    body: {
      examCycleId: string;
      variantKey: string;
      label?: string;
      priority?: number;
    },
  ) =>
    apiHttp<{ profile: ParserVersionDetailRow; variant: ParserVariantRow }>(
      `/api/admin/parser/global-templates/${templateId}/clone`,
      { method: "POST", body },
    ),
  testParserRouter: (body: {
    examCycleId: string;
    html: string;
    sourceUrl?: string;
  }) =>
    apiHttp<ParserRouterTestResult>("/api/admin/parser/router-test", {
      method: "POST",
      body,
    }),
  listParserPresets: () =>
    apiHttp<{ presets: ParserPresetRow[] }>("/api/admin/parser/presets"),
  getParserVersionDetail: (examCycleId: string, versionId: string) =>
    apiHttp<{ profile: ParserVersionDetailRow }>(
      `/api/admin/parser/versions/${examCycleId}/${versionId}`,
    ),
  testFetchParserUrl: (body: ParserTestFetchRequest) =>
    apiHttp<ParserFetchTestResult>("/api/admin/parser/fetch-test", {
      method: "POST",
      body,
      timeout: Math.min(
        130_000,
        Math.max(20_000, (body.fetch.timeoutMs ?? 30_000) + 5_000),
      ),
    }),
  readFailedCaptureHtmlText: (quarantineId: string): Promise<string> =>
    apiHttp<string, "text">(
      `/api/admin/parser/failed-captures/${quarantineId}/html`,
      {
        responseType: "text",
        timeout: 30_000,
      },
    ),
  listParserVersions: (examCycleId: string) =>
    apiHttp<{ examCycleId: string; versions: ParserVersionRow[] }>(
      `/api/admin/parser/versions/${examCycleId}`,
    ),
  runParserSandbox: (profile: ParserProfileConfig, html: string) =>
    apiHttp<ParserSandboxResult>("/api/admin/parser/sandbox", {
      method: "POST",
      body: { profile, html },
    }),
  generateParserSkeleton: (
    html: string,
    options?: { maxLines?: number; collapseRepeats?: boolean },
  ) =>
    apiHttp<ParserSkeletonResult>("/api/admin/parser/skeleton", {
      method: "POST",
      body: { html, ...options },
    }),
  runParserRegression: (
    profile: ParserProfileConfig,
    fixtures: ParserFixtureCase[],
  ) =>
    apiHttp<ParserRegressionResult>("/api/admin/parser/regression", {
      method: "POST",
      body: { profile, fixtures },
    }),
  publishParser: (body: {
    examCycleId: string;
    profile: ParserProfileConfig;
    fixtures: ParserFixtureCase[];
    notes?: string;
  }) =>
    apiHttp<{
      parserProfile: ParserVersionRow;
      regression: ParserRegressionResult;
    }>("/api/admin/parser/publish", { method: "POST", body }),
  rollbackParser: (examCycleId: string, targetVersion: number) =>
    apiHttp<{ parserProfile: ParserVersionRow }>("/api/admin/parser/rollback", {
      method: "POST",
      body: { examCycleId, targetVersion },
    }),
  assignParserProfile: (body: ParserAssignInput) =>
    apiHttp<{
      parserProfile: ParserVersionRow;
      reused?: boolean;
      missingAllowedHosts?: string[];
    }>("/api/admin/parser/assign", {
      method: "POST",
      body,
    }),
  listFailedCaptures: (examCycleId?: string) =>
    apiHttp<{ captures: QuarantineRow[] }>(
      "/api/admin/parser/failed-captures",
      {
        query: examCycleId ? { examCycleId } : undefined,
      },
    ),
  downloadFailedCaptureHtml: async (quarantineId: string) => {
    const res = await apiHttp.raw(
      `/api/admin/parser/failed-captures/${quarantineId}/html`,
      { responseType: "blob", timeout: 30_000 },
    );
    if (!res._data) {
      throw new Error("Empty HTML capture response");
    }
    triggerBlobDownload(res._data as Blob, `capture-${quarantineId}.html`);
  },

  getPresets: () => apiHttp<NormalizationPresetMap>("/api/analytics/presets"),
  listGlobalFormulaTemplates: () =>
    apiHttp<{ templates: GlobalFormulaTemplateRow[] }>(
      "/api/admin/normalization/global-templates",
    ),
  listNormalizationVersions: (
    examCycleId: string,
    slot?: NormalizationFormulaSlot,
  ) =>
    apiHttp<{
      examCycleId: string;
      activeSlots: Record<NormalizationFormulaSlot, string | null>;
      versions: NormalizationVersionRow[];
    }>(`/api/admin/normalization/versions/${examCycleId}`, {
      query: slot ? { slot } : undefined,
    }),
  validateNormalization: (
    config: NormalizationFormulaConfig,
    goldenCases: GoldenTestCase[],
  ) =>
    apiHttp<GoldenRunResult>("/api/admin/normalization/validate", {
      method: "POST",
      body: { config, goldenCases },
    }),
  dryRunNormalization: (body: ShadowDryRunRequest) =>
    apiHttp<ShadowDryRunResult>("/api/admin/normalization/dry-run", {
      method: "POST",
      body,
    }),
  publishNormalization: (body: {
    examCycleId: string;
    formulaSlot: NormalizationFormulaSlot;
    config: NormalizationFormulaConfig;
    goldenCases: GoldenTestCase[];
    shadowDryRunPassed: boolean;
    dryRunSnapshotDigest: string;
  }) =>
    apiHttp<{
      formula: NormalizationVersionRow;
      goldenResult: GoldenRunResult;
    }>("/api/admin/normalization/publish", { method: "POST", body }),
  rollbackNormalization: (
    examCycleId: string,
    targetVersion: number,
    formulaSlot: NormalizationFormulaSlot = "PRIMARY",
  ) =>
    apiHttp<{ formula: NormalizationVersionRow }>(
      "/api/admin/normalization/rollback",
      { method: "POST", body: { examCycleId, formulaSlot, targetVersion } },
    ),
  runNormalizationNow: (examCycleId: string) =>
    apiHttp<{
      builtAt: string;
      totalVerified: number;
      minShiftSamplesForNorm: number;
    }>(`/api/admin/normalization/run-now/${examCycleId}`, { method: "POST" }),

  getFinalKeySyncStatus: (examCycleId: string) =>
    apiHttp<AnswerKeySyncStatusDto>(
      `/api/admin/final-key/sync-status/${examCycleId}`,
    ),
  resolveFinalKeyAlert: (alertId: string, body: FinalKeyAlertResolveInput) =>
    apiHttp<{ ok: boolean; status: string }>(
      `/api/admin/final-key/alerts/${alertId}/resolve`,
      { method: "POST", body },
    ),
  listFinalKeyReleases: (examCycleId: string) =>
    apiHttp<{ examCycleId: string; releases: AnswerKeyReleaseRow[] }>(
      `/api/admin/final-key/releases/${examCycleId}`,
    ),
  previewFinalKey: (body: FinalKeyReleaseInput) =>
    apiHttp<FinalKeyImpactPreview>("/api/admin/final-key/preview", {
      method: "POST",
      body,
    }),
  rescoreFinalKey: (body: FinalKeyReleaseInput) =>
    apiHttp<FinalKeyRescoreResult>("/api/admin/final-key/rescore", {
      method: "POST",
      body,
    }),
  rollbackFinalKey: (examCycleId: string, releaseId: string) =>
    apiHttp<{
      release: AnswerKeyReleaseRow;
      activeAnswerKeyReleaseId: string | null;
    }>("/api/admin/final-key/rollback", {
      method: "POST",
      body: { examCycleId, releaseId },
    }),

  getObjectionSummary: (examCycleId: string, shiftKey: string) =>
    apiHttp<ObjectionSummary>(`/api/analytics/${examCycleId}/objections`, {
      query: { shiftKey },
    }),
  listObjectionReviews: (examCycleId: string) =>
    apiHttp<{ examCycleId: string; reviews: ObjectionReviewRow[] }>(
      `/api/admin/objections/${examCycleId}`,
    ),
  updateObjectionThresholds: (examCycleId: string, body: ObjectionThresholds) =>
    apiHttp<{
      examCycleId: string;
      objectionThresholds: ObjectionThresholds;
    }>(`/api/admin/objections/${examCycleId}/thresholds`, {
      method: "PATCH",
      body,
    }),
  updateObjectionReview: (
    examCycleId: string,
    questionId: string,
    body: {
      shiftKey: string;
      decision: "OPEN" | "VERIFIED" | "DISMISSED";
      pinnedNote?: string | null;
    },
  ) =>
    apiHttp<{ review: ObjectionReviewRow }>(
      `/api/admin/objections/${examCycleId}/${encodeURIComponent(questionId)}`,
      { method: "PATCH", body },
    ),

  listQuarantine: (examCycleId: string) =>
    apiHttp<{
      examCycleId: string;
      items: QuarantineRow[];
      counts: QuarantineCounts;
    }>(`/api/admin/quarantine/${examCycleId}`),
  previewQuarantineHtml: (id: string) =>
    apiHttp<QuarantineHtmlPreviewResponse>(
      `/api/admin/quarantine/${id}/html-preview`,
    ),
  retryParseQuarantine: (id: string) =>
    apiHttp<QuarantineRetryParseResult>(
      `/api/admin/quarantine/${id}/retry-parse`,
      { method: "POST" },
    ),
  bulkQuarantineAction: (body: QuarantineBulkActionInput) =>
    apiHttp<QuarantineBulkActionResult>("/api/admin/quarantine/bulk-action", {
      method: "POST",
      body,
    }),
  reviewQuarantine: (
    id: string,
    body: {
      status?: Exclude<QuarantineStatus, "PENDING">;
      action?: QuarantineAction;
      decisionReason?: QuarantineDecisionReason;
      duplicateResolution?: QuarantineDuplicateResolution;
      resolutionNote?: string;
    },
  ) =>
    apiHttp<{ item: QuarantineRow }>(`/api/admin/quarantine/${id}`, {
      method: "PATCH",
      body,
    }),

  listAttendance: (examCycleId: string) =>
    apiHttp<{ examCycleId: string; rows: AttendanceRowDb[] }>(
      `/api/admin/attendance/${examCycleId}`,
    ),
  upsertAttendance: (examCycleId: string, body: AttendanceBatchInput) =>
    apiHttp<{ examCycleId: string; rows: AttendanceRowDb[] }>(
      `/api/admin/attendance/${examCycleId}`,
      { method: "PUT", body },
    ),

  listVacancies: (examCycleId: string) =>
    apiHttp<{ examCycleId: string; rows: VacancyRowDb[] }>(
      `/api/admin/vacancies/${examCycleId}`,
    ),
  upsertVacancies: (examCycleId: string, body: VacancyBatchInput) =>
    apiHttp<{ examCycleId: string; rows: VacancyRowDb[] }>(
      `/api/admin/vacancies/${examCycleId}`,
      { method: "PUT", body },
    ),

  exploreCandidates: (query: CandidateExplorerQuery) =>
    apiHttp<CandidateExplorerResponse>("/api/admin/candidates", {
      query: query as unknown as Record<string, string | number | boolean>,
    }),
  inspectCandidate: (id: string) =>
    apiHttp<CandidateInspectResponse>(`/api/admin/candidates/${id}/inspect`),
  resetCandidatePasscode: (id: string, reason: string) =>
    apiHttp<{ id: string; hasPasscode: boolean }>(
      `/api/admin/candidates/${id}/reset-passcode`,
      { method: "POST", body: { reason } },
    ),
  updateCandidateProfile: (id: string, body: CandidateProfileUpdateInput) =>
    apiHttp<{ candidate: CandidateLookupRow }>(
      `/api/admin/candidates/${id}/profile`,
      { method: "PATCH", body },
    ),
  toggleCandidateQuarantine: (
    id: string,
    body: CandidateQuarantineToggleInput,
  ) =>
    apiHttp<{ submissionId: string; isQuarantined: boolean }>(
      `/api/admin/candidates/${id}/quarantine-toggle`,
      { method: "POST", body },
    ),
  rescoreCandidate: (id: string, reason?: string) =>
    apiHttp<CandidateRescoreResult>(`/api/admin/candidates/${id}/rescore`, {
      method: "POST",
      body: reason ? { reason } : {},
    }),
  previewCandidateHtml: (id: string) =>
    apiHttp<CandidateHtmlPreviewResponse>(
      `/api/admin/candidates/${id}/html-preview`,
    ),
  readCandidateHtmlText: (id: string): Promise<string> =>
    apiHttp<string, "text">(`/api/admin/candidates/${id}/html`, {
      responseType: "text",
      timeout: 30_000,
    }),
  downloadCandidateHtml: async (id: string, rollNumber?: string) => {
    const res = await apiHttp.raw(`/api/admin/candidates/${id}/html`, {
      responseType: "blob",
      timeout: 30_000,
    });
    if (!res._data) {
      throw new Error("Empty candidate HTML response");
    }
    triggerBlobDownload(
      res._data as Blob,
      `candidate-${(rollNumber ?? id).replace(/[^a-zA-Z0-9_-]/g, "_")}.html`,
    );
  },
  bulkCandidateAction: (body: CandidateBulkActionInput) =>
    apiHttp<CandidateBulkActionResult>("/api/admin/candidates/bulk-action", {
      method: "POST",
      body,
    }),
  exportCandidatesCsv: async (
    filter: CandidateExplorerFilter & { sort?: string },
  ) => {
    const res = await apiHttp.raw("/api/admin/candidates/export", {
      query: cleanQueryParams(filter),
      responseType: "blob",
      timeout: 30_000,
    });
    if (!res._data) {
      throw new Error("Empty CSV export response");
    }
    triggerBlobDownload(
      res._data as Blob,
      extractFilename(
        res.headers.get("content-disposition"),
        "candidates-export.csv",
      ),
    );
  },
  lookupCandidates: (rollNumber: string, examCycleId?: string) =>
    apiHttp<{ candidates: CandidateLookupRow[] }>(
      "/api/admin/candidates/lookup",
      {
        query: {
          rollNumber,
          ...(examCycleId ? { examCycleId } : {}),
        },
      },
    ),
  updateCandidateTags: (submissionId: string, body: CandidateTagUpdateInput) =>
    apiHttp<{ candidate: CandidateLookupRow }>(
      `/api/admin/candidates/${submissionId}/tags`,
      { method: "PATCH", body },
    ),
  deleteCandidate: (submissionId: string) =>
    apiHttp<{ deleted: boolean; submissionId: string }>(
      `/api/admin/candidates/${submissionId}`,
      { method: "DELETE" },
    ),

  listBroadcasts: (examCycleId: string) =>
    apiHttp<{ examCycleId: string; notes: BroadcastNoteRow[] }>(
      `/api/admin/broadcasts/${examCycleId}`,
    ),
  createBroadcast: (examCycleId: string, body: BroadcastNoteInput) =>
    apiHttp<{ note: BroadcastNoteRow }>(
      `/api/admin/broadcasts/${examCycleId}`,
      { method: "POST", body },
    ),
  updateBroadcast: (id: string, body: BroadcastNoteUpdateInput) =>
    apiHttp<{ note: BroadcastNoteRow }>(`/api/admin/broadcasts/${id}`, {
      method: "PATCH",
      body,
    }),

  getFetchQueueStatus: (examCycleId?: string) =>
    apiHttp<FetchQueueAdminStatus>("/api/admin/fetch-queue/status", {
      query: examCycleId && examCycleId !== "all" ? { examCycleId } : undefined,
    }),
  listFetchQueueJobs: (query: Partial<FetchQueueJobsQuery>) =>
    apiHttp<FetchQueueJobsResponse>("/api/admin/fetch-queue/jobs", { query }),
  getFetchQueueJobDetail: (jobId: string) =>
    apiHttp<FetchQueueJobDetailResponse>(
      `/api/admin/fetch-queue/jobs/${jobId}`,
    ),
  retryFetchJob: (jobId: string, reason: string) =>
    apiHttp<{ ok: true; status: "QUEUED"; jobId: string }>(
      `/api/admin/fetch-queue/jobs/${jobId}/retry`,
      { method: "POST", body: { reason } },
    ),
  releaseFetchJobLock: (jobId: string, reason: string) =>
    apiHttp<{ ok: true; status: "QUEUED"; jobId: string }>(
      `/api/admin/fetch-queue/jobs/${jobId}/release-lock`,
      { method: "POST", body: { reason } },
    ),
  cancelFetchJob: (jobId: string, reason: string) =>
    apiHttp<{ ok: true; status: "FAILED"; jobId: string }>(
      `/api/admin/fetch-queue/jobs/${jobId}/cancel`,
      { method: "POST", body: { reason } },
    ),
  bulkRetryFetchJobs: (body: FetchQueueBulkRetryInput) =>
    apiHttp<FetchQueueBulkRetryResult>(
      "/api/admin/fetch-queue/jobs/bulk-retry",
      { method: "POST", body },
    ),
  resetHostBreaker: (host: string, reason: string) =>
    apiHttp<{ host: HostControllerSnapshot }>(
      `/api/admin/fetch-queue/hosts/${encodeURIComponent(host)}/reset-breaker`,
      { method: "POST", body: { reason } },
    ),
  listDlqJobs: (query: Partial<DlqJobsQuery>) =>
    apiHttp<DeadLetterListResponse>("/api/admin/fetch-queue/dlq", {
      query: cleanQueryParams(query as Record<string, unknown>),
    }),
  replayDlqJob: (dlqId: string, reason?: string) =>
    apiHttp<{
      ok: true;
      dlqId: string;
      fetchJobId: string | null;
      status: "REPLAYED";
    }>(`/api/admin/fetch-queue/dlq/${dlqId}/replay`, {
      method: "POST",
      body: { reason },
    }),
  bulkReplayDlqJobs: (body: DlqBulkReplayInput) =>
    apiHttp<DlqBulkReplayResult>("/api/admin/fetch-queue/dlq/bulk-replay", {
      method: "POST",
      body,
    }),
  acknowledgeDlqJob: (dlqId: string, reason?: string) =>
    apiHttp<{ ok: true; dlqId: string; status: "ACKNOWLEDGED" }>(
      `/api/admin/fetch-queue/dlq/${dlqId}/acknowledge`,
      { method: "POST", body: { reason } },
    ),
  discardDlqJob: (dlqId: string, reason: string) =>
    apiHttp<{ ok: true; dlqId: string; status: "DISCARDED" }>(
      `/api/admin/fetch-queue/dlq/${dlqId}/discard`,
      { method: "POST", body: { reason } },
    ),
  getAlertsStatus: () =>
    apiHttp<{
      telegramConfigured: boolean;
      dlqThreshold: number;
      cooldownMs: number;
      activeAlerts: Array<{
        alertKey: string;
        severity: "critical" | "warning";
        title: string;
        summary: string;
        firstFiredAt: string;
        lastSentAt: string;
      }>;
      readiness: {
        status: "ok" | "degraded" | "draining" | "unhealthy";
        database: {
          configured: boolean;
          ok: boolean;
          latencyMs: number | null;
        };
        redis: { configured: boolean; ok: boolean | null };
        worker: {
          enabled: boolean;
          heartbeatAgeSec: number | null;
          stale: boolean;
        };
        aggregator: { heartbeatAgeSec: number | null; stale: boolean };
        queue: { dlqOpenCount: number; staleLocksCount: number };
        shutdown: { draining: boolean };
        timestamp: string;
      };
    }>("/api/admin/alerts/status"),
  sendTestAlert: () =>
    apiHttp<{ ok: boolean; channel?: string; error?: string }>(
      "/api/admin/alerts/test",
      { method: "POST" },
    ),
  getTelegramSettings: () =>
    apiHttp<{ settings: TelegramSettingsDto }>("/api/admin/alerts/settings"),
  updateTelegramSettings: (body: TelegramSettingsUpdateInput) =>
    apiHttp<{ settings: TelegramSettingsDto }>("/api/admin/alerts/settings", {
      method: "PUT",
      body,
    }),
  verifyTelegramToken: (botToken?: string) =>
    apiHttp<TelegramVerifyTokenResult>("/api/admin/alerts/verify-token", {
      method: "POST",
      body: botToken ? { botToken } : {},
    }),
  getRuntimeSettings: () =>
    apiHttp<{ settings: RuntimeSettingsDto }>("/api/admin/runtime-settings"),
  updateRuntimeSettings: (body: RuntimeSettingsUpdateInput) =>
    apiHttp<{ settings: RuntimeSettingsDto }>("/api/admin/runtime-settings", {
      method: "PATCH",
      body,
    }),

  listDiscoveryItems: (status: DiscoveryListFilter = "NEW") =>
    apiHttp<{
      items: DiscoveryItemDto[];
      newCount: number;
      pendingCount: number;
      settings: DiscoverySettingsDto;
    }>("/api/admin/exam-discovery", { query: { status } }),
  scanDiscoveryNow: (deep = false) =>
    apiHttp<{
      summary: {
        status: "OK" | "NOT_MODIFIED" | "BLOCKED" | "ERROR";
        inserted: number;
        merged: number;
        skippedExisting: number;
        scannedCount: number;
        notModifiedSources: string[];
        ranFallback: boolean;
        errors: string[];
      };
      settings: DiscoverySettingsDto;
    }>("/api/admin/exam-discovery/scan-now", {
      method: "POST",
      body: { deep },
    }),
  markDiscoverySeen: (ids?: string[]) =>
    apiHttp<{ markedCount: number }>("/api/admin/exam-discovery/mark-seen", {
      method: "POST",
      body: ids ? { ids } : {},
    }),
  setDiscoveryFastWatch: (durationMinutes: number) =>
    apiHttp<{ settings: DiscoverySettingsDto }>(
      "/api/admin/exam-discovery/fast-watch",
      { method: "POST", body: { durationMinutes } },
    ),
  importDiscoveryUrl: (body: ImportDiscoveryUrlInput) =>
    apiHttp<{ item: DiscoveryItemDto; inserted: boolean }>(
      "/api/admin/exam-discovery/import-url",
      { method: "POST", body },
    ),
  updateDiscoverySettings: (body: UpdateDiscoverySettingsInput) =>
    apiHttp<{ settings: DiscoverySettingsDto }>(
      "/api/admin/exam-discovery/settings",
      { method: "PATCH", body },
    ),
  approveDiscoveryItem: (id: string, body: ApproveDiscoveryInput) =>
    apiHttp<{ item: DiscoveryItemDto | null; examCycle: AdminExamCycle }>(
      `/api/admin/exam-discovery/${id}/approve`,
      { method: "POST", body },
    ),
  dismissDiscoveryItem: (id: string, body: DismissDiscoveryInput) =>
    apiHttp<{ item: DiscoveryItemDto | null }>(
      `/api/admin/exam-discovery/${id}/dismiss`,
      { method: "POST", body },
    ),

  listExamBlueprints: () =>
    apiHttp<{ blueprints: ExamBlueprintDto[] }>("/api/admin/exam-blueprints"),
  createExamBlueprint: (body: CreateExamBlueprintInput) =>
    apiHttp<{ blueprint: ExamBlueprintDto }>("/api/admin/exam-blueprints", {
      method: "POST",
      body,
    }),
  updateExamBlueprint: (id: string, body: UpdateExamBlueprintInput) =>
    apiHttp<{ blueprint: ExamBlueprintDto }>(
      `/api/admin/exam-blueprints/${id}`,
      { method: "PATCH", body },
    ),
  deleteExamBlueprint: (id: string) =>
    apiHttp<{ deleted: boolean; id: string; slugKey: string }>(
      `/api/admin/exam-blueprints/${id}`,
      { method: "DELETE" },
    ),
  reapplyBlueprintsToDiscovery: () =>
    apiHttp<{ scanned: number; matched: number; cleared: number }>(
      "/api/admin/exam-blueprints/reapply-discovery",
      { method: "POST" },
    ),

  listAdminLatestExams: (params?: {
    status?: LatestExamStatus | "ALL";
    lifecycle?: LatestExamLifecycle | "ALL";
    board?: string;
    q?: string;
  }) =>
    apiHttp<{
      items: LatestExamDetailDto[];
      kpis: LatestExamsKpiCountsDto;
      settings: LatestExamsSettingsDto;
      scanStatus: LatestExamsScanStatusDto;
    }>("/api/admin/latest-exams", {
      query: {
        status: params?.status ?? "ALL",
        lifecycle: params?.lifecycle ?? "ALL",
        board: params?.board ?? "ALL",
        ...(params?.q?.trim() ? { q: params.q.trim() } : {}),
      },
    }),
  getLatestExamsScanStatus: () =>
    apiHttp<{ scanStatus: LatestExamsScanStatusDto }>(
      "/api/admin/latest-exams/scan-status",
    ),
  scanLatestExamsNow: (mode: LatestExamScanMode = "FULL_ACTIVE") =>
    apiHttp<{
      started: boolean;
      scanStatus: LatestExamsScanStatusDto;
    }>("/api/admin/latest-exams/scan-now", {
      method: "POST",
      body: { mode },
    }),
  stopLatestExamsScan: () =>
    apiHttp<{ scanStatus: LatestExamsScanStatusDto }>(
      "/api/admin/latest-exams/scan-stop",
      { method: "POST" },
    ),
  purgeExpiredLatestExams: () =>
    apiHttp<{ purgedCount: number }>("/api/admin/latest-exams/purge-expired", {
      method: "POST",
    }),
  resyncLatestExam: (id: string) =>
    apiHttp<{
      item: LatestExamDetailDto;
      changed: boolean;
      updateNote: string | null;
    }>(`/api/admin/latest-exams/${id}/resync`, { method: "POST" }),
  bumpLatestExam: (id: string) =>
    apiHttp<{ item: LatestExamDetailDto }>(
      `/api/admin/latest-exams/${id}/bump`,
      { method: "POST" },
    ),
  importLatestExamUrl: (body: ImportDiscoveryUrlInput) =>
    apiHttp<{
      item: LatestExamDetailDto;
      inserted: boolean;
      updated: boolean;
      updateNote: string | null;
    }>("/api/admin/latest-exams/import-url", { method: "POST", body }),
  updateLatestExamsSettings: (body: UpdateLatestExamsSettingsInput) =>
    apiHttp<{ settings: LatestExamsSettingsDto }>(
      "/api/admin/latest-exams/settings",
      { method: "PATCH", body },
    ),
  updateLatestExam: (id: string, body: UpdateLatestExamInput) =>
    apiHttp<{ item: LatestExamDetailDto }>(`/api/admin/latest-exams/${id}`, {
      method: "PATCH",
      body,
    }),
  deleteLatestExam: (id: string) =>
    apiHttp<{ deleted: boolean; id: string }>(`/api/admin/latest-exams/${id}`, {
      method: "DELETE",
    }),
  bulkActionLatestExams: (body: {
    ids: string[];
    action: "PUBLISH" | "HIDE" | "DELETE";
  }) =>
    apiHttp<{
      action: "PUBLISH" | "HIDE" | "DELETE";
      affectedCount: number;
      affectedIds: string[];
    }>("/api/admin/latest-exams/bulk-action", {
      method: "POST",
      body,
    }),

  listCycleShifts: (examCycleId: string) =>
    apiHttp<{ examCycleId: string; shifts: CycleShiftSummary[] }>(
      `/api/admin/exam-cycles/${examCycleId}/shifts`,
    ),
  getAuditLogFacets: () =>
    apiHttp<AuditLogFacetsResponse>("/api/admin/audit-logs/facets"),
  listProfileChangeRequests: (
    examCycleId: string,
    status: ProfileChangeStatus | "ALL" = "PENDING",
  ) =>
    apiHttp<ProfileChangeRequestsResponse>(
      "/api/admin/candidates/change-requests",
      { query: { examCycleId, status } },
    ),
  resolveProfileChangeRequest: (id: string, body: ProfileChangeResolveInput) =>
    apiHttp<{ request: ProfileChangeRequestRow }>(
      `/api/admin/candidates/change-requests/${id}/resolve`,
      { method: "POST", body },
    ),
  exportAuditLogsCsv: async (query: Partial<AuditLogQuery>) => {
    const res = await apiHttp.raw("/api/admin/audit-logs/export", {
      query: cleanQueryParams(query),
      responseType: "blob",
      timeout: 30_000,
    });
    if (!res._data) {
      throw new Error("Empty audit CSV response");
    }
    triggerBlobDownload(
      res._data as Blob,
      extractFilename(res.headers.get("content-disposition"), "audit-logs.csv"),
    );
  },

  listAuditLogs: (query: Partial<AuditLogQuery>) =>
    apiHttp<{
      logs: AuditLogRow[];
      total: number;
      limit: number;
      offset: number;
    }>("/api/admin/audit-logs", { query: cleanQueryParams(query) }),
};

export function useAdminExamCycles(enabled = true) {
  return useQuery({
    queryKey: ["admin", "exam-cycles"],
    queryFn: adminApi.listExamCycles,
    enabled,
  });
}

export function useAdminOverview(
  examCycleId: string,
  enabled = true,
  refetchIntervalMs: number | false = 30_000,
) {
  return useQuery({
    queryKey: ["admin", "overview", examCycleId],
    queryFn: () => adminApi.getOverview(examCycleId),
    enabled: enabled && Boolean(examCycleId),
    refetchInterval: refetchIntervalMs === 0 ? false : refetchIntervalMs,
  });
}
