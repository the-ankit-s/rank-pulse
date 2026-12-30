import {
  type AdminRole,
  type Gender,
  genderSchema,
  type HorizontalCategory,
  horizontalCategorySchema,
  type PaperLanguage,
  paperLanguageSchema,
  type QuarantineDecisionReasonCode,
  type QuarantineRetryParseResult,
  type RegionCode,
  regionCodeSchema,
  type VerticalCategory,
  verticalCategorySchema,
} from "@repo/shared";
import { env } from "../../env";
import { and, desc, eq, getDb, schema } from "../../lib/infra/db";
import {
  CACHE_INVALIDATION_CHANNELS,
  publishCacheInvalidation,
} from "../../lib/storage/cache";
import {
  readUnstrippedCapture,
  sha256Hex,
} from "../../lib/storage/capture-storage";
import {
  ParseFailureError,
  parseMultiPartResponseSheets,
  parseResponseSheetHtmlWithTrace,
} from "../../parser";
import { getActiveExamCycleContext } from "../../parser/profile-cache";
import { evaluateQuarantine } from "./quarantine";
import { scoreParsedQuestions } from "./scoring";

export function parseDobToDate(rawDob: string): Date | null {
  const isoLike = Date.parse(rawDob);
  if (!Number.isNaN(isoLike)) return new Date(isoLike);
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(rawDob.trim());
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]) - 1;
    const year = Number(dmy[3]);
    const d = new Date(Date.UTC(year, month, day));
    if (!Number.isNaN(d.getTime())) return d;
  }
  return null;
}

export const DECISION_REASON_LABELS: Record<
  QuarantineDecisionReasonCode,
  string
> = {
  WRONG_FILE_UPLOADED: "Wrong file uploaded",
  PORTAL_LOGIN_ERROR_PAGE: "Portal login/error page",
  BLANK_CORRUPTED_FILE: "Blank/corrupted file",
  NEEDS_PARSER_FIX: "Needs parser fix",
  VERIFIED_VALID: "Verified valid submission",
  CONFIRMED_DUPLICATE_KEEP_ORIGINAL: "Confirmed duplicate — kept original",
  CONFIRMED_DUPLICATE_REPLACE: "Confirmed duplicate — replaced with new",
  SUSPICIOUS_TAMPERING: "Suspicious or edited file confirmed",
  ESCALATED_ENGINEERING: "Escalated to engineering team",
  OTHER: "Other moderator decision",
};

export function formatDecisionNote(
  code?: QuarantineDecisionReasonCode,
  note?: string,
  fallback?: string,
): string {
  const trimmedNote = note?.trim();
  if (code && trimmedNote) {
    return `${DECISION_REASON_LABELS[code]}: ${trimmedNote}`;
  }
  if (trimmedNote) return trimmedNote;
  if (code) return DECISION_REASON_LABELS[code];
  return fallback?.trim() || "Reviewed by moderator";
}

function readStoredMeta(rawPayload: Record<string, unknown>): {
  sourceType: "URL" | "HTML_UPLOAD";
  sourceUrl: string | null;
  verticalCategory: VerticalCategory;
  horizontalCategory: HorizontalCategory;
  gender: Gender;
  regionCode: RegionCode | null;
  paperLanguage: PaperLanguage;
  extraFields: Record<string, unknown>;
} {
  const meta =
    rawPayload.meta &&
    typeof rawPayload.meta === "object" &&
    !Array.isArray(rawPayload.meta)
      ? (rawPayload.meta as Record<string, unknown>)
      : {};

  const v = verticalCategorySchema.safeParse(meta.verticalCategory);
  const h = horizontalCategorySchema.safeParse(meta.horizontalCategory);
  const g = genderSchema.safeParse(meta.gender);
  const p = paperLanguageSchema.safeParse(meta.paperLanguage);
  const r = regionCodeSchema.safeParse(meta.regionCode);

  const extraFields =
    meta.extraFields &&
    typeof meta.extraFields === "object" &&
    !Array.isArray(meta.extraFields)
      ? (meta.extraFields as Record<string, unknown>)
      : {};

  const sourceType = rawPayload.sourceType === "URL" ? "URL" : "HTML_UPLOAD";
  const sourceUrl =
    typeof rawPayload.sourceUrl === "string" ? rawPayload.sourceUrl : null;

  return {
    sourceType,
    sourceUrl,
    verticalCategory: v.success ? v.data : "UR",
    horizontalCategory: h.success ? h.data : "NONE",
    gender: g.success ? g.data : "NONE",
    regionCode: r.success ? r.data : null,
    paperLanguage: p.success ? p.data : "EN",
    extraFields,
  };
}

export type RetryParseOutcome =
  | { status: 200; body: QuarantineRetryParseResult }
  | {
      status: 400 | 404 | 409 | 422 | 503;
      body: {
        ok: false;
        error: string;
        code?: string;
        failedFields?: string[];
      };
    };

/**
 * Re-runs the exam cycle's currently assigned parser against a stored unstripped
 * `.html` capture. If parsing succeeds, atomically creates the submission and
 * tentative score snapshot, links/resolves the quarantine row, and writes an
 * immutable audit_logs entry inside a single Drizzle transaction.
 */
export async function retryParseQuarantineRecord(params: {
  quarantineId: string;
  actor: { id: string; role: AdminRole };
  requestId: string | null;
}): Promise<RetryParseOutcome> {
  const db = getDb();
  if (!db) {
    return {
      status: 503,
      body: { ok: false, error: "Database is not configured" },
    };
  }

  const [existing] = await db
    .select()
    .from(schema.quarantine)
    .where(eq(schema.quarantine.id, params.quarantineId))
    .limit(1);

  if (!existing) {
    return {
      status: 404,
      body: { ok: false, error: "Quarantine record not found" },
    };
  }

  if (existing.submissionId) {
    return {
      status: 409,
      body: {
        ok: false,
        error:
          "This record already has a parsed submission linked. Use Approve, Reject, or Compare Duplicate instead.",
        code: "ALREADY_PARSED",
      },
    };
  }

  if (!existing.rawHtmlStorageKey) {
    return {
      status: 400,
      body: {
        ok: false,
        error: "No original HTML capture is stored for this record.",
        code: "NO_HTML_CAPTURE",
      },
    };
  }

  const context = await getActiveExamCycleContext(existing.examCycleId);
  if (!context) {
    return {
      status: 404,
      body: {
        ok: false,
        error: "Exam cycle or active parser profile not found.",
        code: "PARSER_NOT_ASSIGNED",
      },
    };
  }

  let rawHtml: string;
  try {
    rawHtml = await readUnstrippedCapture({
      storageKey: existing.rawHtmlStorageKey,
      encryptionKeyBase64: env.CAPTURE_ENCRYPTION_KEY,
    });
  } catch (err) {
    return {
      status: 404,
      body: {
        ok: false,
        error:
          err instanceof Error
            ? `Could not read stored capture: ${err.message}`
            : "Could not read stored capture file",
        code: "CAPTURE_UNREADABLE",
      },
    };
  }

  const attemptTime = new Date().toISOString();
  let parsed: ReturnType<typeof parseMultiPartResponseSheets>;

  try {
    parsed = parseMultiPartResponseSheets([rawHtml], context.profile);
  } catch (err) {
    const failedFields =
      err instanceof ParseFailureError ? err.failedFields : [];
    const isPartialEduquityPart =
      failedFields.length > 0 &&
      failedFields.every((f) => f.startsWith("metadata."));
    const partialDiag = isPartialEduquityPart
      ? parseResponseSheetHtmlWithTrace(rawHtml, context.profile)
      : null;
    const responseCode =
      partialDiag?.code === "INCOMPLETE_PART_METADATA"
        ? partialDiag.code
        : err instanceof ParseFailureError
          ? err.code
          : "PARSE_FAILED";
    const responseMessage =
      partialDiag?.code === "INCOMPLETE_PART_METADATA" && partialDiag.error
        ? partialDiag.error
        : err instanceof Error
          ? err.message
          : "Failed to parse response sheet HTML";

    await db.transaction(async (tx) => {
      await tx
        .update(schema.quarantine)
        .set({
          details: {
            ...existing.details,
            lastRetryAt: attemptTime,
            lastRetryStatus: "FAILED",
            lastRetryCode: responseCode,
            lastRetryError: responseMessage,
            lastRetryFailedFields: failedFields,
          },
        })
        .where(eq(schema.quarantine.id, existing.id));

      await tx.insert(schema.auditLogs).values({
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: "QUARANTINE_RETRY_PARSE_FAILED",
        targetType: "quarantine",
        targetId: existing.id,
        beforeJson: {
          status: existing.status,
          reason: existing.reason,
        },
        afterJson: {
          status: existing.status,
          code: responseCode,
          error: responseMessage,
          failedFields,
          parserProfileVersion: context.parserProfileVersion,
        },
        requestId: params.requestId,
      });
    });

    return {
      status: 422,
      body: {
        ok: false,
        error: responseMessage,
        code: responseCode,
        failedFields,
      },
    };
  }

  const storedMeta = readStoredMeta(existing.rawPayload);
  const { score, subjectBreakdown } = scoreParsedQuestions(
    parsed.questions,
    context.markingScheme,
  );
  const rawHtmlSha256 = sha256Hex(rawHtml);

  let existingAnswerDigest: string | null = null;
  const [prevSubmission] = await db
    .select({ parsedPayload: schema.submissions.parsedPayload })
    .from(schema.submissions)
    .where(
      and(
        eq(schema.submissions.examCycleId, existing.examCycleId),
        eq(schema.submissions.rollNumber, parsed.metadata.rollNumber),
        eq(schema.submissions.isQuarantined, false),
      ),
    )
    .orderBy(desc(schema.submissions.createdAt))
    .limit(1);

  if (typeof prevSubmission?.parsedPayload?.answerDigestSha256 === "string") {
    existingAnswerDigest = prevSubmission.parsedPayload.answerDigestSha256;
  }

  const quarantineEval = evaluateQuarantine({
    html: rawHtml,
    parsed,
    profile: context.profile,
    markingScheme: context.markingScheme,
    score,
    existingAnswerDigest,
  });

  const result = await db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(schema.submissions)
      .values({
        examCycleId: existing.examCycleId,
        rollNumber: parsed.metadata.rollNumber,
        passwordHash: null,
        candidateName: parsed.metadata.candidateName,
        dob: parseDobToDate(parsed.metadata.dob),
        examDate: parseDobToDate(parsed.metadata.examDate),
        examTime: parsed.metadata.examTime,
        shiftKey: `${parsed.metadata.examDate}|${parsed.metadata.examTime}`,
        venue: parsed.metadata.venue,
        examSubject: parsed.metadata.examSubject,
        verticalCategory: storedMeta.verticalCategory,
        horizontalCategory: storedMeta.horizontalCategory,
        gender: storedMeta.gender,
        regionCode: storedMeta.regionCode,
        paperLanguage: storedMeta.paperLanguage,
        extraFields: storedMeta.extraFields,
        sourceType: storedMeta.sourceType,
        sourceUrl: storedMeta.sourceUrl,
        rawHtmlStorageKey: existing.rawHtmlStorageKey,
        rawHtmlSha256,
        parsedPayload: parsed as unknown as Record<string, unknown>,
        parserProfileId: context.parserProfileId,
        matchedParserProfileId: context.parserProfileId,
        matchedStrategyType: context.profile.strategyType,
        isQuarantined: quarantineEval.quarantined,
      })
      .returning({ id: schema.submissions.id });

    const submissionId = inserted?.id ?? null;

    if (submissionId) {
      await tx.insert(schema.scoreSnapshots).values({
        submissionId,
        examCycleId: existing.examCycleId,
        version: 1,
        snapshotStage: "TENTATIVE",
        answerKeyVersion: 1,
        rawScore: score.rawScore,
        bonusMarks: score.bonusMarks,
        bonusIncludedInTotal: score.bonusIncludedInTotal,
        accuracyPct: score.accuracyPct,
        attemptedCount: score.attemptedCount,
        unattemptedCount: score.unattemptedCount,
        rightCount: score.rightCount,
        wrongCount: score.wrongCount,
        subjectBreakdown,
      });
    }

    const nextStatus: "PENDING" | "APPROVED" = quarantineEval.quarantined
      ? "PENDING"
      : "APPROVED";
    const nextReason =
      quarantineEval.quarantined && quarantineEval.reasons[0]
        ? quarantineEval.reasons[0]
        : existing.reason;

    const nextDetails = quarantineEval.quarantined
      ? {
          ...existing.details,
          allReasons: quarantineEval.reasons,
          ...quarantineEval.details,
          lastRetryAt: attemptTime,
          lastRetryStatus: "QUARANTINED_AFTER_PARSE",
          lastRetryParserVersion: context.parserProfileVersion,
        }
      : {
          ...existing.details,
          lastRetryAt: attemptTime,
          lastRetryStatus: "SUCCEEDED",
          lastRetryParserVersion: context.parserProfileVersion,
          decisionAction: "APPROVE",
        };

    await tx
      .update(schema.quarantine)
      .set({
        submissionId,
        rollNumber: parsed.metadata.rollNumber,
        reason: nextReason,
        status: nextStatus,
        details: nextDetails,
        reviewedBy: quarantineEval.quarantined
          ? existing.reviewedBy
          : params.actor.id,
        reviewedAt: quarantineEval.quarantined
          ? existing.reviewedAt
          : new Date(),
        resolutionNote: quarantineEval.quarantined
          ? existing.resolutionNote
          : `Recovered via Retry Reading File (parser v${context.parserProfileVersion})`,
      })
      .where(eq(schema.quarantine.id, existing.id));

    await tx.insert(schema.auditLogs).values({
      actorUserId: params.actor.id,
      actorRole: params.actor.role,
      action: "QUARANTINE_RETRY_PARSE_SUCCESS",
      targetType: "quarantine",
      targetId: existing.id,
      beforeJson: {
        status: existing.status,
        reason: existing.reason,
        submissionId: existing.submissionId,
      },
      afterJson: {
        status: nextStatus,
        reason: nextReason,
        submissionId,
        rollNumber: parsed.metadata.rollNumber,
        questionCount: parsed.questions.length,
        rawScore: score.rawScore,
        parserProfileVersion: context.parserProfileVersion,
        isQuarantined: quarantineEval.quarantined,
        quarantineReasons: quarantineEval.reasons,
      },
      requestId: params.requestId,
    });

    return { submissionId, nextStatus };
  });

  await publishCacheInvalidation(
    CACHE_INVALIDATION_CHANNELS.analytics,
    existing.examCycleId,
  );

  return {
    status: 200,
    body: {
      ok: true,
      quarantineId: existing.id,
      submissionId: result.submissionId,
      quarantineStatus: result.nextStatus,
      isQuarantined: quarantineEval.quarantined,
      quarantineReasons: quarantineEval.reasons,
      candidateName: parsed.metadata.candidateName,
      rollNumber: parsed.metadata.rollNumber,
      questionCount: parsed.questions.length,
      rawScore: score.rawScore,
      parserProfileVersion: context.parserProfileVersion,
    },
  };
}
