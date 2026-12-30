import type {
  NormalizationFormulaConfig,
  NormalizationPreset,
} from "@repo/shared";
import { parseNormalizationAst } from "../core/ast";

const BASE_STAGE_DEFAULTS = {
  scope: "overall" as const,
  prorateDroppedQuestions: false,
  roundingMode: "ROUND_HALF_UP" as const,
  decimalPlaces: 5,
  minSampleCount: 30,
  zeroDivisionFallback: "raw_passthrough" as const,
  confidenceIntervalLevel: "95" as const,
  confidenceZ: "1.96000",
};

export const NORMALIZATION_PRESET_CONFIGS: Record<
  NormalizationPreset,
  NormalizationFormulaConfig
> = {
  New: {
    ...BASE_STAGE_DEFAULTS,
    strategyType: "algebraic_ast",
    presetName: "New",
    displayLabel: "New (Equipercentile)",
    expression: "clamp((pct_shift / 100) * max_marks, 0, max_marks)",
    topCohortPct: "0.10000",
    baseShiftRule: "all_shifts_mean",
    scoreFloor: "0.00000",
    scoreCeiling: null,
    notes:
      "SSC June 2025 Equipercentile method (use equipercentile strategy for full multi-shift pull-back).",
  },
  Old: {
    ...BASE_STAGE_DEFAULTS,
    strategyType: "algebraic_ast",
    presetName: "Old",
    displayLabel: "Old (Mean-SD)",
    expression:
      "clamp(((M_tg - M_q) / (M_ti - M_iq)) * (M_ij - M_iq) + M_g, 0, max_marks)",
    topCohortPct: "0.10000",
    baseShiftRule: "all_shifts_mean",
    scoreFloor: "0.00000",
    scoreCeiling: null,
    notes: "Legacy SSC mean/top-0.1% normalization formula.",
  },
  "Formula-2": {
    ...BASE_STAGE_DEFAULTS,
    strategyType: "algebraic_ast",
    presetName: "Formula-2",
    displayLabel: "Formula-2 (Base Shift)",
    expression:
      "clamp(((M_ij - base_shift_mean) / sd_shift) * sd_global + M_g, 0, max_marks)",
    topCohortPct: "0.10000",
    baseShiftRule: "all_shifts_mean",
    scoreFloor: "0.00000",
    scoreCeiling: null,
    notes: "Base-shift-mean standardized formula.",
  },
  "z-score": {
    ...BASE_STAGE_DEFAULTS,
    strategyType: "algebraic_ast",
    presetName: "z-score",
    displayLabel: "Z-Score (AST)",
    expression:
      "clamp(((M_ij - M_q) / sd_shift) * sd_global + M_g, 0, max_marks)",
    topCohortPct: "0.10000",
    baseShiftRule: "all_shifts_mean",
    scoreFloor: "0.00000",
    scoreCeiling: null,
    notes: "Standard z-score rescaled by global mean and standard deviation.",
  },
  equipercentile: {
    ...BASE_STAGE_DEFAULTS,
    strategyType: "equipercentile",
    presetName: "equipercentile",
    displayLabel: "Equipercentile (SSC 2025)",
    expression: "clamp((pct_shift / 100) * max_marks, 0, max_marks)",
    tieRule: "inclusive",
    percentileDecimals: 7,
    baseShiftRule: "all_shifts_mean",
    interpolationMode: "linear",
    boundaryClamp: true,
    scoreFloor: "0.00000",
    scoreCeiling: null,
    notes:
      "SSC June 2025 3-step equipercentile normalization (P = m/N, linear interpolation, shift average).",
  },
};

for (const preset of Object.values(NORMALIZATION_PRESET_CONFIGS)) {
  if (preset.strategyType === "algebraic_ast") {
    parseNormalizationAst(preset.expression);
  }
}
