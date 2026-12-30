import { describe, expect, test } from "bun:test";
import {
  formatCompactSubjectLabel,
  resolveSubjectDisplayLabels,
} from "../core/subject-labels";

describe("subject-labels", () => {
  test("pairs PART-A..D with the longest descriptive name from sectionMap", () => {
    const labels = resolveSubjectDisplayLabels({
      "PART-A": "Subject-1",
      "PART-B": "Subject-2",
      "PART-C": "Subject-3",
      "PART-D": "Subject-4",
      "General Intelligence": "Subject-1",
      "General Intelligence and Reasoning": "Subject-1",
      "General Awareness": "Subject-2",
      "General Knowledge": "Subject-2",
      "Quantitative Aptitude": "Subject-3",
      "English Comprehension": "Subject-4",
    });

    expect(labels["Subject-1"]).toBe(
      "PART-A (General Intelligence and Reasoning)",
    );
    expect(labels["Subject-2"]).toBe("PART-B (General Awareness)");
    expect(labels["Subject-3"]).toBe("PART-C (Quantitative Aptitude)");
    expect(labels["Subject-4"]).toBe("PART-D (English Comprehension)");
  });

  test("falls back cleanly to canonical Subject-1..4 when sectionMap is empty", () => {
    const labels = resolveSubjectDisplayLabels(null);
    expect(labels).toEqual({
      "Subject-1": "Subject-1",
      "Subject-2": "Subject-2",
      "Subject-3": "Subject-3",
      "Subject-4": "Subject-4",
    });
  });

  test("formatCompactSubjectLabel keeps PART prefix and shortens long names", () => {
    expect(
      formatCompactSubjectLabel("PART-A (General Intelligence and Reasoning)"),
    ).toBe("PART-A · Reasoning");
    expect(formatCompactSubjectLabel("PART-C (Quantitative Aptitude)")).toBe(
      "PART-C · Quant",
    );
    expect(formatCompactSubjectLabel("General Awareness")).toBe(
      "Gen. Awareness",
    );
  });
});
