import { createHash, timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import {
  runStatsAggregatorTick,
} from "../../analytics/aggregator/scheduler";
import {
  runLatestExamsMaintenancePass,
} from "../../discovery/latest-exams/maintenance";
import { runExamDiscoveryScan } from "../../discovery/answer-keys/scheduler";
import { env } from "../../env";
import {
  runFetchWorkerDrainBatch,
} from "../../ingestion/worker/runner";
import { logger } from "../../logger";

function verifyBearerSecret(
  authHeader: string | undefined,
  expected: string,
): boolean {
  if (!authHeader?.startsWith("Bearer ")) return false;
  const supplied = authHeader.slice("Bearer ".length).trim();
  if (!supplied) return false;
  const suppliedHash = createHash("sha256").update(supplied).digest();
  const expectedHash = createHash("sha256").update(expected).digest();
  return timingSafeEqual(suppliedHash, expectedHash);
}

/**
 * Protected serverless cron endpoints driven by GitHub Actions (or external
 * scheduler) when RankPulse runs inside AWS Amplify Basic SSR without a
 * persistent Bun worker process.
 *
 * Fail-closed: returns 503 when CRON_SECRET is unset and 401 on invalid token.
 */
export const internalCronRouter = new Hono()
  .use("*", async (c, next) => {
    c.header("Cache-Control", "no-store");
    if (!env.CRON_SECRET) {
      return c.json(
        { error: "Cron endpoints are disabled (CRON_SECRET unset)" },
        503,
      );
    }
    if (!verifyBearerSecret(c.req.header("authorization"), env.CRON_SECRET)) {
      return c.json({ error: "Unauthorized" }, 401);
    }
    await next();
  })
  .post("/fetch-queue", async (c) => {
    const rawMax = Number(c.req.query("maxJobs") ?? 8);
    const maxJobs = Number.isFinite(rawMax) ? rawMax : 8;
    const result = await runFetchWorkerDrainBatch({
      maxJobs,
      timeBudgetMs: 35_000,
    });
    logger.info({ cron: "fetch-queue", result }, "Cron fetch-queue completed");
    return c.json({ ok: true, fetchQueue: result });
  })
  .post("/aggregate", async (c) => {
    const force = c.req.query("force") === "1";
    const result = await runStatsAggregatorTick({ force });
    logger.info({ cron: "aggregate", result }, "Cron aggregate completed");
    return c.json({ ok: true, aggregator: result });
  })
  .post("/discovery", async (c) => {
    const force = c.req.query("force") === "1";
    const deep = c.req.query("deep") === "1";
    const result = await runExamDiscoveryScan({
      reason: force ? "cron_force" : "cron",
      deep,
    });
    logger.info({ cron: "discovery", result }, "Cron discovery completed");
    return c.json({ ok: true, discovery: result });
  })
  .post("/latest-exams", async (c) => {
    const forceSync = c.req.query("force") === "1";
    const result = await runLatestExamsMaintenancePass({
      forceSync,
      maxSyncMs: 35_000,
    });
    logger.info(
      { cron: "latest-exams", result },
      "Cron latest-exams completed",
    );
    return c.json({ ok: true, latestExams: result });
  })
  .post("/tick", async (c) => {
    const force = c.req.query("force") === "1";
    const includeDiscovery = c.req.query("discovery") === "1";

    const [fetchQueue, aggregator, latestExams] = await Promise.all([
      runFetchWorkerDrainBatch({ maxJobs: 6, timeBudgetMs: 25_000 }),
      runStatsAggregatorTick({ force }),
      runLatestExamsMaintenancePass({
        forceSync: force,
        maxSyncMs: 20_000,
      }),
    ]);

    const discovery = includeDiscovery
      ? await runExamDiscoveryScan({ reason: "cron" })
      : null;

    logger.info(
      { cron: "tick", fetchQueue, aggregator, includeDiscovery },
      "Cron combined tick completed",
    );

    return c.json({
      ok: true,
      fetchQueue,
      aggregator,
      latestExams: {
        purgedAttempted: latestExams.purgedAttempted,
        syncRan: latestExams.syncRan,
        state: latestExams.status.state,
        inserted: latestExams.status.inserted,
        updated: latestExams.status.updated,
        skipped: latestExams.status.skipped,
      },
      discovery,
      timestamp: new Date().toISOString(),
    });
  });
