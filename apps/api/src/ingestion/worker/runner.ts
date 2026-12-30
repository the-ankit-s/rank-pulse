import { env } from "../../env";
import { getDb, sql } from "../../lib/infra/db";
import { recordWorkerHeartbeat } from "../../lib/infra/lifecycle";
import { getRuntimeSettings } from "../../lib/settings/runtime-settings";
import { logger } from "../../logger";
import {
  applyRuntimeHostConfig,
  claimNextJobForHost,
  hostController,
  inFlightJobIds,
  recoverStaleLocks,
  registerWakeHandler,
  releaseOwnedWorkerLocks,
  WORKER_POLL_MS,
  workerId,
} from "./controller";
import { processSingleFetchJob } from "./processor";

let workerTimer: ReturnType<typeof setTimeout> | null = null;
let workerRunning = false;
let workerStopped = true;
let activeDrainPromise: Promise<void> | null = null;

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

registerWakeHandler(wakeFetchWorker);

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
