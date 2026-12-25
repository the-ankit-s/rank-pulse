import {
  type AdminRole,
  attendanceBatchSchema,
  auditLogQuerySchema,
  broadcastNoteInputSchema,
  broadcastNoteUpdateSchema,
  candidateTagUpdateSchema,
  quarantineReviewSchema,
  vacancyBatchSchema,
} from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import { and, desc, eq, getDb, schema, sql } from "../lib/db";
import {
  CACHE_INVALIDATION_CHANNELS,
  publishCacheInvalidation,
} from "../lib/storage";
import { broadcastRateLimiter } from "../middleware/rate-limit";
import {
  type AuthVariables,
  getAuthUser,
  requireRole,
} from "../middleware/rbac";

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

export const adminOperationsRouter = new Hono<{ Variables: AuthVariables }>()
  // --- Quarantine Review ---
  .get(
    "/quarantine/:examCycleId",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    async (c) => {
      const examCycleId = c.req.param("examCycleId");
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const items = await db
        .select()
        .from(schema.quarantine)
        .where(eq(schema.quarantine.examCycleId, examCycleId))
        .orderBy(desc(schema.quarantine.createdAt))
        .limit(200);

      return c.json({ examCycleId, items });
    },
  )
  .patch(
    "/quarantine/:id",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    defineHandler({ json: quarantineReviewSchema })(async (c, { json }) => {
      const id = c.req.param("id");
      if (!id) {
        return c.json({ error: "Quarantine id is required" }, 400);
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
          .from(schema.quarantine)
          .where(eq(schema.quarantine.id, id))
          .limit(1);
        if (!existing) return null;

        const [row] = await tx
          .update(schema.quarantine)
          .set({
            status: json.status,
            resolutionNote: json.resolutionNote,
            reviewedBy: actor.id,
            reviewedAt: new Date(),
          })
          .where(eq(schema.quarantine.id, id))
          .returning();

        if (existing.submissionId) {
          await tx
            .update(schema.submissions)
            .set({
              isQuarantined: json.status === "REJECTED",
              updatedAt: new Date(),
            })
            .where(eq(schema.submissions.id, existing.submissionId));
        }

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: toAdminRole(actor.role),
          action:
            json.status === "APPROVED"
              ? "QUARANTINE_APPROVE"
              : "QUARANTINE_REJECT",
          targetType: "quarantine",
          targetId: id,
          beforeJson: {
            status: existing.status,
            submissionId: existing.submissionId,
          },
          afterJson: {
            status: json.status,
            resolutionNote: json.resolutionNote,
            submissionId: existing.submissionId,
          },
          requestId,
        });

        return row;
      });

      if (!updated) {
        return c.json({ error: "Quarantine record not found" }, 404);
      }

      await publishCacheInvalidation(
        CACHE_INVALIDATION_CHANNELS.analytics,
        updated.examCycleId,
      );

      return c.json({ item: updated });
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

        const upserted: Array<typeof schema.expectedAttendance.$inferSelect> =
          [];
        for (const item of json.rows) {
          const [row] = await tx
            .insert(schema.expectedAttendance)
            .values({
              examCycleId,
              shiftKey: item.shiftKey,
              verticalCategory: item.verticalCategory,
              expectedCount: item.expectedCount,
              updatedBy: actor.id,
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: [
                schema.expectedAttendance.examCycleId,
                schema.expectedAttendance.shiftKey,
                schema.expectedAttendance.verticalCategory,
              ],
              set: {
                expectedCount: item.expectedCount,
                updatedBy: actor.id,
                updatedAt: new Date(),
              },
            })
            .returning();
          if (row) upserted.push(row);
        }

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

        const upserted: Array<typeof schema.postVacancies.$inferSelect> = [];
        for (const item of json.rows) {
          const [row] = await tx
            .insert(schema.postVacancies)
            .values({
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
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: [
                schema.postVacancies.examCycleId,
                schema.postVacancies.postCode,
                schema.postVacancies.regionCode,
                schema.postVacancies.verticalCategory,
              ],
              set: {
                postName: item.postName,
                vacancies: item.vacancies,
                cutoffLow: item.cutoffLow ?? null,
                cutoffMid: item.cutoffMid ?? null,
                cutoffHigh: item.cutoffHigh ?? null,
                updatedBy: actor.id,
                updatedAt: new Date(),
              },
            })
            .returning();
          if (row) upserted.push(row);
        }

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
  // --- Candidate Support (Lookup, Tag Correction, Explicit Delete) ---
  .get(
    "/candidates/lookup",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR", "SUPPORT"),
    async (c) => {
      const rollNumber = c.req.query("rollNumber")?.trim();
      const examCycleId = c.req.query("examCycleId")?.trim();
      if (!rollNumber) {
        return c.json({ error: "rollNumber query parameter is required" }, 400);
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const conditions = [eq(schema.submissions.rollNumber, rollNumber)];
      if (examCycleId) {
        conditions.push(eq(schema.submissions.examCycleId, examCycleId));
      }

      // Explicitly omit passwordHash from candidate lookup responses.
      const candidates = await db
        .select({
          id: schema.submissions.id,
          examCycleId: schema.submissions.examCycleId,
          rollNumber: schema.submissions.rollNumber,
          candidateName: schema.submissions.candidateName,
          dob: schema.submissions.dob,
          examDate: schema.submissions.examDate,
          examTime: schema.submissions.examTime,
          shiftKey: schema.submissions.shiftKey,
          venue: schema.submissions.venue,
          examSubject: schema.submissions.examSubject,
          verticalCategory: schema.submissions.verticalCategory,
          horizontalCategory: schema.submissions.horizontalCategory,
          gender: schema.submissions.gender,
          regionCode: schema.submissions.regionCode,
          paperLanguage: schema.submissions.paperLanguage,
          extraFields: schema.submissions.extraFields,
          sourceType: schema.submissions.sourceType,
          isQuarantined: schema.submissions.isQuarantined,
          createdAt: schema.submissions.createdAt,
          updatedAt: schema.submissions.updatedAt,
        })
        .from(schema.submissions)
        .where(and(...conditions))
        .orderBy(desc(schema.submissions.createdAt))
        .limit(50);

      return c.json({ candidates });
    },
  )
  .patch(
    "/candidates/:submissionId/tags",
    requireRole("SUPPORT", "SUPER_ADMIN"),
    defineHandler({ json: candidateTagUpdateSchema })(async (c, { json }) => {
      const submissionId = c.req.param("submissionId");
      if (!submissionId) {
        return c.json({ error: "submissionId is required" }, 400);
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      const updated = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select({
            id: schema.submissions.id,
            examCycleId: schema.submissions.examCycleId,
            rollNumber: schema.submissions.rollNumber,
            verticalCategory: schema.submissions.verticalCategory,
            horizontalCategory: schema.submissions.horizontalCategory,
            regionCode: schema.submissions.regionCode,
            paperLanguage: schema.submissions.paperLanguage,
            extraFields: schema.submissions.extraFields,
          })
          .from(schema.submissions)
          .where(eq(schema.submissions.id, submissionId))
          .limit(1);

        if (!existing) return null;

        const [row] = await tx
          .update(schema.submissions)
          .set({
            ...(json.verticalCategory !== undefined
              ? { verticalCategory: json.verticalCategory }
              : {}),
            ...(json.horizontalCategory !== undefined
              ? { horizontalCategory: json.horizontalCategory }
              : {}),
            ...(json.regionCode !== undefined
              ? { regionCode: json.regionCode }
              : {}),
            ...(json.paperLanguage !== undefined
              ? { paperLanguage: json.paperLanguage }
              : {}),
            ...(json.extraFields !== undefined
              ? { extraFields: json.extraFields }
              : {}),
            updatedAt: new Date(),
          })
          .where(eq(schema.submissions.id, submissionId))
          .returning({
            id: schema.submissions.id,
            examCycleId: schema.submissions.examCycleId,
            rollNumber: schema.submissions.rollNumber,
            verticalCategory: schema.submissions.verticalCategory,
            horizontalCategory: schema.submissions.horizontalCategory,
            regionCode: schema.submissions.regionCode,
            paperLanguage: schema.submissions.paperLanguage,
            extraFields: schema.submissions.extraFields,
            updatedAt: schema.submissions.updatedAt,
          });

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: toAdminRole(actor.role),
          action: "CANDIDATE_TAG_UPDATE",
          targetType: "submission",
          targetId: submissionId,
          beforeJson: existing as unknown as Record<string, unknown>,
          afterJson: {
            ...(row as unknown as Record<string, unknown>),
            reason: json.reason,
          },
          requestId,
        });

        return row;
      });

      if (!updated) {
        return c.json({ error: "Candidate submission not found" }, 404);
      }

      await publishCacheInvalidation(
        CACHE_INVALIDATION_CHANNELS.analytics,
        updated.examCycleId,
      );

      return c.json({ candidate: updated });
    }),
  )
  .delete(
    "/candidates/:submissionId",
    requireRole("SUPPORT", "SUPER_ADMIN"),
    async (c) => {
      const submissionId = c.req.param("submissionId");
      if (!submissionId) {
        return c.json({ error: "submissionId is required" }, 400);
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      const deleted = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select({
            id: schema.submissions.id,
            examCycleId: schema.submissions.examCycleId,
            rollNumber: schema.submissions.rollNumber,
            candidateName: schema.submissions.candidateName,
            shiftKey: schema.submissions.shiftKey,
          })
          .from(schema.submissions)
          .where(eq(schema.submissions.id, submissionId))
          .limit(1);

        if (!existing) return null;

        await tx
          .delete(schema.questionScoreDiffs)
          .where(eq(schema.questionScoreDiffs.submissionId, submissionId));
        await tx
          .delete(schema.scoreSnapshots)
          .where(eq(schema.scoreSnapshots.submissionId, submissionId));
        await tx
          .delete(schema.quarantine)
          .where(eq(schema.quarantine.submissionId, submissionId));
        await tx
          .delete(schema.submissions)
          .where(eq(schema.submissions.id, submissionId));

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: toAdminRole(actor.role),
          action: "CANDIDATE_RECORD_DELETE",
          targetType: "submission",
          targetId: submissionId,
          beforeJson: existing as unknown as Record<string, unknown>,
          afterJson: null,
          requestId,
        });

        return existing;
      });

      if (!deleted) {
        return c.json({ error: "Candidate submission not found" }, 404);
      }

      await publishCacheInvalidation(
        CACHE_INVALIDATION_CHANNELS.analytics,
        deleted.examCycleId,
      );

      return c.json({ deleted: true, submissionId: deleted.id });
    },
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
  // --- Paginated Read-Only Audit Logs ---
  .get(
    "/audit-logs",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR", "SUPPORT"),
    defineHandler({ query: auditLogQuerySchema })(async (c, { query }) => {
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const conditions = [];
      if (query.actorRole) {
        conditions.push(eq(schema.auditLogs.actorRole, query.actorRole));
      }
      if (query.action) {
        conditions.push(eq(schema.auditLogs.action, query.action));
      }
      if (query.targetType) {
        conditions.push(eq(schema.auditLogs.targetType, query.targetType));
      }
      if (query.targetId) {
        conditions.push(eq(schema.auditLogs.targetId, query.targetId));
      }

      const whereClause =
        conditions.length > 0 ? and(...conditions) : undefined;

      const [logs, countRows] = await Promise.all([
        whereClause
          ? db
              .select()
              .from(schema.auditLogs)
              .where(whereClause)
              .orderBy(desc(schema.auditLogs.createdAt))
              .limit(query.limit)
              .offset(query.offset)
          : db
              .select()
              .from(schema.auditLogs)
              .orderBy(desc(schema.auditLogs.createdAt))
              .limit(query.limit)
              .offset(query.offset),
        whereClause
          ? db
              .select({ total: sql<number>`count(*)::int` })
              .from(schema.auditLogs)
              .where(whereClause)
          : db
              .select({ total: sql<number>`count(*)::int` })
              .from(schema.auditLogs),
      ]);

      return c.json({
        logs,
        total: countRows[0]?.total ?? 0,
        limit: query.limit,
        offset: query.offset,
      });
    }),
  );
