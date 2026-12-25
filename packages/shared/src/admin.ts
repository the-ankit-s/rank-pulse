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
  horizontalCategorySchema,
  paperLanguageSchema,
  parserStrategyTypeSchema,
  quarantineStatusSchema,
  questionFlipStateSchema,
  regionTypeSchema,
  verticalCategorySchema,
} from "./enums";
import {
  expectedAttendanceRowSchema,
  goldenTestCaseSchema,
  normalizationFormulaConfigSchema,
  objectionThresholdsSchema,
} from "./normalization";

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
});
export type CreateExamCycleInput = z.infer<typeof createExamCycleSchema>;

export const updateExamCycleSchema = createExamCycleSchema
  .partial()
  .omit({ slug: true });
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

export const normalizationPublishRequestSchema = z.object({
  examCycleId: z.uuid(),
  config: normalizationFormulaConfigSchema,
  goldenCases: z.array(goldenTestCaseSchema).min(1),
  shadowDryRunPassed: z.boolean(),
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

export const quarantineReviewSchema = z.object({
  status: quarantineStatusSchema.exclude(["PENDING"]),
  resolutionNote: z.string().trim().min(1).max(1000),
});
export type QuarantineReviewInput = z.infer<typeof quarantineReviewSchema>;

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

export const auditLogQuerySchema = z.object({
  actorRole: adminRoleSchema.optional(),
  action: z.string().trim().min(1).max(120).optional(),
  targetType: z.string().trim().min(1).max(120).optional(),
  targetId: z.string().trim().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type AuditLogQuery = z.infer<typeof auditLogQuerySchema>;
