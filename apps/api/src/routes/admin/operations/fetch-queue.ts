import {
  fetchQueueBulkRetrySchema,
  fetchQueueHostResetSchema,
  fetchQueueJobActionSchema,
  fetchQueueJobsQuerySchema,
} from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import {
  bulkRetryFetchQueueJobs,
  cancelFetchQueueJob,
  getFetchQueueJobDetail,
  listFetchQueueJobs,
  releaseStaleFetchJobLock,
  retryFetchQueueJob,
} from "../../../ingestion/queue/fetch-queue-admin";
import {
  getAdminFetchQueueStatus,
} from "../../../ingestion/worker/enqueue-status";
import {
  hostController,
} from "../../../ingestion/worker/controller";
import {
  wakeFetchWorker,
} from "../../../ingestion/worker/runner";
import { getDb, schema } from "../../../lib/infra/db";
import {
  type AuthVariables,
  getAuthUser,
  requireRole,
} from "../../../middleware/rbac";
import { toAdminRole, uuidParamSchema } from "../../shared/params";

export const adminFetchQueueRouter = new Hono<{ Variables: AuthVariables }>()
  // --- Polite SSC Fetch Queue Live Monitor & Recovery Actions ---
  .get(
    "/fetch-queue/status",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    async (c) => {
      c.header("Cache-Control", "no-store");
      const rawCycle = c.req.query("examCycleId");
      const examCycleId =
        rawCycle && rawCycle !== "all"
          ? uuidParamSchema.safeParse(rawCycle).success
            ? rawCycle
            : null
          : undefined;
      if (examCycleId === null) {
        return c.json({ error: "Invalid examCycleId UUID" }, 400);
      }
      return c.json(await getAdminFetchQueueStatus(examCycleId));
    },
  )
  .get(
    "/fetch-queue/jobs",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    defineHandler({ query: fetchQueueJobsQuerySchema })(
      async (c, { query }) => {
        c.header("Cache-Control", "no-store");
        const db = getDb();
        if (!db) {
          return c.json({ error: "Database is not configured" }, 503);
        }
        return c.json(await listFetchQueueJobs(query));
      },
    ),
  )
  .get(
    "/fetch-queue/jobs/:jobId",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    async (c) => {
      c.header("Cache-Control", "no-store");
      const jobId = c.req.param("jobId");
      if (!uuidParamSchema.safeParse(jobId).success) {
        return c.json({ error: "Invalid jobId UUID" }, 400);
      }
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }
      const detail = await getFetchQueueJobDetail(jobId);
      if (!detail) {
        return c.json({ error: "Fetch job not found" }, 404);
      }
      return c.json(detail);
    },
  )
  .post(
    "/fetch-queue/jobs/bulk-retry",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    defineHandler({ json: fetchQueueBulkRetrySchema })(async (c, { json }) => {
      c.header("Cache-Control", "no-store");
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }
      const actor = getAuthUser(c);
      const result = await bulkRetryFetchQueueJobs({
        input: json,
        actor: { id: actor.id, role: toAdminRole(actor.role) },
        requestId: c.res.headers.get("x-request-id") ?? null,
      });
      return c.json(result);
    }),
  )
  .post(
    "/fetch-queue/jobs/:jobId/retry",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    defineHandler({ json: fetchQueueJobActionSchema })(async (c, { json }) => {
      c.header("Cache-Control", "no-store");
      const jobId = c.req.param("jobId");
      if (!jobId || !uuidParamSchema.safeParse(jobId).success) {
        return c.json({ error: "Invalid jobId UUID" }, 400);
      }
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }
      const actor = getAuthUser(c);
      const result = await retryFetchQueueJob({
        jobId,
        actor: { id: actor.id, role: toAdminRole(actor.role) },
        requestId: c.res.headers.get("x-request-id") ?? null,
        reason: json.reason,
      });
      if (!result.ok) {
        return c.json({ error: result.error }, result.httpStatus);
      }
      return c.json(result);
    }),
  )
  .post(
    "/fetch-queue/jobs/:jobId/release-lock",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    defineHandler({ json: fetchQueueJobActionSchema })(async (c, { json }) => {
      c.header("Cache-Control", "no-store");
      const jobId = c.req.param("jobId");
      if (!jobId || !uuidParamSchema.safeParse(jobId).success) {
        return c.json({ error: "Invalid jobId UUID" }, 400);
      }
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }
      const actor = getAuthUser(c);
      const result = await releaseStaleFetchJobLock({
        jobId,
        actor: { id: actor.id, role: toAdminRole(actor.role) },
        requestId: c.res.headers.get("x-request-id") ?? null,
        reason: json.reason,
      });
      if (!result.ok) {
        return c.json({ error: result.error }, result.httpStatus);
      }
      return c.json(result);
    }),
  )
  .post(
    "/fetch-queue/jobs/:jobId/cancel",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    defineHandler({ json: fetchQueueJobActionSchema })(async (c, { json }) => {
      c.header("Cache-Control", "no-store");
      const jobId = c.req.param("jobId");
      if (!jobId || !uuidParamSchema.safeParse(jobId).success) {
        return c.json({ error: "Invalid jobId UUID" }, 400);
      }
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }
      const actor = getAuthUser(c);
      const result = await cancelFetchQueueJob({
        jobId,
        actor: { id: actor.id, role: toAdminRole(actor.role) },
        requestId: c.res.headers.get("x-request-id") ?? null,
        reason: json.reason,
      });
      if (!result.ok) {
        return c.json({ error: result.error }, result.httpStatus);
      }
      return c.json(result);
    }),
  )
  .post(
    "/fetch-queue/hosts/:host/reset-breaker",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: fetchQueueHostResetSchema })(async (c, { json }) => {
      c.header("Cache-Control", "no-store");
      const rawHost = decodeURIComponent(c.req.param("host") ?? "").trim();
      if (!rawHost || rawHost.length > 255) {
        return c.json({ error: "Invalid host parameter" }, 400);
      }
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }
      const reset = hostController.resetHost(rawHost);
      if (!reset) {
        return c.json({ error: "Host not found in active controller" }, 404);
      }
      const actor = getAuthUser(c);
      await db.transaction(async (tx) => {
        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: toAdminRole(actor.role),
          action: "HOST_BREAKER_RESET",
          targetType: "fetch_host",
          targetId: reset.after.host,
          beforeJson: reset.before as unknown as Record<string, unknown>,
          afterJson: {
            ...(reset.after as unknown as Record<string, unknown>),
            reason: json.reason,
          },
          requestId: c.res.headers.get("x-request-id") ?? null,
        });
      });
      wakeFetchWorker();
      return c.json({ host: reset.after });
    }),
  );
