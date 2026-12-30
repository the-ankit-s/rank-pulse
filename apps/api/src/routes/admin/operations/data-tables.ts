import { attendanceBatchSchema, vacancyBatchSchema } from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import { eq, getDb, schema, sql } from "../../../lib/infra/db";
import {
  CACHE_INVALIDATION_CHANNELS,
  publishCacheInvalidation,
} from "../../../lib/storage/cache";
import {
  type AuthVariables,
  getAuthUser,
  requireRole,
} from "../../../middleware/rbac";

export const adminDataTablesRouter = new Hono<{ Variables: AuthVariables }>()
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
  );
