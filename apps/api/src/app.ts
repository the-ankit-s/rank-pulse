import {
  healthResponseSchema,
  helloQuerySchema,
  helloResponseSchema,
} from "@repo/shared";
import { type Context, Hono } from "hono";
import { getRuntimeKey } from "hono/adapter";
import { cors } from "hono/cors";
import { defineHandler } from "hono/handler";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { env } from "./env";
import { computeReadinessSnapshot } from "./lib/alerts/readiness";
import { auth } from "./lib/security/auth";
import { isAllowedCorsOriginSync } from "./lib/settings/runtime-settings";
import { logger } from "./logger";
import {
  adminApiRateLimiter,
  apiRateLimiter,
  authRateLimiter,
  publicCatalogRateLimiter,
} from "./middleware/rate-limit";
import { requireRole } from "./middleware/rbac";
import { adminRouter } from "./routes/admin";
import { analyticsRouter } from "./routes/analytics";
import { internalCronRouter } from "./routes/internal/cron";
import { meRouter } from "./routes/me";
import { publicRouter } from "./routes/public";
import { submissionsRouter } from "./routes/submissions";

export function handleError(err: Error, c: Context) {
  const requestId = c.res.headers.get("x-request-id") ?? undefined;
  if (err instanceof HTTPException) {
    const status = err.status;
    const meta = {
      err,
      requestId,
      method: c.req.method,
      path: c.req.path,
      status,
    };
    if (status >= 500) {
      logger.error(meta, "HTTP exception");
    } else {
      logger.warn(meta, "HTTP exception");
    }
    return err.res ? err.getResponse() : c.json({ error: err.message }, status);
  }

  logger.error(
    { err, requestId, method: c.req.method, path: c.req.path },
    "Unhandled error",
  );
  return c.json({ error: "Internal Server Error" }, 500);
}

const app = new Hono()
  .use(
    "*",
    secureHeaders({
      referrerPolicy: "strict-origin",
      xContentTypeOptions: "nosniff",
      xFrameOptions: "SAMEORIGIN",
    }),
  )
  .use("*", async (c, next) => {
    const requestId = c.req.header("x-request-id") ?? crypto.randomUUID();
    const examCycleId = c.req.header("x-exam-cycle-id");
    c.header("X-Request-Id", requestId);

    const start = performance.now();
    await next();
    const durationMs = Math.round((performance.now() - start) * 100) / 100;
    const status = c.res.status;
    const meta = {
      requestId,
      ...(examCycleId ? { examCycleId } : {}),
      method: c.req.method,
      path: c.req.path,
      status,
      durationMs,
    };

    if (status >= 500) {
      logger.error(meta, "Request failed");
    } else if (status >= 400) {
      logger.warn(meta, "Request client error");
    } else {
      logger.info(meta, "Request completed");
    }
  })
  .use(
    "*",
    cors({
      origin: (requestOrigin) =>
        isAllowedCorsOriginSync(requestOrigin)
          ? requestOrigin
          : env.CORS_ORIGIN,
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: [
        "Content-Type",
        "Authorization",
        "X-Request-Id",
        "X-Exam-Cycle-Id",
        "Idempotency-Key",
      ],
      exposeHeaders: [
        "X-Request-Id",
        "X-Idempotent-Replay",
        "RateLimit-Limit",
        "RateLimit-Remaining",
        "RateLimit-Reset",
      ],
      credentials: true,
    }),
  )
  .use("/api/*", async (c, next) => {
    // Bearer-token cron endpoints have their own secret check and run off-request from GitHub Actions.
    if (c.req.path.startsWith("/api/internal/cron/")) {
      return next();
    }
    // Cached read-only exam catalog serves Next.js SSR from a shared IP; give it its own generous bucket.
    if (
      c.req.method === "GET" &&
      (c.req.path === "/api/public/exam-cycles" ||
        c.req.path.startsWith("/api/public/exam-cycles/") ||
        c.req.path === "/api/public/latest-exams" ||
        c.req.path.startsWith("/api/public/latest-exams/"))
    ) {
      return publicCatalogRateLimiter(c, next);
    }
    return apiRateLimiter(c, next);
  })
  .use("/api/auth/*", async (c, next) => {
    // Keep brute-force protection strict on mutating auth calls (sign-in/sign-up),
    // while preventing read-only session checks from kicking admins out mid-session.
    if (c.req.method === "GET" && c.req.path === "/api/auth/get-session") {
      return adminApiRateLimiter(c, next);
    }
    return authRateLimiter(c, next);
  })
  .use("/api/admin/*", adminApiRateLimiter)
  .onError(handleError)
  .notFound((c) => c.json({ error: "Not Found" }, 404))
  .get(
    "/health",
    defineHandler({ response: healthResponseSchema })(() => ({
      status: "ok" as const,
      runtime: getRuntimeKey(),
      timestamp: new Date().toISOString(),
    })),
  )
  .get(
    "/api/health",
    defineHandler({ response: healthResponseSchema })(() => ({
      status: "ok" as const,
      runtime: getRuntimeKey(),
      timestamp: new Date().toISOString(),
    })),
  )
  .get("/health/ready", async (c) => {
    const snap = await computeReadinessSnapshot();
    const httpStatus =
      snap.status === "draining" || snap.status === "unhealthy" ? 503 : 200;
    return c.json(snap, httpStatus);
  })
  .get("/api/health/ready", async (c) => {
    const snap = await computeReadinessSnapshot();
    const httpStatus =
      snap.status === "draining" || snap.status === "unhealthy" ? 503 : 200;
    return c.json(snap, httpStatus);
  })
  .on(["GET", "POST"], "/api/auth/*", (c) => {
    if (!auth) {
      return c.json({ error: "Authentication service is not configured" }, 503);
    }
    return auth.handler(c.req.raw);
  })
  .get(
    "/api/admin/me",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR", "SUPPORT"),
    (c) =>
      c.json({
        user: c.get("authUser"),
        session: c.get("authSession"),
      }),
  )
  .route("/api/public", publicRouter)
  .route("/api/me", meRouter)
  .route("/api/internal/cron", internalCronRouter)
  .route("/api/submissions", submissionsRouter)
  .route("/api/analytics", analyticsRouter)
  .route("/api/admin", adminRouter)
  .get(
    "/api/hello",
    defineHandler({
      query: helloQuerySchema,
      response: helloResponseSchema,
    })((_c, { query }) => {
      const name = query.name ?? "world";
      return {
        message: `Hello, ${name}!`,
        name,
        timestamp: new Date().toISOString(),
      };
    }),
  );

export type AppType = typeof app;
export { app };
