import { describe, expect, test } from "bun:test";
import type { PublicExamCycle } from "@/lib/public-api";
import {
  classifyExamBoard,
  extractExamYear,
  filterExamCycles,
  formatCycleStatusLabel,
  formatLanguagesBadge,
  formatMarkingBadge,
  formatMaxMarksBadge,
  formatRegionModeLabel,
  getBoardMonogram,
  getCycleYearStatus,
  getExamVisualIdentity,
  isNewlyActivatedExam,
  listExamYears,
  summarizeCycles,
} from "./home-helpers";

function makeCycle(overrides: Partial<PublicExamCycle> = {}): PublicExamCycle {
  return {
    id: "00000000-0000-4000-8000-000000000101",
    slug: "ssc-cpo-tier-1-2026",
    name: "SSC CPO Tier 1 (2026)",
    examBody: "SSC",
    regionType: "STATES_36",
    supportedLanguages: ["EN", "HI"],
    markingScheme: {
      rightMarks: "1.00000",
      wrongMarks: "0.25000",
      maxMarks: "200.00000",
      bonusPolicy: "INCLUDE_IN_TOTAL",
    },
    extraFieldsSchema: [],
    challengeFeeInr: 100,
    status: "ACTIVE",
    examStartAt: null,
    examEndAt: null,
    rankRefreshAt: null,
    activeParserProfileId: null,
    activeNormalizationFormulaId: null,
    activeAnswerKeyReleaseId: null,
    candidateCount: 38,
    ...overrides,
  };
}

describe("home-helpers", () => {
  test("classifyExamBoard maps SSC, RRB/Railway, and State bodies cleanly", () => {
    expect(classifyExamBoard("SSC")).toBe("SSC");
    expect(classifyExamBoard("Staff Selection Commission")).toBe("SSC");
    expect(classifyExamBoard("RRB")).toBe("RRB");
    expect(classifyExamBoard("Railway Recruitment Board")).toBe("RRB");
    expect(classifyExamBoard("UPPRPB")).toBe("STATE");
    expect(classifyExamBoard("State Police")).toBe("STATE");
  });

  test("formats marking scheme, region mode, and cycle status", () => {
    expect(formatMarkingBadge("1.00000", "0.25000")).toBe("+1 / -0.25");
    expect(formatMarkingBadge("2.00000", "-0.50000")).toBe("+2 / -0.5");
    expect(formatRegionModeLabel("STATES_36")).toBe("36 States / UTs");
    expect(formatRegionModeLabel("RRB_ZONES_21")).toBe("21 RRB Zones");
    expect(formatCycleStatusLabel("LIVE")).toBe("Live");
    expect(formatCycleStatusLabel("FINAL_KEY")).toBe("Final Key");
  });

  test("filterExamCycles combines board filter and text search safely", () => {
    const list = [
      makeCycle({ id: "1", slug: "ssc-cpo-2026", name: "SSC CPO Tier 1" }),
      makeCycle({
        id: "2",
        slug: "rrb-ntpc-2026",
        name: "RRB NTPC Graduate",
        examBody: "RRB",
        regionType: "RRB_ZONES_21",
        candidateCount: 120,
      }),
      makeCycle({
        id: "3",
        slug: "up-police-2026",
        name: "UP Police Constable",
        examBody: "UPPRPB",
        candidateCount: 42,
      }),
    ];

    expect(filterExamCycles(list, "", "ALL")).toHaveLength(3);
    expect(filterExamCycles(list, "", "RRB").map((c) => c.id)).toEqual(["2"]);
    expect(filterExamCycles(list, "cpo", "SSC").map((c) => c.id)).toEqual([
      "1",
    ]);
    expect(filterExamCycles(list, "cpo", "RRB")).toEqual([]);
    expect(filterExamCycles(list, "police", "STATE").map((c) => c.id)).toEqual([
      "3",
    ]);
    // Default "popular" sort orders highest candidateCount first.
    expect(filterExamCycles(list, "", "ALL").map((c) => c.id)).toEqual([
      "2",
      "3",
      "1",
    ]);
    expect(
      filterExamCycles(list, "", "ALL", { sort: "alpha" }).map((c) => c.id),
    ).toEqual(["2", "1", "3"]);
    expect(
      filterExamCycles(list, "", "ALL", { sort: "newest" }).map((c) => c.id),
    ).toEqual(["1", "2", "3"]);
  });

  test("extractExamYear and listExamYears handle explicit dates and title fallback", () => {
    const c2026 = makeCycle({ id: "1", name: "SSC CPO Tier 1 (2026)" });
    const c2025 = makeCycle({
      id: "2",
      name: "SSC CGL",
      slug: "ssc-cgl-2025",
    });
    const cDate = makeCycle({
      id: "3",
      name: "RRB Group D",
      slug: "rrb-group-d",
      examStartAt: "2027-02-10T00:00:00.000Z",
    });
    expect(extractExamYear(c2026)).toBe("2026");
    expect(extractExamYear(c2025)).toBe("2025");
    expect(extractExamYear(cDate)).toBe("2027");
    expect(listExamYears([c2025, c2026, cDate])).toEqual([
      "2027",
      "2026",
      "2025",
    ]);
    expect(
      filterExamCycles([c2026, c2025, cDate], "", "ALL", { year: "2025" }).map(
        (c) => c.id,
      ),
    ).toEqual(["2"]);
  });

  test("isNewlyActivatedExam, formatMaxMarksBadge, and getBoardMonogram behave deterministically", () => {
    const now = Date.parse("2026-12-28T18:00:00.000Z");
    expect(
      isNewlyActivatedExam(
        { status: "ACTIVE", createdAt: "2026-12-25T10:00:00.000Z" },
        now,
      ),
    ).toBe(true);
    expect(
      isNewlyActivatedExam(
        { status: "ACTIVE", createdAt: "2026-12-10T10:00:00.000Z" },
        now,
      ),
    ).toBe(false);
    expect(
      isNewlyActivatedExam(
        { status: "DRAFT", createdAt: "2026-12-28T10:00:00.000Z" },
        now,
      ),
    ).toBe(false);
    expect(formatMaxMarksBadge("200.00000")).toBe("200 Marks");
    expect(formatMaxMarksBadge("100.00000")).toBe("100 Marks");
    expect(formatMaxMarksBadge(undefined)).toBeNull();
    expect(formatLanguagesBadge(["EN", "HI"])).toBe("EN / HI");
    expect(formatLanguagesBadge(["EN"])).toBeNull();
    expect(
      formatLanguagesBadge(Array.from({ length: 15 }, (_, i) => `L${i}`)),
    ).toBe("15 langs");
    expect(
      getCycleYearStatus(
        makeCycle({ name: "SSC CPO Tier 1 (2026)", status: "ACTIVE" }),
        now,
      ),
    ).toEqual({ label: "Live · 2026", isArchive: false });
    expect(
      getCycleYearStatus(
        makeCycle({ name: "SSC CGL Tier 1 (2025)", status: "ACTIVE" }),
        now,
      ),
    ).toEqual({ label: "2025 Archive", isArchive: true });
    expect(
      getExamVisualIdentity({ name: "SSC CPO Tier 1 (2026)", examBody: "SSC" }),
    ).toEqual({ code: "CPO", tone: "info" });
    expect(
      getExamVisualIdentity({ name: "SSC CGL Tier 1 (2026)", examBody: "SSC" }),
    ).toEqual({ code: "CGL", tone: "accent" });
    expect(
      getExamVisualIdentity({ name: "RRB Group-D (2026)", examBody: "RRB" }),
    ).toEqual({ code: "GRP-D", tone: "warning" });
    expect(
      getExamVisualIdentity({
        name: "SSC Selection Post (Phase-XIV) 2026",
        examBody: "SSC",
      }),
    ).toEqual({ code: "SEL", tone: "success" });
    expect(getBoardMonogram("SSC")).toBe("SSC");
    expect(getBoardMonogram("Railway Recruitment Board")).toBe("RRB");
    expect(getBoardMonogram("UP Police")).toBe("UP");
  });

  test("summarizeCycles aggregates counts accurately including empty input", () => {
    expect(summarizeCycles([])).toEqual({
      totalCycles: 0,
      totalEvaluated: 0,
      boardCounts: { ALL: 0, SSC: 0, RRB: 0, STATE: 0 },
    });

    const summary = summarizeCycles([
      makeCycle({ id: "1", examBody: "SSC", candidateCount: 38 }),
      makeCycle({ id: "2", examBody: "RRB", candidateCount: 120 }),
      makeCycle({ id: "3", examBody: "UPPRPB", candidateCount: 12 }),
    ]);

    expect(summary).toEqual({
      totalCycles: 3,
      totalEvaluated: 170,
      boardCounts: { ALL: 3, SSC: 1, RRB: 1, STATE: 1 },
    });
  });
});
