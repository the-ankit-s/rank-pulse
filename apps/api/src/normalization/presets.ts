import type {
  NormalizationFormulaConfig,
  NormalizationPreset,
} from "@repo/shared";
import { parseNormalizationAst } from "./ast";

export const NORMALIZATION_PRESET_CONFIGS: Record<
  NormalizationPreset,
  NormalizationFormulaConfig
> = {
  // SSC June 2025 uses the multi-shift equipercentile procedure (equipercentile.ts);
  // AST expression provides direct percentile-scale evaluation for single-row formula preview.
  New: {
    presetName: "New",
    expression: "clamp((pct_shift / 100) * max_marks, 0, max_marks)",
    scoreFloor: "0.00000",
    scoreCeiling: null,
    minSampleCount: 30,
    confidenceZ: "1.96000",
    notes:
      "SSC June 2025 Equipercentile method (use runSsc2025Equipercentile for full multi-shift pull-back).",
  },
  // Classic SSC multi-shift formula (top 0.1% mean & standard deviation ratio)
  Old: {
    presetName: "Old",
    expression:
      "clamp(((M_tg - M_q) / (M_ti - M_iq)) * (M_ij - M_iq) + M_g, 0, max_marks)",
    scoreFloor: "0.00000",
    scoreCeiling: null,
    minSampleCount: 30,
    confidenceZ: "1.96000",
    notes: "Legacy SSC mean/top-0.1% normalization formula.",
  },
  // RRB Formula-2 style linear shift standardization anchored to base_shift_mean
  "Formula-2": {
    presetName: "Formula-2",
    expression:
      "clamp(((M_ij - base_shift_mean) / sd_shift) * sd_global + M_g, 0, max_marks)",
    scoreFloor: "0.00000",
    scoreCeiling: null,
    minSampleCount: 30,
    confidenceZ: "1.96000",
    notes: "Base-shift-mean standardized formula.",
  },
  "z-score": {
    presetName: "z-score",
    expression:
      "clamp(((M_ij - M_q) / sd_shift) * sd_global + M_g, 0, max_marks)",
    scoreFloor: "0.00000",
    scoreCeiling: null,
    minSampleCount: 30,
    confidenceZ: "1.96000",
    notes: "Standard z-score rescaled by global mean and standard deviation.",
  },
  equipercentile: {
    presetName: "equipercentile",
    expression: "clamp((pct_shift / 100) * max_marks, 0, max_marks)",
    scoreFloor: "0.00000",
    scoreCeiling: null,
    minSampleCount: 30,
    confidenceZ: "1.96000",
    notes:
      "SSC June 2025 3-step equipercentile normalization (P = m/N, linear interpolation, shift average).",
  },
};

// Validate all preset ASTs at module load.
for (const preset of Object.values(NORMALIZATION_PRESET_CONFIGS)) {
  parseNormalizationAst(preset.expression);
}
