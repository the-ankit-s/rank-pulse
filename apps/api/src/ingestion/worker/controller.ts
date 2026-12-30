import type { FetchJobPartState, FetchJobStatus } from "@repo/shared";
import { env } from "../../env";
import { and, eq, getDb, schema, sql } from "../../lib/infra/db";
import type { getRuntimeSettings } from "../../lib/settings/runtime-settings";
import { logger } from "../../logger";
import { HostController } from "../fetch/host-controller";

export const WORKER_POLL_MS = 1_000;
export const LOCK_HEARTBEAT_INTERVAL_MS = 30_000;

export const hostController = new HostController({
  initialConcurrency: env.FETCH_INITIAL_CONCURRENCY,
  maxConcurrency: env.FETCH_MAX_CONCURRENCY,
  minCooldownMs: env.FETCH_BREAKER_MIN_COOLDOWN_MS,
  maxCooldownMs: env.FETCH_BREAKER_MAX_COOLDOWN_MS,
});

export const inFlightJobIds = new Set<string>();
export const workerId = `worker-${process.pid}-${crypto.randomUUID().slice(0, 8)}`;

let wakeCallback: (() => void) | null = null;

/** Registered by worker/runner.ts so enqueue-status can trigger drain ticks without a circular import. */
export function registerWakeHandler(fn: () => void): void {
  wakeCallback = fn;
}

export function requestWakeWorker(): void {
  wakeCallback?.();
}

let lastAppliedHostConfigSig: string | null = null;

export function applyRuntimeHostConfig(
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

export async function refreshJobLock(jobId: string): Promise<void> {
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

export async function claimNextJobForHost(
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

export async function recoverStaleLocks(staleLockMs: number): Promise<void> {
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

export async function releaseOwnedWorkerLocks(): Promise<number> {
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
