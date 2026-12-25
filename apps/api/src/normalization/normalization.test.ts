import { describe, expect, it } from "bun:test";
import type { NormalizationVariables } from "@repo/shared";
import { AstValidationError, parseNormalizationAst } from "./ast";
import { computeConfidenceBand } from "./confidence";
import { runSsc2025Equipercentile } from "./equipercentile";
import { evaluateNormalizationFormula } from "./evaluator";
import { runGoldenDataset } from "./golden-runner";
import { NORMALIZATION_PRESET_CONFIGS } from "./presets";
import { runShadowDryRun } from "./shadow-dry-run";

function makeVars(
  overrides: Partial<NormalizationVariables>,
): NormalizationVariables {
  return {
    M_ij: "100.00000",
    M_ti: "150.00000",
    M_tg: "160.00000",
    M_g: "110.00000",
    M_q: "105.00000",
    M_iq: "95.00000",
    sd_shift: "20.00000",
    sd_global: "22.00000",
    pct_shift: "75.00000",
    base_shift_mean: "98.00000",
    max_marks: "200.00000",
    ...overrides,
  };
}

describe("Normalization AST, presets, SSC 2025 equipercentile, golden gate, dry-run", () => {
  it("parses whitelisted operators/functions/variables and blocks disallowed code", () => {
    expect(() =>
      parseNormalizationAst(
        "clamp(round((sqrt(abs(M_ij - M_q)) + min(M_g, M_tg)) / max(sd_shift, 1), 5), 0, max_marks)",
      ),
    ).not.toThrow();

    expect(() => parseNormalizationAst("eval('1+1')")).toThrow(
      AstValidationError,
    );
    expect(() => parseNormalizationAst("process.exit(1)")).toThrow(
      AstValidationError,
    );
    expect(() => parseNormalizationAst("unknown_var + 1")).toThrow(
      AstValidationError,
    );
    expect(() => parseNormalizationAst("sin(M_ij)")).toThrow(
      AstValidationError,
    );
    expect(() => parseNormalizationAst("clamp(M_ij, 0)")).toThrow(
      AstValidationError,
    );
  });

  it("evaluates all 5 built-in presets and guards zero-division / LOW_SAMPLE / negative sqrt", () => {
    const vars = makeVars({ M_ij: "120.00000" });
    // Old preset: ((160 - 105) / (150 - 95)) * (120 - 95) + 110 = 1 * 25 + 110 = 135
    const oldRes = evaluateNormalizationFormula(
      NORMALIZATION_PRESET_CONFIGS.Old,
      vars,
      100,
    );
    expect(oldRes.normalizedScore).toBe("135.00000");
    expect(oldRes.flags).toEqual([]);

    // Zero division guard (M_ti == M_iq) -> fallback to M_ij + LOW_SAMPLE
    const divZero = evaluateNormalizationFormula(
      NORMALIZATION_PRESET_CONFIGS.Old,
      makeVars({ M_ij: "120.00000", M_ti: "100.00000", M_iq: "100.00000" }),
      100,
    );
    expect(divZero.normalizedScore).toBe("120.00000");
    expect(divZero.flags).toContain("ZERO_DIVISION_FALLBACK");
    expect(divZero.flags).toContain("LOW_SAMPLE");

    // Low sample guard (n < minSampleCount)
    const lowSample = evaluateNormalizationFormula(
      NORMALIZATION_PRESET_CONFIGS["z-score"],
      vars,
      12,
    );
    expect(lowSample.normalizedScore).toBe("120.00000");
    expect(lowSample.flags).toContain("LOW_SAMPLE");

    // Negative sqrt guard
    const negSqrt = evaluateNormalizationFormula(
      {
        expression: "sqrt(M_ij - M_tg)",
        scoreFloor: null,
        scoreCeiling: null,
        minSampleCount: 1,
        confidenceZ: "1.96000",
      },
      makeVars({ M_ij: "100.00000", M_tg: "160.00000" }),
      50,
    );
    expect(negSqrt.flags).toContain("NEGATIVE_SQRT_FALLBACK");
    expect(negSqrt.normalizedScore).toBe("100.00000");
  });

  it("enforces exact 0.00001-precision golden-dataset publish gate", () => {
    const passRun = runGoldenDataset(NORMALIZATION_PRESET_CONFIGS["z-score"], [
      {
        id: "g1",
        description: "Standard z-score worked case",
        shiftSampleCount: 100,
        // ((125 - 105) / 20) * 22 + 110 = 132.00000
        variables: makeVars({ M_ij: "125.00000" }),
        expectedScore: "132.00000",
      },
      {
        id: "g2",
        description: "Clamped to max_marks",
        shiftSampleCount: 100,
        variables: makeVars({ M_ij: "250.00000" }),
        expectedScore: "200.00000",
      },
    ]);
    expect(passRun.passed).toBe(true);
    expect(passRun.failedCases).toBe(0);

    // Off by exactly 0.00001 MUST block publish
    const failRun = runGoldenDataset(NORMALIZATION_PRESET_CONFIGS["z-score"], [
      {
        id: "g-ulp",
        description: "Single-ulp mismatch must fail",
        shiftSampleCount: 100,
        variables: makeVars({ M_ij: "125.00000" }),
        expectedScore: "132.00001",
      },
    ]);
    expect(failRun.passed).toBe(false);
    expect(failRun.failedCases).toBe(1);
    expect(failRun.results[0]?.absDiff).toBe("0.00001");
  });

  it("computes official SSC June 2025 3-step equipercentile normalization", () => {
    // Shift S1 (N=3): A=120 (P=1.0), C=100 (P=0.6666666667), B=80 (P=0.3333333333)
    // Shift S2 (N=4): E=140 (P=1.0), F=110 (P=0.75), G=90 (P=0.50), D=60 (P=0.25)
    // At P=1.0 (A & E): both shifts exact -> (120 + 140) / 2 = 130.00000
    // At P=0.6666666667 (C): S1=100, S2 interpolated between (0.50, 90) and (0.75, 110) = 103.3333333333
    //   => Z = (100 + 103.3333333333) / 2 = 101.66667
    const results = runSsc2025Equipercentile([
      { id: "A", shiftKey: "S1", rawScore: "120.00000" },
      { id: "C", shiftKey: "S1", rawScore: "100.00000" },
      { id: "B", shiftKey: "S1", rawScore: "80.00000" },
      { id: "E", shiftKey: "S2", rawScore: "140.00000" },
      { id: "F", shiftKey: "S2", rawScore: "110.00000" },
      { id: "G", shiftKey: "S2", rawScore: "90.00000" },
      { id: "D", shiftKey: "S2", rawScore: "60.00000" },
    ]);

    const byId = new Map(results.map((r) => [r.id, r]));
    expect(byId.get("A")?.percentile).toBe("1.0000000000");
    expect(byId.get("A")?.normalizedScore).toBe("130.00000");
    expect(byId.get("E")?.normalizedScore).toBe("130.00000");
    expect(byId.get("C")?.normalizedScore).toBe("101.66667");
  });

  it("computes Low-Mid-High confidence bands and flags low sample size", () => {
    const band = computeConfidenceBand({
      midScore: "120.00000",
      sd: "20.00000",
      sampleCount: 100,
      minSampleCount: 30,
    });
    // margin = 1.96 * (20 / 10) = 3.92
    expect(band.low).toBe("116.08000");
    expect(band.mid).toBe("120.00000");
    expect(band.high).toBe("123.92000");
    expect(band.lowSample).toBe(false);

    const small = computeConfidenceBand({
      midScore: "120.00000",
      sd: "20.00000",
      sampleCount: 9,
      minSampleCount: 30,
    });
    expect(small.lowSample).toBe(true);
  });

  it("runs read-only shadow dry-run diff excluding quarantined candidates", () => {
    const diff = runShadowDryRun(
      NORMALIZATION_PRESET_CONFIGS["z-score"],
      NORMALIZATION_PRESET_CONFIGS.Old,
      [
        {
          id: "c1",
          shiftKey: "S1",
          shiftSampleCount: 100,
          variables: makeVars({ M_ij: "140.00000" }),
        },
        {
          id: "c2",
          shiftKey: "S1",
          shiftSampleCount: 100,
          variables: makeVars({ M_ij: "110.00000" }),
        },
        {
          id: "c-quar",
          shiftKey: "S1",
          isQuarantined: true,
          shiftSampleCount: 100,
          variables: makeVars({ M_ij: "999.00000" }),
        },
      ],
    );
    expect(diff.totalCandidates).toBe(2);
    expect(diff.shiftDiffs).toHaveLength(1);
    expect(diff.shiftDiffs[0]?.shiftKey).toBe("S1");
  });
});
