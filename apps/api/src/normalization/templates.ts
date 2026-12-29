import type {
  GoldenTestCase,
  NormalizationFormulaConfig,
  NormalizationVariables,
} from "@repo/shared";

export interface GlobalFormulaTemplateDef {
  slugKey: string;
  displayLabel: string;
  board: string;
  description: string;
  priority: number;
  config: NormalizationFormulaConfig;
  goldenCases: GoldenTestCase[];
}

const DEFAULT_VARS: NormalizationVariables = {
  M_ij: "120.00000",
  M_ti: "150.00000",
  M_tg: "160.00000",
  M_g: "110.00000",
  M_q: "105.00000",
  M_iq: "95.00000",
  sd_shift: "20.00000",
  sd_global: "22.00000",
  pct_shift: "75.00000",
  base_shift_mean: "105.00000",
  max_marks: "200.00000",
};

const BASE_DEFAULTS = {
  scope: "overall" as const,
  prorateDroppedQuestions: false,
  roundingMode: "ROUND_HALF_UP" as const,
  decimalPlaces: 5,
  scoreFloor: "0.00000",
  scoreCeiling: null as string | null,
  minSampleCount: 30,
  zeroDivisionFallback: "raw_passthrough" as const,
  confidenceIntervalLevel: "95" as const,
  confidenceZ: "1.96000",
};

export const GLOBAL_FORMULA_TEMPLATES: GlobalFormulaTemplateDef[] = [
  {
    slugKey: "ssc-equipercentile-new",
    displayLabel: "SSC Equipercentile New",
    board: "SSC",
    description:
      "Official SSC June 2025 3-step equipercentile method (inclusive ties, 7dp percentile, linear interpolation, all-shifts mean).",
    priority: 10,
    config: {
      ...BASE_DEFAULTS,
      strategyType: "equipercentile",
      presetName: "New",
      displayLabel: "SSC Equipercentile New",
      expression: "clamp((pct_shift / 100) * max_marks, 0, max_marks)",
      tieRule: "inclusive",
      percentileDecimals: 7,
      baseShiftRule: "all_shifts_mean",
      interpolationMode: "linear",
      boundaryClamp: true,
      notes: "SSC June 2025 official multi-shift equipercentile procedure.",
    },
    goldenCases: [
      {
        id: "SSC-EQ-1",
        description:
          "Worked example: S1 score 100.00000 (P=2/3) aligns with S2 120.00000 -> avg 110.00000",
        shiftSampleCount: 100,
        variables: { ...DEFAULT_VARS, M_ij: "100.00000" },
        shiftDistributions: [
          {
            shiftKey: "S1",
            scores: ["80.00000", "100.00000", "120.00000"],
          },
          {
            shiftKey: "S2",
            scores: ["100.00000", "120.00000", "140.00000"],
          },
        ],
        targetShiftKey: "S1",
        targetRawScore: "100.00000",
        expectedScore: "110.00000",
        expectedPercentile: "0.6666667",
      },
    ],
  },
  {
    slugKey: "ssc-old-mean-sd",
    displayLabel: "SSC Old Mean-SD",
    board: "SSC",
    description:
      "Classic SSC pre-2025 multi-shift formula using top 0.1% mean ratio and global mean anchor.",
    priority: 20,
    config: {
      ...BASE_DEFAULTS,
      strategyType: "algebraic_ast",
      presetName: "Old",
      displayLabel: "SSC Old Mean-SD",
      expression:
        "clamp(((M_tg - M_q) / (M_ti - M_iq)) * (M_ij - M_iq) + M_g, 0, max_marks)",
      topCohortPct: "0.10000",
      baseShiftRule: "all_shifts_mean",
      notes: "Legacy SSC mean/top-0.1% normalization formula.",
    },
    goldenCases: [
      {
        id: "SSC-OLD-1",
        description:
          "((160 - 105) / (150 - 95)) * (120 - 95) + 110 = 135.00000",
        shiftSampleCount: 100,
        variables: { ...DEFAULT_VARS, M_ij: "120.00000" },
        expectedScore: "135.00000",
      },
      {
        id: "SSC-OLD-ZD",
        description: "Zero denominator M_ti == M_iq falls back to raw M_ij",
        shiftSampleCount: 100,
        variables: { ...DEFAULT_VARS, M_ij: "120.00000", M_ti: "95.00000" },
        expectedScore: "120.00000",
        expectedFlags: ["ZERO_DIVISION_FALLBACK", "LOW_SAMPLE"],
      },
    ],
  },
  {
    slugKey: "rrb-ntpc-mean-sd",
    displayLabel: "RRB NTPC Mean-SD",
    board: "RRB",
    description:
      "RRB NTPC 100-mark scale formula anchored to top 0.1% and shift mean/SD stats.",
    priority: 30,
    config: {
      ...BASE_DEFAULTS,
      strategyType: "algebraic_ast",
      presetName: "Formula-2",
      displayLabel: "RRB NTPC Mean-SD",
      expression:
        "clamp(((M_tg - M_q) / (M_ti - M_iq)) * (M_ij - M_iq) + M_g, 0, max_marks)",
      scoreCeiling: "100.00000",
      topCohortPct: "0.10000",
      baseShiftRule: "highest_mean",
      notes: "RRB NTPC mean-SD normalization (100-mark cap).",
    },
    goldenCases: [
      {
        id: "RRB-NTPC-1",
        description: "((86 - 56) / (80 - 50)) * (72 - 50) + 55 = 77.00000",
        shiftSampleCount: 100,
        variables: {
          ...DEFAULT_VARS,
          M_ij: "72.00000",
          M_ti: "80.00000",
          M_tg: "86.00000",
          M_g: "55.00000",
          M_q: "56.00000",
          M_iq: "50.00000",
          max_marks: "100.00000",
        },
        expectedScore: "77.00000",
      },
    ],
  },
  {
    slugKey: "rrb-groupd-equipercentile",
    displayLabel: "RRB Group-D Equipercentile",
    board: "RRB",
    description:
      "Railway Group-D equipercentile aligned to the largest-sample base shift with 5-decimal percentiles.",
    priority: 40,
    config: {
      ...BASE_DEFAULTS,
      strategyType: "equipercentile",
      presetName: "equipercentile",
      displayLabel: "RRB Group-D Equipercentile",
      expression: "clamp((pct_shift / 100) * max_marks, 0, max_marks)",
      scoreCeiling: "100.00000",
      tieRule: "inclusive",
      percentileDecimals: 5,
      baseShiftRule: "largest_sample",
      interpolationMode: "linear",
      boundaryClamp: true,
      notes: "RRB Group-D largest-sample base-shift equipercentile.",
    },
    goldenCases: [
      {
        id: "RRB-GD-1",
        description:
          "S1 score 60.00000 (P=1.00000) maps to largest-sample S2 top score 90.00000",
        shiftSampleCount: 100,
        variables: {
          ...DEFAULT_VARS,
          M_ij: "60.00000",
          max_marks: "100.00000",
        },
        shiftDistributions: [
          { shiftKey: "S1", scores: ["40.00000", "60.00000"] },
          { shiftKey: "S2", scores: ["50.00000", "70.00000", "90.00000"] },
        ],
        targetShiftKey: "S1",
        targetRawScore: "60.00000",
        expectedScore: "90.00000",
        expectedPercentile: "1.00000",
      },
    ],
  },
  {
    slugKey: "ibps-sectional-composite",
    displayLabel: "IBPS Sectional Composite",
    board: "BANKING",
    description:
      "Per-subject z-score linear standardization (Subject-1..4) combined via equal 0.25 weights.",
    priority: 50,
    config: {
      ...BASE_DEFAULTS,
      strategyType: "sectional_composite",
      scope: "sectional_sum",
      displayLabel: "IBPS Sectional Composite",
      expression: "sectional_composite",
      aggregation: "weighted_sum",
      subjects: {
        "Subject-1": {
          weight: "0.25000",
          strategy: {
            ...BASE_DEFAULTS,
            strategyType: "z_score_linear",
            expression: "targetMean + ((M_ij - M_q) / sd_shift) * targetSd",
            targetMean: "25.00000",
            targetSd: "5.00000",
          },
        },
        "Subject-2": {
          weight: "0.25000",
          strategy: {
            ...BASE_DEFAULTS,
            strategyType: "z_score_linear",
            expression: "targetMean + ((M_ij - M_q) / sd_shift) * targetSd",
            targetMean: "25.00000",
            targetSd: "5.00000",
          },
        },
        "Subject-3": {
          weight: "0.25000",
          strategy: {
            ...BASE_DEFAULTS,
            strategyType: "z_score_linear",
            expression: "targetMean + ((M_ij - M_q) / sd_shift) * targetSd",
            targetMean: "25.00000",
            targetSd: "5.00000",
          },
        },
        "Subject-4": {
          weight: "0.25000",
          strategy: {
            ...BASE_DEFAULTS,
            strategyType: "z_score_linear",
            expression: "targetMean + ((M_ij - M_q) / sd_shift) * targetSd",
            targetMean: "25.00000",
            targetSd: "5.00000",
          },
        },
      },
      notes: "Sectional composite weighted z-score standardization.",
    },
    goldenCases: [
      {
        id: "IBPS-SC-1",
        description:
          "Subject-1 +1 SD (30.00000) & S2..S4 at mean (25.00000) -> weighted sum 26.25000",
        shiftSampleCount: 100,
        variables: {
          ...DEFAULT_VARS,
          M_ij: "25.00000",
          M_q: "25.00000",
          sd_shift: "4.00000",
        },
        subjectVariables: {
          "Subject-1": {
            ...DEFAULT_VARS,
            M_ij: "29.00000",
            M_q: "25.00000",
            sd_shift: "4.00000",
          },
          "Subject-2": {
            ...DEFAULT_VARS,
            M_ij: "25.00000",
            M_q: "25.00000",
            sd_shift: "4.00000",
          },
          "Subject-3": {
            ...DEFAULT_VARS,
            M_ij: "25.00000",
            M_q: "25.00000",
            sd_shift: "4.00000",
          },
          "Subject-4": {
            ...DEFAULT_VARS,
            M_ij: "25.00000",
            M_q: "25.00000",
            sd_shift: "4.00000",
          },
        },
        expectedScore: "26.25000",
      },
    ],
  },
  {
    slugKey: "state-z-score",
    displayLabel: "State Z-Score",
    board: "STATE",
    description:
      "Linear z-score rescaling centered at targetMean = 50.00000 with targetSd = 10.00000.",
    priority: 60,
    config: {
      ...BASE_DEFAULTS,
      strategyType: "z_score_linear",
      presetName: "z-score",
      displayLabel: "State Z-Score",
      expression: "targetMean + ((M_ij - M_q) / sd_shift) * targetSd",
      targetMean: "50.00000",
      targetSd: "10.00000",
      scoreCeiling: "100.00000",
      notes: "Standard linear T-score / z-score rescaling.",
    },
    goldenCases: [
      {
        id: "Z-1",
        description: "+1 SD above shift mean -> 50 + 10 = 60.00000",
        shiftSampleCount: 100,
        variables: {
          ...DEFAULT_VARS,
          M_ij: "120.00000",
          M_q: "100.00000",
          sd_shift: "20.00000",
        },
        expectedScore: "60.00000",
      },
      {
        id: "Z-2",
        description: "-0.5 SD below shift mean -> 50 - 5 = 45.00000",
        shiftSampleCount: 100,
        variables: {
          ...DEFAULT_VARS,
          M_ij: "90.00000",
          M_q: "100.00000",
          sd_shift: "20.00000",
        },
        expectedScore: "45.00000",
      },
    ],
  },
];
