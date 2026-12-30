import type {
  AdminRole,
  DeadLetterJobRow,
  DeadLetterListResponse,
  DlqBulkReplayInput,
  DlqBulkReplayResult,
  DlqCounts,
  DlqFailureCategory,
  DlqJobsQuery,
  DlqWaiterSummary,
} from "@repo/shared";
import {
  and,
  desc,
  eq,
  getDb,
  ilike,
  inArray,
  or,
  schema,
  sql,
} from "../lib/infra/db";
import { logger } from "../logger";

type DbOrTx = Pick<
  NonNullable<ReturnType<typeof getDb>>,
  "select" | "insert" | "update" | "delete" | "execute"
>;

interface ActorInfo {
  id: string;
  role: AdminRole;
}

const BULK_REPLAY_CAP = 200;

export function classifyDlqFailureCategory(params: {
  nonTransient?: boolean;
  errorCode: string;
}): DlqFailureCategory {
  const code = params.errorCode.toUpperCase();
  if (code === "ADMIN_CANCELLED") return "ADMIN_CANCELLED";
  if (code.includes("SSRF") || code.includes("BLOCKED_HOST")) {
    return "NON_TRANSIENT_SSRF";
  }
  if (
    code.includes("INCOMPLETE") ||
    code.includes("INVARIANT") ||
    code.includes("PARSE_") ||
    code.includes("MISSING_")
  ) {
    return "PARSE_INVARIANT";
  }
  if (params.nonTransient) return "UNEXPECTED_WORKER_ERROR";
  return "MAX_RETRIES_EXHAUSTED";
}

/**
 * Archives a terminal FAILED `fetch_jobs` record into `dead_letter_jobs` inside
 * the caller's transaction. Explicitly omits `passwordHash` from `waitersSummary`.
 */
export async function archiveFetchJobToDlq(
  tx: DbOrTx,
  params: {
    job: typeof schema.fetchJobs.$inferSelect;
    errorMessage: string;
    errorCode: string;
    failureCategory: DlqFailureCategory;
    attemptCount: number;
    requeueRound: number;
    partStates?: Record<string, import("@repo/shared").FetchJobPartState>;
    loadedParts?: number;
    totalParts?: number | null;
  },
): Promise<string | null> {
  const waiterRows = await tx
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
    .where(eq(schema.fetchJobWaiters.jobId, params.job.id));

  const waitersSummary: DlqWaiterSummary[] = waiterRows.map((w) => ({
    id: w.id,
    verticalCategory: w.verticalCategory,
    horizontalCategory: w.horizontalCategory,
    gender: w.gender,
    regionCode: w.regionCode,
    paperLanguage: w.paperLanguage,
    submissionId: w.submissionId,
    createdAt: w.createdAt.toISOString(),
  }));

  const now = new Date();
  const inserted = await tx
    .insert(schema.deadLetterJobs)
    .values({
      fetchJobId: params.job.id,
      examCycleId: params.job.examCycleId,
      canonicalUrl: params.job.canonicalUrl,
      canonicalUrlHash: params.job.canonicalUrlHash,
      targetHost: params.job.targetHost,
      failureCategory: params.failureCategory,
      status: "OPEN",
      attemptCount: params.attemptCount,
      requeueRound: params.requeueRound,
      lastError: params.errorMessage,
      lastErrorCode: params.errorCode,
      partStatesSnapshot: params.partStates ?? params.job.partStates ?? {},
      loadedParts: params.loadedParts ?? params.job.loadedParts ?? 0,
      totalParts: params.totalParts ?? params.job.totalParts ?? null,
      rawHtmlStorageKey: params.job.rawHtmlStorageKey,
      rawHtmlSha256: params.job.rawHtmlSha256,
      waiterCount: waitersSummary.length,
      waitersSummary,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
    .returning({ id: schema.deadLetterJobs.id });

  return inserted[0]?.id ?? null;
}

function toDlqRow(row: {
  id: string;
  fetchJobId: string | null;
  examCycleId: string;
  examCycleName: string | null;
  canonicalUrl: string;
  targetHost: string;
  failureCategory: DlqFailureCategory;
  status: "OPEN" | "REPLAYED" | "ACKNOWLEDGED" | "DISCARDED";
  attemptCount: number;
  requeueRound: number;
  lastError: string | null;
  lastErrorCode: string | null;
  loadedParts: number;
  totalParts: number | null;
  rawHtmlStorageKey: string | null;
  rawHtmlSha256: string | null;
  waiterCount: number;
  waitersSummary: DlqWaiterSummary[];
  resolutionNote: string | null;
  resolvedBy: string | null;
  resolvedAt: Date | null;
  replayedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): DeadLetterJobRow {
  return {
    id: row.id,
    fetchJobId: row.fetchJobId,
    examCycleId: row.examCycleId,
    examCycleName: row.examCycleName,
    canonicalUrl: row.canonicalUrl,
    targetHost: row.targetHost,
    failureCategory: row.failureCategory,
    status: row.status,
    attemptCount: row.attemptCount,
    requeueRound: row.requeueRound,
    lastError: row.lastError,
    lastErrorCode: row.lastErrorCode,
    loadedParts: row.loadedParts,
    totalParts: row.totalParts,
    hasRawHtmlCheckpoint: Boolean(row.rawHtmlStorageKey),
    rawHtmlSha256: row.rawHtmlSha256,
    waiterCount: row.waiterCount,
    waitersSummary: Array.isArray(row.waitersSummary) ? row.waitersSummary : [],
    resolutionNote: row.resolutionNote,
    resolvedBy: row.resolvedBy,
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    replayedAt: row.replayedAt ? row.replayedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listDeadLetterJobs(
  query: DlqJobsQuery,
): Promise<DeadLetterListResponse> {
  const db = getDb();
  if (!db) {
    throw new Error("Database is not configured");
  }

  const facetScope =
    query.examCycleId !== "all"
      ? eq(schema.deadLetterJobs.examCycleId, query.examCycleId)
      : undefined;

  const conditions = [];
  if (facetScope) conditions.push(facetScope);
  if (query.status !== "ALL") {
    conditions.push(eq(schema.deadLetterJobs.status, query.status));
  }
  if (query.failureCategory !== "ALL") {
    conditions.push(
      eq(schema.deadLetterJobs.failureCategory, query.failureCategory),
    );
  }
  if (query.targetHost && query.targetHost !== "all") {
    conditions.push(eq(schema.deadLetterJobs.targetHost, query.targetHost));
  }
  if (query.q && query.q.trim().length > 0) {
    const pattern = `%${query.q.trim()}%`;
    conditions.push(
      or(
        sql`${schema.deadLetterJobs.id}::text ilike ${pattern}`,
        sql`${schema.deadLetterJobs.fetchJobId}::text ilike ${pattern}`,
        ilike(schema.deadLetterJobs.canonicalUrl, pattern),
        ilike(schema.deadLetterJobs.lastError, pattern),
        ilike(schema.deadLetterJobs.lastErrorCode, pattern),
        ilike(schema.deadLetterJobs.targetHost, pattern),
      ),
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [rows, totalRows, countRows, hostFacetRows] = await Promise.all([
    db
      .select({
        id: schema.deadLetterJobs.id,
        fetchJobId: schema.deadLetterJobs.fetchJobId,
        examCycleId: schema.deadLetterJobs.examCycleId,
        examCycleName: schema.examCycles.name,
        canonicalUrl: schema.deadLetterJobs.canonicalUrl,
        targetHost: schema.deadLetterJobs.targetHost,
        failureCategory: schema.deadLetterJobs.failureCategory,
        status: schema.deadLetterJobs.status,
        attemptCount: schema.deadLetterJobs.attemptCount,
        requeueRound: schema.deadLetterJobs.requeueRound,
        lastError: schema.deadLetterJobs.lastError,
        lastErrorCode: schema.deadLetterJobs.lastErrorCode,
        loadedParts: schema.deadLetterJobs.loadedParts,
        totalParts: schema.deadLetterJobs.totalParts,
        rawHtmlStorageKey: schema.deadLetterJobs.rawHtmlStorageKey,
        rawHtmlSha256: schema.deadLetterJobs.rawHtmlSha256,
        waiterCount: schema.deadLetterJobs.waiterCount,
        waitersSummary: schema.deadLetterJobs.waitersSummary,
        resolutionNote: schema.deadLetterJobs.resolutionNote,
        resolvedBy: schema.deadLetterJobs.resolvedBy,
        resolvedAt: schema.deadLetterJobs.resolvedAt,
        replayedAt: schema.deadLetterJobs.replayedAt,
        createdAt: schema.deadLetterJobs.createdAt,
        updatedAt: schema.deadLetterJobs.updatedAt,
      })
      .from(schema.deadLetterJobs)
      .leftJoin(
        schema.examCycles,
        eq(schema.deadLetterJobs.examCycleId, schema.examCycles.id),
      )
      .where(whereClause)
      .orderBy(
        desc(schema.deadLetterJobs.createdAt),
        desc(schema.deadLetterJobs.id),
      )
      .limit(query.limit)
      .offset(query.offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.deadLetterJobs)
      .where(whereClause),
    db
      .select({
        status: schema.deadLetterJobs.status,
        count: sql<number>`count(*)::int`,
      })
      .from(schema.deadLetterJobs)
      .where(facetScope)
      .groupBy(schema.deadLetterJobs.status),
    db
      .selectDistinct({ host: schema.deadLetterJobs.targetHost })
      .from(schema.deadLetterJobs)
      .where(facetScope)
      .orderBy(schema.deadLetterJobs.targetHost)
      .limit(50),
  ]);

  const counts: DlqCounts = {
    OPEN: 0,
    REPLAYED: 0,
    ACKNOWLEDGED: 0,
    DISCARDED: 0,
  };
  for (const r of countRows) {
    counts[r.status] = r.count;
  }

  return {
    jobs: rows.map(toDlqRow),
    total: totalRows[0]?.count ?? 0,
    counts,
    limit: query.limit,
    offset: query.offset,
    facets: {
      hosts: hostFacetRows.map((h) => h.host),
    },
  };
}

export async function replayDeadLetterJob(params: {
  dlqId: string;
  actor: ActorInfo;
  requestId: string | null;
  reason?: string;
  onWakeWorker?: () => void;
}): Promise<
  | { ok: true; dlqId: string; fetchJobId: string | null; status: "REPLAYED" }
  | { ok: false; httpStatus: 404 | 409; error: string }
> {
  const db = getDb();
  if (!db) throw new Error("Database is not configured");

  const note = params.reason?.trim() || "Replayed from Dead-Letter Queue";

  const result = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.deadLetterJobs)
      .where(eq(schema.deadLetterJobs.id, params.dlqId))
      .limit(1);

    if (!existing) {
      return {
        ok: false as const,
        httpStatus: 404 as const,
        error: "Dead-letter entry not found",
      };
    }
    if (existing.status === "REPLAYED") {
      return {
        ok: false as const,
        httpStatus: 409 as const,
        error: "This dead-letter job has already been replayed.",
      };
    }

    const now = new Date();
    let fetchJobId = existing.fetchJobId;

    if (fetchJobId) {
      // Preserve cached partStates & rawHtmlStorageKey so already-fetched sections aren't re-fetched.
      const updated = await tx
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
          partStates: existing.partStatesSnapshot,
          loadedParts: existing.loadedParts,
          totalParts: existing.totalParts,
          updatedAt: now,
        })
        .where(eq(schema.fetchJobs.id, fetchJobId))
        .returning({ id: schema.fetchJobs.id });
      if (updated.length === 0) fetchJobId = null;
    }

    if (!fetchJobId) {
      // Original fetch_jobs row was gone: recreate with frozen checkpoint snapshot.
      const recreated = await tx
        .insert(schema.fetchJobs)
        .values({
          examCycleId: existing.examCycleId,
          canonicalUrl: existing.canonicalUrl,
          canonicalUrlHash: existing.canonicalUrlHash,
          targetHost: existing.targetHost,
          status: "QUEUED",
          attemptCount: 0,
          requeueRound: 0,
          nextRunAt: now,
          partStates: existing.partStatesSnapshot,
          loadedParts: existing.loadedParts,
          totalParts: existing.totalParts,
          rawHtmlStorageKey: existing.rawHtmlStorageKey,
          rawHtmlSha256: existing.rawHtmlSha256,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing()
        .returning({ id: schema.fetchJobs.id });
      fetchJobId = recreated[0]?.id ?? null;
    }

    await tx
      .update(schema.deadLetterJobs)
      .set({
        status: "REPLAYED",
        fetchJobId,
        resolutionNote: note,
        resolvedBy: params.actor.id,
        replayedAt: now,
        resolvedAt: now,
        updatedAt: now,
      })
      .where(eq(schema.deadLetterJobs.id, existing.id));

    await tx.insert(schema.auditLogs).values({
      actorUserId: params.actor.id,
      actorRole: params.actor.role,
      action: "DLQ_JOB_REPLAY",
      targetType: "dead_letter_job",
      targetId: existing.id,
      beforeJson: {
        status: existing.status,
        failureCategory: existing.failureCategory,
        loadedParts: existing.loadedParts,
      },
      afterJson: {
        status: "REPLAYED",
        fetchJobId,
        reason: note,
      },
      requestId: params.requestId,
    });

    return {
      ok: true as const,
      dlqId: existing.id,
      fetchJobId,
      status: "REPLAYED" as const,
    };
  });

  if (result.ok && params.onWakeWorker) {
    params.onWakeWorker();
  }
  return result;
}

export async function bulkReplayDeadLetterJobs(params: {
  input: DlqBulkReplayInput;
  actor: ActorInfo;
  requestId: string | null;
  onWakeWorker?: () => void;
}): Promise<DlqBulkReplayResult> {
  const db = getDb();
  if (!db) throw new Error("Database is not configured");

  const uniqueIds = [...new Set(params.input.dlqIds)].slice(0, BULK_REPLAY_CAP);
  const note = params.input.reason?.trim() || "Bulk replayed from DLQ";

  const result = await db.transaction(async (tx) => {
    const entries = await tx
      .select({
        id: schema.deadLetterJobs.id,
        fetchJobId: schema.deadLetterJobs.fetchJobId,
        status: schema.deadLetterJobs.status,
        failureCategory: schema.deadLetterJobs.failureCategory,
      })
      .from(schema.deadLetterJobs)
      .where(
        and(
          inArray(schema.deadLetterJobs.id, uniqueIds),
          inArray(schema.deadLetterJobs.status, ["OPEN", "ACKNOWLEDGED"]),
        ),
      );

    if (entries.length === 0) {
      return {
        replayedIds: [],
        replayedCount: 0,
        skippedCount: uniqueIds.length,
      };
    }

    const now = new Date();
    const dlqIds = entries.map((e) => e.id);
    const jobIds = entries
      .map((e) => e.fetchJobId)
      .filter((id): id is string => Boolean(id));

    if (jobIds.length > 0) {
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
        .where(inArray(schema.fetchJobs.id, jobIds));
    }

    await tx
      .update(schema.deadLetterJobs)
      .set({
        status: "REPLAYED",
        resolutionNote: note,
        resolvedBy: params.actor.id,
        replayedAt: now,
        resolvedAt: now,
        updatedAt: now,
      })
      .where(inArray(schema.deadLetterJobs.id, dlqIds));

    await tx.insert(schema.auditLogs).values(
      entries.map((entry) => ({
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: "DLQ_JOB_BULK_REPLAY",
        targetType: "dead_letter_job",
        targetId: entry.id,
        beforeJson: {
          status: entry.status,
          failureCategory: entry.failureCategory,
        },
        afterJson: {
          status: "REPLAYED",
          fetchJobId: entry.fetchJobId,
          reason: note,
        },
        requestId: params.requestId,
      })),
    );

    return {
      replayedIds: dlqIds,
      replayedCount: dlqIds.length,
      skippedCount: uniqueIds.length - dlqIds.length,
    };
  });

  if (result.replayedCount > 0 && params.onWakeWorker) {
    params.onWakeWorker();
  }
  return result;
}

export async function resolveDeadLetterJob(params: {
  dlqId: string;
  targetStatus: "ACKNOWLEDGED" | "DISCARDED";
  actor: ActorInfo;
  requestId: string | null;
  reason?: string;
}): Promise<
  | { ok: true; dlqId: string; status: "ACKNOWLEDGED" | "DISCARDED" }
  | { ok: false; httpStatus: 404 | 409; error: string }
> {
  const db = getDb();
  if (!db) throw new Error("Database is not configured");

  const defaultNote =
    params.targetStatus === "ACKNOWLEDGED"
      ? "Acknowledged by admin"
      : "Discarded by admin";
  const note = params.reason?.trim() || defaultNote;

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.deadLetterJobs)
      .where(eq(schema.deadLetterJobs.id, params.dlqId))
      .limit(1);

    if (!existing) {
      return {
        ok: false as const,
        httpStatus: 404 as const,
        error: "Dead-letter entry not found",
      };
    }
    if (existing.status === "REPLAYED") {
      return {
        ok: false as const,
        httpStatus: 409 as const,
        error: "Already replayed DLQ entries cannot be changed.",
      };
    }

    const now = new Date();
    await tx
      .update(schema.deadLetterJobs)
      .set({
        status: params.targetStatus,
        resolutionNote: note,
        resolvedBy: params.actor.id,
        resolvedAt: now,
        updatedAt: now,
      })
      .where(eq(schema.deadLetterJobs.id, existing.id));

    await tx.insert(schema.auditLogs).values({
      actorUserId: params.actor.id,
      actorRole: params.actor.role,
      action:
        params.targetStatus === "ACKNOWLEDGED"
          ? "DLQ_JOB_ACKNOWLEDGE"
          : "DLQ_JOB_DISCARD",
      targetType: "dead_letter_job",
      targetId: existing.id,
      beforeJson: { status: existing.status },
      afterJson: { status: params.targetStatus, reason: note },
      requestId: params.requestId,
    });

    return {
      ok: true as const,
      dlqId: existing.id,
      status: params.targetStatus,
    };
  });
}

/**
 * Deletes only ACKNOWLEDGED and DISCARDED DLQ rows older than `retentionDays` (default 30).
 * OPEN and REPLAYED rows are preserved indefinitely; immutable audit_logs are never touched.
 */
export async function purgeResolvedDeadLetterJobs(
  retentionDays = 30,
): Promise<number> {
  const db = getDb();
  if (!db) return 0;

  return db.transaction(async (tx) => {
    const lockRows = await tx.execute(
      sql`SELECT pg_try_advisory_xact_lock(hashtext('dlq:purge')) AS acquired`,
    );
    const acquired = Boolean(
      (Array.from(lockRows)[0] as { acquired?: boolean } | undefined)?.acquired,
    );
    if (!acquired) return 0;

    const cutoff = new Date(Date.now() - retentionDays * 86_400_000);
    const deleted = await tx
      .delete(schema.deadLetterJobs)
      .where(
        and(
          inArray(schema.deadLetterJobs.status, ["ACKNOWLEDGED", "DISCARDED"]),
          sql`${schema.deadLetterJobs.resolvedAt} IS NOT NULL AND ${schema.deadLetterJobs.resolvedAt} < ${cutoff.toISOString()}::timestamptz`,
        ),
      )
      .returning({ id: schema.deadLetterJobs.id });

    if (deleted.length > 0) {
      logger.info(
        { purgedCount: deleted.length, retentionDays },
        "Auto-purged expired resolved DLQ entries",
      );
    }
    return deleted.length;
  });
}
