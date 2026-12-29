import {
  absDecimal,
  addDecimal,
  clampDecimal,
  divBigIntWithRounding,
  divDecimalScaled,
  formatDecimal,
  fromInternalWithRounding,
  INTERNAL_PLACES,
  INTERNAL_SCALE,
  maxDecimal,
  minDecimal,
  mulDecimalScaled,
  NORMALIZATION_VARIABLES,
  type NormalizationFormulaConfig,
  type NormalizationGuardFlag,
  type NormalizationRoundingMode,
  type NormalizationVariables,
  parseDecimal,
  parseDecimalScaled,
  powDecimalScaled,
  roundDecimalScaled,
  sqrtDecimalScaled,
  subDecimal,
  toInternal,
} from "@repo/shared";
import { type AstNode, parseNormalizationAst } from "./ast";

export interface NormalizationEvalResult {
  normalizedScore: string;
  normalizedScoreScaled: bigint;
  flags: NormalizationGuardFlag[];
}

class EvalFallbackError extends Error {
  readonly flag: NormalizationGuardFlag;
  constructor(flag: NormalizationGuardFlag, message: string) {
    super(message);
    this.flag = flag;
  }
}

export function applyRoundingAndBounds(
  score10: bigint,
  config: Pick<
    NormalizationFormulaConfig,
    "roundingMode" | "decimalPlaces" | "scoreFloor" | "scoreCeiling"
  >,
): bigint {
  const mode: NormalizationRoundingMode =
    config.roundingMode ?? "ROUND_HALF_UP";
  const places = Math.max(0, Math.min(5, config.decimalPlaces ?? 5));
  const roundedAtInternal =
    places < 5
      ? roundDecimalScaled(score10, INTERNAL_PLACES, places, mode)
      : score10;
  let result5 = fromInternalWithRounding(roundedAtInternal, mode);

  if (config.scoreFloor !== null && config.scoreFloor !== undefined) {
    const floor5 = parseDecimal(config.scoreFloor);
    if (result5 < floor5) result5 = floor5;
  }
  if (config.scoreCeiling !== null && config.scoreCeiling !== undefined) {
    const ceiling5 = parseDecimal(config.scoreCeiling);
    if (result5 > ceiling5) result5 = ceiling5;
  }
  return result5;
}

/**
 * Exact BigInt dropped-question proration: raw * totalQuestions / (totalQuestions - droppedQuestions).
 * Preserves sign and returns ZERO_DIVISION_FALLBACK if all questions were dropped.
 */
export function prorateScoreInternal(options: {
  raw5: bigint;
  totalQuestions?: number;
  droppedQuestions?: number;
  roundingMode?: NormalizationRoundingMode;
}): { value5: bigint; prorated: boolean; zeroDiv: boolean } {
  const total = options.totalQuestions ?? 0;
  const dropped = options.droppedQuestions ?? 0;
  if (total <= 0 || dropped <= 0) {
    return { value5: options.raw5, prorated: false, zeroDiv: false };
  }
  const active = total - dropped;
  if (active <= 0) {
    return { value5: options.raw5, prorated: false, zeroDiv: true };
  }
  const scaled = divBigIntWithRounding(
    options.raw5 * BigInt(total),
    BigInt(active),
    options.roundingMode ?? "ROUND_HALF_UP",
  );
  return { value5: scaled, prorated: true, zeroDiv: false };
}

function evalNode(node: AstNode, vars: Record<string, bigint>): bigint {
  switch (node.type) {
    case "number":
      return parseDecimalScaled(node.raw, INTERNAL_PLACES, false);
    case "variable": {
      const val = vars[node.name];
      if (val === undefined) {
        throw new Error(`Missing normalization variable: ${node.name}`);
      }
      return val;
    }
    case "unary": {
      const val = evalNode(node.operand, vars);
      return node.op === "-" ? (val === 0n ? 0n : -val) : val;
    }
    case "binary": {
      const left = evalNode(node.left, vars);
      const right = evalNode(node.right, vars);
      if (node.op === "+") return addDecimal(left, right);
      if (node.op === "-") return subDecimal(left, right);
      if (node.op === "*") {
        return mulDecimalScaled(left, right, INTERNAL_SCALE);
      }
      if (node.op === "/") {
        if (right === 0n) {
          throw new EvalFallbackError(
            "ZERO_DIVISION_FALLBACK",
            "Division by zero in normalization formula",
          );
        }
        return divDecimalScaled(left, right, INTERNAL_SCALE);
      }
      if (right % INTERNAL_SCALE !== 0n) {
        throw new EvalFallbackError(
          "INVALID_EXPONENT_FALLBACK",
          "Non-integer exponent is not supported in fixed-point AST",
        );
      }
      const exp = Number(right / INTERNAL_SCALE);
      if (exp < -10 || exp > 10) {
        throw new EvalFallbackError(
          "INVALID_EXPONENT_FALLBACK",
          `Exponent ${exp} outside [-10, 10]`,
        );
      }
      return powDecimalScaled(left, exp, INTERNAL_SCALE);
    }
    case "call": {
      const args = node.args.map((arg) => evalNode(arg, vars));
      switch (node.name) {
        case "min":
          return minDecimal(...args);
        case "max":
          return maxDecimal(...args);
        case "abs":
          return absDecimal(args[0] ?? 0n);
        case "sqrt": {
          const x = args[0] ?? 0n;
          if (x < 0n) {
            throw new EvalFallbackError(
              "NEGATIVE_SQRT_FALLBACK",
              "Square root of negative value",
            );
          }
          return sqrtDecimalScaled(x, INTERNAL_SCALE);
        }
        case "clamp":
          return clampDecimal(args[0] ?? 0n, args[1] ?? 0n, args[2] ?? 0n);
        case "round": {
          const x = args[0] ?? 0n;
          const places =
            args[1] !== undefined
              ? Math.max(0, Math.min(5, Number(args[1] / INTERNAL_SCALE)))
              : 5;
          return roundDecimalScaled(x, INTERNAL_PLACES, places);
        }
      }
    }
  }
}

export function resolveFallbackScore5(
  rawScore5: bigint,
  globalMean5: bigint,
  config: NormalizationFormulaConfig,
): bigint {
  if (config.zeroDivisionFallback === "shrink_to_global") {
    return globalMean5;
  }
  return rawScore5;
}

/**
 * Evaluates an algebraic_ast formula strictly using 10-decimal scaled BigInt math,
 * rounding once to configured decimalPlaces (default 5) and roundingMode.
 */
export function evaluateNormalizationFormula(
  config: NormalizationFormulaConfig,
  variables: NormalizationVariables,
  shiftSampleCount = config.minSampleCount,
  compiledAst?: AstNode,
  proration?: { totalQuestions?: number; droppedQuestions?: number },
): NormalizationEvalResult {
  const mode = config.roundingMode ?? "ROUND_HALF_UP";
  const initialRaw5 = parseDecimal(variables.M_ij);
  const flags: NormalizationGuardFlag[] = [];

  let effectiveRaw5 = initialRaw5;
  if (config.prorateDroppedQuestions && proration) {
    const pro = prorateScoreInternal({
      raw5: initialRaw5,
      totalQuestions: proration.totalQuestions,
      droppedQuestions: proration.droppedQuestions,
      roundingMode: mode,
    });
    if (pro.zeroDiv) {
      flags.push("ZERO_DIVISION_FALLBACK");
    } else if (pro.prorated) {
      effectiveRaw5 = pro.value5;
      flags.push("DROPPED_PRORATED");
    }
  }

  const globalMean5 = parseDecimal(variables.M_g);

  if (shiftSampleCount < config.minSampleCount) {
    flags.push("LOW_SAMPLE");
    if (config.zeroDivisionFallback !== "flag_only") {
      const fb5 = resolveFallbackScore5(effectiveRaw5, globalMean5, config);
      const bounded = applyRoundingAndBounds(toInternal(fb5), config);
      return {
        normalizedScore: formatDecimal(bounded),
        normalizedScoreScaled: bounded,
        flags,
      };
    }
  }

  const ast = compiledAst ?? parseNormalizationAst(config.expression);
  const internalVars: Record<string, bigint> = {};
  for (const name of NORMALIZATION_VARIABLES) {
    internalVars[name] = toInternal(
      name === "M_ij" ? effectiveRaw5 : parseDecimal(variables[name]),
    );
  }

  try {
    const rawResult10 = evalNode(ast, internalVars);
    const bounded5 = applyRoundingAndBounds(rawResult10, config);
    return {
      normalizedScore: formatDecimal(bounded5),
      normalizedScoreScaled: bounded5,
      flags,
    };
  } catch (err) {
    if (err instanceof EvalFallbackError) {
      flags.push(err.flag);
      if (err.flag === "ZERO_DIVISION_FALLBACK") {
        flags.push("LOW_SAMPLE");
      }
      const fb5 = resolveFallbackScore5(effectiveRaw5, globalMean5, config);
      const bounded = applyRoundingAndBounds(toInternal(fb5), config);
      return {
        normalizedScore: formatDecimal(bounded),
        normalizedScoreScaled: bounded,
        flags,
      };
    }
    throw err;
  }
}
