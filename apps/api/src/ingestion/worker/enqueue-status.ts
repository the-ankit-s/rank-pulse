import type {
  FetchJobStatus,
  FetchJobStatusResponse,
  FetchQueueAdminStatus,
  SubmissionOutcome,
} from "@repo/shared";
import { env } from "../../env";
import { and, eq, getDb, inArray, schema, sql } from "../../lib/infra/db";
import { computeCandidateKey } from "../../lib/security/candidate-key";
import { hashPasswordArgon2id } from "../../lib/security/password";
import { getRuntimeSettings } from "../../lib/settings/runtime-settings";
import {
  readUnstrippedCapture,
  sha256Hex,
} from "../../lib/storage/capture-storage";
import { logger } from "../../logger";
import { parseMultiPartResponseSheets } from "../../parser";
import { getActiveExamCycleContext } from "../../parser/profile-cache";
import { canonicalizeSheetUrl } from "../fetch/url-canonical";
import {
  checkExamIdentityMatch,
  findMatchingActiveCycle,
  type SuggestedExamCycle,
} from "../scoring/exam-identity";
import { hostController, requestWakeWorker } from "./controller";
import { persistParsedSubmission } from "./persist";
import {
  buildStatusMessage,
  type EnqueueMeta,
  estimateWaitSeconds,
} from "./progress";

export async function enqueueUrlFetchJob(meta: EnqueueMeta): Promise<
  | { kind: "completed_local"; outcome: SubmissionOutcome }
  | {
      kind: "rejected";
      status: 403 | 422;
      code: "CANDIDATE_MISMATCH" | "EXAM_MISMATCH";
      error: string;
      suggestedCycle?: SuggestedExamCycle | null;
    }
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
        const identityCheck = checkExamIdentityMatch({
          cycleSlug: context.slug,
          cycleName: context.name,
          url: existing.canonicalUrl,
          examSubject: parsed.metadata.examSubject,
          examMatch: context.profile.integrity?.examMatch,
        });
        if (!identityCheck.ok) {
          const suggestedCycle = await findMatchingActiveCycle(
            identityCheck.detectedFamily,
            meta.examCycleId,
          );
          return {
            kind: "rejected",
            status: 422,
            code: identityCheck.code,
            error: identityCheck.reason,
            suggestedCycle,
          };
        }
        if (
          meta.expectedCandidateKey &&
          computeCandidateKey(parsed.metadata.rollNumber) !==
            meta.expectedCandidateKey
        ) {
          return {
            kind: "rejected",
            status: 403,
            code: "CANDIDATE_MISMATCH",
            error:
              "This URL belongs to a different candidate than this scorecard.",
          };
        }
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
          userId: meta.userId ?? null,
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
    // Reject refresh-final-key requests targeting another candidate's existing job before mutating the queue.
    if (meta.expectedCandidateKey) {
      if (existing.primarySubmissionId) {
        const [existingSub] = await db
          .select({ candidateKey: schema.submissions.candidateKey })
          .from(schema.submissions)
          .where(eq(schema.submissions.id, existing.primarySubmissionId))
          .limit(1);
        if (
          existingSub &&
          existingSub.candidateKey !== meta.expectedCandidateKey
        ) {
          return {
            kind: "rejected",
            status: 403,
            code: "CANDIDATE_MISMATCH",
            error:
              "This URL belongs to a different candidate than this scorecard.",
          };
        }
      }
      if (
        existing.status === "QUEUED" ||
        existing.status === "FETCHING" ||
        existing.status === "REQUEUED"
      ) {
        const existingWaiters = await db
          .select({
            expectedCandidateKey: schema.fetchJobWaiters.expectedCandidateKey,
          })
          .from(schema.fetchJobWaiters)
          .where(eq(schema.fetchJobWaiters.jobId, existing.id));
        const hasConflictingOwner = existingWaiters.some(
          (w) =>
            w.expectedCandidateKey !== null &&
            w.expectedCandidateKey !== meta.expectedCandidateKey,
        );
        if (hasConflictingOwner) {
          return {
            kind: "rejected",
            status: 403,
            code: "CANDIDATE_MISMATCH",
            error:
              "This URL is already queued for a different candidate than this scorecard.",
          };
        }
      }
    }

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
    expectedCandidateKey: meta.expectedCandidateKey ?? null,
    refreshSubmissionId: meta.refreshSubmissionId ?? null,
    userId: meta.userId ?? null,
  });

  const position = await getQueuePosition(jobId, targetHost);
  const hostState = hostController.getHostState(targetHost);
  requestWakeWorker();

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
  if (job.primarySubmissionId) {
    const [sub] = await db
      .select({
        isQuarantined: schema.submissions.isQuarantined,
        isPartial: schema.submissions.isPartial,
      })
      .from(schema.submissions)
      .where(eq(schema.submissions.id, job.primarySubmissionId))
      .limit(1);
    isQuarantined = sub?.isQuarantined ?? false;
    isPartial = sub?.isPartial ?? false;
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
