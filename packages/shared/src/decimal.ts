export const DECIMAL_PLACES = 5;
export const SCALE_FACTOR = 100_000n;
export const ZERO_DECIMAL = 0n;
export const HUNDRED_DECIMAL = 100n * SCALE_FACTOR;

/** High-precision internal guard scale (10 decimal places) to eliminate intermediate rounding drift. */
export const INTERNAL_PLACES = 10;
export const INTERNAL_SCALE = 10_000_000_000n;
const INTERNAL_RATIO = INTERNAL_SCALE / SCALE_FACTOR; // 100_000n

const DECIMAL_RE = /^(-)?(\d+)(?:\.(\d+))?$/;

/** Integer division with explicit ROUND_HALF_UP (half away from zero). */
export function divBigIntRoundHalfUp(
  numerator: bigint,
  denominator: bigint,
): bigint {
  if (denominator === 0n) {
    throw new RangeError("Division by zero in fixed-point decimal math");
  }
  const negative = numerator < 0n !== denominator < 0n;
  const absNum = numerator < 0n ? -numerator : numerator;
  const absDen = denominator < 0n ? -denominator : denominator;
  const quotient = absNum / absDen;
  const remainder = absNum % absDen;
  const rounded = remainder * 2n >= absDen ? quotient + 1n : quotient;
  return negative && rounded !== 0n ? -rounded : rounded;
}

/** Integer division with explicit ROUND_HALF_EVEN (banker's rounding). */
export function divBigIntRoundHalfEven(
  numerator: bigint,
  denominator: bigint,
): bigint {
  if (denominator === 0n) {
    throw new RangeError("Division by zero in fixed-point decimal math");
  }
  const negative = numerator < 0n !== denominator < 0n;
  const absNum = numerator < 0n ? -numerator : numerator;
  const absDen = denominator < 0n ? -denominator : denominator;
  const quotient = absNum / absDen;
  const remainder = absNum % absDen;
  const twice = remainder * 2n;
  const rounded =
    twice > absDen || (twice === absDen && (quotient & 1n) === 1n)
      ? quotient + 1n
      : quotient;
  return negative && rounded !== 0n ? -rounded : rounded;
}

/** Integer division truncating strictly toward zero. */
export function divBigIntTruncate(
  numerator: bigint,
  denominator: bigint,
): bigint {
  if (denominator === 0n) {
    throw new RangeError("Division by zero in fixed-point decimal math");
  }
  return numerator / denominator;
}

export type DecimalRoundingMode =
  "ROUND_HALF_UP" | "ROUND_HALF_EVEN" | "TRUNCATE";

export function divBigIntWithRounding(
  numerator: bigint,
  denominator: bigint,
  mode: DecimalRoundingMode = "ROUND_HALF_UP",
): bigint {
  if (mode === "ROUND_HALF_EVEN") {
    return divBigIntRoundHalfEven(numerator, denominator);
  }
  if (mode === "TRUNCATE") {
    return divBigIntTruncate(numerator, denominator);
  }
  return divBigIntRoundHalfUp(numerator, denominator);
}

/** Parses a decimal string into an arbitrary fixed-point scale using ROUND_HALF_UP if truncated. */
export function parseDecimalScaled(
  input: string,
  places: number,
  strict = false,
): bigint {
  const trimmed = input.trim();
  const match = DECIMAL_RE.exec(trimmed);
  if (!match) {
    throw new RangeError(`Invalid fixed-point decimal: "${input}"`);
  }
  const negative = match[1] === "-";
  const intPart = match[2] ?? "0";
  const rawFrac = match[3] ?? "";
  if (strict && rawFrac.length > places) {
    throw new RangeError(`Invalid fixed-point decimal: "${input}"`);
  }

  const scale = 10n ** BigInt(places);
  let magnitude: bigint;
  if (rawFrac.length <= places) {
    const padded = rawFrac.padEnd(places, "0");
    magnitude = BigInt(intPart) * scale + BigInt(padded || "0");
  } else {
    const kept = rawFrac.slice(0, places);
    const nextDigit = Number(rawFrac[places] ?? "0");
    magnitude = BigInt(intPart) * scale + BigInt(kept || "0");
    if (nextDigit >= 5) {
      magnitude += 1n;
    }
  }
  return negative && magnitude !== 0n ? -magnitude : magnitude;
}

/** Formats a scaled BigInt at the specified number of decimal places. */
export function formatDecimalScaled(value: bigint, places: number): string {
  const scale = 10n ** BigInt(places);
  if (places === 0) {
    return value === 0n ? "0" : value.toString();
  }
  if (value === 0n) return `0.${"0".repeat(places)}`;
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const intPart = abs / scale;
  const fracPart = (abs % scale).toString().padStart(places, "0");
  return `${negative ? "-" : ""}${intPart.toString()}.${fracPart}`;
}

/**
 * Parses a fixed-point decimal string (up to 5 fractional digits) into scaled BigInt.
 * Never uses IEEE-754 floating point arithmetic.
 */
export function parseDecimal(input: string): bigint {
  return parseDecimalScaled(input, DECIMAL_PLACES, true);
}

/** Formats a 5-decimal scaled BigInt (e.g. "142.75000"). */
export function formatDecimal(value: bigint): string {
  return formatDecimalScaled(value, DECIMAL_PLACES);
}

export function toInternal(value5: bigint): bigint {
  return value5 * INTERNAL_RATIO;
}

export function fromInternalRoundHalfUp(value10: bigint): bigint {
  return divBigIntRoundHalfUp(value10, INTERNAL_RATIO);
}

export function addDecimal(a: bigint, b: bigint): bigint {
  return a + b;
}

export function subDecimal(a: bigint, b: bigint): bigint {
  return a - b;
}

export function mulDecimal(a: bigint, b: bigint): bigint {
  return divBigIntRoundHalfUp(a * b, SCALE_FACTOR);
}

export function mulDecimalScaled(a: bigint, b: bigint, scale: bigint): bigint {
  return divBigIntRoundHalfUp(a * b, scale);
}

export function mulDecimalInt(a: bigint, count: number): bigint {
  if (!Number.isInteger(count)) {
    throw new RangeError(`Expected integer multiplier, got ${count}`);
  }
  return a * BigInt(count);
}

export function divDecimal(a: bigint, b: bigint): bigint {
  return divBigIntRoundHalfUp(a * SCALE_FACTOR, b);
}

export function divDecimalScaled(a: bigint, b: bigint, scale: bigint): bigint {
  return divBigIntRoundHalfUp(a * scale, b);
}

export function cmpDecimal(a: bigint, b: bigint): -1 | 0 | 1 {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function absDecimal(a: bigint): bigint {
  return a < 0n ? -a : a;
}

export function minDecimal(...values: bigint[]): bigint {
  if (values.length === 0) {
    throw new RangeError("minDecimal requires at least one argument");
  }
  let best = values[0] as bigint;
  for (let i = 1; i < values.length; i++) {
    const v = values[i] as bigint;
    if (v < best) best = v;
  }
  return best;
}

export function maxDecimal(...values: bigint[]): bigint {
  if (values.length === 0) {
    throw new RangeError("maxDecimal requires at least one argument");
  }
  let best = values[0] as bigint;
  for (let i = 1; i < values.length; i++) {
    const v = values[i] as bigint;
    if (v > best) best = v;
  }
  return best;
}

export function clampDecimal(value: bigint, min: bigint, max: bigint): bigint {
  if (min > max) {
    throw new RangeError("clampDecimal min cannot exceed max");
  }
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/** Rounds a value currently scaled by `currentPlaces` to `targetPlaces` using the specified rounding mode, keeping `currentPlaces` scale. */
export function roundDecimalScaled(
  value: bigint,
  currentPlaces: number,
  targetPlaces: number,
  mode: DecimalRoundingMode = "ROUND_HALF_UP",
): bigint {
  if (targetPlaces < 0 || targetPlaces > currentPlaces) {
    return value;
  }
  const factor = 10n ** BigInt(currentPlaces - targetPlaces);
  if (factor === 1n) return value;
  return divBigIntWithRounding(value, factor, mode) * factor;
}

/** Converts an internal 10-decimal BigInt to 5-decimal scale using the chosen rounding mode. */
export function fromInternalWithRounding(
  value10: bigint,
  mode: DecimalRoundingMode = "ROUND_HALF_UP",
): bigint {
  return divBigIntWithRounding(value10, INTERNAL_RATIO, mode);
}

/** Integer Newton-Raphson square root of a non-negative BigInt (floor). */
function bigIntSqrtFloor(n: bigint): bigint {
  if (n < 0n) {
    throw new RangeError("Square root of negative fixed-point decimal");
  }
  if (n < 2n) return n;
  let x = 1n << (BigInt(n.toString(2).length + 1) >> 1n);
  while (true) {
    const next = (x + n / x) >> 1n;
    if (next >= x) return x;
    x = next;
  }
}

/** Exact fixed-point square root rounded half-up to the given scale. */
export function sqrtDecimalScaled(value: bigint, scale: bigint): bigint {
  if (value < 0n) {
    throw new RangeError("Square root of negative fixed-point decimal");
  }
  if (value === 0n) return 0n;
  // Compute one extra decimal digit (factor 100 under sqrt -> 10x root) for ROUND_HALF_UP
  const rooted10 = bigIntSqrtFloor(value * scale * 100n);
  return divBigIntRoundHalfUp(rooted10, 10n);
}

/** Bounded integer exponentiation on a scaled BigInt (supports exponents -10..10). */
export function powDecimalScaled(
  base: bigint,
  exponent: number,
  scale: bigint,
): bigint {
  if (!Number.isInteger(exponent) || exponent < -10 || exponent > 10) {
    throw new RangeError(
      `Exponent must be an integer between -10 and 10, got ${exponent}`,
    );
  }
  if (exponent === 0) return scale;
  const negativeExp = exponent < 0;
  let exp = negativeExp ? -exponent : exponent;
  let result = scale;
  let factor = base;

  while (exp > 0) {
    if ((exp & 1) === 1) {
      result = mulDecimalScaled(result, factor, scale);
    }
    exp >>= 1;
    if (exp > 0) {
      factor = mulDecimalScaled(factor, factor, scale);
    }
  }

  return negativeExp ? divDecimalScaled(scale, result, scale) : result;
}

export function computeAccuracyPct(
  rightCount: number,
  attemptedCount: number,
): string {
  if (attemptedCount <= 0) return formatDecimal(ZERO_DECIMAL);
  const pct = divBigIntRoundHalfUp(
    BigInt(rightCount) * 100n * SCALE_FACTOR,
    BigInt(attemptedCount),
  );
  return formatDecimal(pct);
}
