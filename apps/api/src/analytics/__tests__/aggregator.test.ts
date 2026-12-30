import { describe, expect, it } from "bun:test";
import { computeCandidateKey } from "../../lib/security/candidate-key";
import {
  maskPublicCandidateName,
  maskPublicRollNumber,
} from "../../routes/shared/masking";
import {
  binarySearchRank,
  buildCumulativeCurve,
  computeStrategyBuckets,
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
    expect(maskPublicCandidateName("NEERAJ KUMARI")).toBe("NE***AJ KU***RI");
    expect(maskPublicCandidateName("ANKIT SINGH")).toBe("AN**IT SI**GH");
    expect(maskPublicCandidateName("OM RAY")).toBe("O* R*Y");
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
});
