import { z } from "zod";
import {
  extraFieldDefSchema,
  markingSchemeSchema,
  normalizeLegacyParserProfile,
  numericStringSchema,
  parserFetchConfigSchema,
  parserProfileConfigSchema,
  tieBreakerRuleSchema,
} from "./contracts";
import {
  adminRoleSchema,
  examCycleStatusSchema,
  genderSchema,
  horizontalCategorySchema,
  normalizationFormulaSlotSchema,
  paperLanguageSchema,
  parserStrategyTypeSchema,
  quarantineActionSchema,
  quarantineDecisionReasonCodeSchema,
  quarantineDuplicateResolutionSchema,
  quarantineStatusSchema,
  questionFlipStateSchema,
  regionTypeSchema,
  submissionSourceSchema,
  verticalCategorySchema,
} from "./enums";
import {
  compatNormalizationConfigSchema,
  expectedAttendanceRowSchema,
  goldenTestCaseSchema,
  objectionThresholdsSchema,
} from "./normalization";

export const assignParserOnCreateSchema = z.object({
  source: z.enum(["template", "cycle"]),
  sourceId: z.uuid(),
  notes: z.string().max(1000).optional(),
});
export type AssignParserOnCreateInput = z.infer<
  typeof assignParserOnCreateSchema
>;

export const createExamCycleSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .regex(
      /^[a-z0-9-]+$/,
      "Slug must contain lowercase letters, numbers, or hyphens",
    ),
  name: z.string().trim().min(2).max(200),
  examBody: z.string().trim().min(2).max(100),
  regionType: regionTypeSchema,
  supportedLanguages: z.array(paperLanguageSchema).min(1).max(15),
  markingScheme: markingSchemeSchema,
  tieBreakerSequence: z.array(tieBreakerRuleSchema).default([]),
  extraFieldsSchema: z.array(extraFieldDefSchema).default([]),
  allowedHosts: z.array(z.string().trim().min(1).max(255)).default([]),
  challengeFeeInr: z.number().int().min(0).max(50_000).nullable().optional(),
  parseFailureThresholdPct: numericStringSchema.default("2.00000"),
  objectionThresholds: objectionThresholdsSchema.nullable().optional(),
  status: examCycleStatusSchema.default("DRAFT"),
  examStartAt: z.iso.datetime().nullable().optional(),
  examEndAt: z.iso.datetime().nullable().optional(),
  assignParser: assignParserOnCreateSchema.optional(),
  normalizationPresetKey: z.string().trim().max(100).nullable().optional(),
});
export type CreateExamCycleInput = z.infer<typeof createExamCycleSchema>;

export const updateExamCycleSchema = createExamCycleSchema
  .partial()
  .omit({ slug: true, assignParser: true });
export type UpdateExamCycleInput = z.infer<typeof updateExamCycleSchema>;

export const selectorTraceEntrySchema = z.object({
  field: z.string(),
  matchedIndex: z.number().int().nonnegative().nullable(),
  selectorCount: z.number().int().nonnegative(),
  matchedType: z.enum(["css", "xpath"]).nullable(),
  matchCount: z.number().int().nonnegative(),
  extractedPreview: z.string().nullable(),
  status: z.enum(["MATCHED", "OPTIONAL_EMPTY", "FAILED"]),
  durationMs: z.number().nonnegative(),
});
export type SelectorTraceEntry = z.infer<typeof selectorTraceEntrySchema>;

const compatParserProfileSchema = z.preprocess(
  normalizeLegacyParserProfile,
  parserProfileConfigSchema,
);

export const parserSandboxRequestSchema = z.object({
  profile: compatParserProfileSchema,
  html: z
    .string()
    .min(1)
    .max(2 * 1024 * 1024),
  includeTrace: z.boolean().optional(),
  examCycleId: z.uuid().optional(),
});
export type ParserSandboxRequest = z.infer<typeof parserSandboxRequestSchema>;

export const variantRouteDiagnosticSchema = z.object({
  variantId: z.string(),
  profileId: z.string(),
  version: z.number().int().positive(),
  variantKey: z.string(),
  label: z.string(),
  strategyType: parserStrategyTypeSchema,
  priority: z.number().int(),
  enabled: z.boolean(),
  fingerprintScore: z.number().nullable(),
  disqualifiedReason: z.string().nullable(),
  attempted: z.boolean(),
  succeeded: z.boolean(),
  questionCount: z.number().int().nonnegative().optional(),
  durationMs: z.number().nonnegative(),
  error: z.string().nullable(),
});
export type VariantRouteDiagnostic = z.infer<
  typeof variantRouteDiagnosticSchema
>;

export const parserRouterTestRequestSchema = z.object({
  examCycleId: z.uuid(),
  html: z
    .string()
    .min(1)
    .max(2 * 1024 * 1024),
  sourceUrl: z.url().max(2048).optional(),
});
export type ParserRouterTestRequest = z.infer<
  typeof parserRouterTestRequestSchema
>;

export const variantUpdateSchema = z.object({
  enabled: z.boolean().optional(),
  priority: z.number().int().min(1).max(10_000).optional(),
  label: z.string().trim().min(1).max(120).optional(),
});
export type VariantUpdateInput = z.infer<typeof variantUpdateSchema>;

export const variantReorderSchema = z.object({
  orderedVariantIds: z.array(z.uuid()).min(1),
});
export type VariantReorderInput = z.infer<typeof variantReorderSchema>;

export const variantRollbackSchema = z.object({
  targetVersion: z.number().int().positive(),
});
export type VariantRollbackInput = z.infer<typeof variantRollbackSchema>;

export const cloneGlobalTemplateSchema = z.object({
  examCycleId: z.uuid(),
  variantKey: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9_-]+$/),
  label: z.string().trim().min(1).max(120).optional(),
  priority: z.number().int().min(1).max(10_000).default(100),
});
export type CloneGlobalTemplateInput = z.infer<
  typeof cloneGlobalTemplateSchema
>;

export const createGlobalTemplateSchema = z.object({
  variantKey: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(
      /^[a-z0-9_-]+$/,
      "Template key must use lowercase letters, numbers, hyphens, or underscores",
    ),
  notes: z.string().trim().max(1000).nullable().optional(),
  priority: z.number().int().min(1).max(10_000).default(100),
  profile: compatParserProfileSchema,
});
export type CreateGlobalTemplateInput = z.infer<
  typeof createGlobalTemplateSchema
>;

export const updateGlobalTemplateSchema = z.object({
  variantKey: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(
      /^[a-z0-9_-]+$/,
      "Template key must use lowercase letters, numbers, hyphens, or underscores",
    )
    .optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  priority: z.number().int().min(1).max(10_000).optional(),
  profile: compatParserProfileSchema.optional(),
});
export type UpdateGlobalTemplateInput = z.infer<
  typeof updateGlobalTemplateSchema
>;

export const parserTestFetchRequestSchema = z.object({
  url: z.url().max(2048),
  fetch: parserFetchConfigSchema,
  examCycleId: z.uuid().optional(),
});
export type ParserTestFetchRequest = z.infer<
  typeof parserTestFetchRequestSchema
>;

export const parserSkeletonRequestSchema = z.object({
  html: z
    .string()
    .min(1)
    .max(2 * 1024 * 1024),
  maxLines: z.number().int().min(20).max(1000).default(250),
  collapseRepeats: z.boolean().default(true),
});
export type ParserSkeletonRequest = z.infer<typeof parserSkeletonRequestSchema>;

export const pickedElementMessageSchema = z.object({
  type: z.literal("RANKMITRA_ELEMENT_PICKED"),
  tag: z.string().min(1).max(32),
  textPreview: z.string().max(200),
  cssCandidates: z.array(z.string().min(1).max(300)).max(8),
  xpathCandidates: z.array(z.string().min(1).max(300)).max(8),
  cssMatchCounts: z.array(z.number().int().nonnegative()).max(8).optional(),
  xpathMatchCounts: z.array(z.number().int().nonnegative()).max(8).optional(),
  hasBgColor: z.string().max(64).optional(),
  imageSrc: z.string().max(500).optional(),
});
export type PickedElementMessage = z.infer<typeof pickedElementMessageSchema>;

export const parserFixtureCaseSchema = z.object({
  id: z.string().trim().min(1).max(100),
  html: z
    .string()
    .min(1)
    .max(2 * 1024 * 1024),
  expectedQuestionCount: z.number().int().positive(),
  expectedRollNumber: z.string().trim().min(1).optional(),
  expectedCandidateName: z.string().trim().min(1).optional(),
});
export type ParserFixtureCase = z.infer<typeof parserFixtureCaseSchema>;

export const parserRegressionRequestSchema = z.object({
  profile: compatParserProfileSchema,
  fixtures: z.array(parserFixtureCaseSchema).min(5).max(10),
});
export type ParserRegressionRequest = z.infer<
  typeof parserRegressionRequestSchema
>;

export const parserPublishSchema = z.object({
  examCycleId: z.uuid(),
  profile: compatParserProfileSchema,
  fixtures: z.array(parserFixtureCaseSchema).min(1).max(10),
  variantKey: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9_-]+$/)
    .default("default"),
  label: z.string().trim().min(1).max(120).optional(),
  priority: z.number().int().min(1).max(10_000).optional(),
  notes: z.string().max(1000).optional(),
});
export type ParserPublishInput = z.infer<typeof parserPublishSchema>;

export const parserRollbackSchema = z.object({
  examCycleId: z.uuid(),
  targetVersion: z.number().int().positive(),
});
export type ParserRollbackInput = z.infer<typeof parserRollbackSchema>;

export const parserAssignSchema = z.object({
  examCycleId: z.uuid(),
  source: z.enum(["template", "version", "cycle"]),
  sourceId: z.uuid(),
  notes: z.string().max(1000).optional(),
});
export type ParserAssignInput = z.infer<typeof parserAssignSchema>;

export const normalizationPublishRequestSchema = z.object({
  examCycleId: z.uuid(),
  formulaSlot: normalizationFormulaSlotSchema.default("PRIMARY"),
  config: compatNormalizationConfigSchema,
  goldenCases: z.array(goldenTestCaseSchema).min(1),
  shadowDryRunPassed: z.boolean(),
  dryRunSnapshotDigest: z.string().min(1).max(128).optional(),
});
export type NormalizationPublishRequest = z.infer<
  typeof normalizationPublishRequestSchema
>;

export const finalKeyEntrySchema = z.object({
  shiftKey: z.string().trim().min(1).max(100),
  questionId: z.string().trim().min(1).max(128),
  officialKey: z.string().trim().min(1).max(64),
  transition: z.enum(["RIGHT", "BONUS", "DROPPED"]),
});
export type FinalKeyEntry = z.infer<typeof finalKeyEntrySchema>;

export const finalKeyReleaseInputSchema = z.object({
  examCycleId: z.uuid(),
  stage: z.enum(["REVISED", "FINAL"]).default("FINAL"),
  entries: z.array(finalKeyEntrySchema).min(1).max(5000),
  chunkSize: z.number().int().min(1).max(1000).default(200),
  notes: z.string().max(1000).optional(),
});
export type FinalKeyReleaseInput = z.infer<typeof finalKeyReleaseInputSchema>;

export const finalKeyImpactPreviewSchema = z.object({
  examCycleId: z.uuid(),
  impactedSubmissions: z.number().int().nonnegative(),
  totalCleanSubmissions: z.number().int().nonnegative(),
  quarantinedExcluded: z.number().int().nonnegative(),
  flipCounts: z.record(questionFlipStateSchema, z.number().int().nonnegative()),
  averageDelta: numericStringSchema,
});
export type FinalKeyImpactPreview = z.infer<typeof finalKeyImpactPreviewSchema>;

export const finalKeyRescoreResultSchema = z.object({
  releaseId: z.uuid(),
  version: z.number().int().positive(),
  stage: z.enum(["REVISED", "FINAL"]),
  processedSubmissions: z.number().int().nonnegative(),
  impactedSubmissions: z.number().int().nonnegative(),
  questionDiffsWritten: z.number().int().nonnegative(),
  chunksProcessed: z.number().int().nonnegative(),
  chunkSize: z.number().int().positive(),
  flipCounts: z.record(questionFlipStateSchema, z.number().int().nonnegative()),
});
export type FinalKeyRescoreResult = z.infer<typeof finalKeyRescoreResultSchema>;

export const finalKeyRollbackSchema = z.object({
  examCycleId: z.uuid(),
  releaseId: z.uuid(),
});
export type FinalKeyRollbackInput = z.infer<typeof finalKeyRollbackSchema>;

export const finalKeyRefreshRequestSchema = z.object({
  url: z.url().optional(),
});
export type FinalKeyRefreshRequest = z.infer<
  typeof finalKeyRefreshRequestSchema
>;

export const finalKeyAlertResolveSchema = z.object({
  action: z.enum(["APPLY", "DISMISS"]),
  officialKey: z.string().trim().min(1).max(64).optional(),
  transition: z.enum(["RIGHT", "BONUS", "DROPPED"]).optional(),
  note: z.string().trim().max(500).optional(),
});
export type FinalKeyAlertResolveInput = z.infer<
  typeof finalKeyAlertResolveSchema
>;

export interface KeySyncCandidateVoteDto {
  officialKey: string;
  transition: "RIGHT" | "BONUS" | "DROPPED";
  voteCount: number;
}

export interface AnswerKeySyncAlertDto {
  id: string;
  examCycleId: string;
  shiftKey: string;
  questionId: string | null;
  alertType:
    | "CONFLICT"
    | "MASS_FLIP_HOLD"
    | "COLLECTING_QUORUM"
    | "AUTO_APPLIED";
  status: "OPEN" | "RESOLVED" | "DISMISSED" | "AUTO_APPLIED";
  candidatesJson: KeySyncCandidateVoteDto[];
  detailsJson: Record<string, unknown> | null;
  appliedReleaseId: string | null;
  resolutionNote: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AnswerKeyQuorumProgressDto {
  shiftKey: string;
  questionId: string;
  officialKey: string;
  transition: "RIGHT" | "BONUS" | "DROPPED";
  voteCount: number;
  requiredQuorum: number;
}

export interface AnswerKeySyncStatusDto {
  examCycleId: string;
  autoRescoreEnabled: boolean;
  minQuorum: number;
  maxFlipPct: number;
  openAlerts: AnswerKeySyncAlertDto[];
  collectingQuorum: AnswerKeyQuorumProgressDto[];
  recentAutoApplied: AnswerKeySyncAlertDto[];
}

export const quarantineDecisionReasonSchema = z.object({
  code: quarantineDecisionReasonCodeSchema,
  note: z.string().trim().max(1000).optional(),
});
export type QuarantineDecisionReason = z.infer<
  typeof quarantineDecisionReasonSchema
>;

export const quarantineReviewSchema = z
  .object({
    status: quarantineStatusSchema.exclude(["PENDING"]).optional(),
    action: quarantineActionSchema.optional(),
    decisionReason: quarantineDecisionReasonSchema.optional(),
    duplicateResolution: quarantineDuplicateResolutionSchema.optional(),
    resolutionNote: z.string().trim().max(1000).optional(),
  })
  .refine(
    (data) => Boolean(data.status || data.action || data.duplicateResolution),
    {
      message: "Provide status, action, or duplicateResolution",
    },
  )
  .refine(
    (data) =>
      Boolean(
        (data.resolutionNote && data.resolutionNote.trim().length > 0) ||
          data.decisionReason ||
          data.duplicateResolution,
      ),
    {
      message: "Provide resolutionNote or a structured decisionReason",
    },
  );
export type QuarantineReviewInput = z.infer<typeof quarantineReviewSchema>;

export const quarantineBulkActionSchema = z.object({
  ids: z.array(z.uuid()).min(1).max(50),
  action: z.enum(["DISMISS", "REJECT", "RETRY_PARSE"]),
  decisionReason: quarantineDecisionReasonSchema.optional(),
  resolutionNote: z.string().trim().max(1000).optional(),
});
export type QuarantineBulkActionInput = z.infer<
  typeof quarantineBulkActionSchema
>;

export interface QuarantineExistingSubmissionSummary {
  id: string;
  candidateName: string;
  rollNumber: string;
  shiftKey: string;
  verticalCategory: string;
  horizontalCategory: string;
  gender: string;
  regionCode: string | null;
  paperLanguage: string;
  sourceType: string;
  sourceUrl: string | null;
  rawScore: string | null;
  bonusMarks: string | null;
  accuracyPct: string | null;
  rightCount: number | null;
  wrongCount: number | null;
  unattemptedCount: number | null;
  createdAt: string;
}

export interface QuarantineCounts {
  total: number;
  pending: number;
  escalated: number;
  resolved: number;
  byReason: {
    PARSE_FAILURE_CAPTURE: number;
    CONFLICTING_DUPLICATE_ROLL: number;
    IMPOSSIBLE_SCORE_BOUNDS: number;
    TAMPERED_HTML_CHECKSUM: number;
  };
}

export interface QuarantineHtmlPreviewResponse {
  id: string;
  fileName: string | null;
  byteLength: number;
  sanitized: true;
  html: string;
}

export interface QuarantineRetryParseResult {
  ok: true;
  quarantineId: string;
  submissionId: string | null;
  quarantineStatus:
    | "PENDING"
    | "ESCALATED"
    | "APPROVED"
    | "REJECTED"
    | "DISMISSED";
  isQuarantined: boolean;
  quarantineReasons: string[];
  candidateName: string;
  rollNumber: string;
  questionCount: number;
  rawScore: string;
  parserProfileVersion: number;
}

export interface QuarantineBulkActionResult {
  action: "DISMISS" | "REJECT" | "RETRY_PARSE";
  succeeded: string[];
  failed: Array<{
    id: string;
    error: string;
    code?: string;
    failedFields?: string[];
  }>;
}

export const attendanceBatchSchema = z.object({
  rows: z.array(expectedAttendanceRowSchema).min(1).max(500),
});
export type AttendanceBatchInput = z.infer<typeof attendanceBatchSchema>;

export const vacancyRowSchema = z.object({
  postCode: z.string().trim().min(1).max(64),
  postName: z.string().trim().min(1).max(200),
  regionCode: z.string().trim().min(1).max(64).default("ALL"),
  verticalCategory: verticalCategorySchema,
  vacancies: z.number().int().min(0).max(1_000_000),
  cutoffLow: numericStringSchema.nullable().optional(),
  cutoffMid: numericStringSchema.nullable().optional(),
  cutoffHigh: numericStringSchema.nullable().optional(),
});
export type VacancyRow = z.infer<typeof vacancyRowSchema>;

export const vacancyBatchSchema = z.object({
  rows: z.array(vacancyRowSchema).min(1).max(1000),
});
export type VacancyBatchInput = z.infer<typeof vacancyBatchSchema>;

export const candidateTagUpdateSchema = z.object({
  verticalCategory: verticalCategorySchema.optional(),
  horizontalCategory: horizontalCategorySchema.optional(),
  regionCode: z.string().trim().min(1).max(64).nullable().optional(),
  paperLanguage: paperLanguageSchema.optional(),
  extraFields: z.record(z.string(), z.unknown()).optional(),
  reason: z.string().trim().min(1).max(500),
});
export type CandidateTagUpdateInput = z.infer<typeof candidateTagUpdateSchema>;

export const CANDIDATE_SORT_OPTIONS = [
  "newest",
  "raw_desc",
  "raw_asc",
  "normalized_desc",
  "accuracy_asc",
] as const;
export const candidateSortSchema = z.enum(CANDIDATE_SORT_OPTIONS);
export type CandidateSort = z.infer<typeof candidateSortSchema>;

export const CANDIDATE_STATUS_FILTERS = [
  "ACTIVE",
  "PARTIAL",
  "QUARANTINED",
] as const;
export const candidateStatusFilterSchema = z.enum(CANDIDATE_STATUS_FILTERS);
export type CandidateStatusFilter = z.infer<typeof candidateStatusFilterSchema>;

export const candidateExplorerFilterSchema = z.object({
  examCycleId: z.uuid(),
  q: z.string().trim().max(200).optional(),
  shiftKey: z.string().trim().min(1).max(200).optional(),
  verticalCategory: verticalCategorySchema.optional(),
  horizontalCategory: horizontalCategorySchema.optional(),
  gender: genderSchema.optional(),
  regionCode: z.string().trim().min(1).max(64).optional(),
  paperLanguage: paperLanguageSchema.optional(),
  status: candidateStatusFilterSchema.optional(),
  sourceType: submissionSourceSchema.optional(),
  minRawScore: numericStringSchema.optional(),
  maxRawScore: numericStringSchema.optional(),
  hasFinalDiff: z
    .union([z.boolean(), z.enum(["true", "false"])])
    .transform((v) => v === true || v === "true")
    .optional(),
});
export type CandidateExplorerFilter = z.infer<
  typeof candidateExplorerFilterSchema
>;

export const candidateExplorerQuerySchema =
  candidateExplorerFilterSchema.extend({
    sort: candidateSortSchema.default("newest"),
    cursor: z.string().trim().min(1).max(512).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  });
export type CandidateExplorerQuery = z.infer<
  typeof candidateExplorerQuerySchema
>;

export const candidateProfileUpdateSchema = z.object({
  verticalCategory: verticalCategorySchema.optional(),
  horizontalCategory: horizontalCategorySchema.optional(),
  gender: genderSchema.optional(),
  regionCode: z.string().trim().min(1).max(64).nullable().optional(),
  paperLanguage: paperLanguageSchema.optional(),
  extraFields: z.record(z.string(), z.unknown()).optional(),
  reason: z.string().trim().min(1).max(500),
});
export type CandidateProfileUpdateInput = z.infer<
  typeof candidateProfileUpdateSchema
>;

export const candidatePasscodeResetSchema = z.object({
  reason: z.string().trim().min(1).max(500),
});
export type CandidatePasscodeResetInput = z.infer<
  typeof candidatePasscodeResetSchema
>;

export const candidateQuarantineToggleSchema = z.object({
  action: z.enum(["QUARANTINE", "RESTORE"]),
  reason: z.string().trim().min(1).max(500),
});
export type CandidateQuarantineToggleInput = z.infer<
  typeof candidateQuarantineToggleSchema
>;

export const candidateBulkActionSchema = z.discriminatedUnion("scope", [
  z.object({
    scope: z.literal("ids"),
    action: z.enum(["QUARANTINE", "RESTORE", "RESCORE"]),
    ids: z.array(z.uuid()).min(1).max(100),
    reason: z.string().trim().min(1).max(500),
  }),
  z.object({
    scope: z.literal("filter"),
    action: z.enum(["QUARANTINE", "RESTORE", "RESCORE"]),
    filter: candidateExplorerFilterSchema,
    expectedCount: z.number().int().min(1).max(500),
    reason: z.string().trim().min(1).max(500),
  }),
]);
export type CandidateBulkActionInput = z.infer<
  typeof candidateBulkActionSchema
>;

export interface CandidateExplorerRow {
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
  sourceType: "URL" | "HTML_UPLOAD" | "MANUAL";
  sourceUrl: string | null;
  isQuarantined: boolean;
  isPartial?: boolean;
  partialProgress?: {
    loadedParts: number;
    totalParts: number;
    loadedSections: string[];
    pendingSections: string[];
  } | null;
  hasPasscode: boolean;
  hasHtmlCapture: boolean;
  matchedStrategyType: string;
  parserVersion: number | null;
  parserVariantKey: string | null;
  rawScore: string | null;
  normalizedScore: string | null;
  bonusMarks: string | null;
  accuracyPct: string | null;
  rightCount: number | null;
  wrongCount: number | null;
  unattemptedCount: number | null;
  snapshotStage: string | null;
  snapshotVersion: number | null;
  finalDiff: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CandidateExplorerSummary {
  totalMatched: number;
  activeCount: number;
  partialCount: number;
  quarantinedCount: number;
  urlCount: number;
  htmlCount: number;
  avgRawScore: string | null;
}

export interface CandidateExplorerResponse {
  examCycleId: string;
  items: CandidateExplorerRow[];
  nextCursor: string | null;
  summary: CandidateExplorerSummary;
  shifts: string[];
}

export interface CandidateInspectSnapshot {
  id: string;
  version: number;
  snapshotStage: string;
  answerKeyVersion: number;
  rawScore: string;
  bonusMarks: string;
  bonusIncludedInTotal: boolean;
  normalizedScore: string | null;
  accuracyPct: string;
  scoreDiffFromPrevious: string | null;
  attemptedCount: number;
  unattemptedCount: number;
  rightCount: number;
  wrongCount: number;
  subjectBreakdown: Array<{
    subject: string;
    attempted: number;
    unattempted: number;
    right: number;
    wrong: number;
    bonus: number;
    dropped: number;
    marks: string;
    subjectRank: number | null;
  }>;
  rankMetrics: {
    uploadedRank: number | null;
    projectedOverallRankMin: number | null;
    projectedOverallRankMax: number | null;
    sharedScoreRank: number | null;
    tieBrokenRank: number | null;
    decidingRule: string | null;
    lowSample: boolean;
  } | null;
  createdAt: string;
}

export interface CandidateInspectQuestion {
  questionId: string;
  section: string;
  normalizedSubject: string;
  chosenOption: string | null;
  officialKey: string | null;
  status: string;
  flipState: string | null;
  tentativeStatus: string | null;
  finalStatus: string | null;
  scoreDelta: string | null;
  objectionDecision: "OPEN" | "VERIFIED" | "DISMISSED" | null;
  objectionNote: string | null;
}

export interface CandidateInspectAuditLog {
  id: string;
  actorUserId: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  beforeJson: Record<string, unknown> | null;
  afterJson: Record<string, unknown> | null;
  createdAt: string;
}

export interface CandidateInspectResponse {
  candidate: {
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
    sourceType: "URL" | "HTML_UPLOAD" | "MANUAL";
    sourceUrl: string | null;
    isQuarantined: boolean;
    hasPasscode: boolean;
    hasHtmlCapture: boolean;
    linkedQuarantineId: string | null;
    createdAt: string;
    updatedAt: string;
  };
  parserProfile: {
    id: string;
    version: number;
    variantKey: string;
    strategyType: string;
    checksum: string;
  } | null;
  latestSnapshot: CandidateInspectSnapshot | null;
  tentativeSnapshot: CandidateInspectSnapshot | null;
  finalDiff: string | null;
  snapshots: CandidateInspectSnapshot[];
  questions: CandidateInspectQuestion[];
  auditLogs: CandidateInspectAuditLog[];
}

export interface CandidateRescoreResult {
  ok: true;
  submissionId: string;
  mode: "REPARSE_HTML" | "RESCORE_STORED";
  snapshotVersion: number;
  rawScore: string;
  scoreDiffFromPrevious: string | null;
  questionCount: number;
  parserProfileVersion: number | null;
}

export interface CandidateBulkActionResult {
  action: "QUARANTINE" | "RESTORE" | "RESCORE";
  scope: "ids" | "filter";
  totalTargeted: number;
  succeeded: string[];
  failed: Array<{ id: string; error: string }>;
  skippedPartialCount?: number;
}

export interface CandidateHtmlPreviewResponse {
  id: string;
  byteLength: number;
  sanitized: true;
  html: string;
}

export const broadcastStatusSchema = z.enum([
  "DRAFT",
  "SCHEDULED",
  "PUBLISHED",
]);

export const broadcastNoteInputSchema = z.object({
  channel: z.string().trim().min(1).max(64).default("@Rankmitra"),
  title: z.string().trim().min(2).max(200),
  body: z.string().trim().min(2).max(4000),
  categoryTag: z.string().trim().min(1).max(64).default("CUTOFF_UPDATE"),
  status: broadcastStatusSchema.default("DRAFT"),
  scheduledAt: z.iso.datetime().nullable().optional(),
});
export type BroadcastNoteInput = z.infer<typeof broadcastNoteInputSchema>;

export const broadcastNoteUpdateSchema = broadcastNoteInputSchema.partial();
export type BroadcastNoteUpdateInput = z.infer<
  typeof broadcastNoteUpdateSchema
>;

export const AUDIT_LOG_CATEGORIES = [
  "ALL",
  "CONFIG",
  "DESTRUCTIVE",
  "MODERATION",
  "EXPORTS",
] as const;
export const auditLogCategorySchema = z.enum(AUDIT_LOG_CATEGORIES);
export type AuditLogCategory = z.infer<typeof auditLogCategorySchema>;

export const auditLogQuerySchema = z.object({
  q: z.string().trim().min(1).max(200).optional(),
  actorRole: adminRoleSchema.optional(),
  actorUserId: z.string().trim().min(1).max(200).optional(),
  action: z.string().trim().min(1).max(120).optional(),
  category: auditLogCategorySchema.optional(),
  targetType: z.string().trim().min(1).max(120).optional(),
  targetId: z.string().trim().min(1).max(200).optional(),
  requestId: z.string().trim().min(1).max(200).optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type AuditLogQuery = z.infer<typeof auditLogQuerySchema>;

export interface AuditLogActorFacet {
  id: string;
  email: string | null;
  name: string | null;
  role: z.infer<typeof adminRoleSchema>;
  isSystem: boolean;
  count: number;
}

export interface AuditLogFacetsResponse {
  actions: string[];
  targetTypes: string[];
  actors: AuditLogActorFacet[];
  last24hCount: number;
  destructive24hCount: number;
  exports24hCount: number;
  activeActors24hCount: number;
  categoryCounts: Record<AuditLogCategory, number>;
}

export interface CycleShiftSummary {
  shiftKey: string;
  candidateCount: number;
}
