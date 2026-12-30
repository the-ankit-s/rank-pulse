import { describe, expect, it } from "bun:test";
import type {
  FinalKeyEntry,
  MarkingScheme,
  ParsedQuestion,
} from "@repo/shared";
import {
  computeFinalKeyImpactPreview,
  evaluateSubmissionAgainstFinalKey,
} from "../keys/rescore";

function makeQuestion(
  questionId: string,
  status: ParsedQuestion["status"],
  chosenOption: string,
  officialKey: string,
): ParsedQuestion {
  return {
    questionId,
    rawSection: "Quant",
    normalizedSubject: "Subject-1",
    chosenOption,
    officialKey,
    rawStatusToken: status,
    status,
    options: [],
    chosenCanonicalOptionKey: chosenOption ? chosenOption.toLowerCase() : null,
    officialCanonicalOptionKey: officialKey ? officialKey.toLowerCase() : null,
  };
}

const INCLUDE_BONUS_SCHEME: MarkingScheme = {
  rightMarks: "2.00000",
  wrongMarks: "-0.50000",
  maxMarks: "200.00000",
  bonusPolicy: "INCLUDE_IN_TOTAL",
};

const DROPPED_ALL_SCHEME: MarkingScheme = {
  rightMarks: "2.00000",
  wrongMarks: "-0.50000",
  maxMarks: "200.00000",
  bonusPolicy: "DROPPED_ALL",
};

describe("final-key diff & re-score engine", () => {
  const entries: FinalKeyEntry[] = [
    { shiftKey: "S1", questionId: "Q1", officialKey: "B", transition: "RIGHT" },
    {
      shiftKey: "S1",
      questionId: "Q2",
      officialKey: "BONUS",
      transition: "BONUS",
    },
    {
      shiftKey: "S1",
      questionId: "Q3",
      officialKey: "DROP",
      transition: "DROPPED",
    },
    { shiftKey: "S1", questionId: "Q4", officialKey: "C", transition: "RIGHT" },
    {
      shiftKey: "S1",
      questionId: "Q5",
      officialKey: "BONUS",
      transition: "BONUS",
    },
  ];

  const baseQuestions: ParsedQuestion[] = [
    makeQuestion("Q1", "WRONG", "B", "A"), // WRONG_TO_RIGHT (+2.50000)
    makeQuestion("Q2", "RIGHT", "A", "A"), // RIGHT_TO_BONUS (0.00000 when bonus included)
    makeQuestion("Q3", "WRONG", "D", "A"), // WRONG_TO_DROPPED (+0.50000 under INCLUDE_IN_TOTAL, +2.50000 under DROPPED_ALL)
    makeQuestion("Q4", "RIGHT", "A", "A"), // RIGHT_TO_WRONG (-2.50000)
    makeQuestion("Q5", "UNATTEMPTED", "", "A"), // UNATTEMPTED_TO_BONUS (+2.00000)
  ];

  it("handles all 5 canonical QuestionFlipState transitions with exact NUMERIC(12,5) math", () => {
    const result = evaluateSubmissionAgainstFinalKey(
      {
        id: "sub-1",
        shiftKey: "S1",
        isQuarantined: false,
        questions: baseQuestions,
      },
      entries,
      INCLUDE_BONUS_SCHEME,
    );

    const byQid = new Map(result.diffs.map((d) => [d.questionId, d]));
    expect(byQid.get("Q1")?.flipState).toBe("WRONG_TO_RIGHT");
    expect(byQid.get("Q1")?.scoreDelta).toBe("2.50000");

    expect(byQid.get("Q2")?.flipState).toBe("RIGHT_TO_BONUS");
    expect(byQid.get("Q2")?.scoreDelta).toBe("0.00000");

    expect(byQid.get("Q3")?.flipState).toBe("WRONG_TO_DROPPED");
    expect(byQid.get("Q3")?.scoreDelta).toBe("0.50000");

    expect(byQid.get("Q4")?.flipState).toBe("RIGHT_TO_WRONG");
    expect(byQid.get("Q4")?.scoreDelta).toBe("-2.50000");

    expect(byQid.get("Q5")?.flipState).toBe("UNATTEMPTED_TO_BONUS");
    expect(byQid.get("Q5")?.scoreDelta).toBe("2.00000");

    // Previous raw: 2*2 - 2*0.5 = 3.00000
    // Final raw: 1*2 - 1*0.5 + 2*2 (bonus Q2 & Q5) = 5.50000
    expect(result.previousRawScore).toBe("3.00000");
    expect(result.finalRawScore).toBe("5.50000");
    expect(result.scoreDiff).toBe("2.50000");
  });

  it("awards rightMarks for DROPPED questions under DROPPED_ALL policy", () => {
    const result = evaluateSubmissionAgainstFinalKey(
      {
        id: "sub-2",
        shiftKey: "S1",
        isQuarantined: false,
        questions: [makeQuestion("Q3", "WRONG", "D", "A")],
      },
      [
        {
          shiftKey: "S1",
          questionId: "Q3",
          officialKey: "DROP",
          transition: "DROPPED",
        },
      ],
      DROPPED_ALL_SCHEME,
    );

    expect(result.diffs[0]?.flipState).toBe("WRONG_TO_DROPPED");
    expect(result.diffs[0]?.scoreDelta).toBe("2.50000");
    expect(result.finalRawScore).toBe("2.00000");
  });

  it("excludes quarantined submissions from impact preview and is idempotent", () => {
    const candidates = [
      {
        id: "clean-1",
        shiftKey: "S1",
        isQuarantined: false,
        questions: baseQuestions,
      },
      {
        id: "quarantined-1",
        shiftKey: "S1",
        isQuarantined: true,
        questions: baseQuestions,
      },
    ];

    const previewA = computeFinalKeyImpactPreview({
      examCycleId: "00000000-0000-4000-8000-000000000101",
      candidates,
      entries,
      markingScheme: INCLUDE_BONUS_SCHEME,
    });
    const previewB = computeFinalKeyImpactPreview({
      examCycleId: "00000000-0000-4000-8000-000000000101",
      candidates,
      entries,
      markingScheme: INCLUDE_BONUS_SCHEME,
    });

    expect(previewA).toEqual(previewB);
    expect(previewA.totalCleanSubmissions).toBe(1);
    expect(previewA.quarantinedExcluded).toBe(1);
    expect(previewA.impactedSubmissions).toBe(1);
    expect(previewA.averageDelta).toBe("2.50000");
    expect(previewA.flipCounts.WRONG_TO_RIGHT).toBe(1);
    expect(previewA.flipCounts.RIGHT_TO_BONUS).toBe(1);
    expect(previewA.flipCounts.WRONG_TO_DROPPED).toBe(1);
    expect(previewA.flipCounts.RIGHT_TO_WRONG).toBe(1);
    expect(previewA.flipCounts.UNATTEMPTED_TO_BONUS).toBe(1);
  });
});
