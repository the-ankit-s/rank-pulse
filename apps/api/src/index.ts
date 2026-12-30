import {
  startStatsAggregator,
} from "./analytics/aggregator/scheduler";
import { app } from "./app";
import { startExamDiscoveryScheduler } from "./discovery/answer-keys/scheduler";
import { env } from "./env";
import {
  hostController,
} from "./ingestion/worker/controller";
import {
  startFetchWorker,
} from "./ingestion/worker/runner";
import { disconnectDb } from "./lib/infra/db";
import { markShuttingDown } from "./lib/infra/lifecycle";
import { disconnectRedis } from "./lib/infra/redis";
import { getRuntimeSettings } from "./lib/settings/runtime-settings";
import { cacheDriverName, startCacheInvalidationListener } from "./lib/storage/cache";
import {
  startUptimeMonitor,
} from "./lib/alerts/monitor";
import { logger } from "./logger";

let stopInvalidationListener: (() => Promise<void>) | null = null;
const stopFetchWorker = startFetchWorker();
const stopStatsAggregator = startStatsAggregator();
const stopUptimeMonitor = startUptimeMonitor(() =>
  hostController
    .getSnapshots()
    .filter((h) => h.breakerState === "OPEN")
    .map((h) => h.host),
);
const stopExamDiscovery = startExamDiscoveryScheduler();

const server = Bun.serve({
  port: env.PORT,
  idleTimeout: 180,
  fetch: app.fetch,
});

let shutdownInProgress = false;

/**
 * Strictly ordered graceful shutdown:
 * 1) Mark draining (GET /health/ready immediately returns 503)
 * 2) Stop accepting new HTTP sockets & drain in-flight HTTP requests
 * 3) Drain fetch worker & stats aggregator (up to 15s), unlocking remaining FETCHING jobs
 * 4) Stop uptime monitor & cache invalidation listener
 * 5) Disconnect Redis, then close Postgres strictly last
 */
async function shutdown(signal: string, exitCode = 0, drainMs = 15_000) {
  if (shutdownInProgress) {
    logger.warn({ signal }, "Shutdown already in progress; ignoring signal");
    return;
  }
  shutdownInProgress = true;
  markShuttingDown();
  logger.info({ signal, drainMs }, "Starting ordered graceful shutdown");

  const forceTimer = setTimeout(
    () => {
      logger.fatal(
        { signal, timeoutMs: env.SHUTDOWN_TIMEOUT_MS },
        "Graceful shutdown exceeded timeout; forcing exit",
      );
      server.stop(true);
      process.exit(1);
    },
    Math.min(env.SHUTDOWN_TIMEOUT_MS, drainMs + 10_000),
  );
  forceTimer.unref?.();

  try {
    await server.stop(false);
    logger.info("HTTP server drained");

    await Promise.allSettled([
      stopFetchWorker(drainMs),
      stopStatsAggregator(drainMs),
    ]);
    logger.info("Background workers drained");

    stopUptimeMonitor();
    stopExamDiscovery();
    if (stopInvalidationListener) {
      await stopInvalidationListener().catch((err) => {
        logger.warn({ err }, "Failed stopping cache invalidation listener");
      });
    }

    await disconnectRedis();
    await disconnectDb();
    logger.info("Redis and PostgreSQL closed cleanly");
  } catch (err) {
    logger.error({ err, signal }, "Error during graceful shutdown");
    exitCode = 1;
  } finally {
    clearTimeout(forceTimer);
    process.exit(exitCode);
  }
}

process.on("SIGINT", () => {
  void shutdown("SIGINT", 0, 15_000);
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM", 0, 15_000);
});

process.on("unhandledRejection", (reason) => {
  logger.error({ err: reason }, "Unhandled promise rejection");
});

process.on("uncaughtException", (err) => {
  logger.fatal({ err }, "Uncaught exception; triggering emergency drain");
  void shutdown("uncaughtException", 1, 5_000);
});

void getRuntimeSettings().catch((err) => {
  logger.warn({ err }, "Failed to warm runtime settings cache on boot");
});

void startCacheInvalidationListener()
  .then((stop) => {
    stopInvalidationListener = stop;
  })
  .catch((err) => {
    logger.error({ err }, "Failed to start cache invalidation listener");
  });

logger.info(
  {
    port: server.port,
    nodeEnv: env.NODE_ENV,
    cacheDriver: cacheDriverName,
    databaseConfigured: Boolean(env.DATABASE_URL),
    shutdownTimeoutMs: env.SHUTDOWN_TIMEOUT_MS,
  },
  "API server started",
);
