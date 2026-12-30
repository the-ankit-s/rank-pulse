import {
  absDecimal,
  formatDecimal,
  type GoldenRunResult,
  type GoldenTestCase,
  type NormalizationFormulaConfig,
  parseDecimal,
  parseDecimalScaled,
} from "@repo/shared";
import {
  evaluateSingleStrategyCase,
  evaluateStrategyBatch,
  type StrategyCandidateInput,
  validateNormalizationConfig,
} from "../strategies/dispatch";

/** Exact 0.00001 tolerance: at 10^5 scale, abs(actual - expected) MUST be < 1n (exact match). */
export const GOLDEN_TOLERANCE_SCALED = 1n;
export const GOLDEN_TOLERANCE_STRING = "0.00001";

export function runGoldenDataset(
  config: NormalizationFormulaConfig,
  cases: GoldenTestCase[],
): GoldenRunResult {
  validateNormalizationConfig(config);

  const results = cases.map((testCase) => {
    const expected5 = parseDecimal(testCase.expectedScore);
    let actualScore: string;
    let actualScaled: bigint;
    let actualPercentile: string | undefined;
    let flags = [] as GoldenRunResult["results"][number]["flags"];

    if (
      (config.strategyType === "equipercentile" ||
        config.strategyType === "percentile_only") &&
      testCase.shiftDistributions &&
      testCase.shiftDistributions.length > 0
    ) {
      const cohort: StrategyCandidateInput[] = [];
      let targetId: string | null = null;
      const targetShift =
        testCase.targetShiftKey ??
        testCase.shiftDistributions[0]?.shiftKey ??
        "S1";
      const targetRaw5 = parseDecimal(
        testCase.targetRawScore ?? testCase.variables.M_ij,
      );

      for (const dist of testCase.shiftDistributions) {
        for (let i = 0; i < dist.scores.length; i++) {
          const scoreStr = dist.scores[i] as string;
          const id = `${dist.shiftKey}#${i}`;
          if (
            targetId === null &&
            dist.shiftKey === targetShift &&
            parseDecimal(scoreStr) === targetRaw5
          ) {
            targetId = id;
          }
          cohort.push({
            id,
            shiftKey: dist.shiftKey,
            shiftSampleCount: testCase.shiftSampleCount,
            variables: { ...testCase.variables, M_ij: scoreStr },
          });
        }
      }

      if (targetId === null) {
        targetId = `${targetShift}#target`;
        cohort.push({
          id: targetId,
          shiftKey: targetShift,
          shiftSampleCount: testCase.shiftSampleCount,
          variables: {
            ...testCase.variables,
            M_ij: formatDecimal(targetRaw5),
          },
        });
      }

      const batchOut = evaluateStrategyBatch(config, cohort);
      const hit = batchOut.find((r) => r.id === targetId) ?? batchOut[0];
      actualScore = hit?.normalizedScore ?? "0.00000";
      actualScaled = hit?.normalizedScoreScaled ?? 0n;
      actualPercentile = hit?.percentile;
      flags = hit?.flags ?? [];
    } else {
      const out = evaluateSingleStrategyCase(config, {
        variables: testCase.variables,
        shiftSampleCount: testCase.shiftSampleCount,
        totalQuestions: testCase.totalQuestions,
        droppedQuestions: testCase.droppedQuestions,
        subjectVariables: testCase.subjectVariables,
      });
      actualScore = out.normalizedScore;
      actualScaled = out.normalizedScoreScaled;
      actualPercentile = out.percentile;
      flags = out.flags;
    }

    const diff5 = absDecimal(actualScaled - expected5);
    const flagsMatch = testCase.expectedFlags
      ? testCase.expectedFlags.every((f) => flags.includes(f))
      : true;
    const exactPctMatch = testCase.expectedPercentile
      ? actualPercentile !== undefined &&
        parseDecimalScaled(actualPercentile, 7, false) ===
          parseDecimalScaled(testCase.expectedPercentile, 7, false)
      : true;

    const passed =
      diff5 < GOLDEN_TOLERANCE_SCALED && flagsMatch && exactPctMatch;

    return {
      id: testCase.id,
      description: testCase.description,
      expectedScore: formatDecimal(expected5),
      actualScore,
      absDiff: formatDecimal(diff5),
      ...(actualPercentile !== undefined ? { actualPercentile } : {}),
      ...(testCase.expectedPercentile !== undefined
        ? { expectedPercentile: testCase.expectedPercentile }
        : {}),
      passed,
      flags,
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
