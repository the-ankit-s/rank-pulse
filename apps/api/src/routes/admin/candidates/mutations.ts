import {
  type AdminRole,
  type CandidateRescoreResult,
  formatDecimal,
  type ParsedQuestion,
  parseDecimal,
} from "@repo/shared";
import { env } from "../../../env";
import { scoreParsedQuestions } from "../../../ingestion/scoring/scoring";
import { and, desc, eq, getDb, inArray, schema } from "../../../lib/infra/db";
import {
  readUnstrippedCapture,
  sha256Hex,
} from "../../../lib/storage/capture-storage";
import { parseMultiPartResponseSheets } from "../../../parser";
import { getActiveExamCycleContext } from "../../../parser/profile-cache";

export async function toggleSingleCandidateQuarantine(params: {
  submissionId: string;
  action: "QUARANTINE" | "RESTORE";
  reason: string;
  actor: { id: string; role: AdminRole };
  requestId: string | null;
}): Promise<
  | { ok: true; examCycleId: string; isQuarantined: boolean }
  | { ok: false; status: 404 | 503; error: string }
> {
  const db = getDb();
  if (!db) {
    return { ok: false, status: 503, error: "Database is not configured" };
  }

  const out = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({
        id: schema.submissions.id,
        examCycleId: schema.submissions.examCycleId,
        rollNumber: schema.submissions.rollNumber,
        isQuarantined: schema.submissions.isQuarantined,
        rawHtmlStorageKey: schema.submissions.rawHtmlStorageKey,
        parsedPayload: schema.submissions.parsedPayload,
      })
      .from(schema.submissions)
      .where(eq(schema.submissions.id, params.submissionId))
      .limit(1);

    if (!existing) return null;

    const now = new Date();
    const targetQuarantined = params.action === "QUARANTINE";

    await tx
      .update(schema.submissions)
      .set({
        isQuarantined: targetQuarantined,
        updatedAt: now,
      })
      .where(eq(schema.submissions.id, params.submissionId));

    if (targetQuarantined) {
      const [openQ] = await tx
        .select({ id: schema.quarantine.id })
        .from(schema.quarantine)
        .where(
          and(
            eq(schema.quarantine.submissionId, params.submissionId),
            inArray(schema.quarantine.status, ["PENDING", "ESCALATED"]),
          ),
        )
        .limit(1);

      if (!openQ) {
        await tx.insert(schema.quarantine).values({
          examCycleId: existing.examCycleId,
          submissionId: existing.id,
          rollNumber: existing.rollNumber,
          reason: "TAMPERED_HTML_CHECKSUM",
          details: {
            manualQuarantine: true,
            reason: params.reason,
          },
          rawHtmlStorageKey: existing.rawHtmlStorageKey,
          rawPayload: existing.parsedPayload,
          status: "PENDING",
        });
      }
    } else {
      await tx
        .update(schema.quarantine)
        .set({
          status: "APPROVED",
          reviewedBy: params.actor.id,
          reviewedAt: now,
          resolutionNote: `Restored from Candidate Explorer: ${params.reason}`,
        })
        .where(
          and(
            eq(schema.quarantine.submissionId, params.submissionId),
            inArray(schema.quarantine.status, ["PENDING", "ESCALATED"]),
          ),
        );
    }

    await tx.insert(schema.auditLogs).values({
      actorUserId: params.actor.id,
      actorRole: params.actor.role,
      action:
        params.action === "QUARANTINE"
          ? "CANDIDATE_QUARANTINE"
          : "CANDIDATE_RESTORE",
      targetType: "submission",
      targetId: params.submissionId,
      beforeJson: { isQuarantined: existing.isQuarantined },
      afterJson: { isQuarantined: targetQuarantined, reason: params.reason },
      requestId: params.requestId,
    });

    return {
      examCycleId: existing.examCycleId,
      isQuarantined: targetQuarantined,
    };
  });

  if (!out) {
    return { ok: false, status: 404, error: "Candidate submission not found" };
  }

  return { ok: true, ...out };
}

export async function rescoreSingleCandidate(params: {
  submissionId: string;
  reason: string;
  actor: { id: string; role: AdminRole };
  requestId: string | null;
  markingSchemeCache?: Map<
    string,
    (typeof schema.examCycles.$inferSelect)["markingScheme"]
  >;
}): Promise<
  | { ok: true; examCycleId: string; result: CandidateRescoreResult }
  | { ok: false; status: 400 | 404 | 422 | 503; error: string }
> {
  const db = getDb();
  if (!db) {
    return { ok: false, status: 503, error: "Database is not configured" };
  }

  const [existing] = await db
    .select({
      id: schema.submissions.id,
      examCycleId: schema.submissions.examCycleId,
      rawHtmlStorageKey: schema.submissions.rawHtmlStorageKey,
      parsedPayload: schema.submissions.parsedPayload,
      parserProfileId: schema.submissions.parserProfileId,
      matchedParserProfileId: schema.submissions.matchedParserProfileId,
      matchedStrategyType: schema.submissions.matchedStrategyType,
    })
    .from(schema.submissions)
    .where(eq(schema.submissions.id, params.submissionId))
    .limit(1);

  if (!existing) {
    return { ok: false, status: 404, error: "Candidate submission not found" };
  }

  let markingScheme = params.markingSchemeCache?.get(existing.examCycleId);
  if (!markingScheme) {
    const [cycleRow] = await db
      .select({ markingScheme: schema.examCycles.markingScheme })
      .from(schema.examCycles)
      .where(eq(schema.examCycles.id, existing.examCycleId))
      .limit(1);
    if (!cycleRow) {
      return { ok: false, status: 404, error: "Exam cycle not found" };
    }
    markingScheme = cycleRow.markingScheme;
    params.markingSchemeCache?.set(existing.examCycleId, markingScheme);
  }
  const cycle = { markingScheme };

  let mode: "REPARSE_HTML" | "RESCORE_STORED" = "RESCORE_STORED";
  let questions: ParsedQuestion[] = [];
  let updatedParsedPayload: Record<string, unknown> | null = null;
  let updatedSha256: string | null = null;
  let updatedParserProfileId: string | null = null;
  let updatedParserVersion: number | null = null;
  let updatedStrategyType: "nested_block" | null = null;

  if (existing.rawHtmlStorageKey) {
    try {
      const rawHtml = await readUnstrippedCapture({
        storageKey: existing.rawHtmlStorageKey,
        encryptionKeyBase64: env.CAPTURE_ENCRYPTION_KEY,
      });
      const context = await getActiveExamCycleContext(existing.examCycleId);
      if (context) {
        const reparsed = parseMultiPartResponseSheets(
          [rawHtml],
          context.profile,
        );
        questions = reparsed.questions;
        updatedParsedPayload = reparsed as unknown as Record<string, unknown>;
        updatedSha256 = sha256Hex(rawHtml);
        updatedParserProfileId = context.parserProfileId;
        updatedParserVersion = context.parserProfileVersion;
        updatedStrategyType = context.profile.strategyType;
        mode = "REPARSE_HTML";
      }
    } catch {
      // Fall back to stored parsedPayload.questions when raw HTML cannot be re-parsed cleanly.
    }
  }

  if (mode === "RESCORE_STORED") {
    const rawQuestions = existing.parsedPayload?.questions;
    if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) {
      return {
        ok: false,
        status: 400,
        error:
          "No readable HTML capture or stored question array available to re-score.",
      };
    }
    questions = rawQuestions as ParsedQuestion[];
  }

  const { score, subjectBreakdown } = scoreParsedQuestions(
    questions,
    cycle.markingScheme,
  );

  const txOut = await db.transaction(async (tx) => {
    const [latestSnap] = await tx
      .select()
      .from(schema.scoreSnapshots)
      .where(eq(schema.scoreSnapshots.submissionId, existing.id))
      .orderBy(desc(schema.scoreSnapshots.version))
      .limit(1);

    const nextVersion = (latestSnap?.version ?? 0) + 1;
    const scoreDiffFromPrevious = latestSnap
      ? formatDecimal(
          parseDecimal(score.rawScore) - parseDecimal(latestSnap.rawScore),
        )
      : null;

    if (mode === "REPARSE_HTML" && updatedParsedPayload) {
      await tx
        .update(schema.submissions)
        .set({
          parsedPayload: updatedParsedPayload,
          ...(updatedSha256 ? { rawHtmlSha256: updatedSha256 } : {}),
          ...(updatedParserProfileId
            ? { matchedParserProfileId: updatedParserProfileId }
            : {}),
          ...(updatedStrategyType
            ? { matchedStrategyType: updatedStrategyType }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(schema.submissions.id, existing.id));
    }

    await tx.insert(schema.scoreSnapshots).values({
      submissionId: existing.id,
      examCycleId: existing.examCycleId,
      version: nextVersion,
      snapshotStage: latestSnap?.snapshotStage ?? "TENTATIVE",
      answerKeyVersion: latestSnap?.answerKeyVersion ?? 1,
      normalizationFormulaId: latestSnap?.normalizationFormulaId ?? null,
      rawScore: score.rawScore,
      bonusMarks: score.bonusMarks,
      bonusIncludedInTotal: score.bonusIncludedInTotal,
      normalizedScore: latestSnap?.normalizedScore ?? null,
      accuracyPct: score.accuracyPct,
      scoreDiffFromPrevious,
      attemptedCount: score.attemptedCount,
      unattemptedCount: score.unattemptedCount,
      rightCount: score.rightCount,
      wrongCount: score.wrongCount,
      subjectBreakdown,
      rankMetrics: latestSnap?.rankMetrics ?? null,
    });

    await tx.insert(schema.auditLogs).values({
      actorUserId: params.actor.id,
      actorRole: params.actor.role,
      action: "CANDIDATE_RESCORE",
      targetType: "submission",
      targetId: existing.id,
      beforeJson: latestSnap
        ? {
            snapshotVersion: latestSnap.version,
            rawScore: latestSnap.rawScore,
          }
        : null,
      afterJson: {
        mode,
        snapshotVersion: nextVersion,
        rawScore: score.rawScore,
        scoreDiffFromPrevious,
        questionCount: questions.length,
        parserProfileVersion: updatedParserVersion,
        reason: params.reason,
      },
      requestId: params.requestId,
    });

    return { nextVersion, scoreDiffFromPrevious };
  });

  return {
    ok: true,
    examCycleId: existing.examCycleId,
    result: {
      ok: true,
      submissionId: existing.id,
      mode,
      snapshotVersion: txOut.nextVersion,
      rawScore: score.rawScore,
      scoreDiffFromPrevious: txOut.scoreDiffFromPrevious,
      questionCount: questions.length,
      parserProfileVersion: updatedParserVersion,
    },
  };
}
