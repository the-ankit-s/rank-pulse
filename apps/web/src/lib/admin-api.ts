import type {
  AttendanceBatchInput,
  AuditLogQuery,
  BroadcastNoteInput,
  BroadcastNoteUpdateInput,
  CandidateTagUpdateInput,
  CreateExamCycleInput,
  ExtraFieldDef,
  FinalKeyImpactPreview,
  FinalKeyReleaseInput,
  FinalKeyRescoreResult,
  GoldenRunResult,
  GoldenTestCase,
  MarkingScheme,
  NormalizationFormulaConfig,
  ObjectionSummary,
  ObjectionThresholds,
  PaperLanguage,
  ParsedQuestion,
  ParsedStudentMetadata,
  ParserFixtureCase,
  ParserProfileConfig,
  QuarantineReason,
  QuarantineStatus,
  RegionType,
  ShadowDryRunResult,
  TieBreakerRule,
  UpdateExamCycleInput,
  VacancyBatchInput,
} from "@repo/shared";
import { useQuery } from "@tanstack/react-query";
import { env } from "@/env";
import { apiHttp } from "./http";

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
}

export interface ParserVersionRow {
  id: string;
  examCycleId: string;
  version: number;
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
  sampleQuestions?: ParsedQuestion[];
  error?: string;
  code?: string;
  failedFields?: string[];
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
  presetName: string | null;
  expression: string;
  scoreFloor: string | null;
  scoreCeiling: string | null;
  minSampleCount: number;
  goldenTestsPassed: boolean;
  shadowDryRunPassed: boolean;
  notes: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface AnswerKeyReleaseRow {
  id: string;
  examCycleId: string;
  version: number;
  stage: string;
  status: "DRAFT" | "FROZEN" | "PUBLISHED" | "ROLLED_BACK";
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

export const adminApi = {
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

  listParserVersions: (examCycleId: string) =>
    apiHttp<{ examCycleId: string; versions: ParserVersionRow[] }>(
      `/api/admin/parser/versions/${examCycleId}`,
    ),
  runParserSandbox: (profile: ParserProfileConfig, html: string) =>
    apiHttp<ParserSandboxResult>("/api/admin/parser/sandbox", {
      method: "POST",
      body: { profile, html },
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
  listFailedCaptures: (examCycleId?: string) =>
    apiHttp<{ captures: QuarantineRow[] }>(
      "/api/admin/parser/failed-captures",
      {
        query: examCycleId ? { examCycleId } : undefined,
      },
    ),
  downloadFailedCaptureHtml: async (quarantineId: string) => {
    const res = await fetch(
      `${env.NEXT_PUBLIC_API_URL}/api/admin/parser/failed-captures/${quarantineId}/html`,
      { credentials: "include" },
    );
    if (!res.ok) {
      throw new Error(`Failed to download capture (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `capture-${quarantineId}.html`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },

  getPresets: () => apiHttp<NormalizationPresetMap>("/api/analytics/presets"),
  listNormalizationVersions: (examCycleId: string) =>
    apiHttp<{ examCycleId: string; versions: NormalizationVersionRow[] }>(
      `/api/admin/normalization/versions/${examCycleId}`,
    ),
  validateNormalization: (
    config: NormalizationFormulaConfig,
    goldenCases: GoldenTestCase[],
  ) =>
    apiHttp<GoldenRunResult>("/api/admin/normalization/validate", {
      method: "POST",
      body: { config, goldenCases },
    }),
  dryRunNormalization: (body: {
    draftConfig: NormalizationFormulaConfig;
    activeConfig: NormalizationFormulaConfig;
    candidates: {
      id: string;
      shiftKey: string;
      isQuarantined?: boolean;
      shiftSampleCount: number;
      variables: Record<string, string>;
    }[];
  }) =>
    apiHttp<ShadowDryRunResult>("/api/admin/normalization/dry-run", {
      method: "POST",
      body,
    }),
  publishNormalization: (body: {
    examCycleId: string;
    config: NormalizationFormulaConfig;
    goldenCases: GoldenTestCase[];
    shadowDryRunPassed: boolean;
  }) =>
    apiHttp<{
      formula: NormalizationVersionRow;
      goldenResult: GoldenRunResult;
    }>("/api/admin/normalization/publish", { method: "POST", body }),
  rollbackNormalization: (examCycleId: string, targetVersion: number) =>
    apiHttp<{ formula: NormalizationVersionRow }>(
      "/api/admin/normalization/rollback",
      { method: "POST", body: { examCycleId, targetVersion } },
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
    apiHttp<{ examCycleId: string; items: QuarantineRow[] }>(
      `/api/admin/quarantine/${examCycleId}`,
    ),
  reviewQuarantine: (
    id: string,
    body: { status: "APPROVED" | "REJECTED"; resolutionNote: string },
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

  listAuditLogs: (query: Partial<AuditLogQuery>) =>
    apiHttp<{
      logs: AuditLogRow[];
      total: number;
      limit: number;
      offset: number;
    }>("/api/admin/audit-logs", { query }),
};

export function useAdminExamCycles(enabled = true) {
  return useQuery({
    queryKey: ["admin", "exam-cycles"],
    queryFn: adminApi.listExamCycles,
    enabled,
  });
}
