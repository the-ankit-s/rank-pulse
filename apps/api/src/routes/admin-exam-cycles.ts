import { createExamCycleSchema, updateExamCycleSchema } from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import { desc, eq, getDb, schema } from "../lib/db";
import {
  CACHE_INVALIDATION_CHANNELS,
  publishCacheInvalidation,
} from "../lib/storage";
import {
  type AuthVariables,
  getAuthUser,
  requireRole,
} from "../middleware/rbac";

export const adminExamCyclesRouter = new Hono<{ Variables: AuthVariables }>()
  .get(
    "/",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR", "SUPPORT"),
    async (c) => {
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const cycles = await db
        .select()
        .from(schema.examCycles)
        .orderBy(desc(schema.examCycles.createdAt));

      return c.json({ examCycles: cycles });
    },
  )
  .get(
    "/:id",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR", "SUPPORT"),
    async (c) => {
      const id = c.req.param("id");
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const [cycle] = await db
        .select()
        .from(schema.examCycles)
        .where(eq(schema.examCycles.id, id))
        .limit(1);

      if (!cycle) {
        return c.json({ error: "Exam cycle not found" }, 404);
      }

      return c.json({ examCycle: cycle });
    },
  )
  .post(
    "/",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: createExamCycleSchema })(async (c, { json }) => {
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      try {
        const created = await db.transaction(async (tx) => {
          const [row] = await tx
            .insert(schema.examCycles)
            .values({
              slug: json.slug,
              name: json.name,
              examBody: json.examBody,
              regionType: json.regionType,
              supportedLanguages: json.supportedLanguages,
              markingScheme: json.markingScheme,
              tieBreakerSequence: json.tieBreakerSequence,
              extraFieldsSchema: json.extraFieldsSchema,
              allowedHosts: json.allowedHosts,
              challengeFeeInr: json.challengeFeeInr ?? null,
              parseFailureThresholdPct: json.parseFailureThresholdPct,
              objectionThresholds: json.objectionThresholds ?? null,
              status: json.status,
              examStartAt: json.examStartAt ? new Date(json.examStartAt) : null,
              examEndAt: json.examEndAt ? new Date(json.examEndAt) : null,
            })
            .returning();

          if (!row) return null;

          await tx.insert(schema.auditLogs).values({
            actorUserId: actor.id,
            actorRole: "SUPER_ADMIN",
            action: "EXAM_CYCLE_CREATE",
            targetType: "exam_cycle",
            targetId: row.id,
            beforeJson: null,
            afterJson: row as unknown as Record<string, unknown>,
            requestId,
          });

          return row;
        });

        return c.json({ examCycle: created }, 201);
      } catch (err) {
        const pgErr = err as { code?: string };
        if (pgErr.code === "23505") {
          return c.json(
            { error: "An exam cycle with that slug already exists" },
            409,
          );
        }
        throw err;
      }
    }),
  )
  .patch(
    "/:id",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: updateExamCycleSchema })(async (c, { json }) => {
      const id = c.req.param("id");
      if (!id) {
        return c.json({ error: "Exam cycle id is required" }, 400);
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
          .from(schema.examCycles)
          .where(eq(schema.examCycles.id, id))
          .limit(1);

        if (!existing) return null;

        const [row] = await tx
          .update(schema.examCycles)
          .set({
            ...(json.name !== undefined ? { name: json.name } : {}),
            ...(json.examBody !== undefined ? { examBody: json.examBody } : {}),
            ...(json.regionType !== undefined
              ? { regionType: json.regionType }
              : {}),
            ...(json.supportedLanguages !== undefined
              ? { supportedLanguages: json.supportedLanguages }
              : {}),
            ...(json.markingScheme !== undefined
              ? { markingScheme: json.markingScheme }
              : {}),
            ...(json.tieBreakerSequence !== undefined
              ? { tieBreakerSequence: json.tieBreakerSequence }
              : {}),
            ...(json.extraFieldsSchema !== undefined
              ? { extraFieldsSchema: json.extraFieldsSchema }
              : {}),
            ...(json.allowedHosts !== undefined
              ? { allowedHosts: json.allowedHosts }
              : {}),
            ...(json.challengeFeeInr !== undefined
              ? { challengeFeeInr: json.challengeFeeInr }
              : {}),
            ...(json.parseFailureThresholdPct !== undefined
              ? { parseFailureThresholdPct: json.parseFailureThresholdPct }
              : {}),
            ...(json.objectionThresholds !== undefined
              ? { objectionThresholds: json.objectionThresholds }
              : {}),
            ...(json.status !== undefined ? { status: json.status } : {}),
            ...(json.examStartAt !== undefined
              ? {
                  examStartAt: json.examStartAt
                    ? new Date(json.examStartAt)
                    : null,
                }
              : {}),
            ...(json.examEndAt !== undefined
              ? { examEndAt: json.examEndAt ? new Date(json.examEndAt) : null }
              : {}),
            updatedAt: new Date(),
          })
          .where(eq(schema.examCycles.id, id))
          .returning();

        if (!row) return null;

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: "SUPER_ADMIN",
          action: "EXAM_CYCLE_UPDATE",
          targetType: "exam_cycle",
          targetId: id,
          beforeJson: existing as unknown as Record<string, unknown>,
          afterJson: row as unknown as Record<string, unknown>,
          requestId,
        });

        return row;
      });

      if (!updated) {
        return c.json({ error: "Exam cycle not found" }, 404);
      }

      await Promise.all([
        publishCacheInvalidation(CACHE_INVALIDATION_CHANNELS.parserProfile, id),
        publishCacheInvalidation(CACHE_INVALIDATION_CHANNELS.analytics, id),
      ]);

      return c.json({ examCycle: updated });
    }),
  )
  .post(
    "/:id/refresh-ranks",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    async (c) => {
      const id = c.req.param("id");
      if (!id) {
        return c.json({ error: "Exam cycle id is required" }, 400);
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const actor = getAuthUser(c);
      const actorRole =
        actor.role === "SUPER_ADMIN" || actor.role === "KEY_MODERATOR"
          ? actor.role
          : "KEY_MODERATOR";
      const requestId = c.res.headers.get("x-request-id") ?? null;
      const now = new Date();

      const updated = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(schema.examCycles)
          .where(eq(schema.examCycles.id, id))
          .limit(1);
        if (!existing) return null;

        const [row] = await tx
          .update(schema.examCycles)
          .set({
            rankRefreshAt: now,
            updatedAt: now,
          })
          .where(eq(schema.examCycles.id, id))
          .returning();
        if (!row) return null;

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole,
          action: "EXAM_CYCLE_RANK_REFRESH",
          targetType: "exam_cycle",
          targetId: id,
          beforeJson: {
            rankRefreshAt: existing.rankRefreshAt?.toISOString() ?? null,
          },
          afterJson: { rankRefreshAt: now.toISOString() },
          requestId,
        });

        return row;
      });

      if (!updated) {
        return c.json({ error: "Exam cycle not found" }, 404);
      }

      await publishCacheInvalidation(CACHE_INVALIDATION_CHANNELS.analytics, id);

      return c.json({
        examCycleId: updated.id,
        rankRefreshAt: updated.rankRefreshAt?.toISOString() ?? null,
      });
    },
  );
