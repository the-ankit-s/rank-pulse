import {
  absDecimal,
  addDecimal,
  clampDecimal,
  divDecimalScaled,
  formatDecimal,
  fromInternalRoundHalfUp,
  INTERNAL_PLACES,
  INTERNAL_SCALE,
  maxDecimal,
  minDecimal,
  mulDecimalScaled,
  NORMALIZATION_VARIABLES,
  type NormalizationFormulaConfig,
  type NormalizationGuardFlag,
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
      // Require integer exponent within [-10, 10]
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

function applyBounds(
  score5: bigint,
  config: NormalizationFormulaConfig,
): bigint {
  let result = score5;
  if (config.scoreFloor !== null) {
    const floor5 = parseDecimal(config.scoreFloor);
    if (result < floor5) result = floor5;
  }
  if (config.scoreCeiling !== null) {
    const ceiling5 = parseDecimal(config.scoreCeiling);
    if (result > ceiling5) result = ceiling5;
  }
  return result;
}

/**
 * Evaluates a validated normalization formula strictly using 10-decimal scaled BigInt math,
 * rounding once to 5 decimal places (`NUMERIC(12,5)`) with `ROUND_HALF_UP`.
 */
export function evaluateNormalizationFormula(
  config: NormalizationFormulaConfig,
  variables: NormalizationVariables,
  shiftSampleCount = config.minSampleCount,
  compiledAst?: AstNode,
): NormalizationEvalResult {
  const rawScore5 = parseDecimal(variables.M_ij);
  const flags: NormalizationGuardFlag[] = [];

  if (shiftSampleCount < config.minSampleCount) {
    flags.push("LOW_SAMPLE");
    const bounded = applyBounds(rawScore5, config);
    return {
      normalizedScore: formatDecimal(bounded),
      normalizedScoreScaled: bounded,
      flags,
    };
  }

  const ast = compiledAst ?? parseNormalizationAst(config.expression);
  const internalVars: Record<string, bigint> = {};
  for (const name of NORMALIZATION_VARIABLES) {
    internalVars[name] = toInternal(parseDecimal(variables[name]));
  }

  try {
    const rawResult10 = evalNode(ast, internalVars);
    const rounded5 = fromInternalRoundHalfUp(rawResult10);
    const bounded5 = applyBounds(rounded5, config);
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
      const bounded = applyBounds(rawScore5, config);
      return {
        normalizedScore: formatDecimal(bounded),
        normalizedScoreScaled: bounded,
        flags,
      };
    }
    throw err;
  }
}
