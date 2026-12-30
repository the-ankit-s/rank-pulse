import type { FetchJobPartState, RegionCode } from "@repo/shared";
import { env } from "../../env";
import { and, eq, getDb, schema } from "../../lib/infra/db";
import { computeCandidateKey } from "../../lib/security/candidate-key";
import { getRuntimeSettings } from "../../lib/settings/runtime-settings";
import {
  readUnstrippedCapture,
  storeUnstrippedCapture,
} from "../../lib/storage/capture-storage";
import { logger } from "../../logger";
import {
  extractMultiPartLinks,
  parseMultiPartResponseSheets,
  parseSingleNestedBlockHtml,
} from "../../parser";
import { getActiveExamCycleContext } from "../../parser/profile-cache";
import { dispatchParseStrategy } from "../../parser/strategies/registry";
import {
  validateFetchedSheetCompleteness,
  validateSinglePartCompleteness,
} from "../fetch/completeness";
import {
  classifyUpstreamFetchError,
  fetchResponseSheetSafely,
} from "../fetch/fetcher";
import type { HostController } from "../fetch/host-controller";
import { SsrfBlockedError } from "../fetch/ssrf";
import {
  archiveFetchJobToDlq,
  classifyDlqFailureCategory,
} from "../queue/dead-letter-admin";
import { checkExamIdentityMatch } from "../scoring/exam-identity";
import {
  applyRuntimeHostConfig,
  hostController,
  LOCK_HEARTBEAT_INTERVAL_MS,
  refreshJobLock,
  workerId,
} from "./controller";
import { persistParsedSubmission, upsertPartialSubmission } from "./persist";
import {
  computePartialProgress,
  computeSiblingConcurrency,
  hasDisplayableMetadata,
} from "./progress";

export async function failJobAttempt(params: {
  job: typeof schema.fetchJobs.$inferSelect;
  errorMessage: string;
  errorCode: string;
  nonTransient?: boolean;
  /** Skips creating an admin DLQ record (e.g. caller-side CANDIDATE_MISMATCH rejections). */
  skipDlq?: boolean;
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

      if (!params.skipDlq) {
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
      }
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
            const partialCandidateKey = mergedPartial.metadata.rollNumber
              ? computeCandidateKey(mergedPartial.metadata.rollNumber)
              : null;
            const waiterMatchesOwner =
              !cachedPrimaryWaiter.expectedCandidateKey ||
              (partialCandidateKey !== null &&
                partialCandidateKey ===
                  cachedPrimaryWaiter.expectedCandidateKey);
            if (waiterMatchesOwner) {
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

    const identityCheck = checkExamIdentityMatch({
      cycleSlug: context.slug,
      cycleName: context.name,
      url: job.canonicalUrl,
      examSubject: parsed.metadata.examSubject,
      examMatch: context.profile.integrity?.examMatch,
    });
    if (!identityCheck.ok) {
      controller.recordSuccess(job.targetHost);
      await failJobAttempt({
        job,
        errorMessage: identityCheck.reason,
        errorCode: identityCheck.code,
        nonTransient: true,
        skipDlq: true,
        partStates,
        loadedParts,
        totalParts,
      });
      return "failed";
    }

    const waiters = await db
      .select()
      .from(schema.fetchJobWaiters)
      .where(eq(schema.fetchJobWaiters.jobId, job.id))
      .orderBy(schema.fetchJobWaiters.createdAt);

    // Strictly bind refresh-final-key waiters to their expected candidateKey before
    // storing captures, persisting submissions, recording key-sync votes, or touching primarySubmissionId.
    const actualCandidateKey = computeCandidateKey(parsed.metadata.rollNumber);
    const eligibleWaiters = waiters.filter(
      (w) =>
        !w.expectedCandidateKey ||
        w.expectedCandidateKey === actualCandidateKey,
    );
    const mismatchedWaiters = waiters.filter(
      (w) =>
        w.expectedCandidateKey !== null &&
        w.expectedCandidateKey !== actualCandidateKey,
    );

    if (eligibleWaiters.length === 0 && mismatchedWaiters.length > 0) {
      controller.recordSuccess(job.targetHost);
      await failJobAttempt({
        job,
        errorMessage:
          "The pasted URL belongs to a different candidate than this scorecard.",
        errorCode: "CANDIDATE_MISMATCH",
        nonTransient: true,
        skipDlq: true,
        partStates,
        loadedParts,
        totalParts,
      });
      return "failed";
    }

    const combinedHtml = loadedHtmlPages.join("\n");
    const stored = await storeUnstrippedCapture({
      examCycleId: job.examCycleId,
      html: combinedHtml,
      reasonTag: "verified-sheet",
      encryptionKeyBase64: env.CAPTURE_ENCRYPTION_KEY,
    });

    let primarySubmissionId: string | null = null;
    for (const [idx, waiter] of eligibleWaiters.entries()) {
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
        userId: waiter.userId ?? null,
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
