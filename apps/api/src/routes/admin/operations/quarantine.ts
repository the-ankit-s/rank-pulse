import {
  type QuarantineCounts,
  type QuarantineExistingSubmissionSummary,
  type QuarantineStatus,
  quarantineBulkActionSchema,
  quarantineReviewSchema,
  stripUntrustedHtmlForPreview,
} from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import { env } from "../../../env";
import {
  formatDecisionNote,
  retryParseQuarantineRecord,
} from "../../../ingestion/scoring/retry-parse";
import {
  and,
  desc,
  eq,
  getDb,
  inArray,
  schema,
  sql,
} from "../../../lib/infra/db";
import {
  CACHE_INVALIDATION_CHANNELS,
  publishCacheInvalidation,
} from "../../../lib/storage/cache";
import { readUnstrippedCapture } from "../../../lib/storage/capture-storage";
import {
  type AuthVariables,
  getAuthUser,
  requireRole,
} from "../../../middleware/rbac";
import { toAdminRole, uuidParamSchema } from "../../shared/params";

export const adminQuarantineRouter = new Hono<{ Variables: AuthVariables }>()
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
  );
