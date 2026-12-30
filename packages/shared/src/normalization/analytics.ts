import { z } from "zod";
import { numericStringSchema } from "../contracts";
import {
  horizontalCategorySchema,
  normalizedSubjectSchema,
  verticalCategorySchema,
} from "../core/enums";

export const confidenceBandSchema = z.object({
  low: numericStringSchema,
  mid: numericStringSchema,
  high: numericStringSchema,
  sampleCount: z.number().int().nonnegative(),
  lowSample: z.boolean(),
});
export type ConfidenceBand = z.infer<typeof confidenceBandSchema>;

export const shiftDifficultyRowSchema = z.object({
  shiftKey: z.string(),
  candidateCount: z.number().int().nonnegative(),
  meanRawScore: numericStringSchema,
  sdRawScore: numericStringSchema,
  topCohortMean: numericStringSchema,
  difficultyRank: z.number().int().positive(),
  lowSample: z.boolean(),
  confidenceBand: confidenceBandSchema,
});
export type ShiftDifficultyRow = z.infer<typeof shiftDifficultyRowSchema>;

export const histogramQuerySchema = z.object({
  mode: z.enum(["raw", "normalized"]).default("raw"),
  score: numericStringSchema,
  step: numericStringSchema.default("0.50000"),
  shiftKey: z.string().optional(),
  verticalCategory: verticalCategorySchema.optional(),
});
export type HistogramQuery = z.infer<typeof histogramQuerySchema>;

export const histogramResponseSchema = z.object({
  mode: z.enum(["raw", "normalized"]),
  score: numericStringSchema,
  step: numericStringSchema,
  totalCandidates: z.number().int().nonnegative(),
  exactCount: z.number().int().nonnegative(),
  atOrAboveCount: z.number().int().nonnegative(),
  belowCount: z.number().int().nonnegative(),
  buckets: z.array(
    z.object({
      bucketStart: numericStringSchema,
      count: z.number().int().nonnegative(),
    }),
  ),
});
export type HistogramResponse = z.infer<typeof histogramResponseSchema>;

export const tieBreakerCandidateSchema = z.object({
  rollNumber: z.string().min(1),
  candidateName: z.string().min(1),
  dob: z.string().min(1),
  score: numericStringSchema,
  negativeMarks: numericStringSchema.default("0.00000"),
  sectionScores: z
    .partialRecord(normalizedSubjectSchema, numericStringSchema)
    .default({}),
});
export type TieBreakerCandidate = z.infer<typeof tieBreakerCandidateSchema>;

export const tieBreakerPreviewRowSchema = z.object({
  rollNumber: z.string(),
  candidateName: z.string(),
  score: numericStringSchema,
  sharedScoreRank: z.number().int().positive(),
  tieBrokenRank: z.number().int().positive(),
  decidingRule: z.string(),
});
export type TieBreakerPreviewRow = z.infer<typeof tieBreakerPreviewRowSchema>;

export const objectionThresholdsSchema = z.object({
  cohortTopPct: z.number().int().min(1).max(50).default(10),
  minCohortAttempts: z.number().int().min(1).max(1000).default(30),
  minRivalSharePct: z.number().int().min(50).max(100).default(60),
  minLeadMultiple: z.number().int().min(2).max(20).default(3),
});
export type ObjectionThresholds = z.infer<typeof objectionThresholdsSchema>;

export const objectionOptionShareSchema = z.object({
  canonicalOptionKey: z.string(),
  count: z.number().int().nonnegative(),
  sharePct: numericStringSchema,
  isOfficialKey: z.boolean(),
});

export const objectionPrioritySchema = z.enum([
  "HIGH_OBJECTION_PRIORITY",
  "SUPPRESSED_SPLIT_VOTE",
  "NO_OBJECTION",
]);

export const objectionItemSchema = z.object({
  shiftKey: z.string(),
  questionId: z.string(),
  topCohortAttempts: z.number().int().nonnegative(),
  officialKey: z.string().nullable(),
  officialCount: z.number().int().nonnegative(),
  leadingRivalKey: z.string().nullable(),
  leadingRivalCount: z.number().int().nonnegative(),
  leadingRivalSharePct: numericStringSchema,
  leadMultiple: numericStringSchema.nullable(),
  priority: objectionPrioritySchema,
  challengeFeeInr: z.number().int().nonnegative().nullable(),
  options: z.array(objectionOptionShareSchema),
});
export type ObjectionItem = z.infer<typeof objectionItemSchema>;

export const objectionSummarySchema = z.object({
  examCycleId: z.string(),
  shiftKey: z.string(),
  challengeFeeInr: z.number().int().nonnegative().nullable(),
  thresholds: objectionThresholdsSchema,
  items: z.array(objectionItemSchema),
  skippedLowAttemptsCount: z.number().int().nonnegative(),
});
export type ObjectionSummary = z.infer<typeof objectionSummarySchema>;

export const expectedAttendanceRowSchema = z.object({
  shiftKey: z.string().min(1),
  verticalCategory: verticalCategorySchema,
  expectedCount: z.number().int().positive(),
});
export type ExpectedAttendanceRow = z.infer<typeof expectedAttendanceRowSchema>;

export const horizontalBandRowSchema = z.object({
  horizontalCategory: horizontalCategorySchema,
  sampleCount: z.number().int().nonnegative(),
  lowSample: z.boolean(),
});
