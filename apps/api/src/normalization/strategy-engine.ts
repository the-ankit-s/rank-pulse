import {
  addDecimal,
  type BaseNormalizationStrategyConfig,
  type BaseShiftRule,
  divBigIntRoundHalfUp,
  divBigIntWithRounding,
  divDecimalScaled,
  formatDecimal,
  INTERNAL_SCALE,
  maxDecimal,
  mulDecimalScaled,
  NORMALIZED_SUBJECTS,
  type NormalizationFormulaConfig,
  type NormalizationGuardFlag,
  type NormalizationVariables,
  parseDecimal,
  sqrtDecimalScaled,
  subDecimal,
  toInternal,
} from "@repo/shared";
import { parseNormalizationAst } from "./ast";
import { runPercentileOnly, runSsc2025Equipercentile } from "./equipercentile";
import {
  applyRoundingAndBounds,
  evaluateNormalizationFormula,
  type NormalizationEvalResult,
  prorateScoreInternal,
  resolveFallbackScore5,
} from "./evaluator";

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

function evaluateZScoreLinearSingle(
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

function meanBigInt(values: bigint[]): bigint {
  if (values.length === 0) return 0n;
  const sum = values.reduce((acc, v) => acc + v, 0n);
  return divBigIntRoundHalfUp(sum, BigInt(values.length));
}

function populationSdInternal(values5: bigint[], mean5: bigint): bigint {
  if (values5.length === 0) return 0n;
  const mean10 = toInternal(mean5);
  let sumSq = 0n;
  for (const v of values5) {
    const diff10 = toInternal(v) - mean10;
    sumSq += mulDecimalScaled(diff10, diff10, INTERNAL_SCALE);
  }
  const variance10 = divBigIntWithRounding(
    sumSq,
    BigInt(values5.length),
    "ROUND_HALF_UP",
  );
  if (variance10 <= 0n) return 0n;
  const sd10 = sqrtDecimalScaled(variance10, INTERNAL_SCALE);
  return divBigIntRoundHalfUp(sd10, 100_000n);
}

function topCohortMeanBigInt(values5: bigint[], topPctStr: string): bigint {
  if (values5.length === 0) return 0n;
  const sortedDesc = [...values5].sort((a, b) => (a > b ? -1 : a < b ? 1 : 0));
  const pct5 = parseDecimal(topPctStr);
  // k = max(1, round(n * pct / 100))
  const rawK = divBigIntRoundHalfUp(
    BigInt(sortedDesc.length) * pct5,
    100n * 100_000n,
  );
  const k = Math.max(1, Math.min(sortedDesc.length, Number(rawK)));
  return meanBigInt(sortedDesc.slice(0, k));
}

/**
 * Computes complete normalization variable maps (M_ij, M_ti, M_tg, M_g, M_q, M_iq,
 * sd_shift, sd_global, pct_shift, base_shift_mean, max_marks) from live non-quarantined rows.
 */
export function buildCohortDryRunCandidates(options: {
  rows: {
    id: string;
    shiftKey: string;
    rawScore: string;
    maxMarks: string;
    totalQuestions?: number;
    droppedQuestions?: number;
    subjectScores?: Partial<
      Record<(typeof NORMALIZED_SUBJECTS)[number], string>
    >;
  }[];
  topCohortPct?: string;
  baseShiftRule?: BaseShiftRule;
  customBaseShiftKey?: string;
}): StrategyCandidateInput[] {
  const { rows } = options;
  if (rows.length === 0) return [];
  const topPct = options.topCohortPct ?? "0.10000";
  const baseRule = options.baseShiftRule ?? "all_shifts_mean";

  const allScores5 = rows.map((r) => parseDecimal(r.rawScore));
  const globalMean5 = meanBigInt(allScores5);
  const globalSd5 = populationSdInternal(allScores5, globalMean5);
  const globalTopMean5 = topCohortMeanBigInt(allScores5, topPct);

  const byShift = new Map<string, bigint[]>();
  for (const r of rows) {
    const list = byShift.get(r.shiftKey) ?? [];
    list.push(parseDecimal(r.rawScore));
    byShift.set(r.shiftKey, list);
  }

  const shiftStats = new Map<
    string,
    { count: number; mean5: bigint; sd5: bigint; topMean5: bigint }
  >();
  for (const [k, scores] of byShift.entries()) {
    const m = meanBigInt(scores);
    shiftStats.set(k, {
      count: scores.length,
      mean5: m,
      sd5: populationSdInternal(scores, m),
      topMean5: topCohortMeanBigInt(scores, topPct),
    });
  }

  // Determine base_shift_mean according to baseShiftRule.
  const entries = [...shiftStats.entries()];
  let baseShiftMean5 = globalMean5;
  if (baseRule === "custom" && options.customBaseShiftKey) {
    baseShiftMean5 =
      shiftStats.get(options.customBaseShiftKey)?.mean5 ?? globalMean5;
  } else if (baseRule === "highest_mean" && entries.length > 0) {
    baseShiftMean5 = entries.reduce(
      (best, [, s]) => maxDecimal(s.mean5, best),
      entries[0]?.[1].mean5 ?? globalMean5,
    );
  } else if (baseRule === "largest_sample" && entries.length > 0) {
    const biggest = [...entries].sort((a, b) => b[1].count - a[1].count)[0];
    baseShiftMean5 = biggest?.[1].mean5 ?? globalMean5;
  } else if (baseRule === "median_mean" && entries.length > 0) {
    const sorted = entries
      .map(([, s]) => s.mean5)
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    baseShiftMean5 = sorted[Math.floor(sorted.length / 2)] ?? globalMean5;
  }

  // Per-shift percentile map (inclusive m/N * 100).
  const shiftPctMaps = new Map<string, Map<bigint, bigint>>();
  for (const [shiftKey, scores] of byShift.entries()) {
    const asc = [...scores].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const map = new Map<bigint, bigint>();
    for (let i = 0; i < asc.length; i++) {
      const s = asc[i] as bigint;
      if (i === asc.length - 1 || asc[i + 1] !== s) {
        const pct5 = divBigIntRoundHalfUp(
          BigInt(i + 1) * 100n * 100_000n,
          BigInt(asc.length),
        );
        map.set(s, pct5);
      }
    }
    shiftPctMaps.set(shiftKey, map);
  }

  // Compute per-subject cohorts for sectional_composite dry-runs.
  const subjectVarBuilders = new Map<
    (typeof NORMALIZED_SUBJECTS)[number],
    {
      globalMean5: bigint;
      globalSd5: bigint;
      shiftMeans: Map<string, bigint>;
      shiftSds: Map<string, bigint>;
    }
  >();
  for (const subject of NORMALIZED_SUBJECTS) {
    const subjAll: bigint[] = [];
    const byS = new Map<string, bigint[]>();
    for (const r of rows) {
      const sVal = r.subjectScores?.[subject];
      if (sVal === undefined) continue;
      const v = parseDecimal(sVal);
      subjAll.push(v);
      const l = byS.get(r.shiftKey) ?? [];
      l.push(v);
      byS.set(r.shiftKey, l);
    }
    if (subjAll.length === 0) continue;
    const gm = meanBigInt(subjAll);
    const shiftMeans = new Map<string, bigint>();
    const shiftSds = new Map<string, bigint>();
    for (const [sk, list] of byS.entries()) {
      const sm = meanBigInt(list);
      shiftMeans.set(sk, sm);
      shiftSds.set(sk, populationSdInternal(list, sm));
    }
    subjectVarBuilders.set(subject, {
      globalMean5: gm,
      globalSd5: populationSdInternal(subjAll, gm),
      shiftMeans,
      shiftSds,
    });
  }

  return rows.map((r) => {
    const raw5 = parseDecimal(r.rawScore);
    const st = shiftStats.get(r.shiftKey);
    const pct5 = shiftPctMaps.get(r.shiftKey)?.get(raw5) ?? 0n;
    const variables: NormalizationVariables = {
      M_ij: r.rawScore,
      M_ti: formatDecimal(st?.topMean5 ?? 0n),
      M_tg: formatDecimal(globalTopMean5),
      M_g: formatDecimal(globalMean5),
      M_q: formatDecimal(st?.mean5 ?? globalMean5),
      M_iq: formatDecimal(st?.mean5 ?? globalMean5),
      sd_shift: formatDecimal(st?.sd5 ?? 0n),
      sd_global: formatDecimal(globalSd5),
      pct_shift: formatDecimal(pct5),
      base_shift_mean: formatDecimal(baseShiftMean5),
      max_marks: r.maxMarks,
    };

    const subjectVariables: StrategyCandidateInput["subjectVariables"] = {};
    for (const subject of NORMALIZED_SUBJECTS) {
      const sVal = r.subjectScores?.[subject];
      const sb = subjectVarBuilders.get(subject);
      if (sVal !== undefined && sb) {
        subjectVariables[subject] = {
          ...variables,
          M_ij: sVal,
          M_g: formatDecimal(sb.globalMean5),
          M_q: formatDecimal(sb.shiftMeans.get(r.shiftKey) ?? sb.globalMean5),
          M_iq: formatDecimal(sb.shiftMeans.get(r.shiftKey) ?? sb.globalMean5),
          sd_shift: formatDecimal(sb.shiftSds.get(r.shiftKey) ?? 0n),
          sd_global: formatDecimal(sb.globalSd5),
        };
      }
    }

    return {
      id: r.id,
      shiftKey: r.shiftKey,
      shiftSampleCount: st?.count ?? 1,
      totalQuestions: r.totalQuestions,
      droppedQuestions: r.droppedQuestions,
      variables,
      subjectVariables,
    };
  });
}
