import { z } from "zod";
import { numericStringSchema } from "../contracts";
import {
  baseShiftRuleSchema,
  confidenceIntervalLevelSchema,
  equipercentileTieRuleSchema,
  normalizationRoundingModeSchema,
  normalizationScopeSchema,
  zeroDivisionFallbackSchema,
} from "../core/enums";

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
