import { describe, expect, it } from "bun:test";
import {
  addDecimal,
  clampDecimal,
  computeAccuracyPct,
  divDecimal,
  formatDecimal,
  formatDecimalScaled,
  fromInternalRoundHalfUp,
  INTERNAL_PLACES,
  INTERNAL_SCALE,
  mulDecimal,
  mulDecimalInt,
  parseDecimal,
  parseDecimalScaled,
  powDecimalScaled,
  roundDecimalScaled,
  SCALE_FACTOR,
  sqrtDecimalScaled,
  subDecimal,
} from "../core/decimal";

describe("@repo/shared fixed-point BigInt decimal math", () => {
  it("parses and formats exact NUMERIC(12,5) values without float drift", () => {
    expect(formatDecimal(parseDecimal("142.75"))).toBe("142.75000");
    expect(formatDecimal(parseDecimal("-0.33333"))).toBe("-0.33333");
    expect(formatDecimal(parseDecimal("-0.00000"))).toBe("0.00000");
    expect(
      formatDecimal(addDecimal(parseDecimal("0.1"), parseDecimal("0.2"))),
    ).toBe("0.30000");
    expect(
      formatDecimal(
        subDecimal(parseDecimal("10.00000"), parseDecimal("0.33333")),
      ),
    ).toBe("9.66667");
  });

  it("applies ROUND_HALF_UP on multiplication and division", () => {
    expect(
      formatDecimal(divDecimal(parseDecimal("1"), parseDecimal("3"))),
    ).toBe("0.33333");
    expect(
      formatDecimal(divDecimal(parseDecimal("2"), parseDecimal("3"))),
    ).toBe("0.66667");
    expect(
      formatDecimal(mulDecimal(parseDecimal("1.5"), parseDecimal("0.33333"))),
    ).toBe("0.50000");
    expect(formatDecimal(mulDecimalInt(parseDecimal("2"), 75))).toBe(
      "150.00000",
    );
  });

  it("supports sqrt, bounded pow, clamp, round, and 10-decimal guard scale", () => {
    expect(
      formatDecimal(sqrtDecimalScaled(parseDecimal("2"), SCALE_FACTOR)),
    ).toBe("1.41421");
    expect(
      formatDecimal(sqrtDecimalScaled(parseDecimal("9"), SCALE_FACTOR)),
    ).toBe("3.00000");
    expect(
      formatDecimal(powDecimalScaled(parseDecimal("1.5"), 2, SCALE_FACTOR)),
    ).toBe("2.25000");
    expect(
      formatDecimal(powDecimalScaled(parseDecimal("2"), -1, SCALE_FACTOR)),
    ).toBe("0.50000");
    expect(
      formatDecimal(
        clampDecimal(
          parseDecimal("210"),
          parseDecimal("0"),
          parseDecimal("200"),
        ),
      ),
    ).toBe("200.00000");
    expect(
      formatDecimalScaled(
        roundDecimalScaled(parseDecimalScaled("12.34567", 5), 5, 2),
        5,
      ),
    ).toBe("12.35000");

    // 10-decimal guard scale keeps (1/3) * 3 exact = 1.00000
    const oneThird10 = INTERNAL_SCALE / 3n;
    const back5 = fromInternalRoundHalfUp(oneThird10 * 3n);
    expect(formatDecimal(back5)).toBe("1.00000");
    expect(INTERNAL_PLACES).toBe(10);
  });

  it("computes accuracy percentages safely including zero attempts", () => {
    expect(computeAccuracyPct(0, 0)).toBe("0.00000");
    expect(computeAccuracyPct(2, 3)).toBe("66.66667");
    expect(computeAccuracyPct(50, 50)).toBe("100.00000");
  });

  it("rejects division by zero, negative sqrt, out-of-range pow, and malformed decimals", () => {
    expect(() => divDecimal(parseDecimal("1"), parseDecimal("0"))).toThrow(
      "Division by zero",
    );
    expect(() => sqrtDecimalScaled(-1n, SCALE_FACTOR)).toThrow("negative");
    expect(() => powDecimalScaled(parseDecimal("2"), 11, SCALE_FACTOR)).toThrow(
      "between -10 and 10",
    );
    expect(() => parseDecimal("1.234567")).toThrow("Invalid fixed-point");
    expect(() => parseDecimal("NaN")).toThrow("Invalid fixed-point");
  });
});
