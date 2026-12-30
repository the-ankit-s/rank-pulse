import { describe, expect, it } from "bun:test";
import { selectDefaultTemplateForExam } from "../runtime/auto-provision";

describe("selectDefaultTemplateForExam", () => {
  it("maps SSC exams to SSC Equipercentile New", () => {
    expect(
      selectDefaultTemplateForExam("SSC", "SSC CPO Tier 1 (2026)").slugKey,
    ).toBe("ssc-equipercentile-new");
  });

  it("maps RRB NTPC and Group-D distinctly", () => {
    expect(selectDefaultTemplateForExam("RRB", "RRB NTPC CBT-1").slugKey).toBe(
      "rrb-ntpc-mean-sd",
    );
    expect(
      selectDefaultTemplateForExam("Railway", "RRB Group-D 2026").slugKey,
    ).toBe("rrb-groupd-equipercentile");
  });

  it("maps banking and state exams appropriately", () => {
    expect(
      selectDefaultTemplateForExam("IBPS", "IBPS PO Prelims").slugKey,
    ).toBe("ibps-sectional-composite");
    expect(
      selectDefaultTemplateForExam("UP Police", "UPP Constable").slugKey,
    ).toBe("state-z-score");
  });

  it("falls back safely to SSC Equipercentile New for custom boards", () => {
    expect(
      selectDefaultTemplateForExam("CustomBoard", "Mock Exam").slugKey,
    ).toBe("ssc-equipercentile-new");
  });
});
