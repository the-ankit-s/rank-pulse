import { z } from "zod";
import { numericStringSchema } from "./contracts";
import {
  baseShiftRuleSchema,
  confidenceIntervalLevelSchema,
  equipercentileTieRuleSchema,
  horizontalCategorySchema,
  normalizationFormulaSlotSchema,
  normalizationRoundingModeSchema,
  normalizationScopeSchema,
  normalizedSubjectSchema,
  verticalCategorySchema,
  zeroDivisionFallbackSchema,
} from "./enums";

export const NORMALIZATION_VARIABLES = [
  "M_ij",
  "M_ti",
  "M_tg",
  "M_g",
  "M_q",
  "M_iq",
  "sd_shift",
  "sd_global",
  "pct_shift",
  "base_shift_mean",
  "max_marks",
] as const;
export const normalizationVariableSchema = z.enum(NORMALIZATION_VARIABLES);
export type NormalizationVariable = z.infer<typeof normalizationVariableSchema>;

export const NORMALIZATION_FUNCTIONS = [
  "min",
  "max",
  "abs",
  "sqrt",
  "clamp",
  "round",
] as const;

export const NORMALIZATION_PRESETS = [
  "New",
  "Old",
  "Formula-2",
  "z-score",
  "equipercentile",
] as const;
export const normalizationPresetSchema = z.enum(NORMALIZATION_PRESETS);
export type NormalizationPreset = z.infer<typeof normalizationPresetSchema>;

export const CONFIDENCE_Z_BY_LEVEL: Record<
  z.infer<typeof confidenceIntervalLevelSchema>,
  string
> = {
  "90": "1.64485",
  "95": "1.96000",
  "99": "2.57583",
};

export const normalizationGuardFlagSchema = z.enum([
  "LOW_SAMPLE",
  "ZERO_DIVISION_FALLBACK",
  "NEGATIVE_SQRT_FALLBACK",
  "INVALID_EXPONENT_FALLBACK",
  "EXTRAPOLATED_BOUNDARY",
  "DROPPED_PRORATED",
]);
export type NormalizationGuardFlag = z.infer<
  typeof normalizationGuardFlagSchema
>;

export const normalizationVariablesSchema = z.object({
  M_ij: numericStringSchema,
  M_ti: numericStringSchema.default("0.00000"),
  M_tg: numericStringSchema.default("0.00000"),
  M_g: numericStringSchema.default("0.00000"),
  M_q: numericStringSchema.default("0.00000"),
  M_iq: numericStringSchema.default("0.00000"),
  sd_shift: numericStringSchema.default("0.00000"),
  sd_global: numericStringSchema.default("0.00000"),
  pct_shift: numericStringSchema.default("0.00000"),
  base_shift_mean: numericStringSchema.default("0.00000"),
  max_marks: numericStringSchema.default("200.00000"),
});
export type NormalizationVariables = z.infer<
  typeof normalizationVariablesSchema
>;

const normalizationStageBaseSchema = z.object({
  presetName: normalizationPresetSchema.optional(),
  displayLabel: z.string().trim().min(1).max(120).optional(),
  scope: normalizationScopeSchema.default("overall"),
  prorateDroppedQuestions: z.boolean().default(false),
  roundingMode: normalizationRoundingModeSchema.default("ROUND_HALF_UP"),
  decimalPlaces: z.number().int().min(0).max(5).default(5),
  scoreFloor: numericStringSchema.nullable().default(null),
  scoreCeiling: numericStringSchema.nullable().default(null),
  minSampleCount: z.number().int().min(1).max(10_000).default(30),
  zeroDivisionFallback: zeroDivisionFallbackSchema.default("raw_passthrough"),
  confidenceIntervalLevel: confidenceIntervalLevelSchema.default("95"),
  confidenceZ: numericStringSchema.default("1.96000"),
  notes: z.string().max(1000).optional(),
});

export const algebraicAstConfigSchema = normalizationStageBaseSchema.extend({
  strategyType: z.literal("algebraic_ast"),
  expression: z.string().trim().min(1).max(500),
  topCohortPct: numericStringSchema.default("0.10000"),
  baseShiftRule: baseShiftRuleSchema.default("all_shifts_mean"),
  customBaseShiftKey: z.string().trim().min(1).max(120).optional(),
});
export type AlgebraicAstConfig = z.infer<typeof algebraicAstConfigSchema>;

export const equipercentileConfigSchema = normalizationStageBaseSchema.extend({
  strategyType: z.literal("equipercentile"),
  expression: z
    .string()
    .trim()
    .max(500)
    .default("clamp((pct_shift / 100) * max_marks, 0, max_marks)"),
  tieRule: equipercentileTieRuleSchema.default("inclusive"),
  percentileDecimals: z.union([z.literal(5), z.literal(7)]).default(7),
  baseShiftRule: baseShiftRuleSchema.default("all_shifts_mean"),
  customBaseShiftKey: z.string().trim().min(1).max(120).optional(),
  interpolationMode: z.literal("linear").default("linear"),
  boundaryClamp: z.boolean().default(true),
});
export type EquipercentileConfig = z.infer<typeof equipercentileConfigSchema>;

export const percentileOnlyConfigSchema = normalizationStageBaseSchema.extend({
  strategyType: z.literal("percentile_only"),
  expression: z.string().trim().max(500).default("clamp(pct_shift, 0, 100)"),
  tieRule: equipercentileTieRuleSchema.default("inclusive"),
  percentileDecimals: z.union([z.literal(5), z.literal(7)]).default(7),
});
export type PercentileOnlyConfig = z.infer<typeof percentileOnlyConfigSchema>;

export const zScoreLinearConfigSchema = normalizationStageBaseSchema.extend({
  strategyType: z.literal("z_score_linear"),
  expression: z
    .string()
    .trim()
    .max(500)
    .default("targetMean + ((M_ij - M_q) / sd_shift) * targetSd"),
  targetMean: numericStringSchema.default("50.00000"),
  targetSd: numericStringSchema.default("10.00000"),
});
export type ZScoreLinearConfig = z.infer<typeof zScoreLinearConfigSchema>;

/** Non-recursive base strategy union used inside sectional_composite Subject-1..4 entries. */
export const baseNormalizationStrategySchema = z.discriminatedUnion(
  "strategyType",
  [
    algebraicAstConfigSchema,
    equipercentileConfigSchema,
    percentileOnlyConfigSchema,
    zScoreLinearConfigSchema,
  ],
);
export type BaseNormalizationStrategyConfig = z.infer<
  typeof baseNormalizationStrategySchema
>;

export const sectionalSubjectEntrySchema = z.object({
  strategy: baseNormalizationStrategySchema,
  weight: numericStringSchema.default("0.25000"),
});

export const sectionalCompositeConfigSchema =
  normalizationStageBaseSchema.extend({
    strategyType: z.literal("sectional_composite"),
    expression: z.string().trim().max(500).default("sectional_composite"),
    aggregation: z.enum(["weighted_sum", "sum"]).default("weighted_sum"),
    subjects: z.object({
      "Subject-1": sectionalSubjectEntrySchema,
      "Subject-2": sectionalSubjectEntrySchema,
      "Subject-3": sectionalSubjectEntrySchema,
      "Subject-4": sectionalSubjectEntrySchema,
    }),
  });
export type SectionalCompositeConfig = z.infer<
  typeof sectionalCompositeConfigSchema
>;

export const normalizationFormulaConfigSchema = z.discriminatedUnion(
  "strategyType",
  [
    algebraicAstConfigSchema,
    equipercentileConfigSchema,
    percentileOnlyConfigSchema,
    zScoreLinearConfigSchema,
    sectionalCompositeConfigSchema,
  ],
);
export type NormalizationFormulaConfig = z.infer<
  typeof normalizationFormulaConfigSchema
>;

/**
 * Coerces legacy formula configs stored without `strategyType` into the
 * `algebraic_ast` discriminated union shape.
 */
export function normalizeLegacyNormalizationConfig(raw: unknown): unknown {
  if (raw && typeof raw === "object" && !("strategyType" in raw)) {
    return {
      ...(raw as Record<string, unknown>),
      strategyType: "algebraic_ast",
    };
  }
  return raw;
}

export function safeParseNormalizationConfig(raw: unknown) {
  return normalizationFormulaConfigSchema.safeParse(
    normalizeLegacyNormalizationConfig(raw),
  );
}

export const compatNormalizationConfigSchema = z.preprocess(
  normalizeLegacyNormalizationConfig,
  normalizationFormulaConfigSchema,
);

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
