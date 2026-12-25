import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import { z } from "zod";
import { and, eq, getDb, schema } from "../lib/db";
import { cacheKeys, storage } from "../lib/storage";
import { requireRole } from "../middleware/rbac";

const updateReviewSchema = z.object({
  shiftKey: z.string().min(1),
  decision: z.enum(["OPEN", "VERIFIED", "DISMISSED"]),
  pinnedNote: z.string().max(1000).nullable().optional(),
});

export const adminObjectionsRouter = new Hono()
  .get(
    "/:examCycleId",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    async (c) => {
      const examCycleId = c.req.param("examCycleId");
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const reviews = await db
        .select()
        .from(schema.objectionReviews)
        .where(eq(schema.objectionReviews.examCycleId, examCycleId));

      return c.json({ examCycleId, reviews });
    },
  )
  .patch(
    "/:examCycleId/:questionId",
    defineHandler({ json: updateReviewSchema })(
      requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
      async (c, { json }) => {
        const examCycleId = c.req.param("examCycleId");
        const questionId = c.req.param("questionId");
        if (!examCycleId || !questionId) {
          return c.json(
            { error: "examCycleId and questionId are required" },
            400,
          );
        }
        const db = getDb();
        if (!db) {
          return c.json({ error: "Database is not configured" }, 503);
        }

        const actor = c.get("authUser");
        const requestId = c.res.headers.get("x-request-id") ?? null;

        const saved = await db.transaction(async (tx) => {
          const [existing] = await tx
            .select()
            .from(schema.objectionReviews)
            .where(
              and(
                eq(schema.objectionReviews.examCycleId, examCycleId),
                eq(schema.objectionReviews.shiftKey, json.shiftKey),
                eq(schema.objectionReviews.questionId, questionId),
              ),
            )
            .limit(1);

          let row: typeof schema.objectionReviews.$inferSelect | undefined;
          if (existing) {
            const [updated] = await tx
              .update(schema.objectionReviews)
              .set({
                decision: json.decision,
                pinnedNote: json.pinnedNote ?? existing.pinnedNote,
                moderatorId: actor.id,
                updatedAt: new Date(),
              })
              .where(eq(schema.objectionReviews.id, existing.id))
              .returning();
            row = updated;
          } else {
            const [inserted] = await tx
              .insert(schema.objectionReviews)
              .values({
                examCycleId,
                shiftKey: json.shiftKey,
                questionId,
                decision: json.decision,
                pinnedNote: json.pinnedNote ?? null,
                moderatorId: actor.id,
              })
              .returning();
            row = inserted;
          }

          await tx.insert(schema.auditLogs).values({
            actorUserId: actor.id,
            actorRole:
              actor.role === "SUPER_ADMIN" ? "SUPER_ADMIN" : "KEY_MODERATOR",
            action: "OBJECTION_REVIEW_UPDATE",
            targetType: "objection_review",
            targetId: `${examCycleId}:${json.shiftKey}:${questionId}`,
            beforeJson: existing ?? null,
            afterJson: row ?? null,
            requestId,
          });

          return row;
        });

        await storage.removeItem(
          cacheKeys.objections(examCycleId, json.shiftKey),
        );
        return c.json({ review: saved });
      },
    ),
  );
