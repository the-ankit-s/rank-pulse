import { app } from "./app";
import { env } from "./env";
import { disconnectDb } from "./lib/db";
import { disconnectRedis } from "./lib/redis";
import { cacheDriverName } from "./lib/storage";
import { logger } from "./logger";

async function shutdown(signal: string) {
  logger.info({ signal }, "Shutting down API server");
  await Promise.allSettled([disconnectRedis(), disconnectDb()]);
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
