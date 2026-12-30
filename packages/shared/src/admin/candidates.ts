import { z } from "zod";
import { numericStringSchema } from "../contracts";
import {
  genderSchema,
  horizontalCategorySchema,
  paperLanguageSchema,
  submissionSourceSchema,
  verticalCategorySchema,
} from "../core/enums";
import { expectedAttendanceRowSchema } from "../normalization";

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
  claimStatus: z.enum(["CLAIMED", "UNCLAIMED"]).optional(),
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

export const candidateUnclaimSchema = z.object({
  reason: z.string().trim().min(1).max(500),
});
export type CandidateUnclaimInput = z.infer<typeof candidateUnclaimSchema>;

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
  ownerUserId?: string | null;
  ownerEmail?: string | null;
  ownerName?: string | null;
  ownerRole?: string | null;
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
  claimedCount?: number;
  unclaimedCount?: number;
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
    owner?: {
      id: string;
      name: string;
      email: string;
      role: string;
      providers: string[];
    } | null;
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
