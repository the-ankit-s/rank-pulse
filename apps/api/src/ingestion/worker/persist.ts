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
import {
  computeCandidateKey,
  computeSubmissionOwnerToken,
} from "../../lib/security/candidate-key";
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
  let issuedOwnerToken: string | undefined;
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
    await db.transaction(async (tx) => {
      let targetSubId: string | null = null;
      let isUpgrade = false;

      if (params.upgradeSubmissionId) {
        // Guard against duplicate verified-complete row for the same candidateKey.
        const [existingVerified] = await tx
          .select({ id: schema.submissions.id })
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
          return;
        }

        const [upgraded] = await tx
          .update(schema.submissions)
          .set({
            rollNumber: params.parsed.metadata.rollNumber,
            candidateKey,
            passwordHash: params.passwordHash ?? undefined,
            candidateName: params.parsed.metadata.candidateName,
            dob: parseDobToDate(params.parsed.metadata.dob),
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
        }
      }

      if (!targetSubId) {
        // Deduplicate against any existing non-quarantined row for (examCycleId, candidateKey):
        // - Re-uploading HTML when a verified URL exists returns that verified scorecard (zero dupes).
        // - Re-uploading HTML when an unverified HTML fallback exists refreshes it in place.
        // - Completing a verified URL when only an unverified HTML fallback exists upgrades it in place.
        if (!quarantineEval.quarantined && !params.isVerified) {
          const [existingVerified] = await tx
            .select({ id: schema.submissions.id })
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
            return;
          }

          const [existingUnverified] = await tx
            .select({ id: schema.submissions.id })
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
                dob: parseDobToDate(params.parsed.metadata.dob),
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
            }
          }
        } else if (!quarantineEval.quarantined && params.isVerified) {
          const [existingVerified] = await tx
            .select({
              id: schema.submissions.id,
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
            return;
          }

          const [existingHtmlFallback] = await tx
            .select({
              id: schema.submissions.id,
              regionCode: schema.submissions.regionCode,
              extraFields: schema.submissions.extraFields,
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
                dob: parseDobToDate(params.parsed.metadata.dob),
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
            }
          }
        }
      }

      if (!targetSubId) {
        const [inserted] = await tx
          .insert(schema.submissions)
          .values({
            examCycleId: params.examCycleId,
            rollNumber: params.parsed.metadata.rollNumber,
            candidateKey,
            passwordHash: params.passwordHash,
            candidateName: params.parsed.metadata.candidateName,
            dob: parseDobToDate(params.parsed.metadata.dob),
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
          }
          return;
        }
        targetSubId = inserted.id;
        issuedOwnerToken = computeSubmissionOwnerToken(targetSubId);
      }

      submissionId = targetSubId;
      if (!issuedOwnerToken && isUpgrade) {
        issuedOwnerToken = computeSubmissionOwnerToken(targetSubId);
      }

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
    ...(issuedOwnerToken ? { ownerToken: issuedOwnerToken } : {}),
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
      const [inserted] = await tx
        .insert(schema.submissions)
        .values({
          examCycleId: params.examCycleId,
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
