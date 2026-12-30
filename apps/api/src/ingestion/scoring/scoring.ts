import {
  addDecimal,
  computeAccuracyPct,
  formatDecimal,
  type GenericCalcRequest,
  type GenericCalcResponse,
  type MarkingScheme,
  mulDecimalInt,
  NORMALIZED_SUBJECTS,
  type NormalizedSubject,
  type ParsedQuestion,
  parseDecimal,
  type SubjectScore,
  subDecimal,
  ZERO_DECIMAL,
} from "@repo/shared";

/**
 * Computes score totals with exact scaled BigInt decimal arithmetic.
 * Zero IEEE-754 floating-point drift; explicit bonusMarks + bonusIncludedInTotal.
 */
export function calculateGenericScore(
  input: GenericCalcRequest,
): GenericCalcResponse {
  const rightMarks = parseDecimal(input.rightMarks);
  const wrongMarks = parseDecimal(input.wrongMarks);
  const absWrongMarks = wrongMarks < 0n ? -wrongMarks : wrongMarks;
  const bonusScaled = parseDecimal(input.bonusMarks);

  const positiveTotal = mulDecimalInt(rightMarks, input.rightCount);
  const penaltyTotal = mulDecimalInt(absWrongMarks, input.wrongCount);
  const baseRaw = subDecimal(positiveTotal, penaltyTotal);

  const totalScaled = input.bonusIncludedInTotal
    ? addDecimal(baseRaw, bonusScaled)
    : baseRaw;
  const rawScaled = totalScaled;

  const attemptedCount = input.rightCount + input.wrongCount;

  return {
    rawScore: formatDecimal(rawScaled),
    bonusMarks: formatDecimal(bonusScaled),
    bonusIncludedInTotal: input.bonusIncludedInTotal,
    totalScore: formatDecimal(totalScaled),
    accuracyPct: computeAccuracyPct(input.rightCount, attemptedCount),
    attemptedCount,
    unattemptedCount: input.unattemptedCount,
    rightCount: input.rightCount,
    wrongCount: input.wrongCount,
  };
}

export interface SheetScoreResult {
  score: GenericCalcResponse;
  subjectBreakdown: SubjectScore[];
}

export function scoreParsedQuestions(
  questions: ParsedQuestion[],
  markingScheme: MarkingScheme,
): SheetScoreResult {
  const rightMarks = parseDecimal(markingScheme.rightMarks);
  const wrongMarks = parseDecimal(markingScheme.wrongMarks);
  const absWrongMarks = wrongMarks < 0n ? -wrongMarks : wrongMarks;

  const buckets = new Map<
    NormalizedSubject,
    {
      right: number;
      wrong: number;
      unattempted: number;
      bonus: number;
      dropped: number;
    }
  >();

  for (const subject of NORMALIZED_SUBJECTS) {
    buckets.set(subject, {
      right: 0,
      wrong: 0,
      unattempted: 0,
      bonus: 0,
      dropped: 0,
    });
  }

  let totalRight = 0;
  let totalWrong = 0;
  let totalUnattempted = 0;
  let totalBonus = 0;
  let totalDropped = 0;

  for (const q of questions) {
    const bucket = buckets.get(q.normalizedSubject);
    if (!bucket) continue;

    switch (q.status) {
      case "RIGHT":
        bucket.right++;
        totalRight++;
        break;
      case "WRONG":
        bucket.wrong++;
        totalWrong++;
        break;
      case "UNATTEMPTED":
        bucket.unattempted++;
        totalUnattempted++;
        break;
      case "BONUS":
        bucket.bonus++;
        totalBonus++;
        break;
      case "DROPPED":
        bucket.dropped++;
        totalDropped++;
        break;
    }
  }

  const bonusQuestionCount =
    markingScheme.bonusPolicy === "DROPPED_ALL"
      ? totalBonus + totalDropped
      : totalBonus;
  const bonusScaled = mulDecimalInt(rightMarks, bonusQuestionCount);
  const bonusIncludedInTotal =
    markingScheme.bonusPolicy === "INCLUDE_IN_TOTAL" ||
    markingScheme.bonusPolicy === "DROPPED_ALL";

  const subjectBreakdown: SubjectScore[] = [];
  for (const subject of NORMALIZED_SUBJECTS) {
    const b = buckets.get(subject);
    if (!b) continue;
    const baseMarks = subDecimal(
      mulDecimalInt(rightMarks, b.right),
      mulDecimalInt(absWrongMarks, b.wrong),
    );
    const subBonusCount =
      markingScheme.bonusPolicy === "DROPPED_ALL"
        ? b.bonus + b.dropped
        : b.bonus;
    const marks = bonusIncludedInTotal
      ? addDecimal(baseMarks, mulDecimalInt(rightMarks, subBonusCount))
      : baseMarks;

    subjectBreakdown.push({
      subject,
      attempted: b.right + b.wrong,
      unattempted: b.unattempted,
      right: b.right,
      wrong: b.wrong,
      bonus: b.bonus,
      dropped: b.dropped,
      marks: formatDecimal(marks ?? ZERO_DECIMAL),
      subjectRank: null,
    });
  }

  const score = calculateGenericScore({
    rightMarks: markingScheme.rightMarks,
    wrongMarks: markingScheme.wrongMarks,
    rightCount: totalRight,
    wrongCount: totalWrong,
    unattemptedCount: totalUnattempted,
    bonusMarks: formatDecimal(bonusScaled),
    bonusIncludedInTotal,
  });

  return { score, subjectBreakdown };
}
