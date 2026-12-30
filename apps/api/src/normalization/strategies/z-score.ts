import {
  addDecimal,
  divDecimalScaled,
  formatDecimal,
  INTERNAL_SCALE,
  mulDecimalScaled,
  type NormalizationFormulaConfig,
  type NormalizationGuardFlag,
  type NormalizationVariables,
  parseDecimal,
  subDecimal,
  toInternal,
} from "@repo/shared";
import {
  applyRoundingAndBounds,
  type NormalizationEvalResult,
  prorateScoreInternal,
  resolveFallbackScore5,
} from "../core/evaluator";

export function evaluateZScoreLinearSingle(
  config: Extract<
    NormalizationFormulaConfig,
    { strategyType: "z_score_linear" }
  >,
  variables: NormalizationVariables,
  shiftSampleCount: number,
  proration?: { totalQuestions?: number; droppedQuestions?: number },
): NormalizationEvalResult {
  const mode = config.roundingMode ?? "ROUND_HALF_UP";
  const initialRaw5 = parseDecimal(variables.M_ij);
  const flags: NormalizationGuardFlag[] = [];

  let raw5 = initialRaw5;
  if (config.prorateDroppedQuestions && proration) {
    const pro = prorateScoreInternal({
      raw5: initialRaw5,
      totalQuestions: proration.totalQuestions,
      droppedQuestions: proration.droppedQuestions,
      roundingMode: mode,
    });
    if (pro.zeroDiv) flags.push("ZERO_DIVISION_FALLBACK");
    else if (pro.prorated) {
      raw5 = pro.value5;
      flags.push("DROPPED_PRORATED");
    }
  }

  const globalMean5 = parseDecimal(variables.M_g);
  if (shiftSampleCount < config.minSampleCount) {
    flags.push("LOW_SAMPLE");
    if (config.zeroDivisionFallback !== "flag_only") {
      const fb = applyRoundingAndBounds(
        toInternal(resolveFallbackScore5(raw5, globalMean5, config)),
        config,
      );
      return {
        normalizedScore: formatDecimal(fb),
        normalizedScoreScaled: fb,
        flags,
      };
    }
  }

  const sd5 = parseDecimal(variables.sd_shift);
  if (sd5 === 0n) {
    flags.push("ZERO_DIVISION_FALLBACK", "LOW_SAMPLE");
    const fb = applyRoundingAndBounds(
      toInternal(resolveFallbackScore5(raw5, globalMean5, config)),
      config,
    );
    return {
      normalizedScore: formatDecimal(fb),
      normalizedScoreScaled: fb,
      flags,
    };
  }

  const mean10 = toInternal(parseDecimal(variables.M_q));
  const raw10 = toInternal(raw5);
  const sd10 = toInternal(sd5);
  const targetMean10 = toInternal(parseDecimal(config.targetMean));
  const targetSd10 = toInternal(parseDecimal(config.targetSd));

  const z10 = divDecimalScaled(subDecimal(raw10, mean10), sd10, INTERNAL_SCALE);
  const scaled10 = addDecimal(
    targetMean10,
    mulDecimalScaled(z10, targetSd10, INTERNAL_SCALE),
  );
  const bounded5 = applyRoundingAndBounds(scaled10, config);
  return {
    normalizedScore: formatDecimal(bounded5),
    normalizedScoreScaled: bounded5,
    flags,
  };
}
