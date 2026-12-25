import {
  finalKeyReleaseInputSchema,
  finalKeyRollbackSchema,
  type ParsedQuestion,
} from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import {
  computeFinalKeyImpactPreview,
  runChunkedFinalKeyRescore,
} from "../ingestion/rescore";
import { and, desc, eq, getDb, schema } from "../lib/db";
import {
  CACHE_INVALIDATION_CHANNELS,
  publishCacheInvalidation,
} from "../lib/storage";
import { rescoreRateLimiter } from "../middleware/rate-limit";
import {
  type AuthVariables,
  getAuthUser,
  requireRole,
} from "../middleware/rbac";

export const adminFinalKeyRouter = new Hono<{ Variables: AuthVariables }>()
  .get(
    "/releases/:examCycleId",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    async (c) => {
      const examCycleId = c.req.param("examCycleId");
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const releases = await db
        .select({
          id: schema.answerKeyReleases.id,
          examCycleId: schema.answerKeyReleases.examCycleId,
          version: schema.answerKeyReleases.version,
          stage: schema.answerKeyReleases.stage,
          status: schema.answerKeyReleases.status,
          impactSummary: schema.answerKeyReleases.impactSummary,
          tentativeFrozenAt: schema.answerKeyReleases.tentativeFrozenAt,
          publishedAt: schema.answerKeyReleases.publishedAt,
          rolledBackAt: schema.answerKeyReleases.rolledBackAt,
          createdBy: schema.answerKeyReleases.createdBy,
          createdAt: schema.answerKeyReleases.createdAt,
        })
        .from(schema.answerKeyReleases)
        .where(eq(schema.answerKeyReleases.examCycleId, examCycleId))
        .orderBy(desc(schema.answerKeyReleases.version));

      return c.json({ examCycleId, releases });
    },
  )
  .post(
    "/preview",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    defineHandler({ json: finalKeyReleaseInputSchema })(async (c, { json }) => {
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const [cycle] = await db
        .select()
        .from(schema.examCycles)
        .where(eq(schema.examCycles.id, json.examCycleId))
        .limit(1);

      if (!cycle) {
        return c.json({ error: "Exam cycle not found" }, 404);
      }

      const rows = await db
        .select({
          id: schema.submissions.id,
          shiftKey: schema.submissions.shiftKey,
          isQuarantined: schema.submissions.isQuarantined,
          parsedPayload: schema.submissions.parsedPayload,
        })
        .from(schema.submissions)
        .where(eq(schema.submissions.examCycleId, json.examCycleId));

      const preview = computeFinalKeyImpactPreview({
        examCycleId: json.examCycleId,
        candidates: rows.map((row) => ({
          id: row.id,
          shiftKey: row.shiftKey,
          isQuarantined: row.isQuarantined,
          questions: Array.isArray(row.parsedPayload.questions)
            ? (row.parsedPayload.questions as ParsedQuestion[])
            : [],
        })),
        entries: json.entries,
        markingScheme: cycle.markingScheme,
      });

      return c.json(preview);
    }),
  )
  .post(
    "/rescore",
    rescoreRateLimiter,
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: finalKeyReleaseInputSchema })(async (c, { json }) => {
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      const result = await runChunkedFinalKeyRescore({
        examCycleId: json.examCycleId,
        stage: json.stage,
        entries: json.entries,
        chunkSize: json.chunkSize,
        notes: json.notes,
        actorUserId: actor.id,
        actorRole: "SUPER_ADMIN",
        requestId,
      });

      if (!result) {
        return c.json({ error: "Exam cycle not found" }, 404);
      }

      return c.json(result, 201);
    }),
  )
  .post(
    "/rollback",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: finalKeyRollbackSchema })(async (c, { json }) => {
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      const outcome = await db.transaction(async (tx) => {
        const [cycle] = await tx
          .select()
          .from(schema.examCycles)
          .where(eq(schema.examCycles.id, json.examCycleId))
          .limit(1);
        if (!cycle) return null;

        const [release] = await tx
          .select()
          .from(schema.answerKeyReleases)
          .where(
            and(
              eq(schema.answerKeyReleases.id, json.releaseId),
              eq(schema.answerKeyReleases.examCycleId, json.examCycleId),
            ),
          )
          .limit(1);
        if (!release) return null;

        const [previousPublished] = await tx
          .select({ id: schema.answerKeyReleases.id })
          .from(schema.answerKeyReleases)
          .where(
            and(
              eq(schema.answerKeyReleases.examCycleId, json.examCycleId),
              eq(schema.answerKeyReleases.status, "PUBLISHED"),
            ),
          )
          .orderBy(desc(schema.answerKeyReleases.version))
          .limit(2);

        const nextActiveId =
          previousPublished && previousPublished.id !== release.id
            ? previousPublished.id
            : null;

        const [updatedRelease] = await tx
          .update(schema.answerKeyReleases)
          .set({
            status: "ROLLED_BACK",
            rolledBackAt: new Date(),
          })
          .where(eq(schema.answerKeyReleases.id, release.id))
          .returning();

        await tx
          .update(schema.examCycles)
          .set({
            activeAnswerKeyReleaseId: nextActiveId,
            rankRefreshAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(schema.examCycles.id, json.examCycleId));

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: "SUPER_ADMIN",
          action: "ANSWER_KEY_RELEASE_ROLLBACK",
          targetType: "answer_key_release",
          targetId: release.id,
          beforeJson: {
            activeAnswerKeyReleaseId: cycle.activeAnswerKeyReleaseId,
            status: release.status,
          },
          afterJson: {
            activeAnswerKeyReleaseId: nextActiveId,
            status: "ROLLED_BACK",
          },
          requestId,
        });

        return {
          release: updatedRelease,
          activeAnswerKeyReleaseId: nextActiveId,
        };
      });

      if (!outcome) {
        return c.json(
          { error: "Exam cycle or answer-key release not found" },
          404,
        );
      }

      await publishCacheInvalidation(
        CACHE_INVALIDATION_CHANNELS.analytics,
        json.examCycleId,
      );

      return c.json(outcome);
    }),
  );
