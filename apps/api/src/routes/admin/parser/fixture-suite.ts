import type { ParserFixtureCase, ParserProfileConfig } from "@repo/shared";
import { dispatchParseStrategy } from "../../../parser/strategies/registry";

export interface FixtureResult {
  id: string;
  passed: boolean;
  questionCount: number;
  expectedQuestionCount: number;
  rollNumber: string | null;
  candidateName: string | null;
  error: string | null;
}

export function runParserFixtureSuite(
  profile: ParserProfileConfig,
  fixtures: ParserFixtureCase[],
): {
  passCount: number;
  totalCount: number;
  allPassed: boolean;
  results: FixtureResult[];
} {
  const results: FixtureResult[] = fixtures.map((fixture) => {
    try {
      const parsed = dispatchParseStrategy(fixture.html, profile);
      const countOk = parsed.questions.length === fixture.expectedQuestionCount;
      const rollOk =
        !fixture.expectedRollNumber ||
        parsed.metadata.rollNumber === fixture.expectedRollNumber;
      const nameOk =
        !fixture.expectedCandidateName ||
        parsed.metadata.candidateName === fixture.expectedCandidateName;
      const passed = countOk && rollOk && nameOk;

      const mismatchReasons: string[] = [];
      if (!countOk) {
        mismatchReasons.push(
          `Expected ${fixture.expectedQuestionCount} questions, got ${parsed.questions.length}`,
        );
      }
      if (!rollOk) {
        mismatchReasons.push(
          `Expected rollNumber "${fixture.expectedRollNumber}", got "${parsed.metadata.rollNumber}"`,
        );
      }
      if (!nameOk) {
        mismatchReasons.push(
          `Expected candidateName "${fixture.expectedCandidateName}", got "${parsed.metadata.candidateName}"`,
        );
      }

      return {
        id: fixture.id,
        passed,
        questionCount: parsed.questions.length,
        expectedQuestionCount: fixture.expectedQuestionCount,
        rollNumber: parsed.metadata.rollNumber,
        candidateName: parsed.metadata.candidateName,
        error: mismatchReasons.length > 0 ? mismatchReasons.join("; ") : null,
      };
    } catch (err) {
      return {
        id: fixture.id,
        passed: false,
        questionCount: 0,
        expectedQuestionCount: fixture.expectedQuestionCount,
        rollNumber: null,
        candidateName: null,
        error: err instanceof Error ? err.message : "Parse error",
      };
    }
  });

  const passCount = results.filter((r) => r.passed).length;
  const totalCount = results.length;
  return {
    passCount,
    totalCount,
    allPassed: passCount === totalCount && totalCount > 0,
    results,
  };
}
