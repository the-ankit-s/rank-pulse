import { describe, expect, it } from "bun:test";
import type { NormalizationFormulaConfig } from "@repo/shared";
import { computeCandidateKey } from "../../lib/security/candidate-key";
import { runSsc2025Equipercentile } from "../../normalization/strategies/equipercentile";
import {
  maskPublicCandidateName,
  maskPublicRollNumber,
} from "../../routes/shared/masking";
import {
  binarySearchRank,
  buildCumulativeCurve,
  computeExactScoreCounts,
  computeInclusivePercentileFormatted,
  computeStrategyBuckets,
  computeWeightedShiftStats,
} from "../aggregator/curves";

describe("Histogram cumulative curve & O(log N) binary-search rank", () => {
  it("computes exact ranks and percentiles on tied and untied score buckets", () => {
    const freq = new Map<string, number>([
      ["50.00000", 2],
      ["75.50000", 3],
      ["90.00000", 1],
    ]);
    const curve = buildCumulativeCurve(freq);
    expect(curve.total).toBe(6);
    expect(curve.scores).toEqual(["50.00000", "75.50000", "90.00000"]);
    expect(curve.cumCounts).toEqual([2, 5, 6]);

    // Top score (90): 0 higher -> rank 1/6, 100%
    expect(binarySearchRank(curve, "90.00000")).toEqual({
      rank: 1,
      total: 6,
      percentile: "100.00000",
    });

    // Tied middle score (75.5): 1 higher -> rank 2/6, 5/6 = 83.33333%
    expect(binarySearchRank(curve, "75.50000")).toEqual({
      rank: 2,
      total: 6,
      percentile: "83.33333",
    });

    // Lowest score (50): 4 higher -> rank 5/6, 2/6 = 33.33333%
    expect(binarySearchRank(curve, "50.00000")).toEqual({
      rank: 5,
      total: 6,
      percentile: "33.33333",
    });

    // Score below minimum (40): 6 higher -> rank 7/6, 0%
    expect(binarySearchRank(curve, "40.00000")).toEqual({
      rank: 7,
      total: 6,
      percentile: "0.00000",
    });
  });

  it("handles empty curve gracefully", () => {
    expect(binarySearchRank(undefined, "50.00000")).toEqual({
      rank: 0,
      total: 0,
      percentile: "0.00000",
    });
  });
});

describe("HMAC candidate_key helper", () => {
  it("normalizes roll casing/whitespace and depends on the server secret", () => {
    const a = computeCandidateKey(" 2261abc123 ", "secret-one-1234567890");
    const b = computeCandidateKey("2261ABC123", "secret-one-1234567890");
    const c = computeCandidateKey("2261ABC123", "secret-two-0987654321");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toHaveLength(64);
  });
});

describe("Public Top Rankers display-time masking", () => {
  it("masks candidate names and roll numbers deterministically for public leaderboard", () => {
    expect(maskPublicCandidateName("NEERAJ KUMARI")).toBe("N**** K****");
    expect(maskPublicCandidateName("ANKIT SINGH")).toBe("A**** S****");
    expect(maskPublicCandidateName("OM RAY")).toBe("O**** R****");
    expect(maskPublicCandidateName("MOHAMMAD ALI KHAN")).toBe("M**** A****");
    expect(maskPublicCandidateName("ankit")).toBe("A****");
    expect(maskPublicCandidateName("A")).toBe("****");
    expect(maskPublicCandidateName("   ")).toBe("****");
    expect(maskPublicRollNumber("226130049110")).toBe("********9110");
    expect(maskPublicRollNumber("1234")).toBe("****");
  });
});

describe("Bucket-level PRIMARY strategy normalization", () => {
  it("honors custom minSampleCount instead of hardcoded 500", () => {
    const s1 = buildCumulativeCurve(
      new Map([
        ["80.00000", 1],
        ["100.00000", 1],
        ["120.00000", 1],
      ]),
    );
    const s2 = buildCumulativeCurve(
      new Map([
        ["100.00000", 1],
        ["120.00000", 1],
        ["140.00000", 1],
      ]),
    );
    const stats = new Map([
      [
        "S1",
        {
          mean5: 10000000n,
          sd5: 1632993n,
          topCohortMean5: 12000000n,
          total: 3,
        },
      ],
      [
        "S2",
        {
          mean5: 12000000n,
          sd5: 1632993n,
          topCohortMean5: 14000000n,
          total: 3,
        },
      ],
    ]);
    const globalStats = {
      mean5: 11000000n,
      sd5: 1914854n,
      topCohortMean5: 14000000n,
      total: 6,
    };

    const res = computeStrategyBuckets({
      cfg: null,
      byShiftCurves: { S1: s1, S2: s2 },
      shiftStatsByKey: stats,
      globalStats,
      minShiftSamples: 3,
      maxMarks: "200.00000",
    });
    expect(res.S1?.["100.00000"]).toBe("110.00000");

    // Below threshold returns null cleanly
    const blocked = computeStrategyBuckets({
      cfg: null,
      byShiftCurves: { S1: s1, S2: s2 },
      shiftStatsByKey: stats,
      globalStats,
      minShiftSamples: 10,
      maxMarks: "200.00000",
    });
    expect(blocked.S1).toBeNull();
  });

  it("matches runSsc2025Equipercentile exactly across tie rules, boundaryClamp, floor/ceiling, and rounding", () => {
    const rawCandidates = [
      { id: "a1", shiftKey: "S1", rawScore: "40.00000" },
      { id: "a2", shiftKey: "S1", rawScore: "50.00000" },
      { id: "a3", shiftKey: "S1", rawScore: "50.00000" },
      { id: "a4", shiftKey: "S1", rawScore: "70.00000" },
      { id: "b1", shiftKey: "S2", rawScore: "45.00000" },
      { id: "b2", shiftKey: "S2", rawScore: "60.00000" },
      { id: "b3", shiftKey: "S2", rawScore: "85.00000" },
      { id: "c1", shiftKey: "S3", rawScore: "30.00000" },
      { id: "c2", shiftKey: "S3", rawScore: "55.00000" },
      { id: "c3", shiftKey: "S3", rawScore: "95.00000" },
    ];
    const sFreq = new Map<string, Map<string, number>>();
    const overall = new Map<string, number>();
    for (const c of rawCandidates) {
      overall.set(c.rawScore, (overall.get(c.rawScore) ?? 0) + 1);
      const m = sFreq.get(c.shiftKey) ?? new Map<string, number>();
      m.set(c.rawScore, (m.get(c.rawScore) ?? 0) + 1);
      sFreq.set(c.shiftKey, m);
    }
    const byShiftCurves = Object.fromEntries(
      [...sFreq.entries()].map(([k, m]) => [k, buildCumulativeCurve(m)]),
    );
    const shiftStatsByKey = new Map(
      [...sFreq.entries()].map(([k, m]) => [k, computeWeightedShiftStats(m)]),
    );
    const globalStats = computeWeightedShiftStats(overall);

    for (const tieRule of ["inclusive", "exclusive", "midpoint"] as const) {
      for (const boundaryClamp of [true, false]) {
        const cfg: NormalizationFormulaConfig = {
          strategyType: "equipercentile",
          scope: "overall",
          presetName: "New",
          displayLabel: "Test",
          expression: "clamp((pct_shift / 100) * max_marks, 0, max_marks)",
          tieRule,
          percentileDecimals: 7,
          baseShiftRule: "all_shifts_mean",
          interpolationMode: "linear",
          boundaryClamp,
          scoreFloor: "0.00000",
          scoreCeiling: "90.00000",
          roundingMode: "ROUND_HALF_UP",
          decimalPlaces: 5,
          minSampleCount: 3,
          zeroDivisionFallback: "raw_passthrough",
          prorateDroppedQuestions: false,
          confidenceIntervalLevel: "95",
          confidenceZ: "1.96000",
        };
        const bucketRes = computeStrategyBuckets({
          cfg,
          byShiftCurves,
          shiftStatsByKey,
          globalStats,
          minShiftSamples: 3,
          maxMarks: "100.00000",
        });
        const exactRes = runSsc2025Equipercentile(rawCandidates, {
          minSampleCount: 3,
          tieRule,
          percentileDecimals: 7,
          baseShiftRule: "all_shifts_mean",
          boundaryClamp,
          scoreFloor: "0.00000",
          scoreCeiling: "90.00000",
          roundingMode: "ROUND_HALF_UP",
          decimalPlaces: 5,
        });
        for (const row of exactRes) {
          expect(bucketRes[row.shiftKey]?.[row.rawScore]).toBe(
            row.normalizedScore,
          );
        }
      }
    }

    // Single eligible shift stays Pending (null) under all_shifts_mean
    const s1Curve = byShiftCurves.S1;
    expect(s1Curve).toBeDefined();
    const singleShiftOnly = computeStrategyBuckets({
      cfg: null,
      byShiftCurves: s1Curve ? { S1: s1Curve } : {},
      shiftStatsByKey,
      globalStats,
      minShiftSamples: 3,
      maxMarks: "100.00000",
    });
    expect(singleShiftOnly.S1).toBeNull();
  });

  it("computes exact atOrAbove/below/exact counts with ties and 7dp inclusive percentile", () => {
    const curve = buildCumulativeCurve(
      new Map([
        ["50.00000", 2],
        ["60.00000", 1],
        ["60.25000", 2],
        ["70.00000", 1],
      ]),
    );
    expect(computeExactScoreCounts(curve, "60.25000")).toEqual({
      atOrAbove: 3,
      below: 3,
      exact: 2,
      total: 6,
    });
    expect(computeInclusivePercentileFormatted(curve, "60.25000", 7)).toBe(
      "0.8333333",
    );
  });
});
