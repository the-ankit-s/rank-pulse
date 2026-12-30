import { describe, expect, it } from "bun:test";
import type { ParsedQuestion } from "@repo/shared";
import {
  diffQuestionKeys,
  evaluateShiftKeyConsensus,
} from "../keys/auto-key-sync";

function mkQ(
  questionId: string,
  chosenOption: string,
  officialKey: string,
  status: ParsedQuestion["status"],
): ParsedQuestion {
  return {
    questionId,
    rawSection: "Quant",
    normalizedSubject: "Subject-1",
    chosenOption,
    chosenCanonicalOptionKey: chosenOption.toLowerCase(),
    officialKey,
    officialCanonicalOptionKey: officialKey.toLowerCase(),
    options: [
      { index: 1, rawText: "A", normalizedText: "a", canonicalOptionKey: "a" },
      { index: 2, rawText: "B", normalizedText: "b", canonicalOptionKey: "b" },
      { index: 3, rawText: "C", normalizedText: "c", canonicalOptionKey: "c" },
      { index: 4, rawText: "D", normalizedText: "d", canonicalOptionKey: "d" },
    ],
    rawStatusToken: status,
    status,
  };
}

describe("Automatic final-key consensus engine", () => {
  it("detects changed official keys and rejects tampered chosenOption changes", () => {
    const stored = [
      {
        questionId: "Q1",
        chosenOption: "A",
        officialKey: "B",
        status: "WRONG",
      },
      {
        questionId: "Q2",
        chosenOption: "C",
        officialKey: "C",
        status: "RIGHT",
      },
    ];

    const cleanUpdate = diffQuestionKeys(stored, [
      mkQ("Q1", "A", "A", "RIGHT"),
      mkQ("Q2", "C", "C", "RIGHT"),
    ]);
    expect(cleanUpdate.tampered).toBe(false);
    expect(cleanUpdate.diffs).toEqual([
      {
        questionId: "Q1",
        previousOfficialKey: "B",
        officialKey: "A",
        transition: "RIGHT",
      },
    ]);

    const tampered = diffQuestionKeys(stored, [
      mkQ("Q1", "B", "B", "RIGHT"),
      mkQ("Q2", "C", "C", "RIGHT"),
    ]);
    expect(tampered.tampered).toBe(true);
    expect(tampered.diffs.length).toBe(0);
  });

  it("collects quorum across distinct candidateKeys and deduplicates repeat votes", () => {
    // Same student voting twice counts as 1 -> still COLLECTING_QUORUM (minQuorum = 2)
    const dupVotes = evaluateShiftKeyConsensus({
      shiftKey: "S1",
      totalShiftQuestions: 100,
      minQuorum: 2,
      maxFlipPct: 15,
      observations: [
        {
          questionId: "Q1",
          officialKey: "B",
          transition: "RIGHT",
          candidateKey: "cand-1",
        },
        {
          questionId: "Q1",
          officialKey: "B",
          transition: "RIGHT",
          candidateKey: "cand-1",
        },
      ],
    });
    expect(dupVotes.decision).toBe("COLLECTING_QUORUM");
    expect(dupVotes.collecting[0]?.voteCount).toBe(1);

    // 2 distinct verified students -> AUTO_APPLY
    const quorumMet = evaluateShiftKeyConsensus({
      shiftKey: "S1",
      totalShiftQuestions: 100,
      minQuorum: 2,
      maxFlipPct: 15,
      observations: [
        {
          questionId: "Q1",
          officialKey: "B",
          transition: "RIGHT",
          candidateKey: "cand-1",
        },
        {
          questionId: "Q1",
          officialKey: "B",
          transition: "RIGHT",
          candidateKey: "cand-2",
        },
      ],
    });
    expect(quorumMet.decision).toBe("AUTO_APPLY");
    expect(quorumMet.readyEntries.length).toBe(1);
    expect(quorumMet.readyEntries[0]?.officialKey).toBe("B");
  });

  it("halts auto-apply and raises CONFLICT when verified students disagree", () => {
    const res = evaluateShiftKeyConsensus({
      shiftKey: "S1",
      totalShiftQuestions: 100,
      minQuorum: 2,
      maxFlipPct: 15,
      observations: [
        {
          questionId: "Q4",
          officialKey: "A",
          transition: "RIGHT",
          candidateKey: "cand-1",
        },
        {
          questionId: "Q4",
          officialKey: "D",
          transition: "RIGHT",
          candidateKey: "cand-2",
        },
      ],
    });
    expect(res.decision).toBe("CONFLICT");
    expect(res.conflicts.length).toBe(1);
    expect(res.conflicts[0]?.votes.length).toBe(2);
  });

  it("halts auto-apply and raises MASS_FLIP_HOLD when >15% of shift questions flip", () => {
    const observations = Array.from({ length: 16 }, (_, idx) => ({
      questionId: `Q${idx + 1}`,
      officialKey: "BONUS",
      transition: "BONUS" as const,
      candidateKey: "cand-1",
    }));
    const res = evaluateShiftKeyConsensus({
      shiftKey: "S1",
      totalShiftQuestions: 100,
      minQuorum: 2,
      maxFlipPct: 15,
      observations,
    });
    expect(res.decision).toBe("MASS_FLIP_HOLD");
    expect(res.flipPct).toBe(16);
  });
});
