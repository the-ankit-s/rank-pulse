import {
  absDecimal,
  addDecimal,
  divBigIntRoundHalfUp,
  type FinalKeyEntry,
  type FinalKeyImpactPreview,
  type FinalKeyRescoreResult,
  formatDecimal,
  type MarkingScheme,
  type ParsedQuestion,
  parseDecimal,
  QUESTION_FLIP_STATES,
  type QuestionFlipState,
  type QuestionStatus,
  subDecimal,
  ZERO_DECIMAL,
} from "@repo/shared";
import { and, desc, eq, getDb, schema, sql } from "../lib/db";
import {
  CACHE_INVALIDATION_CHANNELS,
  publishCacheInvalidation,
} from "../lib/storage";
import { scoreParsedQuestions } from "./scoring";

export interface QuestionTransitionDiff {
  questionId: string;
  flipState: QuestionFlipState;
  tentativeStatus: QuestionStatus;
  finalStatus: QuestionStatus;
  scoreDelta: string;
  scoreDeltaScaled: bigint;
}

export interface SubmissionRescoreCandidate {
  id: string;
  shiftKey: string;
  isQuarantined: boolean;
  questions: ParsedQuestion[];
}

export interface SubmissionRescoreComputation {
  submissionId: string;
  previousRawScore: string;
  finalRawScore: string;
  scoreDiff: string;
  scoreDiffScaled: bigint;
  finalScore: ReturnType<typeof scoreParsedQuestions>;
  diffs: QuestionTransitionDiff[];
}

function emptyFlipCounts(): Record<QuestionFlipState, number> {
  return {
    WRONG_TO_RIGHT: 0,
    RIGHT_TO_BONUS: 0,
    WRONG_TO_DROPPED: 0,
    RIGHT_TO_WRONG: 0,
    UNATTEMPTED_TO_BONUS: 0,
  };
}

function contributionScaled(
  status: QuestionStatus,
  markingScheme: MarkingScheme,
): bigint {
  const rightMarks = parseDecimal(markingScheme.rightMarks);
  const wrongMarks = absDecimal(parseDecimal(markingScheme.wrongMarks));
  const includeBonus =
    markingScheme.bonusPolicy === "INCLUDE_IN_TOTAL" ||
    markingScheme.bonusPolicy === "DROPPED_ALL";

  switch (status) {
    case "RIGHT":
      return rightMarks;
    case "WRONG":
      return -wrongMarks;
    case "UNATTEMPTED":
      return ZERO_DECIMAL;
    case "BONUS":
      return includeBonus ? rightMarks : ZERO_DECIMAL;
    case "DROPPED":
      return markingScheme.bonusPolicy === "DROPPED_ALL"
        ? rightMarks
        : ZERO_DECIMAL;
  }
}

export function classifyFlipState(
  prevStatus: QuestionStatus,
  nextStatus: QuestionStatus,
): QuestionFlipState | null {
  if (prevStatus === "WRONG" && nextStatus === "RIGHT") {
    return "WRONG_TO_RIGHT";
  }
  if (prevStatus === "RIGHT" && nextStatus === "BONUS") {
    return "RIGHT_TO_BONUS";
  }
  if (prevStatus === "WRONG" && nextStatus === "DROPPED") {
    return "WRONG_TO_DROPPED";
  }
  if (prevStatus === "RIGHT" && nextStatus === "WRONG") {
    return "RIGHT_TO_WRONG";
  }
  if (prevStatus === "UNATTEMPTED" && nextStatus === "BONUS") {
    return "UNATTEMPTED_TO_BONUS";
  }
  return null;
}

function applyEntryToQuestion(
  question: ParsedQuestion,
  entry: FinalKeyEntry,
): { updated: ParsedQuestion; nextStatus: QuestionStatus } {
  let nextStatus: QuestionStatus;
  if (entry.transition === "BONUS") {
    nextStatus = "BONUS";
  } else if (entry.transition === "DROPPED") {
    nextStatus = "DROPPED";
  } else {
    const hasAttempt = question.chosenOption.trim().length > 0;
    if (!hasAttempt) {
      nextStatus = "UNATTEMPTED";
    } else if (
      question.chosenCanonicalOptionKey &&
      question.chosenCanonicalOptionKey ===
        entry.officialKey.trim().toLowerCase()
    ) {
      nextStatus = "RIGHT";
    } else if (
      question.chosenOption.trim().toLowerCase() ===
      entry.officialKey.trim().toLowerCase()
    ) {
      nextStatus = "RIGHT";
    } else {
      nextStatus = "WRONG";
    }
  }

  return {
    nextStatus,
    updated: {
      ...question,
      officialKey: entry.officialKey,
      status: nextStatus,
    },
  };
}

/**
 * Pure deterministic final-key evaluator for a single submission using exact fixed-point BigInt math.
 */
export function evaluateSubmissionAgainstFinalKey(
  candidate: SubmissionRescoreCandidate,
  entries: FinalKeyEntry[],
  markingScheme: MarkingScheme,
): SubmissionRescoreComputation {
  const entryByQuestion = new Map<string, FinalKeyEntry>();
  for (const entry of entries) {
    if (entry.shiftKey === candidate.shiftKey || entry.shiftKey === "*") {
      entryByQuestion.set(entry.questionId, entry);
    }
  }

  const prevResult = scoreParsedQuestions(candidate.questions, markingScheme);
  const updatedQuestions: ParsedQuestion[] = [];
  const diffs: QuestionTransitionDiff[] = [];

  for (const q of candidate.questions) {
    const entry = entryByQuestion.get(q.questionId);
    if (!entry) {
      updatedQuestions.push(q);
      continue;
    }

    const { updated, nextStatus } = applyEntryToQuestion(q, entry);
    updatedQuestions.push(updated);

    if (q.status === nextStatus) continue;

    const flipState = classifyFlipState(q.status, nextStatus);
    if (!flipState) continue;

    const deltaScaled = subDecimal(
      contributionScaled(nextStatus, markingScheme),
      contributionScaled(q.status, markingScheme),
    );

    diffs.push({
      questionId: q.questionId,
      flipState,
      tentativeStatus: q.status,
      finalStatus: nextStatus,
      scoreDelta: formatDecimal(deltaScaled),
      scoreDeltaScaled: deltaScaled,
    });
  }

  const finalResult = scoreParsedQuestions(updatedQuestions, markingScheme);
  const prevRawScaled = parseDecimal(prevResult.score.rawScore);
  const finalRawScaled = parseDecimal(finalResult.score.rawScore);
  const scoreDiffScaled = subDecimal(finalRawScaled, prevRawScaled);

  return {
    submissionId: candidate.id,
    previousRawScore: prevResult.score.rawScore,
    finalRawScore: finalResult.score.rawScore,
    scoreDiff: formatDecimal(scoreDiffScaled),
    scoreDiffScaled,
    finalScore: finalResult,
    diffs,
  };
}

/**
 * Pure read-only impact preview excluding quarantined submissions.
 */
export function computeFinalKeyImpactPreview(options: {
  examCycleId: string;
  candidates: SubmissionRescoreCandidate[];
  entries: FinalKeyEntry[];
  markingScheme: MarkingScheme;
}): FinalKeyImpactPreview {
  const flipCounts = emptyFlipCounts();
  let quarantinedExcluded = 0;
  let totalCleanSubmissions = 0;
  let impactedSubmissions = 0;
  let totalDeltaScaled = ZERO_DECIMAL;

  for (const candidate of options.candidates) {
    if (candidate.isQuarantined) {
      quarantinedExcluded++;
      continue;
    }

    totalCleanSubmissions++;
    const result = evaluateSubmissionAgainstFinalKey(
      candidate,
      options.entries,
      options.markingScheme,
    );

    if (result.diffs.length > 0 || result.scoreDiffScaled !== ZERO_DECIMAL) {
      impactedSubmissions++;
      totalDeltaScaled = addDecimal(totalDeltaScaled, result.scoreDiffScaled);
      for (const diff of result.diffs) {
        flipCounts[diff.flipState]++;
      }
    }
  }

  const avgDeltaScaled =
    totalCleanSubmissions > 0
      ? divBigIntRoundHalfUp(totalDeltaScaled, BigInt(totalCleanSubmissions))
      : ZERO_DECIMAL;

  return {
    examCycleId: options.examCycleId,
    impactedSubmissions,
    totalCleanSubmissions,
    quarantinedExcluded,
    flipCounts,
    averageDelta: formatDecimal(avgDeltaScaled),
  };
}

function extractQuestionsFromPayload(
  payload: Record<string, unknown>,
): ParsedQuestion[] {
  const rawQuestions = payload.questions;
  if (!Array.isArray(rawQuestions)) return [];
  return rawQuestions as ParsedQuestion[];
}

export async function runChunkedFinalKeyRescore(options: {
  examCycleId: string;
  stage: "REVISED" | "FINAL";
  entries: FinalKeyEntry[];
  chunkSize: number;
  notes?: string;
  actorUserId: string;
  actorRole: "SUPER_ADMIN";
  requestId: string | null;
}): Promise<FinalKeyRescoreResult | null> {
  const db = getDb();
  if (!db) {
    throw new Error("DATABASE_IS_NOT_CONFIGURED");
  }

  const [cycle] = await db
    .select()
    .from(schema.examCycles)
    .where(eq(schema.examCycles.id, options.examCycleId))
    .limit(1);
  if (!cycle) return null;

  const markingScheme = cycle.markingScheme;
  const now = new Date();

  // Phase 1: Create release row and freeze tentative snapshots inside one transaction.
  const release = await db.transaction(async (tx) => {
    const [latest] = await tx
      .select({ version: schema.answerKeyReleases.version })
      .from(schema.answerKeyReleases)
      .where(eq(schema.answerKeyReleases.examCycleId, options.examCycleId))
      .orderBy(desc(schema.answerKeyReleases.version))
      .limit(1);

    const nextVersion = (latest?.version ?? 0) + 1;
    const [created] = await tx
      .insert(schema.answerKeyReleases)
      .values({
        examCycleId: options.examCycleId,
        version: nextVersion,
        stage: options.stage,
        keyPayload: options.entries,
        status: "FROZEN",
        tentativeFrozenAt: now,
        createdBy: options.actorUserId,
      })
      .returning();

    if (!created) return null;

    await tx.insert(schema.auditLogs).values({
      actorUserId: options.actorUserId,
      actorRole: options.actorRole,
      action: "ANSWER_KEY_RELEASE_FREEZE",
      targetType: "answer_key_release",
      targetId: created.id,
      beforeJson: {
        activeAnswerKeyReleaseId: cycle.activeAnswerKeyReleaseId,
      },
      afterJson: {
        releaseId: created.id,
        version: created.version,
        stage: options.stage,
        entryCount: options.entries.length,
        notes: options.notes ?? null,
      },
      requestId: options.requestId,
    });

    return created;
  });

  if (!release) return null;

  // Phase 2: Chunked, idempotent batch re-scoring of non-quarantined submissions only.
  const flipCounts = emptyFlipCounts();
  let processedSubmissions = 0;
  let impactedSubmissions = 0;
  let questionDiffsWritten = 0;
  let chunksProcessed = 0;
  let offset = 0;

  while (true) {
    const batch = await db
      .select({
        id: schema.submissions.id,
        shiftKey: schema.submissions.shiftKey,
        isQuarantined: schema.submissions.isQuarantined,
        parsedPayload: schema.submissions.parsedPayload,
      })
      .from(schema.submissions)
      .where(
        and(
          eq(schema.submissions.examCycleId, options.examCycleId),
          eq(schema.submissions.isQuarantined, false),
        ),
      )
      .orderBy(schema.submissions.id)
      .limit(options.chunkSize)
      .offset(offset);

    if (batch.length === 0) break;
    chunksProcessed++;
    offset += batch.length;

    await db.transaction(async (tx) => {
      for (const row of batch) {
        processedSubmissions++;
        const questions = extractQuestionsFromPayload(row.parsedPayload);
        const computed = evaluateSubmissionAgainstFinalKey(
          {
            id: row.id,
            shiftKey: row.shiftKey,
            isQuarantined: row.isQuarantined,
            questions,
          },
          options.entries,
          markingScheme,
        );

        const [latestSnap] = await tx
          .select({
            version: schema.scoreSnapshots.version,
            rawScore: schema.scoreSnapshots.rawScore,
            normalizationFormulaId:
              schema.scoreSnapshots.normalizationFormulaId,
          })
          .from(schema.scoreSnapshots)
          .where(
            and(
              eq(schema.scoreSnapshots.examCycleId, options.examCycleId),
              eq(schema.scoreSnapshots.submissionId, row.id),
            ),
          )
          .orderBy(desc(schema.scoreSnapshots.version))
          .limit(1);

        const [existingForRelease] = await tx
          .select({ id: schema.scoreSnapshots.id })
          .from(schema.scoreSnapshots)
          .where(
            and(
              eq(schema.scoreSnapshots.examCycleId, options.examCycleId),
              eq(schema.scoreSnapshots.submissionId, row.id),
              eq(schema.scoreSnapshots.answerKeyVersion, release.version),
              eq(schema.scoreSnapshots.snapshotStage, options.stage),
            ),
          )
          .limit(1);

        if (!existingForRelease) {
          const prevRaw = latestSnap?.rawScore ?? computed.previousRawScore;
          const diffFromPrev = formatDecimal(
            subDecimal(
              parseDecimal(computed.finalRawScore),
              parseDecimal(prevRaw),
            ),
          );

          await tx.insert(schema.scoreSnapshots).values({
            submissionId: row.id,
            examCycleId: options.examCycleId,
            version: (latestSnap?.version ?? 0) + 1,
            snapshotStage: options.stage,
            answerKeyVersion: release.version,
            normalizationFormulaId: latestSnap?.normalizationFormulaId ?? null,
            rawScore: computed.finalScore.score.rawScore,
            bonusMarks: computed.finalScore.score.bonusMarks,
            bonusIncludedInTotal:
              computed.finalScore.score.bonusIncludedInTotal,
            normalizedScore: null,
            accuracyPct: computed.finalScore.score.accuracyPct,
            scoreDiffFromPrevious: diffFromPrev,
            attemptedCount: computed.finalScore.score.attemptedCount,
            unattemptedCount: computed.finalScore.score.unattemptedCount,
            rightCount: computed.finalScore.score.rightCount,
            wrongCount: computed.finalScore.score.wrongCount,
            subjectBreakdown: computed.finalScore.subjectBreakdown,
            rankMetrics: null,
          });
        }

        if (
          computed.diffs.length > 0 ||
          computed.scoreDiffScaled !== ZERO_DECIMAL
        ) {
          impactedSubmissions++;
          for (const diff of computed.diffs) {
            flipCounts[diff.flipState]++;
            const insertedDiff = await tx
              .insert(schema.questionScoreDiffs)
              .values({
                releaseId: release.id,
                submissionId: row.id,
                examCycleId: options.examCycleId,
                questionId: diff.questionId,
                flipState: diff.flipState,
                tentativeStatus: diff.tentativeStatus,
                finalStatus: diff.finalStatus,
                scoreDelta: diff.scoreDelta,
              })
              .onConflictDoNothing()
              .returning({ id: schema.questionScoreDiffs.id });
            questionDiffsWritten += insertedDiff.length;
          }
        }
      }
    });
  }

  // Phase 3: Atomically swap active pointer, mark release PUBLISHED, and audit.
  const impactSummary: Record<string, unknown> = {
    processedSubmissions,
    impactedSubmissions,
    questionDiffsWritten,
    chunksProcessed,
    chunkSize: options.chunkSize,
    flipCounts,
    flipStates: QUESTION_FLIP_STATES,
  };

  await db.transaction(async (tx) => {
    await tx
      .update(schema.answerKeyReleases)
      .set({
        status: "PUBLISHED",
        publishedAt: new Date(),
        impactSummary,
      })
      .where(eq(schema.answerKeyReleases.id, release.id));

    await tx
      .update(schema.examCycles)
      .set({
        activeAnswerKeyReleaseId: release.id,
        rankRefreshAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(schema.examCycles.id, options.examCycleId));

    await tx.insert(schema.auditLogs).values({
      actorUserId: options.actorUserId,
      actorRole: options.actorRole,
      action: "ANSWER_KEY_RELEASE_PUBLISH",
      targetType: "answer_key_release",
      targetId: release.id,
      beforeJson: {
        activeAnswerKeyReleaseId: cycle.activeAnswerKeyReleaseId,
      },
      afterJson: {
        activeAnswerKeyReleaseId: release.id,
        version: release.version,
        stage: options.stage,
        ...impactSummary,
      },
      requestId: options.requestId,
    });
  });

  await publishCacheInvalidation(
    CACHE_INVALIDATION_CHANNELS.analytics,
    options.examCycleId,
  );

  return {
    releaseId: release.id,
    version: release.version,
    stage: options.stage,
    processedSubmissions,
    impactedSubmissions,
    questionDiffsWritten,
    chunksProcessed,
    chunkSize: options.chunkSize,
    flipCounts,
  };
}

export async function loadCleanAndQuarantinedCounts(examCycleId: string) {
  const db = getDb();
  if (!db) {
    throw new Error("DATABASE_IS_NOT_CONFIGURED");
  }

  const rows = await db
    .select({
      isQuarantined: schema.submissions.isQuarantined,
      count: sql<number>`count(*)::int`,
    })
    .from(schema.submissions)
    .where(eq(schema.submissions.examCycleId, examCycleId))
    .groupBy(schema.submissions.isQuarantined);

  let cleanCount = 0;
  let quarantinedCount = 0;
  for (const row of rows) {
    if (row.isQuarantined) {
      quarantinedCount = row.count;
    } else {
      cleanCount = row.count;
    }
  }
  return { cleanCount, quarantinedCount };
}
