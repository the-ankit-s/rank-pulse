import { describe, expect, it } from "bun:test";
import { buildHistogramBuckets, queryHistogram } from "../core/histograms";
import { projectOverallRankRange } from "../core/projection";
import { computeRanks } from "../core/ranks";
import { computeShiftDifficulty } from "../core/shift-stats";
import { computeTieBreakerPreview } from "../core/tie-breaker";
import {
  detectWrongQuestions,
  type ObjectionSubmissionInput,
} from "../core/wrong-question";

describe("Core analytics and wrong-question detector", () => {
  it("computes raw/normalized ranks excluding quarantined rows and flags low-sample horizontal tags", () => {
    const ranks = computeRanks(
      [
        {
          id: "1",
          shiftKey: "S1",
          verticalCategory: "UR",
          horizontalCategory: "NONE",
          regionCode: "DL",
          rawScore: "140.00000",
          normalizedScore: "145.00000",
        },
        {
          id: "2",
          shiftKey: "S1",
          verticalCategory: "OBC",
          horizontalCategory: "EX_SM",
          regionCode: "DL",
          rawScore: "130.00000",
          normalizedScore: "135.00000",
        },
        {
          id: "q",
          shiftKey: "S1",
          verticalCategory: "UR",
          horizontalCategory: "NONE",
          regionCode: "DL",
          rawScore: "200.00000",
          normalizedScore: "200.00000",
          isQuarantined: true,
        },
      ],
      30,
    );

    expect(ranks).toHaveLength(2);
    const first = ranks.find((r) => r.id === "1");
    const second = ranks.find((r) => r.id === "2");
    expect(first?.overallRawRank).toBe(1);
    expect(second?.overallNormalizedRank).toBe(2);
    expect(second?.lowSampleFlags).toContain("HORIZONTAL_LOW_SAMPLE:EX_SM");
  });

  it("orders shifts from hardest (lowest mean) to easiest (highest mean)", () => {
    const shifts = computeShiftDifficulty(
      [
        { shiftKey: "EASY", rawScore: "150.00000" },
        { shiftKey: "EASY", rawScore: "160.00000" },
        { shiftKey: "HARD", rawScore: "100.00000" },
        { shiftKey: "HARD", rawScore: "110.00000" },
        { shiftKey: "HARD", rawScore: "200.00000", isQuarantined: true },
      ],
      { minSampleCount: 2 },
    );

    expect(shifts.map((s) => s.shiftKey)).toEqual(["HARD", "EASY"]);
    expect(shifts[0]?.difficultyRank).toBe(1);
    expect(shifts[0]?.meanRawScore).toBe("105.00000");
    expect(shifts[1]?.meanRawScore).toBe("155.00000");
  });

  it("answers mark-by-mark histogram queries using default 0.50000 buckets", () => {
    const hist = buildHistogramBuckets([
      { score: "100.00000" },
      { score: "100.25000" },
      { score: "100.50000" },
      { score: "101.00000" },
      { score: "150.00000", isQuarantined: true },
    ]);

    const res = queryHistogram(hist, {
      mode: "raw",
      score: "100.50000",
      step: "0.50000",
    });
    expect(res.totalCandidates).toBe(4);
    expect(res.exactCount).toBe(1);
    expect(res.belowCount).toBe(2);
    expect(res.atOrAboveCount).toBe(2);
  });

  it("computes selection-bias projected overall rank range", () => {
    const result = projectOverallRankRange(
      "b",
      [
        { id: "a", shiftKey: "S1", verticalCategory: "UR", score: "150.00000" },
        { id: "b", shiftKey: "S1", verticalCategory: "UR", score: "120.00000" },
        { id: "c", shiftKey: "S1", verticalCategory: "UR", score: "100.00000" },
      ],
      [{ shiftKey: "S1", verticalCategory: "UR", expectedCount: 3000 }],
    );

    expect(result.uploadedRank).toBe(2);
    expect(result.projectedOverallRankMin).toBeGreaterThan(2);
    expect(result.projectedOverallRankMax).toBeLessThanOrEqual(3000);
    expect(result.hasAttendanceWeights).toBe(true);
  });

  it("resolves ties deterministically with date-fns DOB comparison", () => {
    const rows = computeTieBreakerPreview(
      [
        {
          rollNumber: "1001",
          candidateName: "Bhanu",
          dob: "2000-01-10",
          score: "150.00000",
          negativeMarks: "2.00000",
          sectionScores: { "Subject-3": "40.00000" },
        },
        {
          rollNumber: "1002",
          candidateName: "Aarav",
          dob: "1998-06-05", // older -> wins DOB tie-breaker
          score: "150.00000",
          negativeMarks: "2.00000",
          sectionScores: { "Subject-3": "40.00000" },
        },
        {
          rollNumber: "1003",
          candidateName: "Charu",
          dob: "1999-03-01",
          score: "160.00000",
          negativeMarks: "1.00000",
          sectionScores: { "Subject-3": "45.00000" },
        },
      ],
      [
        { order: 1, rule: "SECTION_SCORE", subject: "Subject-3" },
        { order: 2, rule: "DOB_OLDER_FIRST" },
        { order: 3, rule: "ALPHABETICAL_NAME" },
      ],
    );

    expect(rows.map((r) => r.rollNumber)).toEqual(["1003", "1002", "1001"]);
    expect(rows.map((r) => r.sharedScoreRank)).toEqual([1, 2, 2]);
    expect(rows.map((r) => r.tieBrokenRank)).toEqual([1, 2, 3]);
    expect(rows[1]?.decidingRule).toBe("DOB_OLDER_FIRST");
  });

  it("flags HIGH_OBJECTION_PRIORITY (>=60%, >=3x), suppresses split votes, and skips <30 attempts", () => {
    // 400 clean submissions -> top 10% cohort = 40 candidates
    const submissions: ObjectionSubmissionInput[] = [];
    for (let i = 0; i < 400; i++) {
      const isTop40 = i < 40;
      const attempts = [];

      // Q1: clear wrong key — 30 choose rival opt_B (75%), 8 choose official opt_A (20%), 2 choose opt_C (5%) -> >=60% & >=3x!
      if (isTop40) {
        const chosen = i < 30 ? "opt_B" : i < 38 ? "opt_A" : "opt_C";
        attempts.push({
          questionId: "Q1",
          chosenCanonicalOptionKey: chosen,
          officialCanonicalOptionKey: "opt_A",
          attempted: true,
        });

        // Q2: split vote — 16 choose opt_B (40%), 14 choose opt_A (35%), 10 choose opt_C (25%) -> SUPPRESSED_SPLIT_VOTE!
        const chosenQ2 = i < 16 ? "opt_B" : i < 30 ? "opt_A" : "opt_C";
        attempts.push({
          questionId: "Q2",
          chosenCanonicalOptionKey: chosenQ2,
          officialCanonicalOptionKey: "opt_A",
          attempted: true,
        });

        // Q3: only 15 attempts in top cohort (< 30) -> skipped!
        if (i < 15) {
          attempts.push({
            questionId: "Q3",
            chosenCanonicalOptionKey: "opt_B",
            officialCanonicalOptionKey: "opt_A",
            attempted: true,
          });
        }
      }

      submissions.push({
        id: `s-${i}`,
        shiftKey: "S1",
        rawScore: isTop40 ? "180.00000" : "100.00000",
        attempts,
      });
    }

    // Add quarantined cheater with bogus votes to confirm exclusion
    submissions.push({
      id: "quar-1",
      shiftKey: "S1",
      rawScore: "200.00000",
      isQuarantined: true,
      attempts: [
        {
          questionId: "Q1",
          chosenCanonicalOptionKey: "opt_D",
          officialCanonicalOptionKey: "opt_A",
          attempted: true,
        },
      ],
    });

    const summary = detectWrongQuestions({
      examCycleId: "cycle-ssc",
      shiftKey: "S1",
      submissions,
      challengeFeeInr: 100,
    });

    expect(summary.challengeFeeInr).toBe(100);
    expect(summary.skippedLowAttemptsCount).toBe(1);

    const q1 = summary.items.find((x) => x.questionId === "Q1");
    expect(q1?.priority).toBe("HIGH_OBJECTION_PRIORITY");
    expect(q1?.leadingRivalKey).toBe("opt_B");
    expect(q1?.leadingRivalSharePct).toBe("75.00000");
    expect(q1?.leadMultiple).toBe("3.75000");
    expect(
      q1?.options.find((o) => o.canonicalOptionKey === "opt_D"),
    ).toBeUndefined();

    const q2 = summary.items.find((x) => x.questionId === "Q2");
    expect(q2?.priority).toBe("SUPPRESSED_SPLIT_VOTE");
  });
});
