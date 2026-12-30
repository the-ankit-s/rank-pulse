import type {
  FetchJobPartState,
  FetchJobStatus,
  FetchJobStatusResponse,
  FetchQueueAdminStatus,
  Gender,
  HorizontalCategory,
  PaperLanguage,
  ParsedResponseSheet,
  RegionCode,
  SubmissionOutcome,
  SubmissionPartialProgress,
  VerticalCategory,
} from "@repo/shared";
import { NORMALIZED_SUBJECTS } from "@repo/shared";
import { env } from "../env";
import {
  computeCandidateKey,
  computeSubmissionOwnerToken,
} from "../lib/security/candidate-key";
import {
  readUnstrippedCapture,
  sha256Hex,
  storeUnstrippedCapture,
} from "../lib/storage/capture-storage";
import { and, desc, eq, getDb, inArray, schema, sql } from "../lib/infra/db";
import { profileDetailsDiffer } from "../lib/domain/histogram-shift";
import { recordWorkerHeartbeat } from "../lib/infra/lifecycle";
import { hashPasswordArgon2id } from "../lib/security/password";
import { getRuntimeSettings } from "../lib/settings/runtime-settings";
import {
  CACHE_INVALIDATION_CHANNELS,
  publishCacheInvalidation,
} from "../lib/storage/cache";
import { logger } from "../logger";
import {
  extractMultiPartLinks,
  parseMultiPartResponseSheets,
  parseSingleNestedBlockHtml,
} from "../parser";
import { getActiveExamCycleContext } from "../parser/profile-cache";
import { dispatchParseStrategy } from "../parser/strategies/registry";
import { recordVerifiedKeyObservationsAndMaybeRescore } from "./auto-key-sync";
import {
  validateFetchedSheetCompleteness,
  validateSinglePartCompleteness,
} from "./completeness";
import {
  archiveFetchJobToDlq,
  classifyDlqFailureCategory,
} from "./dead-letter-admin";
import { getParseFailureWindowStats } from "./failure-tracker";
import {
  classifyUpstreamFetchError,
  fetchResponseSheetSafely,
} from "./fetcher";
import { HostController } from "./host-controller";
import { evaluateQuarantine } from "./quarantine";
import { parseDobToDate } from "./retry-parse";
import { scoreParsedQuestions } from "./scoring";
import { SsrfBlockedError } from "./ssrf";
import { canonicalizeSheetUrl } from "./url-canonical";

const WORKER_POLL_MS = 1_000;
const LOCK_HEARTBEAT_INTERVAL_MS = 30_000;

export const hostController = new HostController({
  initialConcurrency: env.FETCH_INITIAL_CONCURRENCY,
  maxConcurrency: env.FETCH_MAX_CONCURRENCY,
  minCooldownMs: env.FETCH_BREAKER_MIN_COOLDOWN_MS,
  maxCooldownMs: env.FETCH_BREAKER_MAX_COOLDOWN_MS,
});

let lastAppliedHostConfigSig: string | null = null;

function applyRuntimeHostConfig(
  controller: HostController,
  settings: Awaited<ReturnType<typeof getRuntimeSettings>>,
): void {
  const sig = [
    settings.hostConcurrency,
    settings.fetchMaxConcurrency,
    settings.fetchBreakerMinCooldownMs,
    settings.fetchBreakerMaxCooldownMs,
    settings.fetchBreakerFailureRatePct,
    settings.fetchBreakerMinSamples,
  ].join("|");
  if (controller === hostController && lastAppliedHostConfigSig === sig) {
    return;
  }
  controller.updateConfig({
    initialConcurrency: settings.hostConcurrency,
    maxConcurrency: Math.max(
      settings.hostConcurrency,
      settings.fetchMaxConcurrency,
    ),
    minCooldownMs: settings.fetchBreakerMinCooldownMs,
    maxCooldownMs: Math.max(
      settings.fetchBreakerMinCooldownMs,
      settings.fetchBreakerMaxCooldownMs,
    ),
    failureRateThreshold: settings.fetchBreakerFailureRatePct / 100,
    minWindowSamples: settings.fetchBreakerMinSamples,
  });
  if (controller === hostController) {
    lastAppliedHostConfigSig = sig;
  }
}

async function refreshJobLock(jobId: string): Promise<void> {
  const db = getDb();
  if (!db) return;
  try {
    await db
      .update(schema.fetchJobs)
      .set({ lockedAt: new Date(), updatedAt: new Date() })
      .where(
        and(
          eq(schema.fetchJobs.id, jobId),
          eq(schema.fetchJobs.status, "FETCHING"),
          eq(schema.fetchJobs.workerId, workerId),
        ),
      );
  } catch (err) {
    logger.warn({ err, jobId }, "Failed to refresh fetch job lock heartbeat");
  }
}

let workerTimer: ReturnType<typeof setTimeout> | null = null;
let workerRunning = false;
let workerStopped = true;
let activeDrainPromise: Promise<void> | null = null;
const inFlightJobIds = new Set<string>();
const workerId = `worker-${process.pid}-${crypto.randomUUID().slice(0, 8)}`;

export interface EnqueueMeta {
  examCycleId: string;
  url: string;
  verticalCategory: VerticalCategory;
  horizontalCategory: HorizontalCategory;
  gender: Gender;
  regionCode?: RegionCode;
  paperLanguage: PaperLanguage;
  password?: string;
  extraFields: Record<string, unknown>;
  /** When true, bypasses local cached HTML once to fetch a newly republished SSC final key. */
  forceRefetch?: boolean;
}

function estimateWaitSeconds(
  position: number,
  hostConcurrency: number,
): number {
  const effectiveSlots = Math.max(1, hostConcurrency);
  return Math.max(2, Math.ceil(((position + 1) / effectiveSlots) * 4));
}

export function buildStatusMessage(params: {
  status: FetchJobStatus;
  position: number;
  hostState: "CLOSED" | "OPEN" | "HALF_OPEN";
  attemptCount: number;
  maxAttemptsPerWave?: number;
  loadedParts?: number;
  totalParts?: number | null;
  hasSubmission?: boolean;
}): string {
  if (params.status === "COMPLETED") {
    return "Your answer sheet is ready.";
  }
  if (params.status === "FAILED") {
    return "SSC's server could not respond after multiple automatic retries. You can upload the saved HTML file directly as an unverified score.";
  }
  if (
    params.totalParts &&
    params.totalParts > 1 &&
    (params.loadedParts ?? 0) > 0 &&
    (params.loadedParts ?? 0) < params.totalParts
  ) {
    if (params.hasSubmission === false) {
      return `Loaded ${params.loadedParts} of ${params.totalParts} sections safely — waiting for the next section with your Roll No. & Name before opening your scorecard.`;
    }
    return `Loaded ${params.loadedParts} of ${params.totalParts} sections — fetching remaining sections automatically from SSC.`;
  }
  if (params.hostState === "OPEN") {
    return "SSC server is busy right now — fetching is paused briefly and your link is safely waiting in queue.";
  }
  if (params.status === "REQUEUED") {
    return "SSC server is slow right now — your sheet is requeued and we'll automatically retry shortly.";
  }
  if (params.status === "FETCHING") {
    return "Fetching your response sheet from SSC...";
  }
  if (params.attemptCount > 0) {
    const cap = params.maxAttemptsPerWave ?? 3;
    return `Waiting to retry automatically (attempt ${params.attemptCount + 1} of ${cap})...`;
  }
  return params.position > 0
    ? `Waiting in queue (${params.position} ahead of you)...`
    : "Waiting in queue — starting shortly...";
}

export function computeSiblingConcurrency(params: {
  breakerState: "CLOSED" | "OPEN" | "HALF_OPEN";
  currentConcurrency: number;
  remainingCount: number;
}): number {
  if (params.remainingCount <= 0) return 0;
  if (params.breakerState !== "CLOSED") return 1;
  return Math.min(
    2,
    Math.max(1, params.currentConcurrency),
    params.remainingCount,
  );
}

/**
 * Computes progressive section completion metadata for partial multi-part fetches.
 */
export function computePartialProgress(params: {
  loadedQuestions: ParsedResponseSheet["questions"];
  expectedSectionCounts?: Record<string, number | undefined>;
  loadedParts: number;
  totalParts: number;
  jobId: string | null;
  lastError: string | null;
}): SubmissionPartialProgress {
  const countsBySection = new Map<string, number>();
  for (const q of params.loadedQuestions) {
    countsBySection.set(
      q.normalizedSubject,
      (countsBySection.get(q.normalizedSubject) ?? 0) + 1,
    );
  }

  const targetSections = params.expectedSectionCounts
    ? Object.keys(params.expectedSectionCounts).filter(
        (s) => params.expectedSectionCounts?.[s] !== undefined,
      )
    : [...NORMALIZED_SUBJECTS];

  const loadedSections: string[] = [];
  const pendingSections: string[] = [];
  for (const sec of targetSections) {
    const got = countsBySection.get(sec) ?? 0;
    const needed = params.expectedSectionCounts?.[sec] ?? 1;
    if (got >= needed && got > 0) {
      loadedSections.push(sec);
    } else if (got > 0 && params.loadedParts >= params.totalParts) {
      loadedSections.push(sec);
    } else {
      pendingSections.push(sec);
    }
  }

  return {
    loadedParts: params.loadedParts,
    totalParts: Math.max(params.totalParts, params.loadedParts, 1),
    loadedSections,
    pendingSections,
    jobId: params.jobId,
    lastError: params.lastError,
    updatedAt: new Date().toISOString(),
  };
}

/** Checks whether merged metadata has all non-optional core fields required to display a partial scorecard. */
export function hasDisplayableMetadata(
  metadata: ParsedResponseSheet["metadata"],
): boolean {
  return (
    metadata.rollNumber.trim().length > 0 &&
    metadata.candidateName.trim().length > 0 &&
    metadata.examDate.trim().length > 0 &&
    metadata.examTime.trim().length > 0
  );
}

/**
 * Shared persistence helper for a fully parsed (and optionally verified) sheet.
 * Always stores `rawHtmlStorageKey` so local re-parses never re-hit SSC.
 */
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
export async function enqueueUrlFetchJob(meta: EnqueueMeta): Promise<
  | { kind: "completed_local"; outcome: SubmissionOutcome }
  | {
      kind: "enqueued";
      jobId: string;
      status: FetchJobStatus;
      position: number;
      estimatedWaitSeconds: number;
      deduplicated: boolean;
      message: string;
      submissionId?: string | null;
    }
> {
  const db = getDb();
  if (!db) throw new Error("Database is not configured");

  const { canonicalUrl, canonicalUrlHash, targetHost } = canonicalizeSheetUrl(
    meta.url,
  );
  const passwordHash = meta.password
    ? await hashPasswordArgon2id(meta.password)
    : null;

  const [existing] = await db
    .select()
    .from(schema.fetchJobs)
    .where(
      and(
        eq(schema.fetchJobs.examCycleId, meta.examCycleId),
        eq(schema.fetchJobs.canonicalUrlHash, canonicalUrlHash),
      ),
    )
    .limit(1);

  // Already fetched once and saved encrypted -> re-parse from local encrypted copy only
  // (unless the student explicitly requested a final-key refresh).
  if (
    !meta.forceRefetch &&
    existing &&
    existing.status === "COMPLETED" &&
    existing.rawHtmlStorageKey
  ) {
    const context = await getActiveExamCycleContext(meta.examCycleId);
    if (context) {
      try {
        const storedHtml = await readUnstrippedCapture({
          storageKey: existing.rawHtmlStorageKey,
          encryptionKeyBase64: env.CAPTURE_ENCRYPTION_KEY,
        });
        const parsed = parseMultiPartResponseSheets(
          [storedHtml],
          context.profile,
        );
        const outcome = await persistParsedSubmission({
          examCycleId: meta.examCycleId,
          parsed,
          rawHtml: storedHtml,
          rawHtmlStorageKey: existing.rawHtmlStorageKey,
          rawHtmlSha256: existing.rawHtmlSha256 ?? sha256Hex(storedHtml),
          profileId: context.parserProfileId,
          profileVersion: context.parserProfileVersion,
          profile: context.profile,
          markingScheme: context.markingScheme,
          verticalCategory: meta.verticalCategory,
          horizontalCategory: meta.horizontalCategory,
          gender: meta.gender,
          regionCode: meta.regionCode ?? null,
          paperLanguage: meta.paperLanguage,
          passwordHash,
          extraFields: meta.extraFields,
          sourceType: "URL",
          sourceUrl: existing.canonicalUrl,
          isVerified: true,
          skipDuplicateCheckForSameDigest: true,
        });
        return { kind: "completed_local", outcome };
      } catch (err) {
        logger.warn(
          { err, jobId: existing.id },
          "Local re-parse of encrypted copy failed; returning existing submission if present",
        );
        if (existing.primarySubmissionId) {
          const hostState = hostController.getHostState(existing.targetHost);
          return {
            kind: "enqueued",
            jobId: existing.id,
            status: "COMPLETED",
            position: 0,
            estimatedWaitSeconds: 0,
            deduplicated: true,
            message: buildStatusMessage({
              status: "COMPLETED",
              position: 0,
              hostState: hostState.breakerState,
              attemptCount: 0,
            }),
            submissionId: existing.primarySubmissionId,
          };
        }
      }
    }
  }

  let jobId: string;
  let status: FetchJobStatus = "QUEUED";
  let deduplicated = false;
  let attemptCount = 0;

  if (existing) {
    deduplicated = true;
    jobId = existing.id;
    attemptCount = existing.attemptCount;
    if (
      existing.status === "FAILED" ||
      (meta.forceRefetch && existing.status === "COMPLETED")
    ) {
      // Allow a fresh retry wave on failed URLs or explicit final-key refresh requests.
      const [reset] = await db
        .update(schema.fetchJobs)
        .set({
          status: "QUEUED",
          attemptCount: 0,
          requeueRound: 0,
          nextRunAt: new Date(),
          lastError: null,
          lastErrorCode: null,
          updatedAt: new Date(),
        })
        .where(eq(schema.fetchJobs.id, existing.id))
        .returning({ status: schema.fetchJobs.status });
      status = reset?.status ?? "QUEUED";
      attemptCount = 0;
    } else {
      status = existing.status;
    }
  } else {
    const [inserted] = await db
      .insert(schema.fetchJobs)
      .values({
        examCycleId: meta.examCycleId,
        canonicalUrl,
        canonicalUrlHash,
        targetHost,
        status: "QUEUED",
        nextRunAt: new Date(),
      })
      .onConflictDoNothing({
        target: [
          schema.fetchJobs.examCycleId,
          schema.fetchJobs.canonicalUrlHash,
        ],
      })
      .returning({ id: schema.fetchJobs.id, status: schema.fetchJobs.status });

    if (inserted) {
      jobId = inserted.id;
      status = inserted.status;
    } else {
      // Lost insert race with an identical concurrent submission; attach to winner.
      const [winner] = await db
        .select({
          id: schema.fetchJobs.id,
          status: schema.fetchJobs.status,
          attemptCount: schema.fetchJobs.attemptCount,
        })
        .from(schema.fetchJobs)
        .where(
          and(
            eq(schema.fetchJobs.examCycleId, meta.examCycleId),
            eq(schema.fetchJobs.canonicalUrlHash, canonicalUrlHash),
          ),
        )
        .limit(1);
      if (!winner) throw new Error("Failed to enqueue fetch job");
      jobId = winner.id;
      status = winner.status;
      attemptCount = winner.attemptCount;
      deduplicated = true;
    }
  }

  await db.insert(schema.fetchJobWaiters).values({
    jobId,
    examCycleId: meta.examCycleId,
    verticalCategory: meta.verticalCategory,
    horizontalCategory: meta.horizontalCategory,
    gender: meta.gender,
    regionCode: meta.regionCode ?? null,
    paperLanguage: meta.paperLanguage,
    passwordHash,
    extraFields: meta.extraFields,
  });

  const position = await getQueuePosition(jobId, targetHost);
  const hostState = hostController.getHostState(targetHost);
  wakeFetchWorker();

  return {
    kind: "enqueued",
    jobId,
    status,
    position,
    estimatedWaitSeconds: estimateWaitSeconds(
      position,
      hostState.currentConcurrency,
    ),
    deduplicated,
    message: buildStatusMessage({
      status,
      position,
      hostState: hostState.breakerState,
      attemptCount,
      maxAttemptsPerWave: (await getRuntimeSettings()).maxAttemptsPerWave,
    }),
  };
}

async function getQueuePosition(
  jobId: string,
  targetHost: string,
): Promise<number> {
  const db = getDb();
  if (!db) return 0;

  const [job] = await db
    .select({
      createdAt: schema.fetchJobs.createdAt,
      status: schema.fetchJobs.status,
    })
    .from(schema.fetchJobs)
    .where(eq(schema.fetchJobs.id, jobId))
    .limit(1);
  if (!job || job.status === "COMPLETED" || job.status === "FAILED") return 0;

  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.fetchJobs)
    .where(
      and(
        eq(schema.fetchJobs.targetHost, targetHost),
        inArray(schema.fetchJobs.status, ["QUEUED", "REQUEUED", "FETCHING"]),
        sql`${schema.fetchJobs.createdAt} < ${job.createdAt.toISOString()}::timestamptz`,
      ),
    );
  return row?.count ?? 0;
}

export async function getFetchJobStatus(
  jobId: string,
): Promise<FetchJobStatusResponse | null> {
  const db = getDb();
  if (!db) return null;

  const [job] = await db
    .select()
    .from(schema.fetchJobs)
    .where(eq(schema.fetchJobs.id, jobId))
    .limit(1);

  if (!job) return null;

  const position = await getQueuePosition(job.id, job.targetHost);
  const hostState = hostController.getHostState(job.targetHost);

  let isQuarantined = false;
  let isPartial = false;
  let ownerToken: string | undefined;
  if (job.primarySubmissionId) {
    const [sub] = await db
      .select({
        isQuarantined: schema.submissions.isQuarantined,
        isPartial: schema.submissions.isPartial,
        isVerified: schema.submissions.isVerified,
        hasPasscode: sql<boolean>`(${schema.submissions.passwordHash} IS NOT NULL)`,
        createdAt: schema.submissions.createdAt,
      })
      .from(schema.submissions)
      .where(eq(schema.submissions.id, job.primarySubmissionId))
      .limit(1);
    isQuarantined = sub?.isQuarantined ?? false;
    isPartial = sub?.isPartial ?? false;
    if (
      sub &&
      (job.status === "COMPLETED" || isPartial) &&
      sub.isVerified &&
      !sub.isQuarantined &&
      !sub.hasPasscode &&
      Date.now() - sub.createdAt.getTime() < 10 * 60_000
    ) {
      ownerToken = computeSubmissionOwnerToken(job.primarySubmissionId);
    }
  }

  return {
    jobId: job.id,
    examCycleId: job.examCycleId,
    status: job.status,
    position,
    estimatedWaitSeconds:
      job.status === "COMPLETED" || job.status === "FAILED"
        ? 0
        : estimateWaitSeconds(position, hostState.currentConcurrency),
    attemptCount: job.attemptCount,
    requeueRound: job.requeueRound,
    nextRunAt: job.nextRunAt.toISOString(),
    hostState: hostState.breakerState,
    hostPausedUntil: hostState.pausedUntil,
    message: buildStatusMessage({
      status: job.status,
      position,
      hostState: hostState.breakerState,
      attemptCount: job.attemptCount,
      maxAttemptsPerWave: (await getRuntimeSettings()).maxAttemptsPerWave,
      loadedParts: job.loadedParts,
      totalParts: job.totalParts,
      hasSubmission: Boolean(job.primarySubmissionId),
    }),
    lastError: job.lastError,
    submissionId: job.primarySubmissionId,
    isQuarantined,
    isPartial,
    loadedParts: job.loadedParts,
    totalParts: job.totalParts,
    ...(ownerToken ? { ownerToken } : {}),
    fallbackRecommended:
      job.status === "FAILED" ||
      job.requeueRound >= 1 ||
      hostState.breakerState === "OPEN",
    updatedAt: job.updatedAt.toISOString(),
  };
}

export async function getAdminFetchQueueStatus(
  examCycleId?: string,
): Promise<FetchQueueAdminStatus> {
  const counts = {
    QUEUED: 0,
    FETCHING: 0,
    REQUEUED: 0,
    COMPLETED: 0,
    FAILED: 0,
  };
  let cycleCounts: typeof counts | undefined;
  let oldestPendingAgeSec: number | null = null;
  let queuedOldestAgeSec: number | null = null;
  let staleLocksCount = 0;
  let completedLast5m = 0;
  let failedLast5m = 0;
  let totalWaiters = 0;
  let dlqOpenCount = 0;
  let knownDbHosts: string[] = [];

  const runtimeSettings = await getRuntimeSettings();
  const db = getDb();
  if (db) {
    const scopeFilter = examCycleId
      ? eq(schema.fetchJobs.examCycleId, examCycleId)
      : undefined;
    const dlqScopeFilter = examCycleId
      ? eq(schema.deadLetterJobs.examCycleId, examCycleId)
      : undefined;
    const staleCutoff = new Date(
      Date.now() - runtimeSettings.staleLockMs,
    ).toISOString();
    const last5mCutoff = new Date(Date.now() - 5 * 60_000).toISOString();

    const [
      globalRows,
      scopedRows,
      healthRows,
      waiterRows,
      dlqRows,
      hostFacetRows,
    ] = await Promise.all([
      db
        .select({
          status: schema.fetchJobs.status,
          count: sql<number>`count(*)::int`,
        })
        .from(schema.fetchJobs)
        .groupBy(schema.fetchJobs.status),
      scopeFilter
        ? db
            .select({
              status: schema.fetchJobs.status,
              count: sql<number>`count(*)::int`,
            })
            .from(schema.fetchJobs)
            .where(scopeFilter)
            .groupBy(schema.fetchJobs.status)
        : Promise.resolve(null),
      db
        .select({
          oldestPendingCreatedAt: sql<
            string | null
          >`min(${schema.fetchJobs.createdAt}) filter (where ${schema.fetchJobs.status} in ('QUEUED', 'REQUEUED', 'FETCHING'))`,
          oldestQueuedCreatedAt: sql<
            string | null
          >`min(${schema.fetchJobs.createdAt}) filter (where ${schema.fetchJobs.status} = 'QUEUED')`,
          staleLocksCount: sql<number>`count(*) filter (where ${schema.fetchJobs.status} = 'FETCHING' and ${schema.fetchJobs.lockedAt} < ${staleCutoff}::timestamptz)::int`,
          completedLast5m: sql<number>`count(*) filter (where ${schema.fetchJobs.status} = 'COMPLETED' and ${schema.fetchJobs.completedAt} >= ${last5mCutoff}::timestamptz)::int`,
          failedLast5m: sql<number>`count(*) filter (where ${schema.fetchJobs.status} = 'FAILED' and ${schema.fetchJobs.updatedAt} >= ${last5mCutoff}::timestamptz)::int`,
        })
        .from(schema.fetchJobs)
        .where(scopeFilter),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.fetchJobWaiters)
        .innerJoin(
          schema.fetchJobs,
          eq(schema.fetchJobWaiters.jobId, schema.fetchJobs.id),
        )
        .where(
          and(
            inArray(schema.fetchJobs.status, [
              "QUEUED",
              "REQUEUED",
              "FETCHING",
            ]),
            ...(scopeFilter ? [scopeFilter] : []),
          ),
        ),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.deadLetterJobs)
        .where(
          and(
            eq(schema.deadLetterJobs.status, "OPEN"),
            ...(dlqScopeFilter ? [dlqScopeFilter] : []),
          ),
        ),
      db
        .selectDistinct({ host: schema.fetchJobs.targetHost })
        .from(schema.fetchJobs)
        .where(scopeFilter)
        .orderBy(schema.fetchJobs.targetHost)
        .limit(50),
    ]);

    for (const r of globalRows) {
      counts[r.status] = r.count;
    }
    if (scopedRows) {
      cycleCounts = {
        QUEUED: 0,
        FETCHING: 0,
        REQUEUED: 0,
        COMPLETED: 0,
        FAILED: 0,
      };
      for (const r of scopedRows) {
        cycleCounts[r.status] = r.count;
      }
    }

    const h = healthRows[0];
    if (h?.oldestPendingCreatedAt) {
      const ms = Date.now() - new Date(h.oldestPendingCreatedAt).getTime();
      oldestPendingAgeSec = Math.max(0, Math.floor(ms / 1000));
    }
    if (h?.oldestQueuedCreatedAt) {
      const ms = Date.now() - new Date(h.oldestQueuedCreatedAt).getTime();
      queuedOldestAgeSec = Math.max(0, Math.floor(ms / 1000));
    }
    staleLocksCount = h?.staleLocksCount ?? 0;
    completedLast5m = h?.completedLast5m ?? 0;
    failedLast5m = h?.failedLast5m ?? 0;
    totalWaiters = waiterRows[0]?.count ?? 0;
    dlqOpenCount = dlqRows[0]?.count ?? 0;
    knownDbHosts = hostFacetRows.map((r) => r.host);
  }

  const liveHosts = hostController.getSnapshots();
  const seenHosts = new Set(liveHosts.map((h) => h.host.toLowerCase()));
  const mergedHosts = [
    ...liveHosts,
    ...knownDbHosts
      .filter((h) => !seenHosts.has(h.trim().toLowerCase()))
      .map((host) => ({
        host,
        breakerState: "CLOSED" as const,
        currentConcurrency: runtimeSettings.hostConcurrency,
        inFlight: 0,
        consecutiveSuccesses: 0,
        windowTotal: 0,
        windowFailures: 0,
        failureRatePct: 0,
        pausedUntil: null,
        halfOpenProbeActive: false,
        idleSinceRestart: true,
      })),
  ].sort((a, b) => a.host.localeCompare(b.host));

  const workerEnvEnabled = env.FETCH_WORKER_ENABLED;
  const workerPausedByAdmin = !runtimeSettings.fetchWorkerEnabled;

  return {
    workerEnabled: workerEnvEnabled && !workerPausedByAdmin,
    workerEnvEnabled,
    workerPausedByAdmin,
    submissionsPaused: runtimeSettings.submissionsPaused,
    counts,
    ...(cycleCounts ? { cycleCounts } : {}),
    oldestPendingAgeSec,
    queuedOldestAgeSec,
    staleLocksCount,
    completedLast5m,
    failedLast5m,
    totalWaiters,
    dlqOpenCount,
    maxAttemptsPerWave: runtimeSettings.maxAttemptsPerWave,
    maxRequeueRounds: runtimeSettings.maxRequeueRounds,
    staleLockMs: runtimeSettings.staleLockMs,
    fetchTimeoutMs: runtimeSettings.fetchTimeoutMs,
    siblingConcurrencyCap: 2,
    hosts: mergedHosts,
  };
}

async function failJobAttempt(params: {
  job: typeof schema.fetchJobs.$inferSelect;
  errorMessage: string;
  errorCode: string;
  nonTransient?: boolean;
  /** Reset failure counters when forward section progress was made (e.g. 1/4 -> 2/4). */
  madeProgress?: boolean;
  partStates?: Record<string, FetchJobPartState>;
  loadedParts?: number;
  totalParts?: number | null;
  primarySubmissionId?: string | null;
}): Promise<void> {
  const db = getDb();
  if (!db) return;

  const progressFields = {
    ...(params.partStates !== undefined
      ? { partStates: params.partStates }
      : {}),
    ...(params.loadedParts !== undefined
      ? { loadedParts: params.loadedParts }
      : {}),
    ...(params.totalParts !== undefined
      ? { totalParts: params.totalParts }
      : {}),
    ...(params.primarySubmissionId !== undefined
      ? { primarySubmissionId: params.primarySubmissionId }
      : {}),
  };

  const now = Date.now();
  if (params.nonTransient) {
    await db.transaction(async (tx) => {
      await tx
        .update(schema.fetchJobs)
        .set({
          status: "FAILED",
          lastError: params.errorMessage,
          lastErrorCode: params.errorCode,
          lockedAt: null,
          workerId: null,
          updatedAt: new Date(now),
          ...progressFields,
        })
        .where(eq(schema.fetchJobs.id, params.job.id));

      await archiveFetchJobToDlq(tx, {
        job: params.job,
        errorMessage: params.errorMessage,
        errorCode: params.errorCode,
        failureCategory: classifyDlqFailureCategory({
          nonTransient: true,
          errorCode: params.errorCode,
        }),
        attemptCount: params.job.attemptCount,
        requeueRound: params.job.requeueRound,
        partStates: params.partStates,
        loadedParts: params.loadedParts,
        totalParts: params.totalParts,
      });
    });
    return;
  }

  if (params.madeProgress) {
    await db
      .update(schema.fetchJobs)
      .set({
        status: "REQUEUED",
        attemptCount: 0,
        requeueRound: 0,
        nextRunAt: new Date(now + 5_000),
        lockedAt: null,
        workerId: null,
        lastError: params.errorMessage,
        lastErrorCode: params.errorCode,
        updatedAt: new Date(now),
        ...progressFields,
      })
      .where(eq(schema.fetchJobs.id, params.job.id));
    return;
  }

  const rtLimits = await getRuntimeSettings();
  const nextAttempt = params.job.attemptCount + 1;
  if (nextAttempt < rtLimits.maxAttemptsPerWave) {
    const delayMs = 10_000 * nextAttempt + Math.floor(Math.random() * 5_000);
    await db
      .update(schema.fetchJobs)
      .set({
        status: "QUEUED",
        attemptCount: nextAttempt,
        nextRunAt: new Date(now + delayMs),
        lockedAt: null,
        workerId: null,
        lastError: params.errorMessage,
        lastErrorCode: params.errorCode,
        updatedAt: new Date(now),
        ...progressFields,
      })
      .where(eq(schema.fetchJobs.id, params.job.id));
    return;
  }

  // After wave attempts exhaust, requeue after configured delay (up to maxRequeueRounds).
  const nextRound = params.job.requeueRound + 1;
  if (nextRound <= rtLimits.maxRequeueRounds) {
    const jitterMs = Math.floor(Math.random() * 120_000);
    await db
      .update(schema.fetchJobs)
      .set({
        status: "REQUEUED",
        attemptCount: 0,
        requeueRound: nextRound,
        nextRunAt: new Date(now + rtLimits.fetchRequeueDelayMs + jitterMs),
        lockedAt: null,
        workerId: null,
        lastError: params.errorMessage,
        lastErrorCode: params.errorCode,
        updatedAt: new Date(now),
        ...progressFields,
      })
      .where(eq(schema.fetchJobs.id, params.job.id));
    return;
  }

  await db.transaction(async (tx) => {
    await tx
      .update(schema.fetchJobs)
      .set({
        status: "FAILED",
        attemptCount: nextAttempt,
        lockedAt: null,
        workerId: null,
        lastError: params.errorMessage,
        lastErrorCode: params.errorCode,
        updatedAt: new Date(now),
        ...progressFields,
      })
      .where(eq(schema.fetchJobs.id, params.job.id));

    await archiveFetchJobToDlq(tx, {
      job: params.job,
      errorMessage: params.errorMessage,
      errorCode: params.errorCode,
      failureCategory: classifyDlqFailureCategory({
        nonTransient: false,
        errorCode: params.errorCode,
      }),
      attemptCount: nextAttempt,
      requeueRound: params.job.requeueRound,
      partStates: params.partStates,
      loadedParts: params.loadedParts,
      totalParts: params.totalParts,
    });
  });
}

/**
 * Inserts or updates a partial multi-part scorecard (`isPartial=true, isVerified=false`)
 * so the student immediately sees completed sections while remaining parts load in background.
 * Never writes to `responses`, `histograms`, or auto final-key consensus.
 */
async function upsertPartialSubmission(params: {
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

export async function processSingleFetchJob(
  job: typeof schema.fetchJobs.$inferSelect,
  options?: {
    controller?: HostController;
    fetchImpl?: typeof globalThis.fetch;
  },
): Promise<"completed" | "requeued" | "failed"> {
  const controller = options?.controller ?? hostController;
  const db = getDb();
  if (!db) {
    controller.recordFailure(job.targetHost);
    return "failed";
  }

  const context = await getActiveExamCycleContext(job.examCycleId);
  if (!context) {
    controller.recordSuccess(job.targetHost); // Don't trip host breaker for local config issue.
    await failJobAttempt({
      job,
      errorMessage: "Exam cycle or active parser profile not found.",
      errorCode: "PARSER_NOT_ASSIGNED",
      nonTransient: true,
    });
    return "failed";
  }

  const allowedHosts = [
    ...new Set([
      ...context.allowedHosts,
      ...context.profile.fetch.allowedHosts,
    ]),
  ];
  const runtimeSettings = await getRuntimeSettings();
  applyRuntimeHostConfig(controller, runtimeSettings);
  const timeoutMs = runtimeSettings.fetchTimeoutMs;
  const maxHtmlBytes = runtimeSettings.maxHtmlBytes;
  const devLoopbackHosts =
    env.NODE_ENV !== "production" ? env.DEV_ALLOWED_LOOPBACK_HOSTS : [];

  const partStates: Record<string, FetchJobPartState> = {
    ...(job.partStates ?? {}),
  };
  const initialLoadedCount = Object.keys(partStates).length;
  const partHtmlCache = new Map<string, string>();
  let anyUpstreamFailure = false;
  let lastPartError = "Some sections failed to respond from SSC.";
  let lastPartErrorCode = "UPSTREAM_ERROR";

  const fetchAndCacheSinglePart = async (
    targetUrl: string,
    index: number,
  ): Promise<string | null> => {
    const fetched = await fetchResponseSheetSafely({
      url: targetUrl,
      allowedHosts,
      timeoutMs,
      headers: context.profile.fetch.allowedHeaders,
      encoding: context.profile.fetch.encoding,
      retryCount: 0, // Central queue owns retries & circuit breaking.
      maxBytes: maxHtmlBytes,
      fetchImpl: options?.fetchImpl,
      devLoopbackHosts,
    });

    if (context.profile.multiPart?.enabled) {
      const parsedPart = parseSingleNestedBlockHtml(
        fetched.html,
        context.profile,
        { allowPartialMetadata: true },
      );
      const partCheck = validateSinglePartCompleteness({
        html: fetched.html,
        parsedPart,
      });
      if (!partCheck.complete) {
        lastPartError = partCheck.reason;
        lastPartErrorCode = partCheck.code;
        anyUpstreamFailure = true;
        return null;
      }

      const storedPart = await storeUnstrippedCapture({
        examCycleId: job.examCycleId,
        html: fetched.html,
        reasonTag: `part-${index}`,
        encryptionKeyBase64: env.CAPTURE_ENCRYPTION_KEY,
      });
      const sections = [
        ...new Set(parsedPart.questions.map((q) => q.normalizedSubject)),
      ];
      partStates[targetUrl] = {
        url: targetUrl,
        index,
        storageKey: storedPart.storageKey,
        sha256: storedPart.sha256,
        sections,
        questionCount: parsedPart.questions.length,
        hasMetadata: hasDisplayableMetadata(parsedPart.metadata),
        fetchedAt: new Date().toISOString(),
      };
      partHtmlCache.set(targetUrl, fetched.html);
      await refreshJobLock(job.id);
      return fetched.html;
    }

    partHtmlCache.set(targetUrl, fetched.html);
    await refreshJobLock(job.id);
    return fetched.html;
  };

  const lockHeartbeat = setInterval(() => {
    void refreshJobLock(job.id);
  }, LOCK_HEARTBEAT_INTERVAL_MS);
  lockHeartbeat.unref?.();

  try {
    // Load primary URL HTML from encrypted cache if previously fetched.
    let primaryHtml: string | null = null;
    const cachedPrimary = partStates[job.canonicalUrl];
    if (cachedPrimary) {
      try {
        primaryHtml = await readUnstrippedCapture({
          storageKey: cachedPrimary.storageKey,
          encryptionKeyBase64: env.CAPTURE_ENCRYPTION_KEY,
        });
        partHtmlCache.set(job.canonicalUrl, primaryHtml);
      } catch {
        delete partStates[job.canonicalUrl];
      }
    }

    if (!primaryHtml) {
      primaryHtml = await fetchAndCacheSinglePart(job.canonicalUrl, 0);
      if (!primaryHtml) {
        controller.recordFailure(job.targetHost);
        await failJobAttempt({
          job,
          errorMessage: lastPartError,
          errorCode: lastPartErrorCode,
          partStates,
          loadedParts: Object.keys(partStates).length,
        });
        return "requeued";
      }
    }

    const siblingUrls = extractMultiPartLinks(
      primaryHtml,
      context.profile,
      job.canonicalUrl,
    );
    const expectedUrls = [job.canonicalUrl, ...siblingUrls];
    const totalParts = expectedUrls.length;
    let nextSubmissionId = job.primarySubmissionId;
    let primaryWaiterLoaded = false;
    let cachedPrimaryWaiter: typeof schema.fetchJobWaiters.$inferSelect | null =
      null;
    let publishQueue: Promise<void> = Promise.resolve();
    let lastPublishedLoadedParts = 0;

    const countLoadedParts = () =>
      context.profile.multiPart?.enabled
        ? expectedUrls.filter((u) => Boolean(partStates[u])).length
        : expectedUrls.filter((u) => partHtmlCache.has(u)).length;

    const collectLoadedPages = () => {
      const pages: string[] = [];
      for (const u of expectedUrls) {
        const h = partHtmlCache.get(u);
        if (h) pages.push(h);
      }
      return pages;
    };

    const persistIncrementalProgress = async (
      errorHint: string | null,
    ): Promise<void> => {
      const currentLoaded = countLoadedParts();
      if (currentLoaded <= 0 || currentLoaded >= totalParts) return;

      const pages = collectLoadedPages();
      if (pages.length > 0 && context.profile.multiPart?.enabled) {
        const mergedPartial = parseMultiPartResponseSheets(
          pages,
          context.profile,
          { allowPartialMetadata: true },
        );
        // Only insert/update a partial scorecard once real metadata (name, roll, date, time) is available.
        // Eduquity PART-A alone leaves metadata blank; PART-B..D fill it.
        if (hasDisplayableMetadata(mergedPartial.metadata)) {
          if (!primaryWaiterLoaded) {
            primaryWaiterLoaded = true;
            const [w] = await db
              .select()
              .from(schema.fetchJobWaiters)
              .where(eq(schema.fetchJobWaiters.jobId, job.id))
              .orderBy(schema.fetchJobWaiters.createdAt)
              .limit(1);
            cachedPrimaryWaiter = w ?? null;
          }
          if (cachedPrimaryWaiter) {
            const progress = computePartialProgress({
              loadedQuestions: mergedPartial.questions,
              expectedSectionCounts: context.profile.expectedSectionCounts,
              loadedParts: currentLoaded,
              totalParts,
              jobId: job.id,
              lastError: errorHint,
            });
            nextSubmissionId =
              (await upsertPartialSubmission({
                examCycleId: job.examCycleId,
                jobId: job.id,
                existingSubmissionId: nextSubmissionId,
                parsed: mergedPartial,
                combinedHtml: pages.join("\n"),
                profileId: context.parserProfileId,
                profile: context.profile,
                markingScheme: context.markingScheme,
                partialProgress: progress,
                waiter: cachedPrimaryWaiter,
                sourceUrl: job.canonicalUrl,
              })) ?? nextSubmissionId;
          }
        }
      }

      lastPublishedLoadedParts = currentLoaded;
      await db
        .update(schema.fetchJobs)
        .set({
          partStates,
          loadedParts: currentLoaded,
          totalParts,
          primarySubmissionId: nextSubmissionId,
          lockedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.fetchJobs.id, job.id),
            eq(schema.fetchJobs.status, "FETCHING"),
            eq(schema.fetchJobs.workerId, workerId),
          ),
        );
    };

    const scheduleIncrementalPublish = (errorHint: string | null) => {
      publishQueue = publishQueue
        .then(() => persistIncrementalProgress(errorHint))
        .catch((err) => {
          logger.warn(
            { err, jobId: job.id },
            "Failed to persist incremental partial scorecard checkpoint",
          );
        });
      return publishQueue;
    };

    // Checkpoint PART-A immediately so waiting cards show accurate 1/4 progress right away.
    if (totalParts > 1 && countLoadedParts() < totalParts) {
      await scheduleIncrementalPublish(null);
    }

    // Fetch missing sibling parts with bounded concurrency (max 2 parallel when healthy, 1 when degraded)
    // and publish partial scorecards immediately as each metadata-bearing part finishes.
    if (siblingUrls.length > 0) {
      const pendingSiblings: Array<{ partUrl: string; idx: number }> = [];
      for (let idx = 1; idx < expectedUrls.length; idx++) {
        const partUrl = expectedUrls[idx];
        if (!partUrl) continue;

        const cachedPart = partStates[partUrl];
        if (cachedPart) {
          try {
            const html = await readUnstrippedCapture({
              storageKey: cachedPart.storageKey,
              encryptionKeyBase64: env.CAPTURE_ENCRYPTION_KEY,
            });
            partHtmlCache.set(partUrl, html);
            continue;
          } catch {
            delete partStates[partUrl];
          }
        }
        pendingSiblings.push({ partUrl, idx });
      }

      if (pendingSiblings.length > 0) {
        const hostSnap = controller.getHostState(job.targetHost);
        const workerCount = computeSiblingConcurrency({
          breakerState: hostSnap.breakerState,
          currentConcurrency: hostSnap.currentConcurrency,
          remainingCount: pendingSiblings.length,
        });
        let cursor = 0;
        let ssrfErr: SsrfBlockedError | null = null;

        const runSiblingWorker = async () => {
          while (!ssrfErr) {
            const item = pendingSiblings[cursor];
            cursor += 1;
            if (!item) return;

            try {
              const html = await fetchAndCacheSinglePart(
                item.partUrl,
                item.idx,
              );
              if (html && countLoadedParts() < totalParts) {
                await scheduleIncrementalPublish(null);
              }
            } catch (err) {
              if (err instanceof SsrfBlockedError) {
                ssrfErr = err;
                return;
              }
              anyUpstreamFailure = true;
              const classified = classifyUpstreamFetchError(err, timeoutMs);
              lastPartError = classified.message;
              lastPartErrorCode = classified.code;
            }
          }
        };

        await Promise.all(
          Array.from({ length: workerCount }, () => runSiblingWorker()),
        );
        await publishQueue;

        if (ssrfErr) {
          throw ssrfErr;
        }
      }
    }

    const loadedHtmlPages = collectLoadedPages();
    const loadedParts = countLoadedParts();
    const madeProgress = loadedParts > initialLoadedCount;

    // If some multi-part sections are still missing, ensure latest partial progress is saved & requeue.
    if (loadedParts < totalParts) {
      if (loadedParts > 0 && lastPublishedLoadedParts < loadedParts) {
        await scheduleIncrementalPublish(lastPartError);
      }
      await publishQueue;

      if (anyUpstreamFailure) {
        controller.recordFailure(job.targetHost);
      } else {
        controller.recordSuccess(job.targetHost);
      }

      await failJobAttempt({
        job,
        errorMessage: `Loaded ${loadedParts}/${totalParts} sections. Waiting to retry missing sections: ${lastPartError}`,
        errorCode: lastPartErrorCode,
        madeProgress,
        partStates,
        loadedParts,
        totalParts,
        primarySubmissionId: nextSubmissionId,
      });
      return "requeued";
    }

    // ALL expected parts are cached — run full multi-part parse & strict completeness gate.
    const parsed =
      loadedHtmlPages.length > 1
        ? parseMultiPartResponseSheets(loadedHtmlPages, context.profile)
        : dispatchParseStrategy(primaryHtml, context.profile);

    const completeness = validateFetchedSheetCompleteness({
      htmlPages: loadedHtmlPages,
      parsed,
      profile: context.profile,
    });
    if (!completeness.complete) {
      controller.recordFailure(job.targetHost);
      await failJobAttempt({
        job,
        errorMessage: completeness.reason,
        errorCode: completeness.code,
        partStates,
        loadedParts,
        totalParts,
        primarySubmissionId: nextSubmissionId,
      });
      return "requeued";
    }

    const combinedHtml = loadedHtmlPages.join("\n");
    const stored = await storeUnstrippedCapture({
      examCycleId: job.examCycleId,
      html: combinedHtml,
      reasonTag: "verified-sheet",
      encryptionKeyBase64: env.CAPTURE_ENCRYPTION_KEY,
    });

    const waiters = await db
      .select()
      .from(schema.fetchJobWaiters)
      .where(eq(schema.fetchJobWaiters.jobId, job.id))
      .orderBy(schema.fetchJobWaiters.createdAt);

    let primarySubmissionId: string | null = null;
    for (const [idx, waiter] of waiters.entries()) {
      const outcome = await persistParsedSubmission({
        examCycleId: job.examCycleId,
        parsed,
        rawHtml: combinedHtml,
        rawHtmlStorageKey: stored.storageKey,
        rawHtmlSha256: stored.sha256,
        profileId: context.parserProfileId,
        profileVersion: context.parserProfileVersion,
        profile: context.profile,
        markingScheme: context.markingScheme,
        verticalCategory: waiter.verticalCategory,
        horizontalCategory: waiter.horizontalCategory,
        gender: waiter.gender,
        regionCode: (waiter.regionCode as RegionCode | null) ?? null,
        paperLanguage: waiter.paperLanguage,
        passwordHash: waiter.passwordHash,
        extraFields: waiter.extraFields,
        sourceType: "URL",
        sourceUrl: job.canonicalUrl,
        isVerified: true,
        skipDuplicateCheckForSameDigest: idx > 0,
        upgradeSubmissionId: idx === 0 ? nextSubmissionId : null,
      });

      if (idx === 0) primarySubmissionId = outcome.submissionId;
      if (outcome.submissionId) {
        await db
          .update(schema.fetchJobWaiters)
          .set({ submissionId: outcome.submissionId })
          .where(eq(schema.fetchJobWaiters.id, waiter.id));
      }
    }

    controller.recordSuccess(job.targetHost);
    await db
      .update(schema.fetchJobs)
      .set({
        status: "COMPLETED",
        rawHtmlStorageKey: stored.storageKey,
        rawHtmlSha256: stored.sha256,
        partStates,
        loadedParts,
        totalParts,
        primarySubmissionId,
        lockedAt: null,
        workerId: null,
        lastError: null,
        lastErrorCode: null,
        completedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(schema.fetchJobs.id, job.id));

    return "completed";
  } catch (err) {
    if (err instanceof SsrfBlockedError) {
      controller.recordSuccess(job.targetHost);
      await failJobAttempt({
        job,
        errorMessage: err.message,
        errorCode: err.code,
        nonTransient: true,
        partStates,
        loadedParts: Object.keys(partStates).length,
      });
      return "failed";
    }

    controller.recordFailure(job.targetHost);
    const classified = classifyUpstreamFetchError(err, timeoutMs);
    await failJobAttempt({
      job,
      errorMessage: classified.message,
      errorCode: classified.code,
      partStates,
      loadedParts: Object.keys(partStates).length,
    });
    return "requeued";
  } finally {
    clearInterval(lockHeartbeat);
  }
}

async function claimNextJobForHost(
  targetHost: string,
): Promise<typeof schema.fetchJobs.$inferSelect | null> {
  const db = getDb();
  if (!db) return null;

  const claimed = await db.execute(sql`
    WITH next_job AS (
      SELECT id
      FROM fetch_jobs
      WHERE target_host = ${targetHost}
        AND status IN ('QUEUED', 'REQUEUED')
        AND next_run_at <= NOW()
      ORDER BY next_run_at ASC, created_at ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    UPDATE fetch_jobs f
    SET status = 'FETCHING',
        locked_at = NOW(),
        worker_id = ${workerId},
        updated_at = NOW()
    FROM next_job
    WHERE f.id = next_job.id
    RETURNING f.*
  `);

  const row = Array.from(claimed)[0] as Record<string, unknown> | undefined;
  if (!row) return null;

  return {
    id: row.id as string,
    examCycleId: row.exam_cycle_id as string,
    canonicalUrl: row.canonical_url as string,
    canonicalUrlHash: row.canonical_url_hash as string,
    targetHost: row.target_host as string,
    status: row.status as FetchJobStatus,
    attemptCount: Number(row.attempt_count ?? 0),
    requeueRound: Number(row.requeue_round ?? 0),
    nextRunAt: new Date(row.next_run_at as string | Date),
    lockedAt: row.locked_at ? new Date(row.locked_at as string | Date) : null,
    workerId: (row.worker_id as string | null) ?? null,
    lastError: (row.last_error as string | null) ?? null,
    lastErrorCode: (row.last_error_code as string | null) ?? null,
    rawHtmlStorageKey: (row.raw_html_storage_key as string | null) ?? null,
    rawHtmlSha256: (row.raw_html_sha256 as string | null) ?? null,
    partStates:
      (row.part_states as Record<string, FetchJobPartState> | null) ?? {},
    totalParts:
      row.total_parts !== null && row.total_parts !== undefined
        ? Number(row.total_parts)
        : null,
    loadedParts: Number(row.loaded_parts ?? 0),
    primarySubmissionId: (row.primary_submission_id as string | null) ?? null,
    createdAt: new Date(row.created_at as string | Date),
    updatedAt: new Date(row.updated_at as string | Date),
    completedAt: row.completed_at
      ? new Date(row.completed_at as string | Date)
      : null,
  };
}

async function recoverStaleLocks(staleLockMs: number): Promise<void> {
  const db = getDb();
  if (!db) return;
  const cutoff = new Date(Date.now() - staleLockMs);
  await db
    .update(schema.fetchJobs)
    .set({
      status: "QUEUED",
      lockedAt: null,
      workerId: null,
      nextRunAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.fetchJobs.status, "FETCHING"),
        sql`${schema.fetchJobs.lockedAt} < ${cutoff.toISOString()}::timestamptz`,
      ),
    );
}

async function drainTick(): Promise<void> {
  if (workerStopped || workerRunning) return;
  recordWorkerHeartbeat();
  const db = getDb();
  if (!db) return;

  workerRunning = true;
  try {
    const runtimeSettings = await getRuntimeSettings();
    applyRuntimeHostConfig(hostController, runtimeSettings);
    await recoverStaleLocks(runtimeSettings.staleLockMs);

    if (!runtimeSettings.fetchWorkerEnabled) {
      return;
    }

    const hostRows = await db.execute(sql`
      SELECT DISTINCT target_host
      FROM fetch_jobs
      WHERE status IN ('QUEUED', 'REQUEUED')
        AND next_run_at <= NOW()
    `);

    const hosts = (Array.from(hostRows) as Array<{ target_host: string }>).map(
      (r) => r.target_host,
    );

    const tasks: Promise<void>[] = [];
    for (const host of hosts) {
      if (workerStopped) break;
      while (!workerStopped && hostController.tryAcquire(host)) {
        const job = await claimNextJobForHost(host);
        if (!job) {
          // No claimable row left for this host; release unused slot without skewing metrics.
          hostController.releaseUnused(host);
          break;
        }
        inFlightJobIds.add(job.id);
        tasks.push(
          processSingleFetchJob(job)
            .then(() => undefined)
            .catch((err) => {
              logger.error({ err, jobId: job.id }, "Fetch worker job error");
            })
            .finally(() => {
              inFlightJobIds.delete(job.id);
            }),
        );
      }
    }

    if (tasks.length > 0) {
      await Promise.allSettled(tasks);
    }
  } catch (err) {
    logger.error({ err }, "Fetch worker drain tick failed");
  } finally {
    workerRunning = false;
    scheduleNextTick(WORKER_POLL_MS);
  }
}

function launchDrainTick(): void {
  if (workerStopped || workerRunning) return;
  const p = drainTick().finally(() => {
    if (activeDrainPromise === p) activeDrainPromise = null;
  });
  activeDrainPromise = p;
}

function scheduleNextTick(delayMs: number): void {
  if (workerStopped) return;
  if (workerTimer) clearTimeout(workerTimer);
  workerTimer = setTimeout(() => {
    launchDrainTick();
  }, delayMs);
}

export function wakeFetchWorker(): void {
  if (workerStopped) return;
  if (workerTimer) clearTimeout(workerTimer);
  workerTimer = setTimeout(() => {
    launchDrainTick();
  }, 50);
}

async function releaseOwnedWorkerLocks(): Promise<number> {
  const db = getDb();
  if (!db) return 0;
  try {
    const released = await db
      .update(schema.fetchJobs)
      .set({
        status: "QUEUED",
        lockedAt: null,
        workerId: null,
        nextRunAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.fetchJobs.status, "FETCHING"),
          eq(schema.fetchJobs.workerId, workerId),
        ),
      )
      .returning({ id: schema.fetchJobs.id });
    return released.length;
  } catch (err) {
    logger.error({ err, workerId }, "Failed to release worker locks on exit");
    return 0;
  }
}

/**
 * Serverless-safe single-pass fetch queue drainer (used by POST /api/internal/cron/*).
 * Claims and awaits up to `maxJobs` queued jobs within `timeBudgetMs`, releasing any
 * owned locks on exit so ephemeral hosts (e.g. AWS Amplify SSR) never strand rows.
 */
export async function runFetchWorkerDrainBatch(options?: {
  maxJobs?: number;
  timeBudgetMs?: number;
}): Promise<{
  enabled: boolean;
  processed: number;
  completed: number;
  requeued: number;
  failed: number;
  timedOut: boolean;
}> {
  const maxJobs = Math.min(25, Math.max(1, options?.maxJobs ?? 8));
  const timeBudgetMs = Math.min(
    55_000,
    Math.max(1_000, options?.timeBudgetMs ?? 30_000),
  );
  const deadlineMs = Date.now() + timeBudgetMs;

  recordWorkerHeartbeat();
  const db = getDb();
  if (!db) {
    return {
      enabled: false,
      processed: 0,
      completed: 0,
      requeued: 0,
      failed: 0,
      timedOut: false,
    };
  }

  const runtimeSettings = await getRuntimeSettings();
  applyRuntimeHostConfig(hostController, runtimeSettings);
  await recoverStaleLocks(runtimeSettings.staleLockMs);

  if (!runtimeSettings.fetchWorkerEnabled) {
    return {
      enabled: false,
      processed: 0,
      completed: 0,
      requeued: 0,
      failed: 0,
      timedOut: false,
    };
  }

  let processed = 0;
  let completed = 0;
  let requeued = 0;
  let failed = 0;
  let timedOut = false;

  try {
    const hostRows = await db.execute(sql`
      SELECT DISTINCT target_host
      FROM fetch_jobs
      WHERE status IN ('QUEUED', 'REQUEUED')
        AND next_run_at <= NOW()
    `);
    const hosts = (Array.from(hostRows) as Array<{ target_host: string }>).map(
      (r) => r.target_host,
    );

    for (const host of hosts) {
      while (processed < maxJobs) {
        if (Date.now() >= deadlineMs) {
          timedOut = true;
          break;
        }
        if (!hostController.tryAcquire(host)) break;
        const job = await claimNextJobForHost(host);
        if (!job) {
          hostController.releaseUnused(host);
          break;
        }
        processed++;
        inFlightJobIds.add(job.id);
        try {
          const outcome = await processSingleFetchJob(job);
          if (outcome === "completed") completed++;
          else if (outcome === "requeued") requeued++;
          else failed++;
        } catch (err) {
          failed++;
          logger.error({ err, jobId: job.id }, "Cron fetch job error");
        } finally {
          inFlightJobIds.delete(job.id);
        }
      }
      if (processed >= maxJobs || timedOut) break;
    }
  } finally {
    await releaseOwnedWorkerLocks();
  }

  return { enabled: true, processed, completed, requeued, failed, timedOut };
}

export function startFetchWorker(): (drainTimeoutMs?: number) => Promise<void> {
  if (!env.FETCH_WORKER_ENABLED || !getDb()) {
    logger.info("Polite SSC fetch worker disabled (no DB or env flag)");
    return async () => undefined;
  }

  if (!env.CAPTURE_ENCRYPTION_KEY) {
    logger.warn(
      "CAPTURE_ENCRYPTION_KEY is unset; fetched raw HTML copies are stored unencrypted on disk (set a 32-byte base64 key in production)",
    );
  }

  workerStopped = false;
  recordWorkerHeartbeat();
  logger.info(
    {
      workerId,
      initialConcurrency: env.FETCH_INITIAL_CONCURRENCY,
      maxConcurrency: env.FETCH_MAX_CONCURRENCY,
      timeoutMs: env.FETCH_TIMEOUT_MS,
    },
    "Polite SSC fetch worker started",
  );
  scheduleNextTick(200);

  return async (drainTimeoutMs = 15_000) => {
    workerStopped = true;
    if (workerTimer) {
      clearTimeout(workerTimer);
      workerTimer = null;
    }

    if (activeDrainPromise) {
      await Promise.race([
        activeDrainPromise,
        new Promise<void>((resolve) => setTimeout(resolve, drainTimeoutMs)),
      ]);
    }

    const releasedCount = await releaseOwnedWorkerLocks();
    if (releasedCount > 0 || inFlightJobIds.size > 0) {
      logger.info(
        {
          workerId,
          releasedLocks: releasedCount,
          unfinishedInFlight: inFlightJobIds.size,
        },
        "Released unfinished fetch job locks back to QUEUED on shutdown",
      );
    }
  };
}
