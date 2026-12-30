import { adminUsersQuerySchema } from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import { desc, eq, getDb, schema, sql } from "../../lib/infra/db";
import { type AuthVariables, requireRole } from "../../middleware/rbac";
import { escapeLikePattern } from "../shared/params";

export const adminUsersRouter = new Hono<{ Variables: AuthVariables }>()
  .get(
    "/",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR", "SUPPORT"),
    defineHandler({ query: adminUsersQuerySchema })(async (c, { query }) => {
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const conditions = [sql`TRUE`];
      if (query.q && query.q.trim().length > 0) {
        const pattern = `%${escapeLikePattern(query.q.trim())}%`;
        conditions.push(
          sql`(u.name ILIKE ${pattern} ESCAPE '\\' OR u.email ILIKE ${pattern} ESCAPE '\\' OR u.id ILIKE ${pattern} ESCAPE '\\')`,
        );
      }
      if (query.role) {
        conditions.push(sql`u.role = ${query.role}`);
      }
      if (query.provider) {
        conditions.push(
          sql`EXISTS (SELECT 1 FROM "account" a WHERE a.user_id = u.id AND a.provider_id = ${query.provider})`,
        );
      }
      if (query.hasMultiRoll) {
        conditions.push(sql`COALESCE(mr.multi_roll_cycle_count, 0) > 0`);
      }
      const whereSql = sql.join(conditions, sql` AND `);

      const [rows, totalRows, summaryRows] = await Promise.all([
        db.execute(sql`
          WITH prov AS (
            SELECT user_id, array_agg(DISTINCT provider_id ORDER BY provider_id) AS providers
            FROM "account"
            GROUP BY user_id
          ),
          sub_counts AS (
            SELECT user_id, count(*)::int AS claimed_count
            FROM submissions
            WHERE user_id IS NOT NULL
            GROUP BY user_id
          ),
          mr AS (
            SELECT user_id, count(*)::int AS multi_roll_cycle_count
            FROM (
              SELECT user_id, exam_cycle_id
              FROM submissions
              WHERE user_id IS NOT NULL
                AND is_quarantined = false
                AND is_partial = false
              GROUP BY user_id, exam_cycle_id
              HAVING count(DISTINCT COALESCE(candidate_key, id::text)) > 1
            ) t
            GROUP BY user_id
          ),
          blk AS (
            SELECT actor_user_id AS user_id, count(*)::int AS blocked_count
            FROM audit_logs
            WHERE action = 'USER_CLAIM_BLOCKED_SUSPICIOUS'
              AND created_at >= now() - interval '30 days'
            GROUP BY actor_user_id
          ),
          sess AS (
            SELECT
              user_id,
              count(*) FILTER (WHERE expires_at > now())::int AS active_sessions_count,
              max(updated_at) AS last_active_at
            FROM "session"
            GROUP BY user_id
          )
          SELECT
            u.id,
            u.name,
            u.email,
            u.image,
            u.role,
            u.email_verified,
            COALESCE(prov.providers, ARRAY[]::text[]) AS providers,
            COALESCE(sub_counts.claimed_count, 0)::int AS claimed_count,
            COALESCE(mr.multi_roll_cycle_count, 0)::int AS multi_roll_cycle_count,
            COALESCE(blk.blocked_count, 0)::int AS blocked_claims_count,
            COALESCE(sess.active_sessions_count, 0)::int AS active_sessions_count,
            sess.last_active_at,
            u.created_at
          FROM "user" u
          LEFT JOIN prov ON prov.user_id = u.id
          LEFT JOIN sub_counts ON sub_counts.user_id = u.id
          LEFT JOIN mr ON mr.user_id = u.id
          LEFT JOIN blk ON blk.user_id = u.id
          LEFT JOIN sess ON sess.user_id = u.id
          WHERE ${whereSql}
          ORDER BY
            COALESCE(mr.multi_roll_cycle_count, 0) DESC,
            COALESCE(sub_counts.claimed_count, 0) DESC,
            u.created_at DESC
          LIMIT ${query.limit}
          OFFSET ${query.offset}
        `),
        db.execute(sql`
          WITH mr AS (
            SELECT user_id, count(*)::int AS multi_roll_cycle_count
            FROM (
              SELECT user_id, exam_cycle_id
              FROM submissions
              WHERE user_id IS NOT NULL
                AND is_quarantined = false
                AND is_partial = false
              GROUP BY user_id, exam_cycle_id
              HAVING count(DISTINCT COALESCE(candidate_key, id::text)) > 1
            ) t
            GROUP BY user_id
          )
          SELECT count(*)::int AS total
          FROM "user" u
          LEFT JOIN mr ON mr.user_id = u.id
          WHERE ${whereSql}
        `),
        db.execute(sql`
          SELECT
            (SELECT count(*)::int FROM "user") AS total_users,
            (SELECT count(DISTINCT user_id)::int FROM "account" WHERE provider_id = 'google') AS google_users,
            (SELECT count(DISTINCT user_id)::int FROM "account" WHERE provider_id = 'credential') AS email_users,
            (SELECT count(*)::int FROM submissions WHERE user_id IS NOT NULL) AS total_claimed_scorecards,
            (
              SELECT count(*)::int FROM (
                SELECT user_id
                FROM submissions
                WHERE user_id IS NOT NULL
                  AND is_quarantined = false
                  AND is_partial = false
                GROUP BY user_id, exam_cycle_id
                HAVING count(DISTINCT COALESCE(candidate_key, id::text)) > 1
              ) dup_u
            ) AS multi_roll_accounts
        `),
      ]);

      const toIso = (v: unknown): string | null => {
        if (!v) return null;
        if (v instanceof Date) return v.toISOString();
        const d = new Date(String(v));
        return Number.isNaN(d.getTime()) ? null : d.toISOString();
      };

      const items = (Array.from(rows) as Array<Record<string, unknown>>).map(
        (r) => ({
          id: String(r.id),
          name: String(r.name ?? ""),
          email: String(r.email ?? ""),
          image: typeof r.image === "string" ? r.image : null,
          role: String(r.role ?? "USER"),
          emailVerified: Boolean(r.email_verified),
          providers: Array.isArray(r.providers)
            ? r.providers.map((p) => String(p))
            : [],
          claimedCount: Number(r.claimed_count ?? 0),
          multiRollCycleCount: Number(r.multi_roll_cycle_count ?? 0),
          blockedClaimsCount: Number(r.blocked_claims_count ?? 0),
          activeSessionsCount: Number(r.active_sessions_count ?? 0),
          lastActiveAt: toIso(r.last_active_at),
          createdAt: toIso(r.created_at) ?? new Date().toISOString(),
        }),
      );

      const total = Number(
        (Array.from(totalRows)[0] as Record<string, unknown> | undefined)
          ?.total ?? 0,
      );
      const s = (Array.from(summaryRows)[0] ?? {}) as Record<string, unknown>;

      return c.json({
        items,
        total,
        summary: {
          totalUsers: Number(s.total_users ?? 0),
          googleUsers: Number(s.google_users ?? 0),
          emailUsers: Number(s.email_users ?? 0),
          multiRollAccounts: Number(s.multi_roll_accounts ?? 0),
          totalClaimedScorecards: Number(s.total_claimed_scorecards ?? 0),
        },
      });
    }),
  )
  .get(
    "/:userId",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR", "SUPPORT"),
    async (c) => {
      const userId = c.req.param("userId")?.trim();
      if (!userId || userId.length > 200) {
        return c.json({ error: "Invalid userId" }, 400);
      }
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const [userRow] = await db
        .select({
          id: schema.user.id,
          name: schema.user.name,
          email: schema.user.email,
          image: schema.user.image,
          role: schema.user.role,
          emailVerified: schema.user.emailVerified,
          createdAt: schema.user.createdAt,
        })
        .from(schema.user)
        .where(eq(schema.user.id, userId))
        .limit(1);

      if (!userRow) {
        return c.json({ error: "User not found" }, 404);
      }

      const [accounts, sessRows, subRows, eventRows] = await Promise.all([
        db
          .select({ providerId: schema.account.providerId })
          .from(schema.account)
          .where(eq(schema.account.userId, userId)),
        db
          .select({
            activeCount: sql<number>`count(*) filter (where ${schema.session.expiresAt} > now())::int`,
            lastActiveAt: sql<Date | null>`max(${schema.session.updatedAt})`,
          })
          .from(schema.session)
          .where(eq(schema.session.userId, userId)),
        db.execute(sql`
          SELECT
            s.id,
            s.exam_cycle_id,
            ec.name AS exam_cycle_name,
            ec.slug AS exam_cycle_slug,
            s.roll_number,
            s.candidate_name,
            s.shift_key,
            s.vertical_category,
            s.candidate_key,
            (
              SELECT ss.raw_score::text
              FROM score_snapshots ss
              WHERE ss.submission_id = s.id
              ORDER BY ss.version DESC
              LIMIT 1
            ) AS raw_score,
            s.is_verified,
            s.is_quarantined,
            (s.password_hash IS NOT NULL) AS has_passcode,
            s.created_at,
            s.updated_at
          FROM submissions s
          JOIN exam_cycles ec ON ec.id = s.exam_cycle_id
          WHERE s.user_id = ${userId}
          ORDER BY s.updated_at DESC
        `),
        db
          .select({
            id: schema.auditLogs.id,
            action: schema.auditLogs.action,
            targetType: schema.auditLogs.targetType,
            targetId: schema.auditLogs.targetId,
            afterJson: schema.auditLogs.afterJson,
            createdAt: schema.auditLogs.createdAt,
          })
          .from(schema.auditLogs)
          .where(
            sql`${schema.auditLogs.actorUserId} = ${userId} AND (upper(${schema.auditLogs.action}) LIKE '%CLAIM%' OR upper(${schema.auditLogs.action}) LIKE '%PASSCODE%')`,
          )
          .orderBy(desc(schema.auditLogs.createdAt))
          .limit(25),
      ]);

      const subList = Array.from(subRows) as Array<Record<string, unknown>>;
      const keysByCycle = new Map<string, Set<string>>();
      for (const r of subList) {
        if (r.is_quarantined) continue;
        const cid = String(r.exam_cycle_id);
        const set = keysByCycle.get(cid) ?? new Set<string>();
        set.add(String(r.candidate_key ?? r.id));
        keysByCycle.set(cid, set);
      }
      let multiRollCycleCount = 0;
      for (const set of keysByCycle.values()) {
        if (set.size > 1) multiRollCycleCount++;
      }

      const toIso = (v: unknown): string | null => {
        if (!v) return null;
        if (v instanceof Date) return v.toISOString();
        const d = new Date(String(v));
        return Number.isNaN(d.getTime()) ? null : d.toISOString();
      };

      const blockedClaimsCount = eventRows.filter(
        (e) => e.action === "USER_CLAIM_BLOCKED_SUSPICIOUS",
      ).length;

      return c.json({
        user: {
          id: userRow.id,
          name: userRow.name,
          email: userRow.email,
          image: userRow.image ?? null,
          role: userRow.role,
          emailVerified: userRow.emailVerified,
          providers: [...new Set(accounts.map((a) => a.providerId))],
          claimedCount: subList.length,
          multiRollCycleCount,
          blockedClaimsCount,
          activeSessionsCount: sessRows[0]?.activeCount ?? 0,
          lastActiveAt: toIso(sessRows[0]?.lastActiveAt),
          createdAt: userRow.createdAt.toISOString(),
        },
        submissions: subList.map((r) => ({
          id: String(r.id),
          examCycleId: String(r.exam_cycle_id),
          examCycleName: String(r.exam_cycle_name ?? ""),
          examCycleSlug: String(r.exam_cycle_slug ?? ""),
          rollNumber: String(r.roll_number ?? ""),
          candidateName: String(r.candidate_name ?? ""),
          shiftKey: String(r.shift_key ?? ""),
          verticalCategory: String(r.vertical_category ?? ""),
          rawScore: typeof r.raw_score === "string" ? r.raw_score : null,
          isVerified: Boolean(r.is_verified),
          isQuarantined: Boolean(r.is_quarantined),
          hasPasscode: Boolean(r.has_passcode),
          createdAt: toIso(r.created_at) ?? new Date().toISOString(),
          updatedAt: toIso(r.updated_at) ?? new Date().toISOString(),
        })),
        recentSecurityEvents: eventRows.map((e) => ({
          id: e.id,
          action: e.action,
          targetType: e.targetType,
          targetId: e.targetId,
          afterJson: e.afterJson ?? null,
          createdAt: e.createdAt.toISOString(),
        })),
      });
    },
  );
