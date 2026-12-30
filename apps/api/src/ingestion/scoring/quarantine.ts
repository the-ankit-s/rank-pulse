import {
  cmpDecimal,
  type GenericCalcResponse,
  type MarkingScheme,
  mulDecimalInt,
  type ParsedResponseSheet,
  type ParserProfileConfig,
  parseDecimal,
  type QuarantineReason,
  subDecimal,
} from "@repo/shared";
import { execSafeRegex } from "../../parser/selectors/safe-regex";

export interface QuarantineCheckInput {
  html: string;
  parsed: ParsedResponseSheet;
  profile: ParserProfileConfig;
  markingScheme: MarkingScheme;
  score: GenericCalcResponse;
  existingAnswerDigest?: string | null;
}

export interface QuarantineEvaluation {
  quarantined: boolean;
  reasons: QuarantineReason[];
  details: Record<string, unknown>;
}

/**
 * Evaluates anti-spoofing invariants before a submission enters shift averages,
 * normalization stats, wrong-question cohorts, or leaderboards.
 */
export function evaluateQuarantine(
  input: QuarantineCheckInput,
): QuarantineEvaluation {
  const reasons: QuarantineReason[] = [];
  const details: Record<string, unknown> = {};

  // 1. Tampered HTML / missing structural markers / script injection
  const missingMarkers = input.profile.integrity.requiredMarkers.filter(
    (marker) => !input.html.includes(marker),
  );
  const hasUnexpectedScript =
    input.profile.integrity.rejectScriptTags &&
    /<script[\s>]/i.test(input.html);
  const checksumMismatch = Boolean(
    input.profile.integrity.expectedChecksumRegex &&
      (!input.parsed.declaredChecksum ||
        execSafeRegex(
          input.profile.integrity.expectedChecksumRegex,
          input.parsed.declaredChecksum,
          0,
        ) === null),
  );

  if (missingMarkers.length > 0 || hasUnexpectedScript || checksumMismatch) {
    reasons.push("TAMPERED_HTML_CHECKSUM");
    details.integrity = {
      missingMarkers,
      hasUnexpectedScript,
      checksumMismatch,
    };
  }

  // 2. Impossible score or attempt bounds
  const totalQuestions = input.parsed.questions.length;
  const maxMarksScaled = parseDecimal(input.markingScheme.maxMarks);
  const rawScoreScaled = parseDecimal(input.score.rawScore);
  const wrongMarksScaled = parseDecimal(input.markingScheme.wrongMarks);
  const absWrongMarks =
    wrongMarksScaled < 0n ? -wrongMarksScaled : wrongMarksScaled;
  const minPossibleScaled = -mulDecimalInt(absWrongMarks, totalQuestions);
  const expectedCount = input.profile.expectedQuestionCount;

  const boundsViolations: string[] = [];
  if (input.score.attemptedCount > totalQuestions) {
    boundsViolations.push("attemptedCount exceeds parsed question count");
  }
  if (expectedCount !== undefined && totalQuestions > expectedCount) {
    boundsViolations.push(
      `parsed question count (${totalQuestions}) exceeds expected (${expectedCount})`,
    );
  }
  if (cmpDecimal(rawScoreScaled, maxMarksScaled) > 0) {
    boundsViolations.push(
      `rawScore (${input.score.rawScore}) exceeds maxMarks (${input.markingScheme.maxMarks})`,
    );
  }
  if (cmpDecimal(rawScoreScaled, minPossibleScaled) < 0) {
    boundsViolations.push(
      `rawScore (${input.score.rawScore}) below minimum possible score`,
    );
  }
  const maxAllowedByCount = subDecimal(
    mulDecimalInt(parseDecimal(input.markingScheme.rightMarks), totalQuestions),
    0n,
  );
  if (cmpDecimal(rawScoreScaled, maxAllowedByCount) > 0) {
    boundsViolations.push("rawScore exceeds rightMarks * questionCount");
  }

  if (boundsViolations.length > 0) {
    reasons.push("IMPOSSIBLE_SCORE_BOUNDS");
    details.boundsViolations = boundsViolations;
  }

  // 3. Conflicting duplicate roll number
  if (
    input.existingAnswerDigest &&
    input.existingAnswerDigest !== input.parsed.answerDigestSha256
  ) {
    reasons.push("CONFLICTING_DUPLICATE_ROLL");
    details.duplicate = {
      existingAnswerDigest: input.existingAnswerDigest,
      submittedAnswerDigest: input.parsed.answerDigestSha256,
    };
  }

  return {
    quarantined: reasons.length > 0,
    reasons,
    details,
  };
}
