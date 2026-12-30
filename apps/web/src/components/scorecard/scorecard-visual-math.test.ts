import { describe, expect, test } from "bun:test";
import { extractShareToken } from "../../lib/public-api";
import {
  buildSmoothCurvePath,
  computeCategoryCutoffBand,
  computeCumulativeDistributionSeries,
  computeHistogramMean,
  computePercentileScoreBand,
  computeShiftDisplaySummary,
  computeSubjectEdgeInsights,
  dedupeExamSubtitle,
  smoothHistogramForCurve,
} from "./scorecard-visual-math";

describe("scorecard-visual-math", () => {
  test("buildSmoothCurvePath handles empty, single, and multi-point curves without NaN or overshoot", () => {
    expect(buildSmoothCurvePath([], 100)).toEqual({
      linePath: "",
      areaPath: "",
    });

    const single = buildSmoothCurvePath([{ x: 10, y: 40 }], 100);
    expect(single.linePath).toContain("M 10.00 40.00");
    expect(single.areaPath).toContain("Z");

    const multi = buildSmoothCurvePath(
      [
        { x: 0, y: 100 },
        { x: 50, y: 20 },
        { x: 100, y: 100 },
      ],
      100,
    );
    expect(multi.linePath).toContain("C ");
    expect(multi.linePath).not.toContain("NaN");
    expect(multi.areaPath.endsWith("Z")).toBe(true);
  });

  test("computeHistogramMean returns weighted mean and null for empty buckets", () => {
    expect(computeHistogramMean([], 1)).toBeNull();
    expect(computeHistogramMean([{ start: 10, count: 0 }], 1)).toBeNull();

    const mean = computeHistogramMean(
      [
        { start: 10, count: 2 },
        { start: 20, count: 2 },
      ],
      2,
    );
    expect(mean).toBeCloseTo(16, 5);
  });

  test("computeSubjectEdgeInsights preserves subject order and computes strongest/weakest takeaway", () => {
    const out = computeSubjectEdgeInsights(
      [
        {
          subject: "General Knowledge",
          attempted: 10,
          unattempted: 15,
          right: 6,
          wrong: 4,
          bonus: 0,
          dropped: 0,
          marks: "5.75000",
          subjectRank: 30000,
        },
        {
          subject: "Quantitative Aptitude",
          attempted: 22,
          unattempted: 3,
          right: 20,
          wrong: 2,
          bonus: 0,
          dropped: 0,
          marks: "19.50000",
          subjectRank: 2980,
        },
      ],
      {
        "General Knowledge": "9.55000",
        "Quantitative Aptitude": "12.03000",
      },
    );

    expect(out.rows.map((r) => r.subject)).toEqual([
      "General Knowledge",
      "Quantitative Aptitude",
    ]);
    expect(out.strongest?.shortLabel).toBe("Quant");
    expect(out.weakest?.shortLabel).toBe("General Knowledge");
    expect(out.strongest?.delta).toBeCloseTo(7.47, 2);
    expect(out.weakest?.delta).toBeCloseTo(-3.8, 2);
    expect(out.takeaway).toContain("Quant is your strongest edge");
    expect(out.takeaway).toContain("adds 3.80 marks");
  });

  test("computeCategoryCutoffBand filters strictly by vertical category", () => {
    expect(computeCategoryCutoffBand([], "SC")).toBeNull();

    const band = computeCategoryCutoffBand(
      [
        {
          verticalCategory: "UR",
          cutoffLow: "70",
          cutoffMid: "74",
          cutoffHigh: "78",
        },
        {
          verticalCategory: "SC",
          cutoffLow: "52",
          cutoffMid: "54",
          cutoffHigh: "56",
        },
        {
          verticalCategory: "SC",
          cutoffLow: "50",
          cutoffMid: "53",
          cutoffHigh: "58",
        },
      ],
      "SC",
    );

    expect(band).toEqual({
      low: 50,
      mid: 54,
      high: 58,
      postCount: 2,
    });
  });

  test("smoothHistogramForCurve smooths sparse cohorts without NaN", () => {
    const out = smoothHistogramForCurve(
      [
        { start: 18, count: 1 },
        { start: 32, count: 0 },
        { start: 45, count: 2 },
        { start: 60, count: 0 },
        { start: 77, count: 1 },
      ],
      1,
      4,
    );
    expect(out.isSmoothed).toBe(true);
    expect(out.curveBuckets.length).toBeGreaterThanOrEqual(5);
    expect(
      out.curveBuckets.every((b) => Number.isFinite(b.count) && b.count >= 0),
    ).toBe(true);
  });

  test("dedupeExamSubtitle prevents repeating examDate when shiftKey already contains it", () => {
    expect(
      dedupeExamSubtitle(
        "224517038031",
        "11 Nov 2026",
        "11 Nov 2026|05:00 PM (Shift-3)",
      ),
    ).toBe("Roll 224517038031 · 11 Nov 2026 · 05:00 PM (Shift-3)");
    expect(dedupeExamSubtitle("224517038031", "11 Nov 2026", "Shift-3")).toBe(
      "Roll 224517038031 · 11 Nov 2026 · Shift-3",
    );
  });

  test("extractShareToken parses both raw tokens and full /s/... share URLs", () => {
    const tok = "v1.eyJpZCI6IjEyMyJ9.AbCdEf_-123";
    expect(extractShareToken(tok)).toBe(tok);
    expect(extractShareToken(`https://rankpulse.in/s/${tok}`)).toBe(tok);
    expect(extractShareToken("https://rankpulse.in/scorecard/123")).toBeNull();
  });

  test("computeShiftDisplaySummary ranks hardest -> easiest with exact fixed-point ties and clear wording", () => {
    const makeShift = (shiftKey: string, meanRawScore: string) => ({
      shiftKey,
      candidateCount: 2,
      meanRawScore,
      sdRawScore: "5.00000",
      topCohortMean: meanRawScore,
      difficultyRank: 1,
      lowSample: true,
      confidenceBand: {
        low: meanRawScore,
        mid: meanRawScore,
        high: meanRawScore,
      },
    });

    const shifts = [
      makeShift("12 Nov|S1", "43.75000"),
      makeShift("13 Nov|S2", "31.50000"),
      makeShift("11 Nov|S3", "43.75000"),
      makeShift("11 Nov|S1", "50.19000"),
      makeShift("11 Nov|S2", "64.75000"),
    ];

    const middle = computeShiftDisplaySummary(shifts, "11 Nov|S1");
    expect(middle.hardest?.shift.shiftKey).toBe("13 Nov|S2");
    expect(middle.easiest?.shift.shiftKey).toBe("11 Nov|S2");
    expect(middle.sorted.map((r) => r.displayRank)).toEqual([1, 2, 2, 4, 5]);
    expect(middle.subtitle).toBe(
      "Your shift ranks #4 of 5 (3 harder, 1 easier)",
    );

    const tied = computeShiftDisplaySummary(shifts, "12 Nov|S1");
    expect(tied.subtitle).toBe(
      "Your shift ties at #2 of 5 (1 harder, 2 easier, 1 tied)",
    );

    const hardest = computeShiftDisplaySummary(shifts, "13 Nov|S2");
    expect(hardest.subtitle).toBe("Your shift is the hardest of 5 (4 easier)");

    const easiest = computeShiftDisplaySummary(shifts, "11 Nov|S2");
    expect(easiest.subtitle).toBe("Your shift is the easiest of 5 (4 harder)");
  });

  test("computePercentileScoreBand returns exact Top 10% / Top 25% / Median bands", () => {
    const buckets = [
      { start: 10, count: 10 },
      { start: 20, count: 15 },
      { start: 30, count: 25 },
      { start: 40, count: 25 },
      { start: 50, count: 15 },
      { start: 60, count: 10 },
    ];
    expect(computePercentileScoreBand([], 0, 0.5)).toBeNull();
    expect(computePercentileScoreBand(buckets, 100, 0.1)).toBe(60);
    expect(computePercentileScoreBand(buckets, 100, 0.25)).toBe(50);
    expect(computePercentileScoreBand(buckets, 100, 0.5)).toBe(40);
  });

  test("computeCumulativeDistributionSeries builds monotonic 0..100% CDF points", () => {
    expect(computeCumulativeDistributionSeries([], 0)).toEqual([]);
    const cdf = computeCumulativeDistributionSeries(
      [
        { start: 20, count: 20 },
        { start: 10, count: 10 },
        { start: 30, count: 20 },
      ],
      50,
    );
    expect(cdf.map((p) => p.start)).toEqual([10, 20, 30]);
    expect(cdf.map((p) => p.cumCount)).toEqual([10, 30, 50]);
    expect(cdf.map((p) => p.cumPct)).toEqual([20, 60, 100]);
  });
});
