import {
  ADMIN_ROLES,
  PUBLIC_HTML_UPLOAD_ENABLED,
  runtimeSettingsUpdateSchema,
} from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import { env } from "../../../env";
import { and, eq, getDb, schema, sql } from "../../../lib/infra/db";
import {
  getRuntimeSettings,
  updateRuntimeSettings,
} from "../../../lib/settings/runtime-settings";
import {
  type AuthVariables,
  getAuthUser,
  requireRole,
} from "../../../middleware/rbac";
import { toAdminRole, uuidParamSchema } from "../../shared/params";

export const adminRuntimeSettingsRouter = new Hono<{
  Variables: AuthVariables;
}>()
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
    async (c) =>
      c.json({
        settings: await getRuntimeSettings(),
        securityPosture: {
          googleOAuthConfigured: Boolean(
            env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET,
          ),
          googleCallbackUrl: `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/api/auth/callback/google`,
          publicHtmlUploadEnabled: PUBLIC_HTML_UPLOAD_ENABLED,
          claimRateLimit: "10 / 15 min",
          localClaimCheckRateLimit: "30 / min",
          riskThresholds: { warn: 20, block: 60 },
          adminMultiRollExempt: true,
          adminRoleValues: ADMIN_ROLES,
        },
      }),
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
  );
