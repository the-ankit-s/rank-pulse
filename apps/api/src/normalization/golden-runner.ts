import {
  absDecimal,
  formatDecimal,
  type GoldenRunResult,
  type GoldenTestCase,
  type NormalizationFormulaConfig,
  parseDecimal,
} from "@repo/shared";
import { parseNormalizationAst } from "./ast";
import { evaluateNormalizationFormula } from "./evaluator";

/** Exact 0.00001 tolerance: at 10^5 scale, abs(actual - expected) MUST be < 1n (i.e. exact match). */
export const GOLDEN_TOLERANCE_SCALED = 1n;
export const GOLDEN_TOLERANCE_STRING = "0.00001";

export function runGoldenDataset(
  config: NormalizationFormulaConfig,
  cases: GoldenTestCase[],
): GoldenRunResult {
  const compiledAst = parseNormalizationAst(config.expression);
  const results = cases.map((testCase) => {
    const evalResult = evaluateNormalizationFormula(
      config,
      testCase.variables,
      testCase.shiftSampleCount,
      compiledAst,
    );
    const expected5 = parseDecimal(testCase.expectedScore);
    const diff5 = absDecimal(evalResult.normalizedScoreScaled - expected5);

    const flagsMatch = testCase.expectedFlags
      ? testCase.expectedFlags.every((f) => evalResult.flags.includes(f))
      : true;
    const passed = diff5 < GOLDEN_TOLERANCE_SCALED && flagsMatch;

    return {
      id: testCase.id,
      description: testCase.description,
      expectedScore: formatDecimal(expected5),
      actualScore: evalResult.normalizedScore,
      absDiff: formatDecimal(diff5),
      passed,
      flags: evalResult.flags,
    };
  });

  const failedCases = results.filter((r) => !r.passed).length;
  return {
    passed: failedCases === 0 && results.length > 0,
    totalCases: results.length,
    failedCases,
    tolerance: GOLDEN_TOLERANCE_STRING,
    results,
  };
}
