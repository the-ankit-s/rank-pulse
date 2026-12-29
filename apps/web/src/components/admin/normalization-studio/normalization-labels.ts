import type {
  NormalizationFormulaSlot,
  NormalizationRoundingMode,
  NormalizationStrategyType,
  ZeroDivisionFallback,
} from "@repo/shared";

export const SLOT_DISPLAY: Record<
  NormalizationFormulaSlot,
  { name: string; shortName: string; techKey: NormalizationFormulaSlot }
> = {
  PRIMARY: {
    name: "Active Method",
    shortName: "Active",
    techKey: "PRIMARY",
  },
  SECONDARY_1: {
    name: "Comparison A",
    shortName: "Compare A",
    techKey: "SECONDARY_1",
  },
  SECONDARY_2: {
    name: "Comparison B",
    shortName: "Compare B",
    techKey: "SECONDARY_2",
  },
};

export const STRATEGY_DISPLAY: Record<
  NormalizationStrategyType,
  { name: string; techTag: string; shortDesc: string }
> = {
  equipercentile: {
    name: "Percentile Matching",
    techTag: "equipercentile",
    shortDesc:
      "Matches each student's percentile rank across shifts (SSC June 2025 method).",
  },
  algebraic_ast: {
    name: "Custom Formula",
    techTag: "algebraic_ast",
    shortDesc:
      "Custom math expression using shift means, top cohort, and spread.",
  },
  percentile_only: {
    name: "Percentile Only (0–100)",
    techTag: "percentile_only",
    shortDesc: "Ranks students on a pure 0 to 100 percentile scale per shift.",
  },
  z_score_linear: {
    name: "Standard Scale",
    techTag: "z_score_linear",
    shortDesc: "Converts every shift to the same target average and spread.",
  },
  sectional_composite: {
    name: "Section-by-Section",
    techTag: "sectional_composite",
    shortDesc:
      "Balances Subject-1 to Subject-4 separately, then combines them.",
  },
};

export const ROUNDING_DISPLAY: Record<NormalizationRoundingMode, string> = {
  ROUND_HALF_UP: "Standard (0.5 rounds up)",
  ROUND_HALF_EVEN: "Half to even (banker's)",
  TRUNCATE: "Truncate decimals (no rounding)",
};

export const FALLBACK_DISPLAY: Record<ZeroDivisionFallback, string> = {
  raw_passthrough: "Keep raw marks",
  shrink_to_global: "Blend to overall average",
  flag_only: "Flag only",
};

export const PRESET_FRIENDLY_COPY: Record<
  string,
  { title: string; summary: string; matchBodies: string[] }
> = {
  "ssc-equipercentile-new": {
    title: "SSC New Method (June 2025)",
    summary: "Matches each student's percentile rank across all shifts.",
    matchBodies: ["SSC"],
  },
  "ssc-old-mean-sd": {
    title: "SSC Old Formula (Pre-2025)",
    summary: "Adjusts marks using each shift's top scores and average.",
    matchBodies: [],
  },
  "rrb-ntpc-mean-sd": {
    title: "RRB NTPC Method",
    summary: "Balances 100-mark shifts using top scores and shift average.",
    matchBodies: ["RRB", "RAILWAY"],
  },
  "rrb-groupd-equipercentile": {
    title: "RRB Group-D Percentile",
    summary: "Matches percentiles to the shift with the most students.",
    matchBodies: ["RRB", "RAILWAY"],
  },
  "ibps-sectional-composite": {
    title: "Banking (Section-by-Section)",
    summary: "Balances each subject separately, then adds them together.",
    matchBodies: ["IBPS", "BANK", "SBI"],
  },
  "state-z-score": {
    title: "State Exam (Standard Scale)",
    summary: "Brings every shift onto the same average and spread.",
    matchBodies: ["STATE", "UP", "UPSSSC", "UPP"],
  },
};

export const FORMULA_SNIPPETS: Array<{
  id: string;
  label: string;
  expression: string;
  hint: string;
}> = [
  {
    id: "ssc-old",
    label: "SSC Pre-2025",
    expression:
      "clamp(((M_tg - M_q) / (M_ti - M_iq)) * (M_ij - M_iq) + M_g, 0, max_marks)",
    hint: "Top 0.1% ratio + global mean anchor",
  },
  {
    id: "z-score",
    label: "Linear Z-Score",
    expression: "clamp(50 + ((M_ij - M_q) / sd_shift) * 10, 0, max_marks)",
    hint: "Target mean 50, target SD 10",
  },
  {
    id: "mean-shift",
    label: "Mean Alignment",
    expression: "clamp(M_ij + (M_g - M_q), 0, max_marks)",
    hint: "Shifts every student by global mean − shift mean",
  },
  {
    id: "sd-match",
    label: "Mean + SD Match",
    expression:
      "clamp(((M_ij - M_q) / sd_shift) * sd_global + M_g, 0, max_marks)",
    hint: "Matches both shift mean and spread to global",
  },
];

export function getPresetCopy(
  slugKey: string,
  fallbackTitle: string,
  fallbackDesc: string,
) {
  return (
    PRESET_FRIENDLY_COPY[slugKey] ?? {
      title: fallbackTitle,
      summary: fallbackDesc,
      matchBodies: [],
    }
  );
}

export function isPresetRecommended(
  slugKey: string,
  examBody: string | undefined,
): boolean {
  if (!examBody) return false;
  const copy = PRESET_FRIENDLY_COPY[slugKey];
  if (!copy) return false;
  const upper = examBody.toUpperCase();
  return copy.matchBodies.some((b) => upper.includes(b));
}

export const MIN_SAMPLE_PRESETS = [
  { value: 30, label: "30 (Test)", hint: "Quick local checks" },
  { value: 100, label: "100", hint: "Small early exams" },
  { value: 500, label: "500 (Exam Day)", hint: "Recommended for peak traffic" },
] as const;
