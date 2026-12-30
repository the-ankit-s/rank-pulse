import { z } from "zod";
import { numericStringSchema } from "../contracts";
import {
  normalizationFormulaSlotSchema,
  normalizedSubjectSchema,
} from "../core/enums";
import {
  compatNormalizationConfigSchema,
  normalizationGuardFlagSchema,
  normalizationVariablesSchema,
} from "./formulas";

export const shiftDistributionSchema = z.object({
  shiftKey: z.string().trim().min(1).max(120),
  scores: z.array(numericStringSchema).min(1).max(5000),
});
export type ShiftDistribution = z.infer<typeof shiftDistributionSchema>;

export const goldenTestCaseSchema = z.object({
  id: z.string().min(1),
  description: z.string().min(1),
  shiftSampleCount: z.number().int().positive().default(100),
  variables: normalizationVariablesSchema,
  /** Optional dropped-question proration inputs. */
  totalQuestions: z.number().int().positive().optional(),
  droppedQuestions: z.number().int().nonnegative().optional(),
  /** Optional per-subject variable overrides for sectional_composite. */
  subjectVariables: z
    .partialRecord(normalizedSubjectSchema, normalizationVariablesSchema)
    .optional(),
  /** Optional shift distributions for equipercentile / percentile_only official examples. */
  shiftDistributions: z.array(shiftDistributionSchema).min(1).optional(),
  targetShiftKey: z.string().trim().min(1).max(120).optional(),
  targetRawScore: numericStringSchema.optional(),
  expectedScore: numericStringSchema,
  expectedPercentile: z
    .string()
    .regex(/^-?\d+(\.\d{1,7})?$/, "Expected decimal string with up to 7 places")
    .optional(),
  expectedFlags: z.array(normalizationGuardFlagSchema).optional(),
});
export type GoldenTestCase = z.infer<typeof goldenTestCaseSchema>;

export const goldenTestResultRowSchema = z.object({
  id: z.string(),
  description: z.string(),
  expectedScore: numericStringSchema,
  actualScore: numericStringSchema,
  absDiff: numericStringSchema,
  actualPercentile: z.string().optional(),
  expectedPercentile: z.string().optional(),
  passed: z.boolean(),
  flags: z.array(normalizationGuardFlagSchema),
});

export const goldenRunResultSchema = z.object({
  passed: z.boolean(),
  totalCases: z.number().int().nonnegative(),
  failedCases: z.number().int().nonnegative(),
  tolerance: numericStringSchema,
  results: z.array(goldenTestResultRowSchema),
});
export type GoldenRunResult = z.infer<typeof goldenRunResultSchema>;

export const shadowShiftDiffSchema = z.object({
  shiftKey: z.string(),
  candidateCount: z.number().int().nonnegative(),
  activeMean: numericStringSchema,
  draftMean: numericStringSchema,
  meanDelta: numericStringSchema,
  minNormalizedDelta: numericStringSchema,
  maxNormalizedDelta: numericStringSchema,
  lowSample: z.boolean(),
});

export const shadowDryRunCandidateSchema = z.object({
  id: z.string().min(1),
  shiftKey: z.string().min(1),
  isQuarantined: z.boolean().optional(),
  shiftSampleCount: z.number().int().positive(),
  totalQuestions: z.number().int().positive().optional(),
  droppedQuestions: z.number().int().nonnegative().optional(),
  variables: normalizationVariablesSchema,
  subjectVariables: z
    .partialRecord(normalizedSubjectSchema, normalizationVariablesSchema)
    .optional(),
});

export const shadowDryRunRequestSchema = z.object({
  source: z.enum(["live", "synthetic"]).default("live"),
  examCycleId: z.uuid().optional(),
  formulaSlot: normalizationFormulaSlotSchema.default("PRIMARY"),
  draftConfig: compatNormalizationConfigSchema,
  activeConfig: compatNormalizationConfigSchema.optional(),
  candidates: z.array(shadowDryRunCandidateSchema).max(10_000).optional(),
});
export type ShadowDryRunRequest = z.infer<typeof shadowDryRunRequestSchema>;

export const shadowDryRunResultSchema = z.object({
  source: z.enum(["live", "synthetic"]),
  totalCandidates: z.number().int().nonnegative(),
  shiftDiffs: z.array(shadowShiftDiffSchema),
  top10RankChurn: z.number().int().nonnegative(),
  top100RankChurn: z.number().int().nonnegative(),
  maxRankDelta: z.number().int().nonnegative(),
  percentileFlips: z.number().int().nonnegative(),
  snapshotDigest: z.string(),
});
export type ShadowDryRunResult = z.infer<typeof shadowDryRunResultSchema>;
