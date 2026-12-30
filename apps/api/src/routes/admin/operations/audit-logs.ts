import {
  type AuditLogCategory,
  type AuditLogQuery,
  auditLogQuerySchema,
} from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import {
  and,
  desc,
  eq,
  getDb,
  gte,
  ilike,
  lte,
  or,
  schema,
  sql,
} from "../../../lib/infra/db";
import {
  type AuthVariables,
  getAuthUser,
  requireRole,
} from "../../../middleware/rbac";
import { escapeCsvCell, toAdminRole } from "../../shared/params";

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

const AUDIT_SECURITY_SQL = sql`(
  upper(${schema.auditLogs.action}) like '%CLAIM%'
  or upper(${schema.auditLogs.action}) like '%PASSCODE%'
  or upper(${schema.auditLogs.action}) like '%UNCLAIM%'
  or upper(${schema.auditLogs.action}) like '%AUTH%'
)`;

function buildAuditCategorySql(category: AuditLogCategory) {
  if (category === "EXPORTS") return AUDIT_EXPORTS_SQL;
  if (category === "SECURITY") {
    return sql`not ${AUDIT_EXPORTS_SQL} and ${AUDIT_SECURITY_SQL}`;
  }
  if (category === "DESTRUCTIVE") {
    return sql`not ${AUDIT_EXPORTS_SQL} and not ${AUDIT_SECURITY_SQL} and ${AUDIT_DESTRUCTIVE_SQL}`;
  }
  if (category === "MODERATION") {
    return sql`not ${AUDIT_EXPORTS_SQL} and not ${AUDIT_SECURITY_SQL} and not ${AUDIT_DESTRUCTIVE_SQL} and ${AUDIT_MODERATION_SQL}`;
  }
  if (category === "CONFIG") {
    return sql`not ${AUDIT_EXPORTS_SQL} and not ${AUDIT_SECURITY_SQL} and not ${AUDIT_DESTRUCTIVE_SQL} and not ${AUDIT_MODERATION_SQL}`;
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
        sql`coalesce(${schema.auditLogs.afterJson}->>'claimMethod', '') ilike ${pattern}`,
        sql`coalesce(${schema.auditLogs.afterJson}->'riskSignals', '[]'::jsonb)::text ilike ${pattern}`,
      ),
    );
  }
  return conditions.length > 0 ? and(...conditions) : undefined;
}

export const adminAuditLogsRouter = new Hono<{ Variables: AuthVariables }>()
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
            blockedClaims24hCount: sql<number>`count(*) filter (where ${schema.auditLogs.createdAt} >= ${cutoffIso}::timestamptz and ${schema.auditLogs.action} = 'USER_CLAIM_BLOCKED_SUSPICIOUS')::int`,
            activeActors24hCount: sql<number>`count(distinct ${schema.auditLogs.actorUserId}) filter (where ${schema.auditLogs.createdAt} >= ${cutoffIso}::timestamptz)::int`,
            exportsTotal: sql<number>`count(*) filter (where ${AUDIT_EXPORTS_SQL})::int`,
            securityTotal: sql<number>`count(*) filter (where not ${AUDIT_EXPORTS_SQL} and ${AUDIT_SECURITY_SQL})::int`,
            destructiveTotal: sql<number>`count(*) filter (where not ${AUDIT_EXPORTS_SQL} and not ${AUDIT_SECURITY_SQL} and ${AUDIT_DESTRUCTIVE_SQL})::int`,
            moderationTotal: sql<number>`count(*) filter (where not ${AUDIT_EXPORTS_SQL} and not ${AUDIT_SECURITY_SQL} and not ${AUDIT_DESTRUCTIVE_SQL} and ${AUDIT_MODERATION_SQL})::int`,
            configTotal: sql<number>`count(*) filter (where not ${AUDIT_EXPORTS_SQL} and not ${AUDIT_SECURITY_SQL} and not ${AUDIT_DESTRUCTIVE_SQL} and not ${AUDIT_MODERATION_SQL})::int`,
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
        blockedClaims24hCount: kpi?.blockedClaims24hCount ?? 0,
        activeActors24hCount: kpi?.activeActors24hCount ?? 0,
        categoryCounts: {
          ALL: kpi?.totalAll ?? 0,
          CONFIG: kpi?.configTotal ?? 0,
          DESTRUCTIVE: kpi?.destructiveTotal ?? 0,
          MODERATION: kpi?.moderationTotal ?? 0,
          SECURITY: kpi?.securityTotal ?? 0,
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
