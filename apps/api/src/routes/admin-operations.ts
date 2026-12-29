import {
  type AdminRole,
  type AuditLogCategory,
  type AuditLogQuery,
  attendanceBatchSchema,
  auditLogQuerySchema,
  broadcastNoteInputSchema,
  broadcastNoteUpdateSchema,
  dlqAcknowledgeInputSchema,
  dlqBulkReplaySchema,
  dlqDiscardInputSchema,
  dlqJobsQuerySchema,
  dlqReplayInputSchema,
  fetchQueueBulkRetrySchema,
  fetchQueueHostResetSchema,
  fetchQueueJobActionSchema,
  fetchQueueJobsQuerySchema,
  type QuarantineCounts,
  type QuarantineExistingSubmissionSummary,
  type QuarantineStatus,
  quarantineBulkActionSchema,
  quarantineReviewSchema,
  runtimeSettingsUpdateSchema,
  stripUntrustedHtmlForPreview,
  telegramSettingsUpdateSchema,
  telegramVerifyTokenSchema,
  vacancyBatchSchema,
} from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import { z } from "zod";
import { env } from "../env";
import {
  bulkReplayDeadLetterJobs,
  listDeadLetterJobs,
  replayDeadLetterJob,
  resolveDeadLetterJob,
} from "../ingestion/dead-letter-admin";
import { getParseFailureWindowStats } from "../ingestion/failure-tracker";
import {
  bulkRetryFetchQueueJobs,
  cancelFetchQueueJob,
  getFetchQueueJobDetail,
  listFetchQueueJobs,
  releaseStaleFetchJobLock,
  retryFetchQueueJob,
} from "../ingestion/fetch-queue-admin";
import {
  getAdminFetchQueueStatus,
  hostController,
  wakeFetchWorker,
} from "../ingestion/fetch-worker";
import {
  formatDecisionNote,
  retryParseQuarantineRecord,
} from "../ingestion/retry-parse";
import { readUnstrippedCapture } from "../lib/capture-storage";
import {
  and,
  desc,
  eq,
  getDb,
  gte,
  ilike,
  inArray,
  lte,
  or,
  schema,
  sql,
} from "../lib/db";
import {
  getRuntimeSettings,
  updateRuntimeSettings,
} from "../lib/runtime-settings";
import {
  CACHE_INVALIDATION_CHANNELS,
  publishCacheInvalidation,
} from "../lib/storage";
import {
  getResolvedTelegramConfig,
  toTelegramSettingsDto,
  updateTelegramSettings,
  verifyTelegramBotToken,
} from "../lib/telegram-settings";
import {
  computeReadinessSnapshot,
  isTelegramAlertConfigured,
  uptimeAlerts,
} from "../lib/uptime-alerts";
import { broadcastRateLimiter } from "../middleware/rate-limit";
import {
  type AuthVariables,
  getAuthUser,
  requireRole,
} from "../middleware/rbac";
import { escapeCsvCell } from "./admin-candidates";
import { fillHourlyVelocityBuckets } from "./admin-overview-helpers";

function toAdminRole(role: string): AdminRole {
  if (
    role === "SUPER_ADMIN" ||
    role === "KEY_MODERATOR" ||
    role === "SUPPORT"
  ) {
    return role;
  }
  return "SUPPORT";
}

const uuidParamSchema = z.uuid();

const AUDIT_DESTRUCTIVE_SQL = sql`(
  upper(${schema.auditLogs.action}) like '%DELETE%'
  or upper(${schema.auditLogs.action}) like '%ROLLBACK%'
  or upper(${schema.auditLogs.action}) like '%PURGE%'
  or upper(${schema.auditLogs.action}) like '%DISCARD%'
  or upper(${schema.auditLogs.action}) like '%CANCEL%'
  or upper(${schema.auditLogs.action}) like '%RESET%'
  or upper(${schema.auditLogs.action}) like '%FREEZE%'
  or upper(${schema.auditLogs.action}) like '%DEDUPE%'
)`;

const AUDIT_MODERATION_SQL = sql`(
  upper(${schema.auditLogs.action}) like '%QUARANTINE%'
  or upper(${schema.auditLogs.action}) like '%CANDIDATE%'
  or upper(${schema.auditLogs.action}) like '%OBJECTION%'
  or upper(${schema.auditLogs.action}) like '%PROFILE_CHANGE%'
  or upper(${schema.auditLogs.action}) like '%DLQ_%'
  or upper(${schema.auditLogs.action}) like '%FETCH_JOB%'
  or upper(${schema.auditLogs.action}) like '%BROADCAST%'
  or upper(${schema.auditLogs.action}) like '%RESCORE%'
)`;

const AUDIT_EXPORTS_SQL = sql`(upper(${schema.auditLogs.action}) like '%EXPORT%')`;

function buildAuditCategorySql(category: AuditLogCategory) {
  if (category === "EXPORTS") return AUDIT_EXPORTS_SQL;
  if (category === "DESTRUCTIVE") {
    return sql`not ${AUDIT_EXPORTS_SQL} and ${AUDIT_DESTRUCTIVE_SQL}`;
  }
  if (category === "MODERATION") {
    return sql`not ${AUDIT_EXPORTS_SQL} and not ${AUDIT_DESTRUCTIVE_SQL} and ${AUDIT_MODERATION_SQL}`;
  }
  if (category === "CONFIG") {
    return sql`not ${AUDIT_EXPORTS_SQL} and not ${AUDIT_DESTRUCTIVE_SQL} and not ${AUDIT_MODERATION_SQL}`;
  }
  return undefined;
}

function buildAuditLogWhereClause(query: AuditLogQuery) {
  const conditions = [];
  if (query.actorRole) {
    conditions.push(eq(schema.auditLogs.actorRole, query.actorRole));
  }
  if (query.actorUserId) {
    conditions.push(eq(schema.auditLogs.actorUserId, query.actorUserId));
  }
  if (query.action) {
    conditions.push(eq(schema.auditLogs.action, query.action));
  }
  if (query.category && query.category !== "ALL") {
    const catSql = buildAuditCategorySql(query.category);
    if (catSql) conditions.push(catSql);
  }
  if (query.targetType) {
    conditions.push(eq(schema.auditLogs.targetType, query.targetType));
  }
  if (query.targetId) {
    conditions.push(eq(schema.auditLogs.targetId, query.targetId));
  }
  if (query.requestId) {
    conditions.push(eq(schema.auditLogs.requestId, query.requestId));
  }
  if (query.from) {
    conditions.push(gte(schema.auditLogs.createdAt, new Date(query.from)));
  }
  if (query.to) {
    conditions.push(lte(schema.auditLogs.createdAt, new Date(query.to)));
  }
  if (query.q) {
    const pattern = `%${query.q}%`;
    conditions.push(
      or(
        ilike(schema.auditLogs.action, pattern),
        ilike(schema.auditLogs.targetType, pattern),
        ilike(schema.auditLogs.targetId, pattern),
        ilike(schema.auditLogs.actorUserId, pattern),
        ilike(schema.auditLogs.requestId, pattern),
        ilike(schema.user.email, pattern),
        ilike(schema.user.name, pattern),
        sql`coalesce(${schema.auditLogs.afterJson}->>'reason', '') ilike ${pattern}`,
      ),
    );
  }
  return conditions.length > 0 ? and(...conditions) : undefined;
}

export const adminOperationsRouter = new Hono<{ Variables: AuthVariables }>()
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
  )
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
  )
  // --- Uptime Readiness & Telegram Alert Controls (never exposes secrets) ---
  .get(
    "/alerts/status",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    async (c) => {
      c.header("Cache-Control", "no-store");
      const [readiness, cfg, telegramConfigured] = await Promise.all([
        computeReadinessSnapshot(),
        getResolvedTelegramConfig(),
        isTelegramAlertConfigured(),
      ]);
      return c.json({
        telegramConfigured,
        alertsEnabled: cfg.alertsEnabled,
        dlqThreshold: cfg.dlqThreshold,
        cooldownMs: cfg.cooldownMs,
        quietHoursEnabled: cfg.quietHoursEnabled,
        quietStartIst: cfg.quietStartIst,
        quietEndIst: cfg.quietEndIst,
        activeAlerts: uptimeAlerts.getActiveAlerts(),
        readiness,
      });
    },
  )
  .get(
    "/alerts/settings",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    async (c) => {
      c.header("Cache-Control", "no-store");
      const cfg = await getResolvedTelegramConfig();
      return c.json({ settings: toTelegramSettingsDto(cfg) });
    },
  )
  .put(
    "/alerts/settings",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: telegramSettingsUpdateSchema })(
      async (c, { json }) => {
        c.header("Cache-Control", "no-store");
        const actor = getAuthUser(c);
        try {
          const settings = await updateTelegramSettings({
            input: json,
            actorId: actor.id,
            actorRole: toAdminRole(actor.role),
            requestId: c.res.headers.get("x-request-id") ?? null,
          });
          return c.json({ settings });
        } catch (err) {
          return c.json(
            {
              error:
                err instanceof Error
                  ? err.message
                  : "Failed to save Telegram settings",
            },
            400,
          );
        }
      },
    ),
  )
  .post(
    "/alerts/verify-token",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: telegramVerifyTokenSchema })(async (c, { json }) => {
      c.header("Cache-Control", "no-store");
      let token = json.botToken?.trim();
      if (!token) {
        const cfg = await getResolvedTelegramConfig();
        token = cfg.botToken ?? undefined;
      }
      if (!token) {
        return c.json(
          {
            ok: false,
            error: "No Bot Token provided or configured yet.",
          },
          400,
        );
      }
      const result = await verifyTelegramBotToken(token);
      if (!result.ok) {
        return c.json(result, 400);
      }
      return c.json(result);
    }),
  )
  .post("/alerts/test", requireRole("SUPER_ADMIN"), async (c) => {
    c.header("Cache-Control", "no-store");
    const db = getDb();
    const actor = getAuthUser(c);
    const result = await uptimeAlerts.sendDirectTest(actor.email || actor.id);
    if (db) {
      await db.insert(schema.auditLogs).values({
        actorUserId: actor.id,
        actorRole: toAdminRole(actor.role),
        action: "UPTIME_ALERT_TEST",
        targetType: "uptime_alerts",
        targetId: "telegram",
        beforeJson: null,
        afterJson: { sent: result.sent, reason: result.reason ?? null },
        requestId: c.res.headers.get("x-request-id") ?? null,
      });
    }
    if (!result.sent) {
      return c.json({ ok: false, error: result.reason }, 400);
    }
    return c.json({ ok: true, channel: "telegram" });
  })
  // --- Distinct Shift Keys for an Exam Cycle (used by Attendance & Final Key Diff editors) ---
  .get(
    "/exam-cycles/:examCycleId/shifts",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR", "SUPPORT"),
    async (c) => {
      const examCycleId = c.req.param("examCycleId");
      if (!uuidParamSchema.safeParse(examCycleId).success) {
        return c.json({ error: "Invalid examCycleId UUID" }, 400);
      }
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }
      const rows = await db
        .select({
          shiftKey: schema.submissions.shiftKey,
          candidateCount: sql<number>`count(*)::int`,
        })
        .from(schema.submissions)
        .where(
          and(
            eq(schema.submissions.examCycleId, examCycleId),
            eq(schema.submissions.isQuarantined, false),
            eq(schema.submissions.isPartial, false),
          ),
        )
        .groupBy(schema.submissions.shiftKey)
        .orderBy(schema.submissions.shiftKey);

      return c.json({ examCycleId, shifts: rows });
    },
  )
  // --- Live Peak-Day Runtime Settings & Kill Switches ---
  .get(
    "/runtime-settings",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    async (c) => c.json({ settings: await getRuntimeSettings() }),
  )
  .patch(
    "/runtime-settings",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: runtimeSettingsUpdateSchema })(
      async (c, { json }) => {
        const db = getDb();
        if (!db) {
          return c.json({ error: "Database is not configured" }, 503);
        }
        const actor = getAuthUser(c);
        const actorRole = toAdminRole(actor.role);
        const requestId = c.res.headers.get("x-request-id") ?? null;

        const settings = await updateRuntimeSettings({
          input: json,
          actorId: actor.id,
          actorRole,
          requestId,
        });

        return c.json({ settings });
      },
    ),
  )
  // --- Live Command Center Overview ---
  .get(
    "/overview/:examCycleId",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR", "SUPPORT"),
    async (c) => {
      const examCycleId = c.req.param("examCycleId");
      if (!uuidParamSchema.safeParse(examCycleId).success) {
        return c.json({ error: "Invalid examCycleId UUID" }, 400);
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const actor = getAuthUser(c);
      const canSeeModeration =
        actor.role === "SUPER_ADMIN" || actor.role === "KEY_MODERATOR";

      const [cycle] = await db
        .select()
        .from(schema.examCycles)
        .where(eq(schema.examCycles.id, examCycleId))
        .limit(1);

      if (!cycle) {
        return c.json({ error: "Exam cycle not found" }, 404);
      }

      const [
        submissionCountsRows,
        velocityBucketsRows,
        parserRows,
        formulaRows,
        releaseRows,
        attendanceCountRows,
        vacancyCountRows,
        quarantinePendingCountRows,
        objectionsOpenCountRows,
        profileChangePendingCountRows,
        failedCapturesCountRows,
        queueCountRows,
        dlqCountRows,
        discoveryPendingCountRows,
        quarantinePreviewRows,
        objectionsPreviewRows,
        failedCapturesPreviewRows,
        profileChangesPreviewRows,
        recentAuditRows,
        parseWindow,
      ] = await Promise.all([
        db
          .select({
            activeCount: sql<number>`count(*) filter (where ${schema.submissions.isQuarantined} = false and ${schema.submissions.isPartial} = false)::int`,
            partialCount: sql<number>`count(*) filter (where ${schema.submissions.isPartial} = true)::int`,
            quarantinedCount: sql<number>`count(*) filter (where ${schema.submissions.isQuarantined} = true)::int`,
            totalCount: sql<number>`count(*) filter (where ${schema.submissions.isPartial} = false)::int`,
            last5m: sql<number>`count(*) filter (where ${schema.submissions.isPartial} = false and ${schema.submissions.createdAt} >= now() - interval '5 minutes')::int`,
            last15m: sql<number>`count(*) filter (where ${schema.submissions.isPartial} = false and ${schema.submissions.createdAt} >= now() - interval '15 minutes')::int`,
          })
          .from(schema.submissions)
          .where(eq(schema.submissions.examCycleId, examCycleId)),
        db
          .select({
            hourIso: sql<string>`to_char(date_trunc('hour', ${schema.submissions.createdAt}) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:00:00"Z"')`,
            count: sql<number>`count(*)::int`,
          })
          .from(schema.submissions)
          .where(
            and(
              eq(schema.submissions.examCycleId, examCycleId),
              eq(schema.submissions.isPartial, false),
              sql`${schema.submissions.createdAt} >= date_trunc('hour', now()) - interval '11 hours'`,
            ),
          )
          .groupBy(sql`date_trunc('hour', ${schema.submissions.createdAt})`),
        cycle.activeParserProfileId
          ? db
              .select({
                id: schema.parserProfiles.id,
                version: schema.parserProfiles.version,
                fixturePassCount: schema.parserProfiles.fixturePassCount,
                fixtureTotalCount: schema.parserProfiles.fixtureTotalCount,
                createdAt: schema.parserProfiles.createdAt,
              })
              .from(schema.parserProfiles)
              .where(eq(schema.parserProfiles.id, cycle.activeParserProfileId))
              .limit(1)
          : Promise.resolve([]),
        cycle.activeNormalizationFormulaId
          ? db
              .select({
                id: schema.normalizationFormulas.id,
                version: schema.normalizationFormulas.version,
                presetName: schema.normalizationFormulas.presetName,
                goldenTestsPassed:
                  schema.normalizationFormulas.goldenTestsPassed,
                createdAt: schema.normalizationFormulas.createdAt,
              })
              .from(schema.normalizationFormulas)
              .where(
                eq(
                  schema.normalizationFormulas.id,
                  cycle.activeNormalizationFormulaId,
                ),
              )
              .limit(1)
          : Promise.resolve([]),
        cycle.activeAnswerKeyReleaseId
          ? db
              .select({
                id: schema.answerKeyReleases.id,
                version: schema.answerKeyReleases.version,
                stage: schema.answerKeyReleases.stage,
                status: schema.answerKeyReleases.status,
              })
              .from(schema.answerKeyReleases)
              .where(
                eq(schema.answerKeyReleases.id, cycle.activeAnswerKeyReleaseId),
              )
              .limit(1)
          : Promise.resolve([]),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(schema.expectedAttendance)
          .where(eq(schema.expectedAttendance.examCycleId, examCycleId)),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(schema.postVacancies)
          .where(eq(schema.postVacancies.examCycleId, examCycleId)),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(schema.quarantine)
          .where(
            and(
              eq(schema.quarantine.examCycleId, examCycleId),
              inArray(schema.quarantine.status, ["PENDING", "ESCALATED"]),
            ),
          ),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(schema.objectionReviews)
          .where(
            and(
              eq(schema.objectionReviews.examCycleId, examCycleId),
              eq(schema.objectionReviews.decision, "OPEN"),
            ),
          ),
        canSeeModeration
          ? db
              .select({ count: sql<number>`count(*)::int` })
              .from(schema.profileChangeRequests)
              .where(
                and(
                  eq(schema.profileChangeRequests.examCycleId, examCycleId),
                  eq(schema.profileChangeRequests.status, "PENDING"),
                ),
              )
          : Promise.resolve([{ count: 0 }]),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(schema.quarantine)
          .where(
            and(
              eq(schema.quarantine.examCycleId, examCycleId),
              eq(schema.quarantine.reason, "PARSE_FAILURE_CAPTURE"),
              inArray(schema.quarantine.status, ["PENDING", "ESCALATED"]),
            ),
          ),
        canSeeModeration
          ? db
              .select({
                activeCount: sql<number>`count(*) filter (where ${schema.fetchJobs.status} in ('QUEUED', 'FETCHING', 'REQUEUED'))::int`,
                failedCount: sql<number>`count(*) filter (where ${schema.fetchJobs.status} = 'FAILED')::int`,
              })
              .from(schema.fetchJobs)
              .where(eq(schema.fetchJobs.examCycleId, examCycleId))
          : Promise.resolve([{ activeCount: 0, failedCount: 0 }]),
        canSeeModeration
          ? db
              .select({ count: sql<number>`count(*)::int` })
              .from(schema.deadLetterJobs)
              .where(
                and(
                  eq(schema.deadLetterJobs.examCycleId, examCycleId),
                  eq(schema.deadLetterJobs.status, "OPEN"),
                ),
              )
          : Promise.resolve([{ count: 0 }]),
        canSeeModeration
          ? db
              .select({
                pendingCount: sql<number>`count(*) filter (where ${schema.examDiscoveryItems.status} = 'PENDING')::int`,
                newCount: sql<number>`count(*) filter (where ${schema.examDiscoveryItems.status} = 'PENDING' and ${schema.examDiscoveryItems.seenAt} is null)::int`,
              })
              .from(schema.examDiscoveryItems)
          : Promise.resolve([{ pendingCount: 0, newCount: 0 }]),
        canSeeModeration
          ? db
              .select({
                id: schema.quarantine.id,
                rollNumber: schema.quarantine.rollNumber,
                reason: schema.quarantine.reason,
                status: schema.quarantine.status,
                createdAt: schema.quarantine.createdAt,
              })
              .from(schema.quarantine)
              .where(
                and(
                  eq(schema.quarantine.examCycleId, examCycleId),
                  inArray(schema.quarantine.status, ["PENDING", "ESCALATED"]),
                ),
              )
              .orderBy(desc(schema.quarantine.createdAt))
              .limit(5)
          : Promise.resolve([]),
        canSeeModeration
          ? db
              .select({
                id: schema.objectionReviews.id,
                shiftKey: schema.objectionReviews.shiftKey,
                questionId: schema.objectionReviews.questionId,
                decision: schema.objectionReviews.decision,
                pinnedNote: schema.objectionReviews.pinnedNote,
                updatedAt: schema.objectionReviews.updatedAt,
              })
              .from(schema.objectionReviews)
              .where(
                and(
                  eq(schema.objectionReviews.examCycleId, examCycleId),
                  eq(schema.objectionReviews.decision, "OPEN"),
                ),
              )
              .orderBy(desc(schema.objectionReviews.updatedAt))
              .limit(5)
          : Promise.resolve([]),
        canSeeModeration
          ? db
              .select({
                id: schema.quarantine.id,
                rollNumber: schema.quarantine.rollNumber,
                reason: schema.quarantine.reason,
                status: schema.quarantine.status,
                createdAt: schema.quarantine.createdAt,
              })
              .from(schema.quarantine)
              .where(
                and(
                  eq(schema.quarantine.examCycleId, examCycleId),
                  eq(schema.quarantine.reason, "PARSE_FAILURE_CAPTURE"),
                  inArray(schema.quarantine.status, ["PENDING", "ESCALATED"]),
                ),
              )
              .orderBy(desc(schema.quarantine.createdAt))
              .limit(5)
          : Promise.resolve([]),
        canSeeModeration
          ? db
              .select({
                id: schema.profileChangeRequests.id,
                submissionId: schema.profileChangeRequests.submissionId,
                rollNumber: schema.profileChangeRequests.rollNumber,
                reasonNote: schema.profileChangeRequests.reasonNote,
                createdAt: schema.profileChangeRequests.createdAt,
              })
              .from(schema.profileChangeRequests)
              .where(
                and(
                  eq(schema.profileChangeRequests.examCycleId, examCycleId),
                  eq(schema.profileChangeRequests.status, "PENDING"),
                ),
              )
              .orderBy(desc(schema.profileChangeRequests.createdAt))
              .limit(5)
          : Promise.resolve([]),
        db
          .select({
            id: schema.auditLogs.id,
            actorUserId: schema.auditLogs.actorUserId,
            actorRole: schema.auditLogs.actorRole,
            action: schema.auditLogs.action,
            targetType: schema.auditLogs.targetType,
            targetId: schema.auditLogs.targetId,
            createdAt: schema.auditLogs.createdAt,
          })
          .from(schema.auditLogs)
          .orderBy(desc(schema.auditLogs.createdAt))
          .limit(6),
        getParseFailureWindowStats({
          examCycleId,
          thresholdPct: cycle.parseFailureThresholdPct,
        }),
      ]);

      const rawCounts = submissionCountsRows[0] ?? {
        activeCount: 0,
        partialCount: 0,
        quarantinedCount: 0,
        totalCount: 0,
        last5m: 0,
        last15m: 0,
      };
      const submissionCounts = {
        activeCount: rawCounts.activeCount,
        partialCount: rawCounts.partialCount,
        quarantinedCount: rawCounts.quarantinedCount,
        totalCount: rawCounts.totalCount,
      };
      const velocityBuckets = fillHourlyVelocityBuckets(
        velocityBucketsRows,
        Date.now(),
        12,
      );
      const last12hTotal = velocityBuckets.reduce((acc, b) => acc + b.count, 0);
      const quarantinePendingCount = quarantinePendingCountRows[0]?.count ?? 0;
      const objectionsOpenCount = objectionsOpenCountRows[0]?.count ?? 0;
      const profileChangePendingCount =
        profileChangePendingCountRows[0]?.count ?? 0;
      const failedCapturesCount = failedCapturesCountRows[0]?.count ?? 0;
      const queueActiveCount = queueCountRows[0]?.activeCount ?? 0;
      const queueFailedCount = queueCountRows[0]?.failedCount ?? 0;
      const dlqOpenCount = dlqCountRows[0]?.count ?? 0;
      const discoveryPendingCount =
        discoveryPendingCountRows[0]?.pendingCount ?? 0;
      const discoveryNewCount = discoveryPendingCountRows[0]?.newCount ?? 0;
      const openBreakersCount = canSeeModeration
        ? hostController.getSnapshots().filter((h) => h.breakerState === "OPEN")
            .length
        : 0;

      return c.json({
        examCycleId,
        rankRefreshAt: cycle.rankRefreshAt?.toISOString() ?? null,
        parseFailureThresholdPct: cycle.parseFailureThresholdPct,
        submissions: submissionCounts,
        velocity: {
          last5m: rawCounts.last5m,
          last15m: rawCounts.last15m,
          last12hTotal,
          buckets: velocityBuckets,
        },
        parseWindow,
        readiness: {
          activeParserProfile: parserRows[0] ?? null,
          activeNormalizationFormula: formulaRows[0] ?? null,
          activeAnswerKeyRelease: releaseRows[0] ?? null,
          attendanceRowCount: attendanceCountRows[0]?.count ?? 0,
          vacancyRowCount: vacancyCountRows[0]?.count ?? 0,
        },
        counts: {
          quarantinePendingCount,
          objectionsOpenCount,
          profileChangePendingCount,
          failedCapturesCount,
          pendingModerationTotal:
            quarantinePendingCount +
            objectionsOpenCount +
            profileChangePendingCount,
          queueActiveCount,
          queueFailedCount,
          dlqOpenCount,
          discoveryPendingCount,
          discoveryNewCount,
          openBreakersCount,
        },
        needsAttention: {
          quarantine: quarantinePreviewRows,
          objections: objectionsPreviewRows,
          failedCaptures: failedCapturesPreviewRows,
          profileChanges: profileChangesPreviewRows,
        },
        recentAuditLogs: recentAuditRows,
      });
    },
  )
  // --- Quarantine Review ---
  .get(
    "/quarantine/:examCycleId",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    async (c) => {
      const examCycleId = c.req.param("examCycleId");
      if (!uuidParamSchema.safeParse(examCycleId).success) {
        return c.json({ error: "Invalid examCycleId UUID" }, 400);
      }
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const [rawItems, countRows] = await Promise.all([
        db
          .select()
          .from(schema.quarantine)
          .where(eq(schema.quarantine.examCycleId, examCycleId))
          .orderBy(desc(schema.quarantine.createdAt))
          .limit(500),
        db
          .select({
            status: schema.quarantine.status,
            reason: schema.quarantine.reason,
            count: sql<number>`count(*)::int`,
          })
          .from(schema.quarantine)
          .where(eq(schema.quarantine.examCycleId, examCycleId))
          .groupBy(schema.quarantine.status, schema.quarantine.reason),
      ]);

      const counts: QuarantineCounts = {
        total: 0,
        pending: 0,
        escalated: 0,
        resolved: 0,
        byReason: {
          PARSE_FAILURE_CAPTURE: 0,
          CONFLICTING_DUPLICATE_ROLL: 0,
          IMPOSSIBLE_SCORE_BOUNDS: 0,
          TAMPERED_HTML_CHECKSUM: 0,
        },
      };
      for (const row of countRows) {
        counts.total += row.count;
        if (row.status === "PENDING") counts.pending += row.count;
        else if (row.status === "ESCALATED") counts.escalated += row.count;
        else counts.resolved += row.count;
        counts.byReason[row.reason] += row.count;
      }

      const duplicateRolls = [
        ...new Set(
          rawItems
            .filter(
              (item) =>
                item.reason === "CONFLICTING_DUPLICATE_ROLL" &&
                typeof item.rollNumber === "string" &&
                item.rollNumber.trim().length > 0,
            )
            .map((item) => item.rollNumber as string),
        ),
      ];

      const existingByRoll = new Map<
        string,
        QuarantineExistingSubmissionSummary[]
      >();

      if (duplicateRolls.length > 0) {
        const matchingSubmissions = await db
          .select({
            id: schema.submissions.id,
            candidateName: schema.submissions.candidateName,
            rollNumber: schema.submissions.rollNumber,
            shiftKey: schema.submissions.shiftKey,
            verticalCategory: schema.submissions.verticalCategory,
            horizontalCategory: schema.submissions.horizontalCategory,
            gender: schema.submissions.gender,
            regionCode: schema.submissions.regionCode,
            paperLanguage: schema.submissions.paperLanguage,
            sourceType: schema.submissions.sourceType,
            sourceUrl: schema.submissions.sourceUrl,
            createdAt: schema.submissions.createdAt,
          })
          .from(schema.submissions)
          .where(
            and(
              eq(schema.submissions.examCycleId, examCycleId),
              inArray(schema.submissions.rollNumber, duplicateRolls),
              eq(schema.submissions.isQuarantined, false),
            ),
          )
          .orderBy(desc(schema.submissions.createdAt));

        const subIds = matchingSubmissions.map((s) => s.id);
        const latestSnapshotBySub = new Map<
          string,
          {
            rawScore: string;
            bonusMarks: string;
            accuracyPct: string;
            rightCount: number;
            wrongCount: number;
            unattemptedCount: number;
          }
        >();

        if (subIds.length > 0) {
          const snaps = await db
            .select({
              submissionId: schema.scoreSnapshots.submissionId,
              rawScore: schema.scoreSnapshots.rawScore,
              bonusMarks: schema.scoreSnapshots.bonusMarks,
              accuracyPct: schema.scoreSnapshots.accuracyPct,
              rightCount: schema.scoreSnapshots.rightCount,
              wrongCount: schema.scoreSnapshots.wrongCount,
              unattemptedCount: schema.scoreSnapshots.unattemptedCount,
            })
            .from(schema.scoreSnapshots)
            .where(inArray(schema.scoreSnapshots.submissionId, subIds))
            .orderBy(desc(schema.scoreSnapshots.version));

          for (const snap of snaps) {
            if (!latestSnapshotBySub.has(snap.submissionId)) {
              latestSnapshotBySub.set(snap.submissionId, {
                rawScore: snap.rawScore,
                bonusMarks: snap.bonusMarks,
                accuracyPct: snap.accuracyPct,
                rightCount: snap.rightCount,
                wrongCount: snap.wrongCount,
                unattemptedCount: snap.unattemptedCount,
              });
            }
          }
        }

        for (const sub of matchingSubmissions) {
          const snap = latestSnapshotBySub.get(sub.id);
          const list = existingByRoll.get(sub.rollNumber) ?? [];
          list.push({
            id: sub.id,
            candidateName: sub.candidateName,
            rollNumber: sub.rollNumber,
            shiftKey: sub.shiftKey,
            verticalCategory: sub.verticalCategory,
            horizontalCategory: sub.horizontalCategory,
            gender: sub.gender,
            regionCode: sub.regionCode,
            paperLanguage: sub.paperLanguage,
            sourceType: sub.sourceType,
            sourceUrl: sub.sourceUrl,
            rawScore: snap?.rawScore ?? null,
            bonusMarks: snap?.bonusMarks ?? null,
            accuracyPct: snap?.accuracyPct ?? null,
            rightCount: snap?.rightCount ?? null,
            wrongCount: snap?.wrongCount ?? null,
            unattemptedCount: snap?.unattemptedCount ?? null,
            createdAt: sub.createdAt.toISOString(),
          });
          existingByRoll.set(sub.rollNumber, list);
        }
      }

      const items = rawItems.map((item) => {
        const candidates =
          item.reason === "CONFLICTING_DUPLICATE_ROLL" && item.rollNumber
            ? (existingByRoll.get(item.rollNumber) ?? [])
            : [];
        const existingSubmission =
          candidates.find((cand) => cand.id !== item.submissionId) ?? null;
        return {
          ...item,
          existingSubmission,
        };
      });

      return c.json({ examCycleId, items, counts });
    },
  )
  .get(
    "/quarantine/:id/html-preview",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    async (c) => {
      const id = c.req.param("id");
      if (!uuidParamSchema.safeParse(id).success) {
        return c.json({ error: "Invalid quarantine id UUID" }, 400);
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const [row] = await db
        .select({
          id: schema.quarantine.id,
          rawHtmlStorageKey: schema.quarantine.rawHtmlStorageKey,
          details: schema.quarantine.details,
          rawPayload: schema.quarantine.rawPayload,
        })
        .from(schema.quarantine)
        .where(eq(schema.quarantine.id, id))
        .limit(1);

      if (!row) {
        return c.json({ error: "Quarantine record not found" }, 404);
      }
      if (!row.rawHtmlStorageKey) {
        return c.json(
          { error: "No HTML file capture is stored for this record" },
          404,
        );
      }

      let rawHtml: string;
      try {
        rawHtml = await readUnstrippedCapture({
          storageKey: row.rawHtmlStorageKey,
          encryptionKeyBase64: env.CAPTURE_ENCRYPTION_KEY,
        });
      } catch (err) {
        return c.json(
          {
            error:
              err instanceof Error
                ? `Could not read capture: ${err.message}`
                : "Could not read capture file",
          },
          404,
        );
      }

      // Sanitize strictly in memory; stored unstripped HTML file on disk is never modified.
      const sanitizedHtml = stripUntrustedHtmlForPreview(rawHtml);
      const fileName =
        typeof row.details.fileName === "string" && row.details.fileName.trim()
          ? row.details.fileName
          : typeof row.rawPayload.fileName === "string" &&
              row.rawPayload.fileName.trim()
            ? row.rawPayload.fileName
            : null;

      c.header("Cache-Control", "no-store");
      c.header("X-Content-Type-Options", "nosniff");
      return c.json({
        id: row.id,
        fileName,
        byteLength: Buffer.byteLength(rawHtml, "utf8"),
        sanitized: true as const,
        html: sanitizedHtml,
      });
    },
  )
  .post(
    "/quarantine/:id/retry-parse",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    async (c) => {
      const id = c.req.param("id");
      if (!uuidParamSchema.safeParse(id).success) {
        return c.json({ ok: false, error: "Invalid quarantine id UUID" }, 400);
      }

      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;
      const outcome = await retryParseQuarantineRecord({
        quarantineId: id,
        actor: { id: actor.id, role: toAdminRole(actor.role) },
        requestId,
      });
      return c.json(outcome.body, outcome.status);
    },
  )
  .post(
    "/quarantine/bulk-action",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    defineHandler({ json: quarantineBulkActionSchema })(async (c, { json }) => {
      const uniqueIds = [...new Set(json.ids)];
      const actor = getAuthUser(c);
      const actorRole = toAdminRole(actor.role);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      if (json.action === "RETRY_PARSE") {
        const succeeded: string[] = [];
        const failed: Array<{
          id: string;
          error: string;
          code?: string;
          failedFields?: string[];
        }> = [];

        for (const id of uniqueIds) {
          const outcome = await retryParseQuarantineRecord({
            quarantineId: id,
            actor: { id: actor.id, role: actorRole },
            requestId,
          });
          if (outcome.status === 200) {
            succeeded.push(id);
          } else {
            failed.push({
              id,
              error: outcome.body.error,
              ...(outcome.body.code ? { code: outcome.body.code } : {}),
              ...(outcome.body.failedFields
                ? { failedFields: outcome.body.failedFields }
                : {}),
            });
          }
        }

        return c.json({
          action: json.action,
          succeeded,
          failed,
        });
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const nextStatus: QuarantineStatus =
        json.action === "DISMISS" ? "DISMISSED" : "REJECTED";
      const auditAction =
        json.action === "DISMISS" ? "QUARANTINE_DISMISS" : "QUARANTINE_REJECT";
      const finalNote = formatDecisionNote(
        json.decisionReason?.code,
        json.decisionReason?.note ?? json.resolutionNote,
        json.action === "DISMISS"
          ? "Dismissed via bulk action"
          : "Rejected via bulk action",
      );

      const bulkResult = await db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(schema.quarantine)
          .where(inArray(schema.quarantine.id, uniqueIds));

        const foundMap = new Map(rows.map((r) => [r.id, r]));
        const succeeded: string[] = [];
        const failed: Array<{ id: string; error: string }> = [];
        const touchedCycles = new Set<string>();
        const foundRows: typeof rows = [];
        const now = new Date();

        for (const id of uniqueIds) {
          const existing = foundMap.get(id);
          if (!existing) {
            failed.push({ id, error: "Quarantine record not found" });
            continue;
          }
          foundRows.push(existing);
          touchedCycles.add(existing.examCycleId);
          succeeded.push(id);
        }

        if (foundRows.length > 0) {
          const foundIds = foundRows.map((r) => r.id);
          const detailPatch = JSON.stringify({
            decisionAction: json.action,
            ...(json.decisionReason
              ? { decisionReason: json.decisionReason }
              : {}),
          });

          // 1) Batch update quarantine rows while preserving existing details JSONB.
          await tx
            .update(schema.quarantine)
            .set({
              status: nextStatus,
              resolutionNote: finalNote,
              reviewedBy: actor.id,
              reviewedAt: now,
              details: sql`COALESCE(${schema.quarantine.details}, '{}'::jsonb) || ${detailPatch}::jsonb`,
            })
            .where(inArray(schema.quarantine.id, foundIds));

          // 2) Batch mark linked submissions quarantined.
          const linkedSubIds = [
            ...new Set(
              foundRows
                .map((r) => r.submissionId)
                .filter((sid): sid is string => Boolean(sid)),
            ),
          ];
          if (linkedSubIds.length > 0) {
            await tx
              .update(schema.submissions)
              .set({
                isQuarantined: true,
                updatedAt: now,
              })
              .where(inArray(schema.submissions.id, linkedSubIds));
          }

          // 3) Single batched audit_logs insert.
          await tx.insert(schema.auditLogs).values(
            foundRows.map((existing) => ({
              actorUserId: actor.id,
              actorRole,
              action: auditAction,
              targetType: "quarantine",
              targetId: existing.id,
              beforeJson: {
                status: existing.status,
                submissionId: existing.submissionId,
              },
              afterJson: {
                status: nextStatus,
                action: json.action,
                decisionReason: json.decisionReason ?? null,
                resolutionNote: finalNote,
                bulk: true,
                submissionId: existing.submissionId,
              },
              requestId,
            })),
          );
        }

        return { succeeded, failed, touchedCycles: [...touchedCycles] };
      });

      for (const cycleId of bulkResult.touchedCycles) {
        await publishCacheInvalidation(
          CACHE_INVALIDATION_CHANNELS.analytics,
          cycleId,
        );
      }

      return c.json({
        action: json.action,
        succeeded: bulkResult.succeeded,
        failed: bulkResult.failed,
      });
    }),
  )
  .patch(
    "/quarantine/:id",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    defineHandler({ json: quarantineReviewSchema })(async (c, { json }) => {
      const id = c.req.param("id");
      if (!id || !uuidParamSchema.safeParse(id).success) {
        return c.json({ error: "Valid quarantine id UUID is required" }, 400);
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const actor = getAuthUser(c);
      const actorRole = toAdminRole(actor.role);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      let nextStatus: QuarantineStatus;
      let effectiveAction: "APPROVE" | "REJECT" | "DISMISS" | "ESCALATE";
      let auditAction: string;

      if (json.duplicateResolution === "KEEP_ORIGINAL") {
        nextStatus = "REJECTED";
        effectiveAction = "REJECT";
        auditAction = "QUARANTINE_DUPLICATE_KEEP_ORIGINAL";
      } else if (json.duplicateResolution === "REPLACE_WITH_NEW") {
        nextStatus = "APPROVED";
        effectiveAction = "APPROVE";
        auditAction = "QUARANTINE_DUPLICATE_REPLACE";
      } else if (json.action === "ESCALATE" || json.status === "ESCALATED") {
        nextStatus = "ESCALATED";
        effectiveAction = "ESCALATE";
        auditAction = "QUARANTINE_ESCALATE";
      } else if (json.action === "DISMISS" || json.status === "DISMISSED") {
        nextStatus = "DISMISSED";
        effectiveAction = "DISMISS";
        auditAction = "QUARANTINE_DISMISS";
      } else if (json.action === "APPROVE" || json.status === "APPROVED") {
        nextStatus = "APPROVED";
        effectiveAction = "APPROVE";
        auditAction = "QUARANTINE_APPROVE";
      } else {
        nextStatus = "REJECTED";
        effectiveAction = "REJECT";
        auditAction = "QUARANTINE_REJECT";
      }

      const resolvedReasonCode =
        json.decisionReason?.code ??
        (json.duplicateResolution === "KEEP_ORIGINAL"
          ? "CONFIRMED_DUPLICATE_KEEP_ORIGINAL"
          : json.duplicateResolution === "REPLACE_WITH_NEW"
            ? "CONFIRMED_DUPLICATE_REPLACE"
            : undefined);

      const finalNote = formatDecisionNote(
        resolvedReasonCode,
        json.decisionReason?.note ?? json.resolutionNote,
      );

      const outcome = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(schema.quarantine)
          .where(eq(schema.quarantine.id, id))
          .limit(1);
        if (!existing) return { error: "not_found" as const };

        if (nextStatus === "APPROVED" && !existing.submissionId) {
          return { error: "no_submission" as const };
        }

        const now = new Date();
        const nextDetails: Record<string, unknown> = {
          ...existing.details,
          decisionAction: effectiveAction,
          ...(resolvedReasonCode
            ? {
                decisionReason: {
                  code: resolvedReasonCode,
                  ...(json.decisionReason?.note
                    ? { note: json.decisionReason.note }
                    : {}),
                },
              }
            : {}),
          ...(json.duplicateResolution
            ? { duplicateResolution: json.duplicateResolution }
            : {}),
          ...(nextStatus === "ESCALATED"
            ? { escalatedAt: now.toISOString() }
            : {}),
        };

        const [row] = await tx
          .update(schema.quarantine)
          .set({
            status: nextStatus,
            resolutionNote: finalNote,
            reviewedBy: actor.id,
            reviewedAt: now,
            details: nextDetails,
          })
          .where(eq(schema.quarantine.id, id))
          .returning();

        if (existing.submissionId) {
          if (
            json.duplicateResolution === "REPLACE_WITH_NEW" &&
            existing.rollNumber
          ) {
            // Quarantine prior active submission(s) for the same roll number before activating the new one.
            await tx
              .update(schema.submissions)
              .set({
                isQuarantined: true,
                updatedAt: now,
              })
              .where(
                and(
                  eq(schema.submissions.examCycleId, existing.examCycleId),
                  eq(schema.submissions.rollNumber, existing.rollNumber),
                  eq(schema.submissions.isQuarantined, false),
                ),
              );
            await tx
              .update(schema.submissions)
              .set({
                isQuarantined: false,
                updatedAt: now,
              })
              .where(eq(schema.submissions.id, existing.submissionId));
          } else if (nextStatus === "APPROVED") {
            await tx
              .update(schema.submissions)
              .set({
                isQuarantined: false,
                updatedAt: now,
              })
              .where(eq(schema.submissions.id, existing.submissionId));
          } else if (nextStatus === "REJECTED" || nextStatus === "DISMISSED") {
            await tx
              .update(schema.submissions)
              .set({
                isQuarantined: true,
                updatedAt: now,
              })
              .where(eq(schema.submissions.id, existing.submissionId));
          }
        }

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole,
          action: auditAction,
          targetType: "quarantine",
          targetId: id,
          beforeJson: {
            status: existing.status,
            submissionId: existing.submissionId,
            rollNumber: existing.rollNumber,
          },
          afterJson: {
            status: nextStatus,
            action: effectiveAction,
            duplicateResolution: json.duplicateResolution ?? null,
            decisionReason: resolvedReasonCode
              ? {
                  code: resolvedReasonCode,
                  note: json.decisionReason?.note ?? null,
                }
              : null,
            resolutionNote: finalNote,
            submissionId: existing.submissionId,
          },
          requestId,
        });

        return { row };
      });

      if ("error" in outcome) {
        if (outcome.error === "not_found") {
          return c.json({ error: "Quarantine record not found" }, 404);
        }
        return c.json(
          {
            error:
              "Cannot approve a record with no parsed submission. Use Retry Reading File or Dismiss instead.",
          },
          400,
        );
      }

      if (!outcome.row) {
        return c.json({ error: "Quarantine record not found" }, 404);
      }

      await publishCacheInvalidation(
        CACHE_INVALIDATION_CHANNELS.analytics,
        outcome.row.examCycleId,
      );

      return c.json({ item: outcome.row });
    }),
  )
  // --- Expected Attendance ---
  .get("/attendance/:examCycleId", requireRole("SUPER_ADMIN"), async (c) => {
    const examCycleId = c.req.param("examCycleId");
    const db = getDb();
    if (!db) {
      return c.json({ error: "Database is not configured" }, 503);
    }

    const rows = await db
      .select()
      .from(schema.expectedAttendance)
      .where(eq(schema.expectedAttendance.examCycleId, examCycleId));

    return c.json({ examCycleId, rows });
  })
  .put(
    "/attendance/:examCycleId",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: attendanceBatchSchema })(async (c, { json }) => {
      const examCycleId = c.req.param("examCycleId");
      if (!examCycleId) {
        return c.json({ error: "examCycleId is required" }, 400);
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      const saved = await db.transaction(async (tx) => {
        const [cycle] = await tx
          .select({ id: schema.examCycles.id })
          .from(schema.examCycles)
          .where(eq(schema.examCycles.id, examCycleId))
          .limit(1);
        if (!cycle) return null;

        // Deduplicate by composite conflict key (last row wins) so Postgres batch upsert never hits 21000.
        const dedupMap = new Map<string, (typeof json.rows)[number]>();
        for (const item of json.rows) {
          dedupMap.set(`${item.shiftKey}||${item.verticalCategory}`, item);
        }
        const now = new Date();
        const dedupedRows = [...dedupMap.values()].map((item) => ({
          examCycleId,
          shiftKey: item.shiftKey,
          verticalCategory: item.verticalCategory,
          expectedCount: item.expectedCount,
          updatedBy: actor.id,
          updatedAt: now,
        }));

        const upserted =
          dedupedRows.length > 0
            ? await tx
                .insert(schema.expectedAttendance)
                .values(dedupedRows)
                .onConflictDoUpdate({
                  target: [
                    schema.expectedAttendance.examCycleId,
                    schema.expectedAttendance.shiftKey,
                    schema.expectedAttendance.verticalCategory,
                  ],
                  set: {
                    expectedCount: sql`excluded.expected_count`,
                    updatedBy: sql`excluded.updated_by`,
                    updatedAt: sql`excluded.updated_at`,
                  },
                })
                .returning()
            : [];

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: "SUPER_ADMIN",
          action: "ATTENDANCE_BATCH_UPSERT",
          targetType: "exam_cycle",
          targetId: examCycleId,
          beforeJson: null,
          afterJson: { rowCount: upserted.length },
          requestId,
        });

        return upserted;
      });

      if (!saved) {
        return c.json({ error: "Exam cycle not found" }, 404);
      }

      await publishCacheInvalidation(
        CACHE_INVALIDATION_CHANNELS.analytics,
        examCycleId,
      );

      return c.json({ examCycleId, rows: saved });
    }),
  )
  // --- Post / Zone Vacancies & Cutoff Bands ---
  .get("/vacancies/:examCycleId", requireRole("SUPER_ADMIN"), async (c) => {
    const examCycleId = c.req.param("examCycleId");
    const db = getDb();
    if (!db) {
      return c.json({ error: "Database is not configured" }, 503);
    }

    const rows = await db
      .select()
      .from(schema.postVacancies)
      .where(eq(schema.postVacancies.examCycleId, examCycleId));

    return c.json({ examCycleId, rows });
  })
  .put(
    "/vacancies/:examCycleId",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: vacancyBatchSchema })(async (c, { json }) => {
      const examCycleId = c.req.param("examCycleId");
      if (!examCycleId) {
        return c.json({ error: "examCycleId is required" }, 400);
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      const saved = await db.transaction(async (tx) => {
        const [cycle] = await tx
          .select({ id: schema.examCycles.id })
          .from(schema.examCycles)
          .where(eq(schema.examCycles.id, examCycleId))
          .limit(1);
        if (!cycle) return null;

        // Deduplicate by composite conflict key (last row wins) so Postgres batch upsert never hits 21000.
        const dedupMap = new Map<string, (typeof json.rows)[number]>();
        for (const item of json.rows) {
          dedupMap.set(
            `${item.postCode}||${item.regionCode}||${item.verticalCategory}`,
            item,
          );
        }
        const now = new Date();
        const dedupedRows = [...dedupMap.values()].map((item) => ({
          examCycleId,
          postCode: item.postCode,
          postName: item.postName,
          regionCode: item.regionCode,
          verticalCategory: item.verticalCategory,
          vacancies: item.vacancies,
          cutoffLow: item.cutoffLow ?? null,
          cutoffMid: item.cutoffMid ?? null,
          cutoffHigh: item.cutoffHigh ?? null,
          updatedBy: actor.id,
          updatedAt: now,
        }));

        const upserted =
          dedupedRows.length > 0
            ? await tx
                .insert(schema.postVacancies)
                .values(dedupedRows)
                .onConflictDoUpdate({
                  target: [
                    schema.postVacancies.examCycleId,
                    schema.postVacancies.postCode,
                    schema.postVacancies.regionCode,
                    schema.postVacancies.verticalCategory,
                  ],
                  set: {
                    postName: sql`excluded.post_name`,
                    vacancies: sql`excluded.vacancies`,
                    cutoffLow: sql`excluded.cutoff_low`,
                    cutoffMid: sql`excluded.cutoff_mid`,
                    cutoffHigh: sql`excluded.cutoff_high`,
                    updatedBy: sql`excluded.updated_by`,
                    updatedAt: sql`excluded.updated_at`,
                  },
                })
                .returning()
            : [];

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: "SUPER_ADMIN",
          action: "VACANCY_BATCH_UPSERT",
          targetType: "exam_cycle",
          targetId: examCycleId,
          beforeJson: null,
          afterJson: { rowCount: upserted.length },
          requestId,
        });

        return upserted;
      });

      if (!saved) {
        return c.json({ error: "Exam cycle not found" }, 404);
      }

      return c.json({ examCycleId, rows: saved });
    }),
  )
  // --- @Rankmitra Broadcast Notes ---
  .get("/broadcasts/:examCycleId", requireRole("SUPER_ADMIN"), async (c) => {
    const examCycleId = c.req.param("examCycleId");
    const db = getDb();
    if (!db) {
      return c.json({ error: "Database is not configured" }, 503);
    }

    const notes = await db
      .select()
      .from(schema.broadcastNotes)
      .where(eq(schema.broadcastNotes.examCycleId, examCycleId))
      .orderBy(desc(schema.broadcastNotes.createdAt));

    return c.json({ examCycleId, notes });
  })
  .post(
    "/broadcasts/:examCycleId",
    broadcastRateLimiter,
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: broadcastNoteInputSchema })(async (c, { json }) => {
      const examCycleId = c.req.param("examCycleId");
      if (!examCycleId) {
        return c.json({ error: "examCycleId is required" }, 400);
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      const created = await db.transaction(async (tx) => {
        const [cycle] = await tx
          .select({ id: schema.examCycles.id })
          .from(schema.examCycles)
          .where(eq(schema.examCycles.id, examCycleId))
          .limit(1);
        if (!cycle) return null;

        const [row] = await tx
          .insert(schema.broadcastNotes)
          .values({
            examCycleId,
            channel: json.channel,
            title: json.title,
            body: json.body,
            categoryTag: json.categoryTag,
            status: json.status,
            scheduledAt: json.scheduledAt ? new Date(json.scheduledAt) : null,
            publishedAt: json.status === "PUBLISHED" ? new Date() : null,
            createdBy: actor.id,
          })
          .returning();

        if (!row) return null;

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: "SUPER_ADMIN",
          action: "BROADCAST_NOTE_CREATE",
          targetType: "broadcast_note",
          targetId: row.id,
          beforeJson: null,
          afterJson: row as unknown as Record<string, unknown>,
          requestId,
        });

        return row;
      });

      if (!created) {
        return c.json({ error: "Exam cycle not found" }, 404);
      }

      return c.json({ note: created }, 201);
    }),
  )
  .patch(
    "/broadcasts/:id",
    broadcastRateLimiter,
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: broadcastNoteUpdateSchema })(async (c, { json }) => {
      const id = c.req.param("id");
      if (!id) {
        return c.json({ error: "Broadcast note id is required" }, 400);
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      const updated = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(schema.broadcastNotes)
          .where(eq(schema.broadcastNotes.id, id))
          .limit(1);
        if (!existing) return null;

        const [row] = await tx
          .update(schema.broadcastNotes)
          .set({
            ...(json.channel !== undefined ? { channel: json.channel } : {}),
            ...(json.title !== undefined ? { title: json.title } : {}),
            ...(json.body !== undefined ? { body: json.body } : {}),
            ...(json.categoryTag !== undefined
              ? { categoryTag: json.categoryTag }
              : {}),
            ...(json.status !== undefined ? { status: json.status } : {}),
            ...(json.scheduledAt !== undefined
              ? {
                  scheduledAt: json.scheduledAt
                    ? new Date(json.scheduledAt)
                    : null,
                }
              : {}),
            ...(json.status === "PUBLISHED" && !existing.publishedAt
              ? { publishedAt: new Date() }
              : {}),
            updatedAt: new Date(),
          })
          .where(eq(schema.broadcastNotes.id, id))
          .returning();

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: "SUPER_ADMIN",
          action: "BROADCAST_NOTE_UPDATE",
          targetType: "broadcast_note",
          targetId: id,
          beforeJson: existing as unknown as Record<string, unknown>,
          afterJson: row as unknown as Record<string, unknown>,
          requestId,
        });

        return row;
      });

      if (!updated) {
        return c.json({ error: "Broadcast note not found" }, 404);
      }

      return c.json({ note: updated });
    }),
  )
  // --- Audit Log Facets (distinct actions, targetTypes, actors, 24h KPIs, category counts) ---
  .get(
    "/audit-logs/facets",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR", "SUPPORT"),
    async (c) => {
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }
      const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const cutoffIso = cutoff.toISOString();
      const [actionRows, targetRows, actorRows, kpiRows] = await Promise.all([
        db
          .selectDistinct({ action: schema.auditLogs.action })
          .from(schema.auditLogs)
          .orderBy(schema.auditLogs.action),
        db
          .selectDistinct({ targetType: schema.auditLogs.targetType })
          .from(schema.auditLogs)
          .orderBy(schema.auditLogs.targetType),
        db
          .select({
            id: schema.auditLogs.actorUserId,
            email: schema.user.email,
            name: schema.user.name,
            role: schema.auditLogs.actorRole,
            count: sql<number>`count(*)::int`,
          })
          .from(schema.auditLogs)
          .leftJoin(
            schema.user,
            eq(schema.auditLogs.actorUserId, schema.user.id),
          )
          .groupBy(
            schema.auditLogs.actorUserId,
            schema.user.email,
            schema.user.name,
            schema.auditLogs.actorRole,
          )
          .orderBy(sql`count(*) desc`),
        db
          .select({
            totalAll: sql<number>`count(*)::int`,
            last24hCount: sql<number>`count(*) filter (where ${schema.auditLogs.createdAt} >= ${cutoffIso}::timestamptz)::int`,
            destructive24hCount: sql<number>`count(*) filter (where ${schema.auditLogs.createdAt} >= ${cutoffIso}::timestamptz and not ${AUDIT_EXPORTS_SQL} and ${AUDIT_DESTRUCTIVE_SQL})::int`,
            exports24hCount: sql<number>`count(*) filter (where ${schema.auditLogs.createdAt} >= ${cutoffIso}::timestamptz and ${AUDIT_EXPORTS_SQL})::int`,
            activeActors24hCount: sql<number>`count(distinct ${schema.auditLogs.actorUserId}) filter (where ${schema.auditLogs.createdAt} >= ${cutoffIso}::timestamptz)::int`,
            exportsTotal: sql<number>`count(*) filter (where ${AUDIT_EXPORTS_SQL})::int`,
            destructiveTotal: sql<number>`count(*) filter (where not ${AUDIT_EXPORTS_SQL} and ${AUDIT_DESTRUCTIVE_SQL})::int`,
            moderationTotal: sql<number>`count(*) filter (where not ${AUDIT_EXPORTS_SQL} and not ${AUDIT_DESTRUCTIVE_SQL} and ${AUDIT_MODERATION_SQL})::int`,
            configTotal: sql<number>`count(*) filter (where not ${AUDIT_EXPORTS_SQL} and not ${AUDIT_DESTRUCTIVE_SQL} and not ${AUDIT_MODERATION_SQL})::int`,
          })
          .from(schema.auditLogs),
      ]);
      const kpi = kpiRows[0];
      return c.json({
        actions: actionRows.map((r) => r.action),
        targetTypes: targetRows.map((r) => r.targetType),
        actors: actorRows.map((a) => ({
          id: a.id,
          email: a.email,
          name: a.name,
          role: toAdminRole(a.role),
          isSystem: !a.email && !a.name,
          count: a.count,
        })),
        last24hCount: kpi?.last24hCount ?? 0,
        destructive24hCount: kpi?.destructive24hCount ?? 0,
        exports24hCount: kpi?.exports24hCount ?? 0,
        activeActors24hCount: kpi?.activeActors24hCount ?? 0,
        categoryCounts: {
          ALL: kpi?.totalAll ?? 0,
          CONFIG: kpi?.configTotal ?? 0,
          DESTRUCTIVE: kpi?.destructiveTotal ?? 0,
          MODERATION: kpi?.moderationTotal ?? 0,
          EXPORTS: kpi?.exportsTotal ?? 0,
        },
      });
    },
  )
  // --- Audit Log CSV Export (SUPER_ADMIN only, self-audited) ---
  .get(
    "/audit-logs/export",
    requireRole("SUPER_ADMIN"),
    defineHandler({ query: auditLogQuerySchema })(async (c, { query }) => {
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }
      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;
      const whereClause = buildAuditLogWhereClause(query);

      const rows = await db
        .select({
          id: schema.auditLogs.id,
          createdAt: schema.auditLogs.createdAt,
          actorUserId: schema.auditLogs.actorUserId,
          actorEmail: schema.user.email,
          actorName: schema.user.name,
          actorRole: schema.auditLogs.actorRole,
          action: schema.auditLogs.action,
          targetType: schema.auditLogs.targetType,
          targetId: schema.auditLogs.targetId,
          requestId: schema.auditLogs.requestId,
          ipAddress: schema.auditLogs.ipAddress,
          beforeJson: schema.auditLogs.beforeJson,
          afterJson: schema.auditLogs.afterJson,
        })
        .from(schema.auditLogs)
        .leftJoin(schema.user, eq(schema.auditLogs.actorUserId, schema.user.id))
        .where(whereClause)
        .orderBy(desc(schema.auditLogs.createdAt))
        .limit(2000);

      await db.insert(schema.auditLogs).values({
        actorUserId: actor.id,
        actorRole: "SUPER_ADMIN",
        action: "AUDIT_LOGS_EXPORT",
        targetType: "audit_logs",
        targetId: "export",
        beforeJson: null,
        afterJson: {
          exportedRows: rows.length,
          filters: {
            q: query.q ?? null,
            actorRole: query.actorRole ?? null,
            action: query.action ?? null,
            targetType: query.targetType ?? null,
            from: query.from ?? null,
            to: query.to ?? null,
          },
        },
        requestId,
      });

      const header = [
        "id",
        "createdAt",
        "actorRole",
        "actorEmail",
        "actorUserId",
        "action",
        "targetType",
        "targetId",
        "requestId",
        "ipAddress",
        "beforeJson",
        "afterJson",
      ].join(",");

      const lines = rows.map((r) =>
        [
          r.id,
          r.createdAt.toISOString(),
          r.actorRole,
          r.actorEmail ?? "",
          r.actorUserId,
          r.action,
          r.targetType,
          r.targetId,
          r.requestId ?? "",
          r.ipAddress ?? "",
          r.beforeJson ? JSON.stringify(r.beforeJson) : "",
          r.afterJson ? JSON.stringify(r.afterJson) : "",
        ]
          .map(escapeCsvCell)
          .join(","),
      );

      const csv = [header, ...lines].join("\r\n");
      const dateSlug = new Date().toISOString().slice(0, 10);
      return new Response(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="audit-logs-${dateSlug}.csv"`,
          "Cache-Control": "private, no-store",
        },
      });
    }),
  )
  // --- Paginated Read-Only Audit Logs ---
  .get(
    "/audit-logs",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR", "SUPPORT"),
    defineHandler({ query: auditLogQuerySchema })(async (c, { query }) => {
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const whereClause = buildAuditLogWhereClause(query);

      const [logs, countRows] = await Promise.all([
        db
          .select({
            id: schema.auditLogs.id,
            actorUserId: schema.auditLogs.actorUserId,
            actorName: schema.user.name,
            actorEmail: schema.user.email,
            actorRole: schema.auditLogs.actorRole,
            action: schema.auditLogs.action,
            targetType: schema.auditLogs.targetType,
            targetId: schema.auditLogs.targetId,
            beforeJson: schema.auditLogs.beforeJson,
            afterJson: schema.auditLogs.afterJson,
            requestId: schema.auditLogs.requestId,
            ipAddress: schema.auditLogs.ipAddress,
            createdAt: schema.auditLogs.createdAt,
          })
          .from(schema.auditLogs)
          .leftJoin(
            schema.user,
            eq(schema.auditLogs.actorUserId, schema.user.id),
          )
          .where(whereClause)
          .orderBy(desc(schema.auditLogs.createdAt))
          .limit(query.limit)
          .offset(query.offset),
        db
          .select({ total: sql<number>`count(*)::int` })
          .from(schema.auditLogs)
          .leftJoin(
            schema.user,
            eq(schema.auditLogs.actorUserId, schema.user.id),
          )
          .where(whereClause),
      ]);

      return c.json({
        logs,
        total: countRows[0]?.total ?? 0,
        limit: query.limit,
        offset: query.offset,
      });
    }),
  );
