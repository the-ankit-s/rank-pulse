import { app } from "./app";
import { env } from "./env";
import { disconnectDb } from "./lib/db";
import { disconnectRedis } from "./lib/redis";
import { cacheDriverName } from "./lib/storage";
import { logger } from "./logger";
import { startFormulaInvalidationListener } from "./normalization/formula-cache";
import { startParserProfileInvalidationListener } from "./parser/profile-cache";

let stopInvalidationListener: (() => Promise<void>) | null = null;
let stopFormulaListener: (() => Promise<void>) | null = null;

async function shutdown(signal: string) {
  logger.info({ signal }, "Shutting down API server");
  await Promise.allSettled([
    stopInvalidationListener ? stopInvalidationListener() : Promise.resolve(),
    stopFormulaListener ? stopFormulaListener() : Promise.resolve(),
    disconnectRedis(),
    disconnectDb(),
  ]);
  process.exit(0);
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});

process.on("unhandledRejection", (reason) => {
  logger.error({ err: reason }, "Unhandled promise rejection");
});

process.on("uncaughtException", (err) => {
  logger.fatal({ err }, "Uncaught exception");
  process.exit(1);
});

void startParserProfileInvalidationListener()
  .then((stop) => {
    stopInvalidationListener = stop;
  })
  .catch((err) => {
    logger.error(
      { err },
      "Failed to start parser profile invalidation listener",
    );
  });

void startFormulaInvalidationListener()
  .then((stop) => {
    stopFormulaListener = stop;
  })
  .catch((err) => {
    logger.error(
      { err },
      "Failed to start normalization formula invalidation listener",
    );
  });

logger.info(
  {
    port: env.PORT,
    nodeEnv: env.NODE_ENV,
    cacheDriver: cacheDriverName,
    databaseConfigured: Boolean(env.DATABASE_URL),
  },
  "API server started",
);

export default {
  port: env.PORT,
  fetch: app.fetch,
};
