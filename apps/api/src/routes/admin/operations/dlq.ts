import {
  dlqAcknowledgeInputSchema,
  dlqBulkReplaySchema,
  dlqDiscardInputSchema,
  dlqJobsQuerySchema,
  dlqReplayInputSchema,
} from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import {
  bulkReplayDeadLetterJobs,
  listDeadLetterJobs,
  replayDeadLetterJob,
  resolveDeadLetterJob,
} from "../../../ingestion/queue/dead-letter-admin";
import {
  wakeFetchWorker,
} from "../../../ingestion/worker/runner";
import {
  type AuthVariables,
  getAuthUser,
  requireRole,
} from "../../../middleware/rbac";
import { toAdminRole, uuidParamSchema } from "../../shared/params";

export const adminDlqRouter = new Hono<{ Variables: AuthVariables }>()
  // --- Persistent Dead-Letter Queue (DLQ) ---
  .get(
    "/fetch-queue/dlq",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    defineHandler({ query: dlqJobsQuerySchema })(async (c, { query }) => {
      c.header("Cache-Control", "no-store");
      return c.json(await listDeadLetterJobs(query));
    }),
  )
  .post(
    "/fetch-queue/dlq/bulk-replay",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    defineHandler({ json: dlqBulkReplaySchema })(async (c, { json }) => {
      c.header("Cache-Control", "no-store");
      const actor = getAuthUser(c);
      const result = await bulkReplayDeadLetterJobs({
        input: json,
        actor: { id: actor.id, role: toAdminRole(actor.role) },
        requestId: c.res.headers.get("x-request-id") ?? null,
        onWakeWorker: wakeFetchWorker,
      });
      return c.json(result);
    }),
  )
  .post(
    "/fetch-queue/dlq/:dlqId/replay",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    defineHandler({ json: dlqReplayInputSchema })(async (c, { json }) => {
      c.header("Cache-Control", "no-store");
      const dlqId = c.req.param("dlqId") ?? "";
      if (!uuidParamSchema.safeParse(dlqId).success) {
        return c.json({ error: "Invalid dlqId UUID" }, 400);
      }
      const actor = getAuthUser(c);
      const result = await replayDeadLetterJob({
        dlqId,
        actor: { id: actor.id, role: toAdminRole(actor.role) },
        requestId: c.res.headers.get("x-request-id") ?? null,
        reason: json.reason,
        onWakeWorker: wakeFetchWorker,
      });
      if (!result.ok) {
        return c.json({ error: result.error }, result.httpStatus);
      }
      return c.json(result);
    }),
  )
  .post(
    "/fetch-queue/dlq/:dlqId/acknowledge",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    defineHandler({ json: dlqAcknowledgeInputSchema })(async (c, { json }) => {
      c.header("Cache-Control", "no-store");
      const dlqId = c.req.param("dlqId") ?? "";
      if (!uuidParamSchema.safeParse(dlqId).success) {
        return c.json({ error: "Invalid dlqId UUID" }, 400);
      }
      const actor = getAuthUser(c);
      const result = await resolveDeadLetterJob({
        dlqId,
        targetStatus: "ACKNOWLEDGED",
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
    "/fetch-queue/dlq/:dlqId/discard",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: dlqDiscardInputSchema })(async (c, { json }) => {
      c.header("Cache-Control", "no-store");
      const dlqId = c.req.param("dlqId") ?? "";
      if (!uuidParamSchema.safeParse(dlqId).success) {
        return c.json({ error: "Invalid dlqId UUID" }, 400);
      }
      const actor = getAuthUser(c);
      const result = await resolveDeadLetterJob({
        dlqId,
        targetStatus: "DISCARDED",
        actor: { id: actor.id, role: toAdminRole(actor.role) },
        requestId: c.res.headers.get("x-request-id") ?? null,
        reason: json.reason,
      });
      if (!result.ok) {
        return c.json({ error: result.error }, result.httpStatus);
      }
      return c.json(result);
    }),
  );
