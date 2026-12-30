import { describe, expect, it } from "bun:test";
import {
  addDecimal,
  formatDecimal,
  mulDecimal,
  parseDecimal,
  subDecimal,
} from "@repo/shared";
import {
  type EquipercentileCandidate,
  runPercentileOnly,
  runSsc2025Equipercentile,
} from "../strategies/equipercentile";

function makeShiftScores(
  shiftKey: string,
  scores: string[],
): EquipercentileCandidate[] {
  return scores.map((rawScore, i) => ({
    id: `${shiftKey}-${i}`,
    shiftKey,
    rawScore,
  }));
}

describe("Normalization mathematical invariants (property tests)", () => {
  it("leaves scores completely unchanged when all shift distributions are identical (SSC equipercentile)", () => {
    const scores = [
      "10.00000",
      "22.50000",
      "35.00000",
      "47.50000",
      "60.00000",
      "60.00000",
      "72.25000",
      "85.00000",
      "94.50000",
      "100.00000",
    ];
    const candidates = [
      ...makeShiftScores("SHIFT-A", scores),
      ...makeShiftScores("SHIFT-B", scores),
      ...makeShiftScores("SHIFT-C", scores),
    ];

    const results = runSsc2025Equipercentile(candidates, {
      tieRule: "inclusive",
      baseShiftRule: "all_shifts_mean",
      boundaryClamp: true,
    });

    for (const r of results) {
      expect(r.normalizedScore).toBe(r.rawScore);
    }
  });

  it("leaves scores unchanged when identical shifts use RRB-style base-shift interpolation", () => {
    const scores = ["15.00000", "30.00000", "45.00000", "60.00000", "75.00000"];
    const candidates = [
      ...makeShiftScores("S1", scores),
      ...makeShiftScores("S2", scores),
    ];

    const results = runSsc2025Equipercentile(candidates, {
      tieRule: "inclusive",
      baseShiftRule: "highest_mean",
      boundaryClamp: true,
    });

    for (const r of results) {
      expect(r.normalizedScore).toBe(r.rawScore);
    }
  });

  it("preserves strict monotonicity: rawA > rawB in same shift => normA >= normB", () => {
    const shift1 = makeShiftScores("HARD", [
      "12.00000",
      "18.50000",
      "24.00000",
      "31.25000",
      "40.00000",
      "40.00000",
      "52.75000",
      "63.00000",
      "70.50000",
    ]);
    const shift2 = makeShiftScores("MEDIUM", [
      "20.00000",
      "32.00000",
      "44.00000",
      "55.00000",
      "62.50000",
      "71.00000",
      "80.00000",
      "88.00000",
      "95.00000",
    ]);
    const shift3 = makeShiftScores("EASY", [
      "30.00000",
      "45.00000",
      "58.00000",
      "69.00000",
      "77.50000",
      "84.00000",
      "91.00000",
      "96.50000",
      "99.00000",
    ]);
    const candidates = [...shift1, ...shift2, ...shift3];

    for (const tieRule of ["inclusive", "exclusive", "midpoint"] as const) {
      for (const baseShiftRule of [
        "all_shifts_mean",
        "highest_mean",
        "median_mean",
        "largest_sample",
      ] as const) {
        const res = runSsc2025Equipercentile(candidates, {
          tieRule,
          baseShiftRule,
          boundaryClamp: true,
        });

        for (const shift of ["HARD", "MEDIUM", "EASY"]) {
          const rows = res
            .filter((r) => r.shiftKey === shift)
            .sort((a, b) =>
              parseDecimal(a.rawScore) < parseDecimal(b.rawScore)
                ? -1
                : parseDecimal(a.rawScore) > parseDecimal(b.rawScore)
                  ? 1
                  : 0,
            );
          for (let i = 1; i < rows.length; i++) {
            const prev = rows[i - 1];
            const curr = rows[i];
            if (!prev || !curr) continue;
            expect(
              parseDecimal(curr.normalizedScore) >=
                parseDecimal(prev.normalizedScore),
            ).toBe(true);
          }
        }
      }

      const pctRes = runPercentileOnly(candidates, { tieRule });
      for (const shift of ["HARD", "MEDIUM", "EASY"]) {
        const rows = pctRes
          .filter((r) => r.shiftKey === shift)
          .sort((a, b) =>
            parseDecimal(a.rawScore) < parseDecimal(b.rawScore) ? -1 : 1,
          );
        for (let i = 1; i < rows.length; i++) {
          const prev = rows[i - 1];
          const curr = rows[i];
          if (!prev || !curr) continue;
          expect(
            parseDecimal(curr.normalizedScore) >=
              parseDecimal(prev.normalizedScore),
          ).toBe(true);
        }
      }
    }
  });

  it("flags LOW_SAMPLE when a shift has fewer than minSampleCount (e.g. 500)", () => {
    const candidates = [
      ...makeShiftScores("TINY", ["50.00000", "60.00000", "70.00000"]),
      ...makeShiftScores("OTHER", ["55.00000", "65.00000", "75.00000"]),
    ];
    const results = runSsc2025Equipercentile(candidates, {
      minSampleCount: 500,
    });
    for (const r of results) {
      expect(r.flags).toContain("LOW_SAMPLE");
    }
  });

  it("documents exact NUMERIC(12,5) behavior for RRB 1/3 negative marking", () => {
    // Under NUMERIC(12,5), storing wrongMark = -0.33333 yields predictable fixed-point totals.
    // Note: 3 wrong answers = -0.99999 (0.00001 diff from exact -1.00000 integer-unit math).
    const rightMark = parseDecimal("1.00000");
    const wrongMark = parseDecimal("-0.33333");
    const tenRight = mulDecimal(rightMark, parseDecimal("10.00000"));
    const threeWrong = mulDecimal(wrongMark, parseDecimal("3.00000"));
    const net = addDecimal(tenRight, threeWrong);

    expect(formatDecimal(threeWrong)).toBe("-0.99999");
    expect(formatDecimal(net)).toBe("9.00001");
    expect(formatDecimal(subDecimal(net, parseDecimal("9.00000")))).toBe(
      "0.00001",
    );
  });
});
