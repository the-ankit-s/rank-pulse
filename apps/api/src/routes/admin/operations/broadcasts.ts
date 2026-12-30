import {
  broadcastNoteInputSchema,
  broadcastNoteUpdateSchema,
} from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import { desc, eq, getDb, schema } from "../../../lib/infra/db";
import { broadcastRateLimiter } from "../../../middleware/rate-limit";
import {
  type AuthVariables,
  getAuthUser,
  requireRole,
} from "../../../middleware/rbac";

export const adminBroadcastsRouter = new Hono<{ Variables: AuthVariables }>()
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
  );
