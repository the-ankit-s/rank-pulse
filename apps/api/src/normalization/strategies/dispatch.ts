import {
  addDecimal,
  type BaseNormalizationStrategyConfig,
  divDecimalScaled,
  formatDecimal,
  INTERNAL_SCALE,
  mulDecimalScaled,
  NORMALIZED_SUBJECTS,
  type NormalizationFormulaConfig,
  type NormalizationGuardFlag,
  type NormalizationVariables,
  parseDecimal,
  toInternal,
} from "@repo/shared";
import { parseNormalizationAst } from "../core/ast";
import {
  applyRoundingAndBounds,
  evaluateNormalizationFormula,
  type NormalizationEvalResult,
} from "../core/evaluator";
import { runPercentileOnly, runSsc2025Equipercentile } from "./equipercentile";
import { evaluateZScoreLinearSingle } from "./z-score";

export interface StrategyCandidateInput {
  id: string;
  shiftKey: string;
  isQuarantined?: boolean;
  shiftSampleCount?: number;
  totalQuestions?: number;
  droppedQuestions?: number;
  variables: NormalizationVariables;
  subjectVariables?: Partial<
    Record<(typeof NORMALIZED_SUBJECTS)[number], NormalizationVariables>
  >;
}

export interface StrategyCandidateOutput extends NormalizationEvalResult {
  id: string;
  shiftKey: string;
  percentile?: string;
}

export function validateNormalizationConfig(
  config: NormalizationFormulaConfig,
): void {
  if (config.strategyType === "algebraic_ast") {
    parseNormalizationAst(config.expression);
    return;
  }
  if (config.strategyType === "sectional_composite") {
    for (const subject of NORMALIZED_SUBJECTS) {
      const sub = config.subjects[subject].strategy;
      if (sub.strategyType === "algebraic_ast") {
        parseNormalizationAst(sub.expression);
      }
    }
  }
}

function evaluateBaseSingle(
  config: BaseNormalizationStrategyConfig,
  variables: NormalizationVariables,
  shiftSampleCount: number,
  proration?: { totalQuestions?: number; droppedQuestions?: number },
): NormalizationEvalResult {
  if (config.strategyType === "algebraic_ast") {
    return evaluateNormalizationFormula(
      config,
      variables,
      shiftSampleCount,
      undefined,
      proration,
    );
  }
  if (config.strategyType === "z_score_linear") {
    return evaluateZScoreLinearSingle(
      config,
      variables,
      shiftSampleCount,
      proration,
    );
  }
  if (config.strategyType === "percentile_only") {
    const pct5 = parseDecimal(variables.pct_shift);
    const bounded5 = applyRoundingAndBounds(toInternal(pct5), config);
    const flags: NormalizationGuardFlag[] =
      shiftSampleCount < config.minSampleCount ? ["LOW_SAMPLE"] : [];
    return {
      normalizedScore: formatDecimal(bounded5),
      normalizedScoreScaled: bounded5,
      flags,
    };
  }
  // Single-row preview fallback for equipercentile when no shift array is supplied.
  const pct10 = divDecimalScaled(
    toInternal(parseDecimal(variables.pct_shift)),
    100n * INTERNAL_SCALE,
    INTERNAL_SCALE,
  );
  const max10 = toInternal(parseDecimal(variables.max_marks));
  const est10 = mulDecimalScaled(pct10, max10, INTERNAL_SCALE);
  const bounded5 = applyRoundingAndBounds(est10, config);
  const flags: NormalizationGuardFlag[] =
    shiftSampleCount < config.minSampleCount ? ["LOW_SAMPLE"] : [];
  return {
    normalizedScore: formatDecimal(bounded5),
    normalizedScoreScaled: bounded5,
    flags,
  };
}

export function evaluateSingleStrategyCase(
  config: NormalizationFormulaConfig,
  input: {
    variables: NormalizationVariables;
    shiftSampleCount: number;
    totalQuestions?: number;
    droppedQuestions?: number;
    subjectVariables?: Partial<
      Record<(typeof NORMALIZED_SUBJECTS)[number], NormalizationVariables>
    >;
  },
): StrategyCandidateOutput {
  if (config.strategyType !== "sectional_composite") {
    const res = evaluateBaseSingle(
      config,
      input.variables,
      input.shiftSampleCount,
      {
        totalQuestions: input.totalQuestions,
        droppedQuestions: input.droppedQuestions,
      },
    );
    return { id: "single", shiftKey: "single", ...res };
  }

  let acc10 = 0n;
  const flagSet = new Set<NormalizationGuardFlag>();
  for (const subject of NORMALIZED_SUBJECTS) {
    const entry = config.subjects[subject];
    const vars = input.subjectVariables?.[subject] ?? input.variables;
    const subRes = evaluateBaseSingle(
      entry.strategy,
      vars,
      input.shiftSampleCount,
      {
        totalQuestions: input.totalQuestions,
        droppedQuestions: input.droppedQuestions,
      },
    );
    for (const f of subRes.flags) flagSet.add(f);
    const val10 = toInternal(subRes.normalizedScoreScaled);
    if (config.aggregation === "weighted_sum") {
      const w10 = toInternal(parseDecimal(entry.weight));
      acc10 = addDecimal(acc10, mulDecimalScaled(val10, w10, INTERNAL_SCALE));
    } else {
      acc10 = addDecimal(acc10, val10);
    }
  }
  const bounded5 = applyRoundingAndBounds(acc10, config);
  return {
    id: "single",
    shiftKey: "single",
    normalizedScore: formatDecimal(bounded5),
    normalizedScoreScaled: bounded5,
    flags: [...flagSet],
  };
}

/**
 * Evaluates a cohort of non-quarantined candidates across any of the 5 strategies
 * using exact fixed-point BigInt math (zero IEEE-754 floating point drift).
 */
export function evaluateStrategyBatch(
  config: NormalizationFormulaConfig,
  candidates: StrategyCandidateInput[],
): StrategyCandidateOutput[] {
  const clean = candidates.filter((c) => !c.isQuarantined);
  if (clean.length === 0) return [];

  if (config.strategyType === "equipercentile") {
    const res = runSsc2025Equipercentile(
      clean.map((c) => ({
        id: c.id,
        shiftKey: c.shiftKey,
        rawScore: c.variables.M_ij,
      })),
      {
        minSampleCount: config.minSampleCount,
        scoreFloor: config.scoreFloor,
        scoreCeiling: config.scoreCeiling,
        tieRule: config.tieRule,
        percentileDecimals: config.percentileDecimals,
        baseShiftRule: config.baseShiftRule,
        customBaseShiftKey: config.customBaseShiftKey,
        boundaryClamp: config.boundaryClamp,
        roundingMode: config.roundingMode,
        decimalPlaces: config.decimalPlaces,
      },
    );
    return res.map((r) => ({
      id: r.id,
      shiftKey: r.shiftKey,
      normalizedScore: r.normalizedScore,
      normalizedScoreScaled: r.normalizedScoreScaled,
      percentile: r.percentile,
      flags: r.flags,
    }));
  }

  if (config.strategyType === "percentile_only") {
    const res = runPercentileOnly(
      clean.map((c) => ({
        id: c.id,
        shiftKey: c.shiftKey,
        rawScore: c.variables.M_ij,
      })),
      {
        minSampleCount: config.minSampleCount,
        scoreFloor: config.scoreFloor,
        scoreCeiling: config.scoreCeiling,
        tieRule: config.tieRule,
        percentileDecimals: config.percentileDecimals,
        roundingMode: config.roundingMode,
        decimalPlaces: config.decimalPlaces,
      },
    );
    return res.map((r) => ({
      id: r.id,
      shiftKey: r.shiftKey,
      normalizedScore: r.normalizedScore,
      normalizedScoreScaled: r.normalizedScoreScaled,
      percentile: r.percentile,
      flags: r.flags,
    }));
  }

  if (config.strategyType === "sectional_composite") {
    // Evaluate each subject across the whole cohort so equipercentile/percentile subjects work accurately.
    const perSubjectMaps = new Map<
      (typeof NORMALIZED_SUBJECTS)[number],
      Map<string, StrategyCandidateOutput>
    >();
    for (const subject of NORMALIZED_SUBJECTS) {
      const subCfg = config.subjects[subject].strategy;
      const subInputs: StrategyCandidateInput[] = clean.map((c) => ({
        ...c,
        variables: c.subjectVariables?.[subject] ?? c.variables,
      }));
      const subOut = evaluateStrategyBatch(subCfg, subInputs);
      perSubjectMaps.set(subject, new Map(subOut.map((r) => [r.id, r])));
    }

    return clean.map((c) => {
      let acc10 = 0n;
      const flagSet = new Set<NormalizationGuardFlag>();
      for (const subject of NORMALIZED_SUBJECTS) {
        const entry = config.subjects[subject];
        const row = perSubjectMaps.get(subject)?.get(c.id);
        if (!row) continue;
        for (const f of row.flags) flagSet.add(f);
        const val10 = toInternal(row.normalizedScoreScaled);
        if (config.aggregation === "weighted_sum") {
          const w10 = toInternal(parseDecimal(entry.weight));
          acc10 = addDecimal(
            acc10,
            mulDecimalScaled(val10, w10, INTERNAL_SCALE),
          );
        } else {
          acc10 = addDecimal(acc10, val10);
        }
      }
      const bounded5 = applyRoundingAndBounds(acc10, config);
      return {
        id: c.id,
        shiftKey: c.shiftKey,
        normalizedScore: formatDecimal(bounded5),
        normalizedScoreScaled: bounded5,
        flags: [...flagSet],
      };
    });
  }

  return clean.map((c) => {
    const out = evaluateSingleStrategyCase(config, {
      variables: c.variables,
      shiftSampleCount: c.shiftSampleCount ?? 1,
      totalQuestions: c.totalQuestions,
      droppedQuestions: c.droppedQuestions,
      subjectVariables: c.subjectVariables,
    });
    return {
      ...out,
      id: c.id,
      shiftKey: c.shiftKey,
    };
  });
}
