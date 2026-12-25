import type {
  NormalizedSubject,
  ParsedQuestion,
  SectionValidationIssue,
} from "@repo/shared";

/**
 * Validates parsed per-subject question counts against optional profile expectations
 * using a ±10% tolerance band (non-blocking warnings for Sandbox & logs).
 */
export function validateSectionCounts(
  questions: readonly ParsedQuestion[],
  expectedSectionCounts?: Partial<Record<NormalizedSubject, number>>,
): SectionValidationIssue[] {
  if (!expectedSectionCounts) return [];

  const expectedEntries = Object.entries(expectedSectionCounts).filter(
    (entry): entry is [NormalizedSubject, number] =>
      typeof entry[1] === "number" && entry[1] > 0,
  );
  if (expectedEntries.length === 0) return [];

  const expectedMap = new Map<NormalizedSubject, number>(expectedEntries);
  const actualCounts = new Map<NormalizedSubject, number>();
  for (const q of questions) {
    actualCounts.set(
      q.normalizedSubject,
      (actualCounts.get(q.normalizedSubject) ?? 0) + 1,
    );
  }

  const issues: SectionValidationIssue[] = [];

  for (const [subject, actual] of actualCounts) {
    const expected = expectedMap.get(subject);
    if (expected === undefined) {
      issues.push({
        type: "extra_section",
        subject,
        actual,
        expected: 0,
        detail: `Unexpected section ${subject} (${actual} questions)`,
      });
      continue;
    }

    const tolerance = Math.ceil(expected * 0.1);
    if (Math.abs(actual - expected) > tolerance) {
      issues.push({
        type: "count_mismatch",
        subject,
        actual,
        expected,
        detail: `${subject}: expected ~${expected} questions (±${tolerance}), got ${actual}`,
      });
    }
  }

  for (const [subject, expected] of expectedMap) {
    if (!actualCounts.has(subject)) {
      issues.push({
        type: "missing_section",
        subject,
        actual: 0,
        expected,
        detail: `Missing section ${subject} (expected ~${expected} questions)`,
      });
    }
  }

  return issues;
}
