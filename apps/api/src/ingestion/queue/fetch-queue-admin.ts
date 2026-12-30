import type {
  FetchJobPartState,
  FetchQueueBulkRetryInput,
  FetchQueueBulkRetryResult,
  FetchQueueJobAuditRow,
  FetchQueueJobDetailResponse,
  FetchQueueJobRow,
  FetchQueueJobsQuery,
  FetchQueueJobsResponse,
  FetchQueuePartSummary,
  FetchQueueWaiterSummary,
} from "@repo/shared";
import {
  and,
  asc,
  desc,
  eq,
  getDb,
  ilike,
  inArray,
  or,
  schema,
  sql,
} from "../../lib/infra/db";
import { getRuntimeSettings } from "../../lib/settings/runtime-settings";
import { hostController } from "../worker/controller";
import { wakeFetchWorker } from "../worker/runner";
import { archiveFetchJobToDlq } from "./dead-letter-admin";

const BULK_RETRY_CAP = 200;

import type { ActorInfo } from "./types";

export function buildSafePartSummary(
  partStates: Record<string, FetchJobPartState> | null | undefined,
): FetchQueuePartSummary[] {
  if (!partStates) return [];
  return Object.values(partStates)
    .map((p) => ({
      index: p.index,
      sections: p.sections,
      questionCount: p.questionCount,
      hasMetadata: p.hasMetadata,
      fetchedAt: p.fetchedAt,
    }))
    .sort((a, b) => a.index - b.index);
}

export function toJobRow(
  row: {
    id: string;
    examCycleId: string;
    examCycleName: string | null;
    canonicalUrl: string;
    targetHost: string;
    status: "QUEUED" | "FETCHING" | "REQUEUED" | "COMPLETED" | "FAILED";
    attemptCount: number;
    requeueRound: number;
    nextRunAt: Date;
    lockedAt: Date | null;
    workerId: string | null;
    lastError: string | null;
    lastErrorCode: string | null;
    primarySubmissionId: string | null;
    rawHtmlSha256: string | null;
    loadedParts: number;
    totalParts: number | null;
    partStates?: Record<string, FetchJobPartState> | null;
    createdAt: Date;
    updatedAt: Date;
    completedAt: Date | null;
    waiterCount: number;
  },
  nowMs: number,
  staleLockMs: number,
): FetchQueueJobRow {
  const loadedParts = Number(row.loadedParts ?? 0);
  const totalParts = row.totalParts !== null ? Number(row.totalParts) : null;
  const isStaleLock =
    row.status === "FETCHING" &&
    row.lockedAt !== null &&
    nowMs - row.lockedAt.getTime() >= staleLockMs;
  const awaitingMetadata =
    row.status !== "COMPLETED" &&
    loadedParts > 0 &&
    totalParts !== null &&
    totalParts > 1 &&
    !row.primarySubmissionId;
  return {
    id: row.id,
    examCycleId: row.examCycleId,
    examCycleName: row.examCycleName,
    canonicalUrl: row.canonicalUrl,
    targetHost: row.targetHost,
    status: row.status,
    attemptCount: row.attemptCount,
    requeueRound: row.requeueRound,
    nextRunAt: row.nextRunAt.toISOString(),
    lockedAt: row.lockedAt ? row.lockedAt.toISOString() : null,
    workerId: row.workerId,
    lastError: row.lastError,
    lastErrorCode: row.lastErrorCode,
    primarySubmissionId: row.primarySubmissionId,
    rawHtmlSha256: row.rawHtmlSha256,
    loadedParts,
    totalParts,
    awaitingMetadata,
    ...(row.partStates !== undefined
      ? { partSummary: buildSafePartSummary(row.partStates) }
      : {}),
    waiterCount: Number(row.waiterCount ?? 0),
    isStaleLock,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
  };
}

export async function listFetchQueueJobs(
  query: FetchQueueJobsQuery,
): Promise<FetchQueueJobsResponse> {
  const db = getDb();
  if (!db) {
    throw new Error("Database is not configured");
  }

  const conditions = [];
  if (query.examCycleId !== "all") {
    conditions.push(eq(schema.fetchJobs.examCycleId, query.examCycleId));
  }
  if (query.status === "ACTIVE") {
    conditions.push(
      inArray(schema.fetchJobs.status, ["QUEUED", "FETCHING", "REQUEUED"]),
    );
  } else if (query.status !== "ALL") {
    conditions.push(eq(schema.fetchJobs.status, query.status));
  }
  if (query.targetHost && query.targetHost !== "all") {
    conditions.push(eq(schema.fetchJobs.targetHost, query.targetHost));
  }
  if (query.errorCode && query.errorCode !== "all") {
    conditions.push(eq(schema.fetchJobs.lastErrorCode, query.errorCode));
  }
  if (query.q && query.q.trim().length > 0) {
    const pattern = `%${query.q.trim()}%`;
    conditions.push(
      or(
        sql`${schema.fetchJobs.id}::text ilike ${pattern}`,
        ilike(schema.fetchJobs.canonicalUrl, pattern),
        ilike(schema.fetchJobs.lastError, pattern),
        ilike(schema.fetchJobs.lastErrorCode, pattern),
        ilike(schema.fetchJobs.workerId, pattern),
        ilike(schema.fetchJobs.targetHost, pattern),
      ),
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const orderByClause =
    query.sort === "oldest"
      ? [asc(schema.fetchJobs.createdAt), asc(schema.fetchJobs.id)]
      : query.sort === "next_run"
        ? [asc(schema.fetchJobs.nextRunAt), asc(schema.fetchJobs.id)]
        : query.sort === "attempts_desc"
          ? [
              desc(schema.fetchJobs.requeueRound),
              desc(schema.fetchJobs.attemptCount),
              desc(schema.fetchJobs.updatedAt),
            ]
          : [desc(schema.fetchJobs.createdAt), desc(schema.fetchJobs.id)];

  const facetScope =
    query.examCycleId !== "all"
      ? eq(schema.fetchJobs.examCycleId, query.examCycleId)
      : undefined;

  const [rows, totalRows, hostFacetRows, errorFacetRows] = await Promise.all([
    db
      .select({
        id: schema.fetchJobs.id,
        examCycleId: schema.fetchJobs.examCycleId,
        examCycleName: schema.examCycles.name,
        canonicalUrl: schema.fetchJobs.canonicalUrl,
        targetHost: schema.fetchJobs.targetHost,
        status: schema.fetchJobs.status,
        attemptCount: schema.fetchJobs.attemptCount,
        requeueRound: schema.fetchJobs.requeueRound,
        nextRunAt: schema.fetchJobs.nextRunAt,
        lockedAt: schema.fetchJobs.lockedAt,
        workerId: schema.fetchJobs.workerId,
        lastError: schema.fetchJobs.lastError,
        lastErrorCode: schema.fetchJobs.lastErrorCode,
        primarySubmissionId: schema.fetchJobs.primarySubmissionId,
        rawHtmlSha256: schema.fetchJobs.rawHtmlSha256,
        loadedParts: schema.fetchJobs.loadedParts,
        totalParts: schema.fetchJobs.totalParts,
        createdAt: schema.fetchJobs.createdAt,
        updatedAt: schema.fetchJobs.updatedAt,
        completedAt: schema.fetchJobs.completedAt,
        waiterCount: sql<number>`(select count(*)::int from fetch_job_waiters w where w.job_id = ${schema.fetchJobs.id})`,
      })
      .from(schema.fetchJobs)
      .leftJoin(
        schema.examCycles,
        eq(schema.fetchJobs.examCycleId, schema.examCycles.id),
      )
      .where(whereClause)
      .orderBy(...orderByClause)
      .limit(query.limit)
      .offset(query.offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.fetchJobs)
      .where(whereClause),
    db
      .selectDistinct({ host: schema.fetchJobs.targetHost })
      .from(schema.fetchJobs)
      .where(facetScope)
      .orderBy(schema.fetchJobs.targetHost)
      .limit(50),
    db
      .selectDistinct({ errorCode: schema.fetchJobs.lastErrorCode })
      .from(schema.fetchJobs)
      .where(
        and(
          sql`${schema.fetchJobs.lastErrorCode} is not null`,
          ...(facetScope ? [facetScope] : []),
        ),
      )
      .orderBy(schema.fetchJobs.lastErrorCode)
      .limit(50),
  ]);

  const nowMs = Date.now();
  const { staleLockMs } = await getRuntimeSettings();
  return {
    jobs: rows.map((r) => toJobRow(r, nowMs, staleLockMs)),
    total: totalRows[0]?.count ?? 0,
    limit: query.limit,
    offset: query.offset,
    facets: {
      hosts: hostFacetRows.map((h) => h.host),
      errorCodes: errorFacetRows
        .map((e) => e.errorCode)
        .filter((v): v is string => typeof v === "string" && v.length > 0),
    },
  };
}

export async function getFetchQueueJobDetail(
  jobId: string,
): Promise<FetchQueueJobDetailResponse | null> {
  const db = getDb();
  if (!db) {
    throw new Error("Database is not configured");
  }

  const [row] = await db
    .select({
      id: schema.fetchJobs.id,
      examCycleId: schema.fetchJobs.examCycleId,
      examCycleName: schema.examCycles.name,
      canonicalUrl: schema.fetchJobs.canonicalUrl,
      targetHost: schema.fetchJobs.targetHost,
      status: schema.fetchJobs.status,
      attemptCount: schema.fetchJobs.attemptCount,
      requeueRound: schema.fetchJobs.requeueRound,
      nextRunAt: schema.fetchJobs.nextRunAt,
      lockedAt: schema.fetchJobs.lockedAt,
      workerId: schema.fetchJobs.workerId,
      lastError: schema.fetchJobs.lastError,
      lastErrorCode: schema.fetchJobs.lastErrorCode,
      primarySubmissionId: schema.fetchJobs.primarySubmissionId,
      rawHtmlSha256: schema.fetchJobs.rawHtmlSha256,
      loadedParts: schema.fetchJobs.loadedParts,
      totalParts: schema.fetchJobs.totalParts,
      partStates: schema.fetchJobs.partStates,
      createdAt: schema.fetchJobs.createdAt,
      updatedAt: schema.fetchJobs.updatedAt,
      completedAt: schema.fetchJobs.completedAt,
      waiterCount: sql<number>`(select count(*)::int from fetch_job_waiters w where w.job_id = ${schema.fetchJobs.id})`,
    })
    .from(schema.fetchJobs)
    .leftJoin(
      schema.examCycles,
      eq(schema.fetchJobs.examCycleId, schema.examCycles.id),
    )
    .where(eq(schema.fetchJobs.id, jobId))
    .limit(1);

  if (!row) return null;

  // Explicitly project columns so passwordHash is NEVER returned from waiters.
  const [waiterRows, auditRows] = await Promise.all([
    db
      .select({
        id: schema.fetchJobWaiters.id,
        verticalCategory: schema.fetchJobWaiters.verticalCategory,
        horizontalCategory: schema.fetchJobWaiters.horizontalCategory,
        gender: schema.fetchJobWaiters.gender,
        regionCode: schema.fetchJobWaiters.regionCode,
        paperLanguage: schema.fetchJobWaiters.paperLanguage,
        submissionId: schema.fetchJobWaiters.submissionId,
        createdAt: schema.fetchJobWaiters.createdAt,
      })
      .from(schema.fetchJobWaiters)
      .where(eq(schema.fetchJobWaiters.jobId, jobId))
      .orderBy(asc(schema.fetchJobWaiters.createdAt))
      .limit(100),
    db
      .select({
        id: schema.auditLogs.id,
        actorUserId: schema.auditLogs.actorUserId,
        actorRole: schema.auditLogs.actorRole,
        action: schema.auditLogs.action,
        beforeJson: schema.auditLogs.beforeJson,
        afterJson: schema.auditLogs.afterJson,
        createdAt: schema.auditLogs.createdAt,
      })
      .from(schema.auditLogs)
      .where(
        and(
          eq(schema.auditLogs.targetType, "fetch_job"),
          eq(schema.auditLogs.targetId, jobId),
        ),
      )
      .orderBy(desc(schema.auditLogs.createdAt))
      .limit(50),
  ]);

  const waiters: FetchQueueWaiterSummary[] = waiterRows.map((w) => ({
    id: w.id,
    verticalCategory: w.verticalCategory,
    horizontalCategory: w.horizontalCategory,
    gender: w.gender,
    regionCode: w.regionCode,
    paperLanguage: w.paperLanguage,
    submissionId: w.submissionId,
    createdAt: w.createdAt.toISOString(),
  }));

  const auditLogs: FetchQueueJobAuditRow[] = auditRows.map((a) => ({
    id: a.id,
    actorUserId: a.actorUserId,
    actorRole: a.actorRole,
    action: a.action,
    beforeJson: a.beforeJson,
    afterJson: a.afterJson,
    createdAt: a.createdAt.toISOString(),
  }));

  const { staleLockMs } = await getRuntimeSettings();
  return {
    job: toJobRow(row, Date.now(), staleLockMs),
    waiters,
    hostState: hostController.getHostState(row.targetHost),
    auditLogs,
  };
}

export async function retryFetchQueueJob(params: {
  jobId: string;
  actor: ActorInfo;
  requestId: string | null;
  reason: string;
}): Promise<
  | { ok: true; status: "QUEUED"; jobId: string }
  | { ok: false; httpStatus: 404 | 409; error: string }
> {
  const db = getDb();
  if (!db) throw new Error("Database is not configured");

  const result = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.fetchJobs)
      .where(eq(schema.fetchJobs.id, params.jobId))
      .limit(1);

    if (!existing) {
      return {
        ok: false as const,
        httpStatus: 404 as const,
        error: "Fetch job not found",
      };
    }
    if (existing.status === "FETCHING") {
      return {
        ok: false as const,
        httpStatus: 409 as const,
        error:
          "Job is currently FETCHING; release its lock first if it is stale.",
      };
    }

    const now = new Date();
    await tx
      .update(schema.fetchJobs)
      .set({
        status: "QUEUED",
        attemptCount: 0,
        requeueRound: 0,
        nextRunAt: now,
        lockedAt: null,
        workerId: null,
        lastError: null,
        lastErrorCode: null,
        updatedAt: now,
      })
      .where(eq(schema.fetchJobs.id, existing.id));

    await tx.insert(schema.auditLogs).values({
      actorUserId: params.actor.id,
      actorRole: params.actor.role,
      action: "FETCH_JOB_RETRY",
      targetType: "fetch_job",
      targetId: existing.id,
      beforeJson: {
        status: existing.status,
        attemptCount: existing.attemptCount,
        requeueRound: existing.requeueRound,
        lastErrorCode: existing.lastErrorCode,
      },
      afterJson: {
        status: "QUEUED",
        attemptCount: 0,
        requeueRound: 0,
        reason: params.reason,
      },
      requestId: params.requestId,
    });

    return { ok: true as const, status: "QUEUED" as const, jobId: existing.id };
  });

  if (result.ok) {
    wakeFetchWorker();
  }
  return result;
}

export async function releaseStaleFetchJobLock(params: {
  jobId: string;
  actor: ActorInfo;
  requestId: string | null;
  reason: string;
}): Promise<
  | { ok: true; status: "QUEUED"; jobId: string }
  | { ok: false; httpStatus: 404 | 409; error: string }
> {
  const db = getDb();
  if (!db) throw new Error("Database is not configured");

  const result = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.fetchJobs)
      .where(eq(schema.fetchJobs.id, params.jobId))
      .limit(1);

    if (!existing) {
      return {
        ok: false as const,
        httpStatus: 404 as const,
        error: "Fetch job not found",
      };
    }
    if (existing.status !== "FETCHING") {
      return {
        ok: false as const,
        httpStatus: 409 as const,
        error: "Only FETCHING jobs hold a worker lock.",
      };
    }

    const now = new Date();
    await tx
      .update(schema.fetchJobs)
      .set({
        status: "QUEUED",
        lockedAt: null,
        workerId: null,
        nextRunAt: now,
        updatedAt: now,
      })
      .where(eq(schema.fetchJobs.id, existing.id));

    await tx.insert(schema.auditLogs).values({
      actorUserId: params.actor.id,
      actorRole: params.actor.role,
      action: "FETCH_JOB_RELEASE_LOCK",
      targetType: "fetch_job",
      targetId: existing.id,
      beforeJson: {
        status: existing.status,
        workerId: existing.workerId,
        lockedAt: existing.lockedAt?.toISOString() ?? null,
      },
      afterJson: {
        status: "QUEUED",
        workerId: null,
        lockedAt: null,
        reason: params.reason,
      },
      requestId: params.requestId,
    });

    return { ok: true as const, status: "QUEUED" as const, jobId: existing.id };
  });

  if (result.ok) {
    wakeFetchWorker();
  }
  return result;
}

export async function cancelFetchQueueJob(params: {
  jobId: string;
  actor: ActorInfo;
  requestId: string | null;
  reason: string;
}): Promise<
  | { ok: true; status: "FAILED"; jobId: string }
  | { ok: false; httpStatus: 404 | 409; error: string }
> {
  const db = getDb();
  if (!db) throw new Error("Database is not configured");

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.fetchJobs)
      .where(eq(schema.fetchJobs.id, params.jobId))
      .limit(1);

    if (!existing) {
      return {
        ok: false as const,
        httpStatus: 404 as const,
        error: "Fetch job not found",
      };
    }
    if (existing.status !== "QUEUED" && existing.status !== "REQUEUED") {
      return {
        ok: false as const,
        httpStatus: 409 as const,
        error: "Only QUEUED or REQUEUED jobs can be cancelled.",
      };
    }

    const now = new Date();
    await tx
      .update(schema.fetchJobs)
      .set({
        status: "FAILED",
        lastErrorCode: "ADMIN_CANCELLED",
        lastError: params.reason,
        lockedAt: null,
        workerId: null,
        updatedAt: now,
      })
      .where(eq(schema.fetchJobs.id, existing.id));

    await archiveFetchJobToDlq(tx, {
      job: existing,
      errorMessage: params.reason,
      errorCode: "ADMIN_CANCELLED",
      failureCategory: "ADMIN_CANCELLED",
      attemptCount: existing.attemptCount,
      requeueRound: existing.requeueRound,
    });

    await tx.insert(schema.auditLogs).values({
      actorUserId: params.actor.id,
      actorRole: params.actor.role,
      action: "FETCH_JOB_CANCEL",
      targetType: "fetch_job",
      targetId: existing.id,
      beforeJson: {
        status: existing.status,
        attemptCount: existing.attemptCount,
        requeueRound: existing.requeueRound,
      },
      afterJson: {
        status: "FAILED",
        lastErrorCode: "ADMIN_CANCELLED",
        reason: params.reason,
      },
      requestId: params.requestId,
    });

    return { ok: true as const, status: "FAILED" as const, jobId: existing.id };
  });
}

export async function bulkRetryFetchQueueJobs(params: {
  input: FetchQueueBulkRetryInput;
  actor: ActorInfo;
  requestId: string | null;
}): Promise<FetchQueueBulkRetryResult> {
  const db = getDb();
  if (!db) throw new Error("Database is not configured");

  const result = await db.transaction(async (tx) => {
    let targetIds: string[] = [];
    let capped = false;

    if (params.input.jobIds && params.input.jobIds.length > 0) {
      const uniqueIds = [...new Set(params.input.jobIds)].slice(
        0,
        BULK_RETRY_CAP,
      );
      const rows = await tx
        .select({ id: schema.fetchJobs.id })
        .from(schema.fetchJobs)
        .where(
          and(
            inArray(schema.fetchJobs.id, uniqueIds),
            inArray(schema.fetchJobs.status, ["FAILED", "REQUEUED", "QUEUED"]),
          ),
        );
      targetIds = rows.map((r) => r.id);
    } else if (params.input.scope) {
      const scope = params.input.scope;
      const conds = [eq(schema.fetchJobs.status, scope.status)];
      if (scope.examCycleId && scope.examCycleId !== "all") {
        conds.push(eq(schema.fetchJobs.examCycleId, scope.examCycleId));
      }
      if (scope.targetHost && scope.targetHost !== "all") {
        conds.push(eq(schema.fetchJobs.targetHost, scope.targetHost));
      }
      if (scope.errorCode && scope.errorCode !== "all") {
        conds.push(eq(schema.fetchJobs.lastErrorCode, scope.errorCode));
      }

      const rows = await tx
        .select({ id: schema.fetchJobs.id })
        .from(schema.fetchJobs)
        .where(and(...conds))
        .orderBy(asc(schema.fetchJobs.createdAt))
        .limit(BULK_RETRY_CAP + 1);

      if (rows.length > BULK_RETRY_CAP) {
        capped = true;
        targetIds = rows.slice(0, BULK_RETRY_CAP).map((r) => r.id);
      } else {
        targetIds = rows.map((r) => r.id);
      }
    }

    if (targetIds.length === 0) {
      return { retriedIds: [], retriedCount: 0, capped: false };
    }

    const now = new Date();
    await tx
      .update(schema.fetchJobs)
      .set({
        status: "QUEUED",
        attemptCount: 0,
        requeueRound: 0,
        nextRunAt: now,
        lockedAt: null,
        workerId: null,
        lastError: null,
        lastErrorCode: null,
        updatedAt: now,
      })
      .where(inArray(schema.fetchJobs.id, targetIds));

    await tx.insert(schema.auditLogs).values({
      actorUserId: params.actor.id,
      actorRole: params.actor.role,
      action: "FETCH_JOB_BULK_RETRY",
      targetType: "fetch_job",
      targetId: params.input.scope?.examCycleId ?? targetIds[0] ?? "bulk",
      beforeJson: {
        scope: params.input.scope ?? null,
        requestedCount: params.input.jobIds?.length ?? targetIds.length,
      },
      afterJson: {
        retriedCount: targetIds.length,
        capped,
        reason: params.input.reason,
        sampleIds: targetIds.slice(0, 20),
      },
      requestId: params.requestId,
    });

    return {
      retriedIds: targetIds,
      retriedCount: targetIds.length,
      capped,
    };
  });

  if (result.retriedCount > 0) {
    wakeFetchWorker();
  }
  return result;
}
