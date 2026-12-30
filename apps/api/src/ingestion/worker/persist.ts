import type {
  Gender,
  HorizontalCategory,
  PaperLanguage,
  ParsedResponseSheet,
  RegionCode,
  SubmissionOutcome,
  SubmissionPartialProgress,
  VerticalCategory,
} from "@repo/shared";
import { env } from "../../env";
import { profileDetailsDiffer } from "../../lib/domain/histogram-shift";
import { and, desc, eq, getDb, schema, sql } from "../../lib/infra/db";
import { computeCandidateKey } from "../../lib/security/candidate-key";
import {
  evaluateClaimRisk,
  getFailedClaimAttempts,
  getRecentSuccessfulClaims,
  recordSuccessfulClaim,
} from "../../lib/security/claim-risk";
import { getRuntimeSettings } from "../../lib/settings/runtime-settings";
import {
  CACHE_INVALIDATION_CHANNELS,
  publishCacheInvalidation,
} from "../../lib/storage/cache";
import {
  sha256Hex,
  storeUnstrippedCapture,
} from "../../lib/storage/capture-storage";
import { logger } from "../../logger";
import { recordVerifiedKeyObservationsAndMaybeRescore } from "../keys/auto-key-sync";
import { getParseFailureWindowStats } from "../scoring/failure-tracker";
import { evaluateQuarantine } from "../scoring/quarantine";
import { parseDobToDate } from "../scoring/retry-parse";
import { scoreParsedQuestions } from "../scoring/scoring";

type DbTx = Parameters<
  Parameters<NonNullable<ReturnType<typeof getDb>>["transaction"]>[0]
>[0];

function toAuditActorRole(
  role: string | null | undefined,
): "SUPER_ADMIN" | "KEY_MODERATOR" | "SUPPORT" {
  if (role === "SUPER_ADMIN") return "SUPER_ADMIN";
  if (role === "KEY_MODERATOR") return "KEY_MODERATOR";
  return "SUPPORT";
}

function dateToIso(d: Date | null | undefined): string | null {
  return d ? d.toISOString().slice(0, 10) : null;
}

async function loadPastOwnedSummaries(tx: DbTx, userId: string) {
  const rows = await tx
    .select({
      examCycleId: schema.submissions.examCycleId,
      candidateKey: schema.submissions.candidateKey,
      candidateName: schema.submissions.candidateName,
      dob: schema.submissions.dob,
      gender: schema.submissions.gender,
      verticalCategory: schema.submissions.verticalCategory,
    })
    .from(schema.submissions)
    .where(
      and(
        eq(schema.submissions.userId, userId),
        eq(schema.submissions.isVerified, true),
        eq(schema.submissions.isQuarantined, false),
      ),
    );
  return rows.map((r) => ({
    examCycleId: r.examCycleId,
    candidateKey: r.candidateKey,
    candidateName: r.candidateName,
    dobIso: dateToIso(r.dob),
    gender: r.gender,
    verticalCategory: r.verticalCategory,
  }));
}

async function trySafeAutoLinkInTx(params: {
  tx: DbTx;
  submissionId: string;
  examCycleId: string;
  candidateKey: string | null;
  userId: string | null | undefined;
  candidateName: string;
  dobIso: string | null;
  gender: string;
  verticalCategory: string;
  existingUserId: string | null;
  existingPasswordHash: string | null;
  providedPasswordMatches?: boolean;
  recentFailedAttempts: number;
  recentSuccessfulClaims: number;
}): Promise<{
  status: NonNullable<SubmissionOutcome["autoLinkStatus"]> | undefined;
  recordSuccessForUserId?: string;
}> {
  if (!params.userId) return { status: undefined };
  if (params.existingUserId === params.userId) {
    return { status: "ALREADY_OWNED" };
  }
  if (params.existingUserId && params.existingUserId !== params.userId) {
    return { status: "SKIPPED_OTHER_OWNER" };
  }

  const [userRow] = await params.tx
    .select({ name: schema.user.name, role: schema.user.role })
    .from(schema.user)
    .where(eq(schema.user.id, params.userId))
    .limit(1);
  if (!userRow) return { status: undefined };

  const pastOwned = await loadPastOwnedSummaries(params.tx, params.userId);
  const risk = evaluateClaimRisk({
    isAdminBypass: userRow.role === "SUPER_ADMIN",
    accountName: userRow.name,
    target: {
      examCycleId: params.examCycleId,
      candidateKey: params.candidateKey,
      candidateName: params.candidateName,
      dobIso: params.dobIso,
      gender: params.gender,
      verticalCategory: params.verticalCategory,
      hasExistingPasscode: Boolean(params.existingPasswordHash),
    },
    providedPasscodeVerified: params.providedPasswordMatches ?? false,
    pastOwned,
    recentFailedAttempts: params.recentFailedAttempts,
    recentSuccessfulClaims: params.recentSuccessfulClaims,
  });

  if (risk.verdict === "BLOCK") {
    await params.tx.insert(schema.auditLogs).values({
      actorUserId: params.userId,
      actorRole: toAuditActorRole(userRow.role),
      action: "USER_CLAIM_BLOCKED_SUSPICIOUS",
      targetType: "submission",
      targetId: params.submissionId,
      beforeJson: { userId: null },
      afterJson: {
        userId: params.userId,
        source: "auto-link",
        riskScore: risk.score,
        riskSignals: risk.signals,
      },
    });
    return {
      status: risk.signals.includes("EXISTING_PASSCODE_SET")
        ? "SKIPPED_PASSCODE"
        : "SKIPPED_SUSPICIOUS",
    };
  }

  const updated = await params.tx
    .update(schema.submissions)
    .set({ userId: params.userId, updatedAt: new Date() })
    .where(
      and(
        eq(schema.submissions.id, params.submissionId),
        sql`${schema.submissions.userId} IS NULL`,
      ),
    )
    .returning({ id: schema.submissions.id });

  if (updated.length === 0) {
    const [current] = await params.tx
      .select({ userId: schema.submissions.userId })
      .from(schema.submissions)
      .where(eq(schema.submissions.id, params.submissionId))
      .limit(1);
    return {
      status:
        current?.userId === params.userId
          ? "ALREADY_OWNED"
          : "SKIPPED_OTHER_OWNER",
    };
  }

  await params.tx.insert(schema.auditLogs).values({
    actorUserId: params.userId,
    actorRole: toAuditActorRole(userRow.role),
    action: "USER_AUTO_CLAIMED_SUBMISSION",
    targetType: "submission",
    targetId: params.submissionId,
    beforeJson: { userId: null },
    afterJson: {
      userId: params.userId,
      source: "auto-link",
      riskScore: risk.score,
      riskSignals: risk.signals,
    },
  });

  return { status: "LINKED", recordSuccessForUserId: params.userId };
}

export async function persistParsedSubmission(params: {
  examCycleId: string;
  parsed: ParsedResponseSheet;
  rawHtml: string;
  rawHtmlStorageKey: string | null;
  rawHtmlSha256: string;
  profileId: string;
  profileVersion: number;
  profile: Parameters<typeof evaluateQuarantine>[0]["profile"];
  markingScheme: Parameters<typeof evaluateQuarantine>[0]["markingScheme"];
  verticalCategory: VerticalCategory;
  horizontalCategory: HorizontalCategory;
  gender: Gender;
  regionCode?: RegionCode | null;
  paperLanguage: PaperLanguage;
  passwordHash: string | null;
  extraFields: Record<string, unknown>;
  sourceType: "URL" | "HTML_UPLOAD";
  sourceUrl?: string | null;
  isVerified: boolean;
  skipDuplicateCheckForSameDigest?: boolean;
  /** When set, atomically upgrades an existing partial submission row to complete inside one tx. */
  upgradeSubmissionId?: string | null;
  /** Authenticated better-auth user.id to auto-link newly created or unowned upgraded submissions. */
  userId?: string | null;
}): Promise<SubmissionOutcome> {
  const { score, subjectBreakdown } = scoreParsedQuestions(
    params.parsed.questions,
    params.markingScheme,
  );
  const db = getDb();

  let existingAnswerDigest: string | null = null;
  if (db) {
    const [existing] = await db
      .select({ parsedPayload: schema.submissions.parsedPayload })
      .from(schema.submissions)
      .where(
        and(
          eq(schema.submissions.examCycleId, params.examCycleId),
          eq(schema.submissions.rollNumber, params.parsed.metadata.rollNumber),
          eq(schema.submissions.isVerified, true),
        ),
      )
      .orderBy(desc(schema.submissions.createdAt))
      .limit(1);

    const digest = existing?.parsedPayload?.answerDigestSha256;
    if (typeof digest === "string") {
      existingAnswerDigest = digest;
    }
  }

  const quarantineEval = evaluateQuarantine({
    html: params.rawHtml,
    parsed: params.parsed,
    profile: params.profile,
    markingScheme: params.markingScheme,
    score,
    existingAnswerDigest: params.skipDuplicateCheckForSameDigest
      ? null
      : existingAnswerDigest,
  });

  let storageKey = params.rawHtmlStorageKey;
  if (!storageKey) {
    const stored = await storeUnstrippedCapture({
      examCycleId: params.examCycleId,
      html: params.rawHtml,
      reasonTag: params.isVerified ? "verified-sheet" : "fallback-upload",
      encryptionKeyBase64: env.CAPTURE_ENCRYPTION_KEY,
    });
    storageKey = stored.storageKey;
  }

  let submissionId: string | null = null;
  let quarantineId: string | null = null;
  let histogramIncremented = false;
  let detailsUnchanged = false;
  let autoLinkStatus: SubmissionOutcome["autoLinkStatus"];
  let recordSuccessForUserId: string | undefined;
  let savedDetails:
    | {
        verticalCategory: VerticalCategory;
        horizontalCategory: HorizontalCategory;
        gender: Gender;
        regionCode: RegionCode | null;
        paperLanguage: PaperLanguage;
        extraFields: Record<string, unknown>;
      }
    | undefined;
  const effectiveRegionCode: RegionCode | null = params.regionCode ?? null;
  const effectiveExtraFields: Record<string, unknown> = params.extraFields;

  const requestedDetails = {
    verticalCategory: params.verticalCategory,
    horizontalCategory: params.horizontalCategory,
    gender: params.gender,
    regionCode: effectiveRegionCode,
    paperLanguage: params.paperLanguage,
    extraFields: effectiveExtraFields,
  };
  const candidateKey = computeCandidateKey(params.parsed.metadata.rollNumber);
  const shiftKey = `${params.parsed.metadata.examDate}|${params.parsed.metadata.examTime}`;

  // Auto-pause counting into histograms when rolling 5-min parse failure rate exceeds configured threshold.
  let pauseHistogramCounting = false;
  if (params.isVerified && !quarantineEval.quarantined) {
    const rt = await getRuntimeSettings();
    const failStats = await getParseFailureWindowStats({
      examCycleId: params.examCycleId,
      thresholdPct: `${rt.parseFailurePauseThresholdPct}.00000`,
    });
    if (
      failStats.total >= rt.parseFailurePauseMinSamples &&
      failStats.shouldCapture
    ) {
      pauseHistogramCounting = true;
      logger.warn(
        {
          examCycleId: params.examCycleId,
          failureRatePct: failStats.failureRatePct,
          thresholdPct: rt.parseFailurePauseThresholdPct,
          windowTotal: failStats.total,
        },
        "Parse failure rate exceeded threshold; pausing histogram counting for cycle while retaining encrypted HTML",
      );
    }
  }

  if (db) {
    const [recentFailedAttempts, recentSuccessfulClaims] = params.userId
      ? await Promise.all([
          getFailedClaimAttempts(params.userId),
          getRecentSuccessfulClaims(params.userId),
        ])
      : [0, 0];
    const targetDobDate = parseDobToDate(params.parsed.metadata.dob);
    const targetDobIso = dateToIso(targetDobDate);

    await db.transaction(async (tx) => {
      let targetSubId: string | null = null;
      let isUpgrade = false;

      if (params.upgradeSubmissionId) {
        // Guard against duplicate verified-complete row for the same candidateKey.
        const [existingVerified] = await tx
          .select({
            id: schema.submissions.id,
            userId: schema.submissions.userId,
            passwordHash: schema.submissions.passwordHash,
            candidateName: schema.submissions.candidateName,
            dob: schema.submissions.dob,
            gender: schema.submissions.gender,
            verticalCategory: schema.submissions.verticalCategory,
          })
          .from(schema.submissions)
          .where(
            and(
              eq(schema.submissions.examCycleId, params.examCycleId),
              eq(schema.submissions.candidateKey, candidateKey),
              eq(schema.submissions.isQuarantined, false),
              eq(schema.submissions.isVerified, true),
            ),
          )
          .limit(1);

        if (
          existingVerified &&
          existingVerified.id !== params.upgradeSubmissionId
        ) {
          submissionId = existingVerified.id;
          const linkRes = await trySafeAutoLinkInTx({
            tx,
            submissionId: existingVerified.id,
            examCycleId: params.examCycleId,
            candidateKey,
            userId: params.userId,
            candidateName: existingVerified.candidateName,
            dobIso: dateToIso(existingVerified.dob),
            gender: existingVerified.gender,
            verticalCategory: existingVerified.verticalCategory,
            existingUserId: existingVerified.userId,
            existingPasswordHash: existingVerified.passwordHash,
            recentFailedAttempts,
            recentSuccessfulClaims,
          });
          autoLinkStatus = linkRes.status;
          recordSuccessForUserId = linkRes.recordSuccessForUserId;
          return;
        }

        const [preUpgrade] = await tx
          .select({
            userId: schema.submissions.userId,
            passwordHash: schema.submissions.passwordHash,
          })
          .from(schema.submissions)
          .where(eq(schema.submissions.id, params.upgradeSubmissionId))
          .limit(1);

        const [upgraded] = await tx
          .update(schema.submissions)
          .set({
            rollNumber: params.parsed.metadata.rollNumber,
            candidateKey,
            passwordHash: params.passwordHash ?? undefined,
            candidateName: params.parsed.metadata.candidateName,
            dob: targetDobDate,
            examDate: parseDobToDate(params.parsed.metadata.examDate),
            examTime: params.parsed.metadata.examTime,
            shiftKey,
            venue: params.parsed.metadata.venue,
            examSubject: params.parsed.metadata.examSubject,
            regionCode: effectiveRegionCode,
            extraFields: effectiveExtraFields,
            sourceUrl: params.sourceUrl ?? null,
            rawHtmlStorageKey: storageKey,
            rawHtmlSha256: params.rawHtmlSha256,
            parsedPayload: params.parsed as unknown as Record<string, unknown>,
            parserProfileId: params.profileId,
            matchedParserProfileId: params.profileId,
            matchedStrategyType: params.profile.strategyType,
            isQuarantined: quarantineEval.quarantined,
            isVerified: params.isVerified,
            isPartial: false,
            partialProgress: null,
            updatedAt: new Date(),
          })
          .where(eq(schema.submissions.id, params.upgradeSubmissionId))
          .returning({ id: schema.submissions.id });

        if (upgraded?.id) {
          targetSubId = upgraded.id;
          isUpgrade = true;
          if (!quarantineEval.quarantined) {
            const linkRes = await trySafeAutoLinkInTx({
              tx,
              submissionId: upgraded.id,
              examCycleId: params.examCycleId,
              candidateKey,
              userId: params.userId,
              candidateName: params.parsed.metadata.candidateName,
              dobIso: targetDobIso,
              gender: params.gender,
              verticalCategory: params.verticalCategory,
              existingUserId: preUpgrade?.userId ?? null,
              existingPasswordHash: preUpgrade?.passwordHash ?? null,
              recentFailedAttempts,
              recentSuccessfulClaims,
            });
            autoLinkStatus = linkRes.status;
            recordSuccessForUserId = linkRes.recordSuccessForUserId;
          }
        }
      }

      if (!targetSubId) {
        // Deduplicate against any existing non-quarantined row for (examCycleId, candidateKey):
        // - Re-uploading HTML when a verified URL exists returns that verified scorecard (zero dupes).
        // - Re-uploading HTML when an unverified HTML fallback exists refreshes it in place.
        // - Completing a verified URL when only an unverified HTML fallback exists upgrades it in place.
        if (!quarantineEval.quarantined && !params.isVerified) {
          const [existingVerified] = await tx
            .select({
              id: schema.submissions.id,
              userId: schema.submissions.userId,
              passwordHash: schema.submissions.passwordHash,
              candidateName: schema.submissions.candidateName,
              dob: schema.submissions.dob,
              gender: schema.submissions.gender,
              verticalCategory: schema.submissions.verticalCategory,
            })
            .from(schema.submissions)
            .where(
              and(
                eq(schema.submissions.examCycleId, params.examCycleId),
                eq(schema.submissions.candidateKey, candidateKey),
                eq(schema.submissions.isQuarantined, false),
                eq(schema.submissions.isVerified, true),
              ),
            )
            .limit(1);
          if (existingVerified?.id) {
            submissionId = existingVerified.id;
            const linkRes = await trySafeAutoLinkInTx({
              tx,
              submissionId: existingVerified.id,
              examCycleId: params.examCycleId,
              candidateKey,
              userId: params.userId,
              candidateName: existingVerified.candidateName,
              dobIso: dateToIso(existingVerified.dob),
              gender: existingVerified.gender,
              verticalCategory: existingVerified.verticalCategory,
              existingUserId: existingVerified.userId,
              existingPasswordHash: existingVerified.passwordHash,
              recentFailedAttempts,
              recentSuccessfulClaims,
            });
            autoLinkStatus = linkRes.status;
            recordSuccessForUserId = linkRes.recordSuccessForUserId;
            return;
          }

          const [existingUnverified] = await tx
            .select({
              id: schema.submissions.id,
              userId: schema.submissions.userId,
              passwordHash: schema.submissions.passwordHash,
            })
            .from(schema.submissions)
            .where(
              and(
                eq(schema.submissions.examCycleId, params.examCycleId),
                eq(schema.submissions.candidateKey, candidateKey),
                eq(schema.submissions.isQuarantined, false),
                eq(schema.submissions.isPartial, false),
                eq(schema.submissions.isVerified, false),
              ),
            )
            .orderBy(desc(schema.submissions.createdAt))
            .limit(1);

          if (existingUnverified?.id) {
            const [refreshed] = await tx
              .update(schema.submissions)
              .set({
                candidateName: params.parsed.metadata.candidateName,
                dob: targetDobDate,
                examDate: parseDobToDate(params.parsed.metadata.examDate),
                examTime: params.parsed.metadata.examTime,
                shiftKey,
                venue: params.parsed.metadata.venue,
                examSubject: params.parsed.metadata.examSubject,
                verticalCategory: params.verticalCategory,
                horizontalCategory: params.horizontalCategory,
                gender: params.gender,
                regionCode: effectiveRegionCode,
                paperLanguage: params.paperLanguage,
                extraFields: effectiveExtraFields,
                rawHtmlStorageKey: storageKey,
                rawHtmlSha256: params.rawHtmlSha256,
                parsedPayload: params.parsed as unknown as Record<
                  string,
                  unknown
                >,
                parserProfileId: params.profileId,
                matchedParserProfileId: params.profileId,
                matchedStrategyType: params.profile.strategyType,
                updatedAt: new Date(),
              })
              .where(eq(schema.submissions.id, existingUnverified.id))
              .returning({ id: schema.submissions.id });
            if (refreshed?.id) {
              targetSubId = refreshed.id;
              isUpgrade = true;
              const linkRes = await trySafeAutoLinkInTx({
                tx,
                submissionId: refreshed.id,
                examCycleId: params.examCycleId,
                candidateKey,
                userId: params.userId,
                candidateName: params.parsed.metadata.candidateName,
                dobIso: targetDobIso,
                gender: params.gender,
                verticalCategory: params.verticalCategory,
                existingUserId: existingUnverified.userId,
                existingPasswordHash: existingUnverified.passwordHash,
                recentFailedAttempts,
                recentSuccessfulClaims,
              });
              autoLinkStatus = linkRes.status;
              recordSuccessForUserId = linkRes.recordSuccessForUserId;
            }
          }
        } else if (!quarantineEval.quarantined && params.isVerified) {
          const [existingVerified] = await tx
            .select({
              id: schema.submissions.id,
              userId: schema.submissions.userId,
              passwordHash: schema.submissions.passwordHash,
              candidateName: schema.submissions.candidateName,
              dob: schema.submissions.dob,
              verticalCategory: schema.submissions.verticalCategory,
              horizontalCategory: schema.submissions.horizontalCategory,
              gender: schema.submissions.gender,
              regionCode: schema.submissions.regionCode,
              paperLanguage: schema.submissions.paperLanguage,
              extraFields: schema.submissions.extraFields,
            })
            .from(schema.submissions)
            .where(
              and(
                eq(schema.submissions.examCycleId, params.examCycleId),
                eq(schema.submissions.candidateKey, candidateKey),
                eq(schema.submissions.isQuarantined, false),
                eq(schema.submissions.isVerified, true),
              ),
            )
            .limit(1);
          if (existingVerified?.id) {
            submissionId = existingVerified.id;
            const existingSnap = {
              verticalCategory: existingVerified.verticalCategory,
              horizontalCategory: existingVerified.horizontalCategory,
              gender: existingVerified.gender,
              regionCode:
                (existingVerified.regionCode as RegionCode | null) ?? null,
              paperLanguage: existingVerified.paperLanguage,
              extraFields:
                (existingVerified.extraFields as Record<string, unknown>) ?? {},
            };
            if (profileDetailsDiffer(existingSnap, requestedDetails)) {
              detailsUnchanged = true;
              savedDetails = existingSnap;
            }
            const linkRes = await trySafeAutoLinkInTx({
              tx,
              submissionId: existingVerified.id,
              examCycleId: params.examCycleId,
              candidateKey,
              userId: params.userId,
              candidateName: existingVerified.candidateName,
              dobIso: dateToIso(existingVerified.dob),
              gender: existingVerified.gender,
              verticalCategory: existingVerified.verticalCategory,
              existingUserId: existingVerified.userId,
              existingPasswordHash: existingVerified.passwordHash,
              recentFailedAttempts,
              recentSuccessfulClaims,
            });
            autoLinkStatus = linkRes.status;
            recordSuccessForUserId = linkRes.recordSuccessForUserId;
            return;
          }

          const [existingHtmlFallback] = await tx
            .select({
              id: schema.submissions.id,
              userId: schema.submissions.userId,
              passwordHash: schema.submissions.passwordHash,
              regionCode: schema.submissions.regionCode,
              extraFields: schema.submissions.extraFields,
              gender: schema.submissions.gender,
              verticalCategory: schema.submissions.verticalCategory,
            })
            .from(schema.submissions)
            .where(
              and(
                eq(schema.submissions.examCycleId, params.examCycleId),
                eq(schema.submissions.candidateKey, candidateKey),
                eq(schema.submissions.sourceType, "HTML_UPLOAD"),
                eq(schema.submissions.isQuarantined, false),
                eq(schema.submissions.isVerified, false),
              ),
            )
            .orderBy(desc(schema.submissions.createdAt))
            .limit(1);

          if (existingHtmlFallback?.id) {
            const [promoted] = await tx
              .update(schema.submissions)
              .set({
                candidateName: params.parsed.metadata.candidateName,
                dob: targetDobDate,
                examDate: parseDobToDate(params.parsed.metadata.examDate),
                examTime: params.parsed.metadata.examTime,
                shiftKey,
                venue: params.parsed.metadata.venue,
                examSubject: params.parsed.metadata.examSubject,
                regionCode:
                  (existingHtmlFallback.regionCode as RegionCode | null) ??
                  effectiveRegionCode,
                extraFields: existingHtmlFallback.regionCode
                  ? ((existingHtmlFallback.extraFields as Record<
                      string,
                      unknown
                    >) ?? {})
                  : effectiveExtraFields,
                sourceType: params.sourceType,
                sourceUrl: params.sourceUrl ?? null,
                rawHtmlStorageKey: storageKey,
                rawHtmlSha256: params.rawHtmlSha256,
                parsedPayload: params.parsed as unknown as Record<
                  string,
                  unknown
                >,
                parserProfileId: params.profileId,
                matchedParserProfileId: params.profileId,
                matchedStrategyType: params.profile.strategyType,
                isVerified: true,
                isPartial: false,
                partialProgress: null,
                updatedAt: new Date(),
              })
              .where(eq(schema.submissions.id, existingHtmlFallback.id))
              .returning({ id: schema.submissions.id });
            if (promoted?.id) {
              targetSubId = promoted.id;
              isUpgrade = true;
              const linkRes = await trySafeAutoLinkInTx({
                tx,
                submissionId: promoted.id,
                examCycleId: params.examCycleId,
                candidateKey,
                userId: params.userId,
                candidateName: params.parsed.metadata.candidateName,
                dobIso: targetDobIso,
                gender: existingHtmlFallback.gender,
                verticalCategory: existingHtmlFallback.verticalCategory,
                existingUserId: existingHtmlFallback.userId,
                existingPasswordHash: existingHtmlFallback.passwordHash,
                recentFailedAttempts,
                recentSuccessfulClaims,
              });
              autoLinkStatus = linkRes.status;
              recordSuccessForUserId = linkRes.recordSuccessForUserId;
            }
          }
        }
      }

      if (!targetSubId) {
        let insertUserId: string | null = params.userId ?? null;
        let newInsertRisk: {
          verdict: "ALLOW" | "WARN" | "BLOCK";
          score: number;
          signals: string[];
          actorRole: "SUPER_ADMIN" | "KEY_MODERATOR" | "SUPPORT";
        } | null = null;

        if (params.userId && !quarantineEval.quarantined) {
          const [userRow] = await tx
            .select({ name: schema.user.name, role: schema.user.role })
            .from(schema.user)
            .where(eq(schema.user.id, params.userId))
            .limit(1);
          if (userRow) {
            const pastOwned = await loadPastOwnedSummaries(tx, params.userId);
            const risk = evaluateClaimRisk({
              isAdminBypass: userRow.role === "SUPER_ADMIN",
              accountName: userRow.name,
              target: {
                examCycleId: params.examCycleId,
                candidateKey,
                candidateName: params.parsed.metadata.candidateName,
                dobIso: targetDobIso,
                gender: params.gender,
                verticalCategory: params.verticalCategory,
                hasExistingPasscode: false,
              },
              providedPasscodeVerified: false,
              pastOwned,
              recentFailedAttempts,
              recentSuccessfulClaims,
            });
            newInsertRisk = {
              verdict: risk.verdict,
              score: risk.score,
              signals: risk.signals,
              actorRole: toAuditActorRole(userRow.role),
            };
            if (risk.verdict === "BLOCK") {
              insertUserId = null;
            }
          }
        }

        const [inserted] = await tx
          .insert(schema.submissions)
          .values({
            examCycleId: params.examCycleId,
            userId: insertUserId,
            rollNumber: params.parsed.metadata.rollNumber,
            candidateKey,
            passwordHash: params.passwordHash,
            candidateName: params.parsed.metadata.candidateName,
            dob: targetDobDate,
            examDate: parseDobToDate(params.parsed.metadata.examDate),
            examTime: params.parsed.metadata.examTime,
            shiftKey,
            venue: params.parsed.metadata.venue,
            examSubject: params.parsed.metadata.examSubject,
            verticalCategory: params.verticalCategory,
            horizontalCategory: params.horizontalCategory,
            gender: params.gender,
            regionCode: effectiveRegionCode,
            paperLanguage: params.paperLanguage,
            extraFields: effectiveExtraFields,
            sourceType: params.sourceType,
            sourceUrl: params.sourceUrl ?? null,
            rawHtmlStorageKey: storageKey,
            rawHtmlSha256: params.rawHtmlSha256,
            parsedPayload: params.parsed as unknown as Record<string, unknown>,
            parserProfileId: params.profileId,
            matchedParserProfileId: params.profileId,
            matchedStrategyType: params.profile.strategyType,
            isQuarantined: quarantineEval.quarantined,
            isVerified: params.isVerified,
            isPartial: false,
            partialProgress: null,
          })
          .onConflictDoNothing()
          .returning({ id: schema.submissions.id });

        if (!inserted?.id) {
          // Already exists for this (examCycleId, candidateKey) verified clean pool -> do NOT double-count or overwrite (Option B)!
          const [existingSub] = await tx
            .select({
              id: schema.submissions.id,
              userId: schema.submissions.userId,
              passwordHash: schema.submissions.passwordHash,
              candidateName: schema.submissions.candidateName,
              dob: schema.submissions.dob,
              verticalCategory: schema.submissions.verticalCategory,
              horizontalCategory: schema.submissions.horizontalCategory,
              gender: schema.submissions.gender,
              regionCode: schema.submissions.regionCode,
              paperLanguage: schema.submissions.paperLanguage,
              extraFields: schema.submissions.extraFields,
            })
            .from(schema.submissions)
            .where(
              and(
                eq(schema.submissions.examCycleId, params.examCycleId),
                eq(schema.submissions.candidateKey, candidateKey),
                eq(schema.submissions.isQuarantined, false),
                eq(schema.submissions.isVerified, true),
              ),
            )
            .limit(1);
          submissionId = existingSub?.id ?? null;
          if (existingSub) {
            const existingSnap = {
              verticalCategory: existingSub.verticalCategory,
              horizontalCategory: existingSub.horizontalCategory,
              gender: existingSub.gender,
              regionCode: (existingSub.regionCode as RegionCode | null) ?? null,
              paperLanguage: existingSub.paperLanguage,
              extraFields:
                (existingSub.extraFields as Record<string, unknown>) ?? {},
            };
            if (profileDetailsDiffer(existingSnap, requestedDetails)) {
              detailsUnchanged = true;
              savedDetails = existingSnap;
            }
            const linkRes = await trySafeAutoLinkInTx({
              tx,
              submissionId: existingSub.id,
              examCycleId: params.examCycleId,
              candidateKey,
              userId: params.userId,
              candidateName: existingSub.candidateName,
              dobIso: dateToIso(existingSub.dob),
              gender: existingSub.gender,
              verticalCategory: existingSub.verticalCategory,
              existingUserId: existingSub.userId,
              existingPasswordHash: existingSub.passwordHash,
              recentFailedAttempts,
              recentSuccessfulClaims,
            });
            autoLinkStatus = linkRes.status;
            recordSuccessForUserId = linkRes.recordSuccessForUserId;
          }
          return;
        }
        targetSubId = inserted.id;
        if (params.userId && newInsertRisk) {
          if (newInsertRisk.verdict === "BLOCK") {
            autoLinkStatus = "SKIPPED_SUSPICIOUS";
            await tx.insert(schema.auditLogs).values({
              actorUserId: params.userId,
              actorRole: newInsertRisk.actorRole,
              action: "USER_CLAIM_BLOCKED_SUSPICIOUS",
              targetType: "submission",
              targetId: inserted.id,
              beforeJson: { userId: null },
              afterJson: {
                userId: params.userId,
                source: "auto-link-new",
                riskScore: newInsertRisk.score,
                riskSignals: newInsertRisk.signals,
              },
            });
          } else {
            autoLinkStatus = "LINKED";
            recordSuccessForUserId = params.userId;
            await tx.insert(schema.auditLogs).values({
              actorUserId: params.userId,
              actorRole: newInsertRisk.actorRole,
              action: "USER_AUTO_CLAIMED_SUBMISSION",
              targetType: "submission",
              targetId: inserted.id,
              beforeJson: { userId: null },
              afterJson: {
                userId: params.userId,
                source: "auto-link-new",
                riskScore: newInsertRisk.score,
                riskSignals: newInsertRisk.signals,
              },
            });
          }
        }
      }

      submissionId = targetSubId;

      // Store compact per-question answers for fast batch key re-scoring without reading raw HTML/options.
      if (params.parsed.questions.length > 0) {
        await tx
          .insert(schema.responses)
          .values(
            params.parsed.questions.map((q) => ({
              submissionId: targetSubId as string,
              examCycleId: params.examCycleId,
              questionId: q.questionId,
              normalizedSubject: q.normalizedSubject,
              chosenOption: q.chosenOption ?? "",
              officialKey: q.officialKey ?? "",
              status: q.status,
            })),
          )
          .onConflictDoNothing();
      }

      let nextSnapVersion = 1;
      if (isUpgrade) {
        const [maxVer] = await tx
          .select({
            v: sql<number>`coalesce(max(${schema.scoreSnapshots.version}), 0)::int`,
          })
          .from(schema.scoreSnapshots)
          .where(eq(schema.scoreSnapshots.submissionId, targetSubId));
        nextSnapVersion = (maxVer?.v ?? 0) + 1;
      }

      await tx.insert(schema.scoreSnapshots).values({
        submissionId: targetSubId,
        examCycleId: params.examCycleId,
        version: nextSnapVersion,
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

      // Atomically increment histogram bucket ONLY for newly completed verified, clean submissions
      // (and only when parse failure rate is healthy <= 5%).
      if (
        params.isVerified &&
        !quarantineEval.quarantined &&
        !pauseHistogramCounting
      ) {
        await tx
          .insert(schema.histograms)
          .values({
            examCycleId: params.examCycleId,
            keyVersion: 1,
            shiftKey,
            verticalCategory: params.verticalCategory,
            gender: params.gender,
            scoreBucket: score.rawScore,
            count: 1,
          })
          .onConflictDoUpdate({
            target: [
              schema.histograms.examCycleId,
              schema.histograms.keyVersion,
              schema.histograms.shiftKey,
              schema.histograms.verticalCategory,
              schema.histograms.gender,
              schema.histograms.scoreBucket,
            ],
            set: {
              count: sql`${schema.histograms.count} + 1`,
              updatedAt: new Date(),
            },
          });
        histogramIncremented = true;
      }

      if (quarantineEval.quarantined && quarantineEval.reasons[0]) {
        const [qRow] = await tx
          .insert(schema.quarantine)
          .values({
            examCycleId: params.examCycleId,
            submissionId: targetSubId,
            rollNumber: params.parsed.metadata.rollNumber,
            reason: quarantineEval.reasons[0],
            details: {
              allReasons: quarantineEval.reasons,
              ...quarantineEval.details,
            },
            rawHtmlStorageKey: storageKey,
            rawPayload: {
              metadata: params.parsed.metadata,
              parsed: params.parsed,
              score,
              subjectBreakdown,
            },
            status: "PENDING",
          })
          .returning({ id: schema.quarantine.id });
        quarantineId = qRow?.id ?? null;
      }
    });

    if (recordSuccessForUserId) {
      try {
        await recordSuccessfulClaim(recordSuccessForUserId);
      } catch (err) {
        logger.warn({ err }, "Failed to update claim success velocity counter");
      }
    }

    if (histogramIncremented) {
      await publishCacheInvalidation(
        CACHE_INVALIDATION_CHANNELS.analytics,
        params.examCycleId,
      );
    }

    // Student-driven final answer key auto-sync: strictly verified URL fetches only.
    if (
      submissionId &&
      params.sourceType === "URL" &&
      params.isVerified &&
      !quarantineEval.quarantined
    ) {
      try {
        await recordVerifiedKeyObservationsAndMaybeRescore({
          examCycleId: params.examCycleId,
          shiftKey,
          candidateKey,
          submissionId,
          sourceType: params.sourceType,
          isVerified: params.isVerified,
          isQuarantined: quarantineEval.quarantined,
          sourceUrlHash: sha256Hex(params.sourceUrl ?? ""),
          incomingQuestions: params.parsed.questions,
        });
      } catch (err) {
        logger.error(
          { err, examCycleId: params.examCycleId, submissionId },
          "Auto final-key observation hook failed (submission preserved)",
        );
      }
    }
  }

  return {
    submissionId,
    quarantineId,
    isQuarantined: quarantineEval.quarantined,
    isVerified: params.isVerified,
    quarantineReasons: quarantineEval.reasons,
    metadata: params.parsed.metadata,
    score,
    subjectBreakdown,
    parserProfileVersion: params.profileVersion,
    ...(detailsUnchanged
      ? { detailsUnchanged: true, savedDetails, requestedDetails }
      : {}),
    ...(autoLinkStatus ? { autoLinkStatus } : {}),
  };
}

/**
 * Enqueues a validated URL into `fetch_jobs` (deduplicating identical canonical URLs).
 * If an encrypted copy was already fetched once, re-parses locally with ZERO upstream hits.
 */

export async function upsertPartialSubmission(params: {
  examCycleId: string;
  jobId: string;
  existingSubmissionId: string | null;
  parsed: ParsedResponseSheet;
  combinedHtml: string;
  profileId: string;
  profile: Parameters<typeof evaluateQuarantine>[0]["profile"];
  markingScheme: Parameters<typeof evaluateQuarantine>[0]["markingScheme"];
  partialProgress: SubmissionPartialProgress;
  waiter: typeof schema.fetchJobWaiters.$inferSelect;
  sourceUrl: string;
}): Promise<string | null> {
  const db = getDb();
  if (!db) return null;

  const { score, subjectBreakdown } = scoreParsedQuestions(
    params.parsed.questions,
    params.markingScheme,
  );
  const stored = await storeUnstrippedCapture({
    examCycleId: params.examCycleId,
    html: params.combinedHtml,
    reasonTag: "partial-sheet",
    encryptionKeyBase64: env.CAPTURE_ENCRYPTION_KEY,
  });
  const candidateKey = computeCandidateKey(params.parsed.metadata.rollNumber);
  const shiftKey = `${params.parsed.metadata.examDate}|${params.parsed.metadata.examTime}`;
  const partialRegionCode: RegionCode | null =
    (params.waiter.regionCode as RegionCode | null) ?? null;
  const partialExtraFields: Record<string, unknown> =
    (params.waiter.extraFields as Record<string, unknown>) ?? {};

  return db.transaction(async (tx) => {
    let subId = params.existingSubmissionId;
    if (subId) {
      const [updated] = await tx
        .update(schema.submissions)
        .set({
          rollNumber: params.parsed.metadata.rollNumber,
          candidateKey,
          candidateName: params.parsed.metadata.candidateName,
          dob: parseDobToDate(params.parsed.metadata.dob),
          examDate: parseDobToDate(params.parsed.metadata.examDate),
          examTime: params.parsed.metadata.examTime,
          shiftKey,
          venue: params.parsed.metadata.venue,
          examSubject: params.parsed.metadata.examSubject,
          regionCode: partialRegionCode,
          extraFields: partialExtraFields,
          sourceUrl: params.sourceUrl,
          rawHtmlStorageKey: stored.storageKey,
          rawHtmlSha256: stored.sha256,
          parsedPayload: params.parsed as unknown as Record<string, unknown>,
          isPartial: true,
          isVerified: false,
          partialProgress: params.partialProgress,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.submissions.id, subId),
            eq(schema.submissions.isPartial, true),
          ),
        )
        .returning({ id: schema.submissions.id });
      if (!updated?.id) {
        subId = null;
      }
    }

    if (!subId) {
      let partialUserId: string | null = params.waiter.userId ?? null;
      if (partialUserId) {
        const [u] = await tx
          .select({ role: schema.user.role })
          .from(schema.user)
          .where(eq(schema.user.id, partialUserId))
          .limit(1);
        if (!u) {
          partialUserId = null;
        } else if (u.role !== "SUPER_ADMIN") {
          const [sameCycleOtherRoll] = await tx
            .select({ id: schema.submissions.id })
            .from(schema.submissions)
            .where(
              and(
                eq(schema.submissions.userId, partialUserId),
                eq(schema.submissions.examCycleId, params.examCycleId),
                eq(schema.submissions.isVerified, true),
                eq(schema.submissions.isQuarantined, false),
                sql`${schema.submissions.candidateKey} <> ${candidateKey}`,
              ),
            )
            .limit(1);
          if (sameCycleOtherRoll) partialUserId = null;
        }
      }

      const [inserted] = await tx
        .insert(schema.submissions)
        .values({
          examCycleId: params.examCycleId,
          userId: partialUserId,
          rollNumber: params.parsed.metadata.rollNumber,
          candidateKey,
          passwordHash: params.waiter.passwordHash,
          candidateName: params.parsed.metadata.candidateName,
          dob: parseDobToDate(params.parsed.metadata.dob),
          examDate: parseDobToDate(params.parsed.metadata.examDate),
          examTime: params.parsed.metadata.examTime,
          shiftKey,
          venue: params.parsed.metadata.venue,
          examSubject: params.parsed.metadata.examSubject,
          verticalCategory: params.waiter.verticalCategory,
          horizontalCategory: params.waiter.horizontalCategory,
          gender: params.waiter.gender,
          regionCode: partialRegionCode,
          paperLanguage: params.waiter.paperLanguage,
          extraFields: partialExtraFields,
          sourceType: "URL",
          sourceUrl: params.sourceUrl,
          rawHtmlStorageKey: stored.storageKey,
          rawHtmlSha256: stored.sha256,
          parsedPayload: params.parsed as unknown as Record<string, unknown>,
          parserProfileId: params.profileId,
          matchedParserProfileId: params.profileId,
          matchedStrategyType: params.profile.strategyType,
          isQuarantined: false,
          isVerified: false,
          isPartial: true,
          partialProgress: params.partialProgress,
        })
        .returning({ id: schema.submissions.id });
      subId = inserted?.id ?? null;
    }

    if (!subId) return null;

    const [maxVer] = await tx
      .select({
        v: sql<number>`coalesce(max(${schema.scoreSnapshots.version}), 0)::int`,
      })
      .from(schema.scoreSnapshots)
      .where(eq(schema.scoreSnapshots.submissionId, subId));
    const nextVersion = (maxVer?.v ?? 0) + 1;

    await tx.insert(schema.scoreSnapshots).values({
      submissionId: subId,
      examCycleId: params.examCycleId,
      version: nextVersion,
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

    await tx
      .update(schema.fetchJobWaiters)
      .set({ submissionId: subId })
      .where(eq(schema.fetchJobWaiters.jobId, params.jobId));

    return subId;
  });
}
