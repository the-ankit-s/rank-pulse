import { describe, expect, test } from "bun:test";
import type { SharedScorecardSummary } from "@/lib/public-api";
import {
  buildRadarPolygonPoints,
  computeCompareInsights,
  formatSignedDelta,
  getParticipantInitials,
  rankParticipants,
  resolveCompareSubjectLabel,
} from "./compare-math";

function makeParticipant(
  token: string,
  name: string,
  raw: string,
  norm: string | null,
  acc: string,
  wrong: number,
  subjects: Array<{ subject: string; marks: string }>,
): SharedScorecardSummary {
  return {
    token,
    examCycle: {
      id: "cycle-1",
      slug: "ssc-cpo-2026",
      name: "SSC CPO Tier 1 (2026)",
      maxMarks: "200",
      challengeFeeInr: 100,
    },
    candidate: {
      displayName: name,
      category: "UR",
      regionCode: "DL",
      gender: "MALE",
      shiftKey: "2026-12-01|S1",
      shiftMeanRawScore: "110.00",
      isVerified: true,
      isPartial: false,
      snapshotStage: "TENTATIVE",
    },
    score: {
      rawScore: raw,
      normalizedScore: norm,
      primaryFormulaLabel: "Equipercentile",
      bonusMarks: "0",
      accuracyPct: acc,
      attemptedCount: 150,
      unattemptedCount: 50,
      rightCount: 150 - wrong,
      wrongCount: wrong,
    },
    ranks: {
      overall: { rank: 10, total: 1000, percentile: "99.0" },
      shift: { rank: 3, total: 200, percentile: "98.5" },
      category: { rank: 5, total: 400, percentile: "98.8" },
      overallNormalized: { rank: 8, total: 1000, percentile: "99.2" },
      categoryNormalized: { rank: 4, total: 400, percentile: "99.0" },
    },
    subjects: subjects.map((s) => ({
      subject: s.subject,
      attempted: 40,
      unattempted: 10,
      right: 35,
      wrong: 5,
      marks: s.marks,
      accuracyPct: 87.5,
      subjectRank: 12,
    })),
    averages: { all: "105.00", shift: "110.00", category: "112.00" },
    snapshotBuiltAt: "2026-12-29T08:00:00.000Z",
  };
}

describe("compare-math", () => {
  test("ranks participants with ties and computes gapToLeader cleanly", () => {
    const a = makeParticipant(
      "t1",
      "Aarav Sharma",
      "140.50",
      "145.00",
      "90.0",
      5,
      [],
    );
    const b = makeParticipant(
      "t2",
      "Priya Verma",
      "140.50",
      "150.25",
      "92.0",
      4,
      [],
    );
    const c = makeParticipant(
      "t3",
      "Rohan Das",
      "130.00",
      "135.00",
      "85.0",
      10,
      [],
    );

    const rawRanked = rankParticipants([a, b, c], "raw");
    expect(rawRanked[0]?.participant.candidate.displayName).toBe("Priya Verma");
    expect(rawRanked[0]?.placement).toBe(1);
    expect(rawRanked[1]?.placement).toBe(1);
    expect(rawRanked[2]?.placement).toBe(3);
    expect(rawRanked[2]?.gapToLeader).toBeCloseTo(-10.5, 2);

    const normRanked = rankParticipants([a, b, c], "normalized");
    expect(normRanked[0]?.participant.candidate.displayName).toBe(
      "Priya Verma",
    );
    expect(normRanked[1]?.gapToLeader).toBeCloseTo(-5.25, 2);
  });

  test("resolves real subjectLabels and generates factual insights", () => {
    const a = makeParticipant("t1", "Aarav", "120", null, "86.0", 8, [
      { subject: "Subject-1", marks: "42.00" },
      { subject: "Subject-2", marks: "30.00" },
    ]);
    const b = makeParticipant("t2", "Priya", "125", null, "93.0", 3, [
      { subject: "Subject-1", marks: "35.50" },
      { subject: "Subject-2", marks: "30.50" },
    ]);

    const labels = {
      "Subject-1": "PART-A (General Intelligence and Reasoning)",
      "Subject-2": "PART-B (General Knowledge)",
      "Subject-3": "PART-A (General Intelligence & Reasoning)",
    };
    expect(resolveCompareSubjectLabel("Subject-1", labels)).toBe("Reasoning");
    expect(resolveCompareSubjectLabel("Subject-3", labels)).toBe("Reasoning");

    const insights = computeCompareInsights(
      [a, b],
      ["Subject-1", "Subject-2"],
      labels,
    );
    expect(insights.length).toBe(3);
    expect(insights[0]?.detail).toContain("Aarav leads");
    expect(insights[0]?.detail).toContain("+6.50");
    expect(insights[1]?.detail).toContain("Priya");
    expect(insights[2]?.detail).toContain("0.50 mark gap");
  });

  test("formats signed deltas, initials, and clamps negative radar values to 0", () => {
    expect(formatSignedDelta(4.25)).toBe("+4.25");
    expect(formatSignedDelta(-2.5)).toBe("-2.50");
    expect(formatSignedDelta(0)).toBe("0.00");
    expect(getParticipantInitials("Sai Kulkarni")).toBe("SK");

    const poly = buildRadarPolygonPoints([-5, 50, 100], 100, 80, 100, 100);
    const pts = poly.split(" ");
    expect(pts).toHaveLength(3);
    // Negative first value clamps cleanly to center (100, 100)
    expect(pts[0]).toBe("100.00,100.00");
  });
});
