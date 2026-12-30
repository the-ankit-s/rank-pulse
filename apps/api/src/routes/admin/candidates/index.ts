import {
  type CandidateInspectQuestion,
  type CandidateInspectSnapshot,
  candidateBulkActionSchema,
  candidateExplorerQuerySchema,
  candidatePasscodeResetSchema,
  candidateProfileUpdateSchema,
  candidateQuarantineToggleSchema,
  candidateTagUpdateSchema,
  candidateUnclaimSchema,
  formatDecimal,
  type ParsedQuestion,
  parseDecimal,
  profileChangeResolveSchema,
  stripUntrustedHtmlForPreview,
} from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import { env } from "../../../env";
import { shiftSubmissionHistogramBucket } from "../../../lib/domain/histogram-shift";
import {
  and,
  desc,
  eq,
  getDb,
  inArray,
  or,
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
import {
  escapeCsvCell,
  toAdminRole,
  uuidParamSchema,
} from "../../shared/params";
import {
  rescoreSingleCandidate,
  toggleSingleCandidateQuarantine,
} from "./mutations";
import {
  cursorValueForRow,
  decodeExplorerCursor,
  type ExplorerCursorPayload,
  encodeExplorerCursor,
  mapExplorerRow,
  queryExplorerRows,
  queryExplorerSummary,
  queryMatchingSubmissionIds,
} from "./queries";

export { escapeCsvCell } from "../../shared/params";
export {
  decodeExplorerCursor,
  type ExplorerCursorPayload,
  encodeExplorerCursor,
} from "./queries";

export const adminCandidatesRouter = new Hono<{ Variables: AuthVariables }>()
  // --- 1. Submissions & Candidate Explorer (default list + search + facets + keyset pagination) ---
  .get(
    "/",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR", "SUPPORT"),
    defineHandler({ query: candidateExplorerQuerySchema })(
      async (c, { query }) => {
        const db = getDb();
        if (!db) {
          return c.json({ error: "Database is not configured" }, 503);
        }

        const { sort, cursor: rawCursor, limit, ...filter } = query;
        const decodedCursor = decodeExplorerCursor(rawCursor, sort);

        const [rows, summary, shiftRows] = await Promise.all([
          queryExplorerRows({
            filter,
            sort,
            cursor: decodedCursor,
            limit: limit + 1,
          }),
          queryExplorerSummary(filter),
          db
            .selectDistinct({ shiftKey: schema.submissions.shiftKey })
            .from(schema.submissions)
            .where(eq(schema.submissions.examCycleId, filter.examCycleId))
            .orderBy(schema.submissions.shiftKey),
        ]);

        const hasMore = rows.length > limit;
        const pageRows = hasMore ? rows.slice(0, limit) : rows;
        const lastRow = pageRows[pageRows.length - 1];
        const nextCursor =
          hasMore && lastRow
            ? encodeExplorerCursor({
                sort,
                v: cursorValueForRow(sort, lastRow),
                id: lastRow.id,
              })
            : null;

        return c.json({
          examCycleId: filter.examCycleId,
          items: pageRows.map(mapExplorerRow),
          nextCursor,
          summary,
          shifts: shiftRows.map((s) => s.shiftKey),
        });
      },
    ),
  )
  // --- Profile Change Requests Queue (Option B + Smart Auto-Approve fallback) ---
  .get("/change-requests", requireRole("SUPPORT", "SUPER_ADMIN"), async (c) => {
    const db = getDb();
    if (!db) {
      return c.json({ error: "Database is not configured" }, 503);
    }
    const examCycleId = c.req.query("examCycleId")?.trim();
    const statusParam = c.req.query("status")?.trim() || "PENDING";
    if (!examCycleId || !uuidParamSchema.safeParse(examCycleId).success) {
      return c.json({ error: "Valid examCycleId UUID is required" }, 400);
    }

    const whereCond =
      statusParam === "ALL"
        ? eq(schema.profileChangeRequests.examCycleId, examCycleId)
        : and(
            eq(schema.profileChangeRequests.examCycleId, examCycleId),
            eq(
              schema.profileChangeRequests.status,
              statusParam as
                | "PENDING"
                | "AUTO_APPROVED"
                | "APPROVED"
                | "REJECTED",
            ),
          );

    const [rows, countsRows] = await Promise.all([
      db
        .select({
          id: schema.profileChangeRequests.id,
          examCycleId: schema.profileChangeRequests.examCycleId,
          submissionId: schema.profileChangeRequests.submissionId,
          rollNumber: schema.profileChangeRequests.rollNumber,
          currentDetails: schema.profileChangeRequests.currentDetails,
          requestedDetails: schema.profileChangeRequests.requestedDetails,
          reasonNote: schema.profileChangeRequests.reasonNote,
          status: schema.profileChangeRequests.status,
          autoApprovalReason: schema.profileChangeRequests.autoApprovalReason,
          reviewedBy: schema.profileChangeRequests.reviewedBy,
          reviewedAt: schema.profileChangeRequests.reviewedAt,
          resolutionNote: schema.profileChangeRequests.resolutionNote,
          createdAt: schema.profileChangeRequests.createdAt,
          candidateName: schema.submissions.candidateName,
          shiftKey: schema.submissions.shiftKey,
          sourceType: schema.submissions.sourceType,
          hasPasscode: sql<boolean>`(${schema.submissions.passwordHash} IS NOT NULL)`,
        })
        .from(schema.profileChangeRequests)
        .innerJoin(
          schema.submissions,
          eq(schema.submissions.id, schema.profileChangeRequests.submissionId),
        )
        .where(whereCond)
        .orderBy(desc(schema.profileChangeRequests.createdAt))
        .limit(200),
      db.execute(sql`
          SELECT
            count(*) FILTER (WHERE status = 'PENDING')::int AS pending,
            count(*) FILTER (WHERE status = 'AUTO_APPROVED')::int AS auto_approved,
            count(*) FILTER (WHERE status = 'APPROVED')::int AS approved,
            count(*) FILTER (WHERE status = 'REJECTED')::int AS rejected
          FROM profile_change_requests
          WHERE exam_cycle_id = ${examCycleId}::uuid
        `),
    ]);

    const cr = (Array.from(countsRows)[0] ?? {}) as Record<string, unknown>;
    return c.json({
      items: rows,
      counts: {
        pending: Number(cr.pending ?? 0),
        autoApproved: Number(cr.auto_approved ?? 0),
        approved: Number(cr.approved ?? 0),
        rejected: Number(cr.rejected ?? 0),
      },
    });
  })
  .post(
    "/change-requests/:id/resolve",
    requireRole("SUPPORT", "SUPER_ADMIN"),
    defineHandler({ json: profileChangeResolveSchema })(async (c, { json }) => {
      const id = c.req.param("id");
      if (!id || !uuidParamSchema.safeParse(id).success) {
        return c.json({ error: "Invalid request UUID" }, 400);
      }
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }
      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      const result = await db.transaction(async (tx) => {
        const [reqRow] = await tx
          .select()
          .from(schema.profileChangeRequests)
          .where(eq(schema.profileChangeRequests.id, id))
          .limit(1);
        if (!reqRow) return { kind: "not_found" as const };
        if (reqRow.status !== "PENDING") {
          return {
            kind: "already_resolved" as const,
            status: reqRow.status,
          };
        }

        if (json.action === "REJECT") {
          const [updated] = await tx
            .update(schema.profileChangeRequests)
            .set({
              status: "REJECTED",
              reviewedBy: actor.id,
              reviewedAt: new Date(),
              resolutionNote: json.resolutionNote ?? null,
            })
            .where(eq(schema.profileChangeRequests.id, id))
            .returning();

          await tx.insert(schema.auditLogs).values({
            actorUserId: actor.id,
            actorRole: toAdminRole(actor.role),
            action: "CANDIDATE_PROFILE_CHANGE_REJECTED",
            targetType: "profile_change_request",
            targetId: id,
            beforeJson: reqRow as unknown as Record<string, unknown>,
            afterJson: (updated ?? {}) as Record<string, unknown>,
            requestId,
          });
          return {
            kind: "resolved" as const,
            examCycleId: reqRow.examCycleId,
            request: updated,
          };
        }

        const [sub] = await tx
          .select()
          .from(schema.submissions)
          .where(eq(schema.submissions.id, reqRow.submissionId))
          .limit(1);
        if (!sub) return { kind: "not_found" as const };

        await tx
          .update(schema.submissions)
          .set({
            verticalCategory: reqRow.requestedDetails.verticalCategory,
            horizontalCategory: reqRow.requestedDetails.horizontalCategory,
            gender: reqRow.requestedDetails.gender,
            regionCode: reqRow.requestedDetails.regionCode ?? null,
            paperLanguage: reqRow.requestedDetails.paperLanguage,
            extraFields: reqRow.requestedDetails.extraFields ?? {},
            updatedAt: new Date(),
          })
          .where(eq(schema.submissions.id, sub.id));

        await shiftSubmissionHistogramBucket(tx, {
          submissionId: sub.id,
          examCycleId: sub.examCycleId,
          shiftKey: sub.shiftKey,
          isVerified: sub.isVerified,
          isQuarantined: sub.isQuarantined,
          isPartial: sub.isPartial,
          oldVertical: sub.verticalCategory,
          oldGender: sub.gender,
          newVertical: reqRow.requestedDetails.verticalCategory,
          newGender: reqRow.requestedDetails.gender,
        });

        const [updated] = await tx
          .update(schema.profileChangeRequests)
          .set({
            status: "APPROVED",
            reviewedBy: actor.id,
            reviewedAt: new Date(),
            resolutionNote: json.resolutionNote ?? null,
          })
          .where(eq(schema.profileChangeRequests.id, id))
          .returning();

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: toAdminRole(actor.role),
          action: "CANDIDATE_PROFILE_CHANGE_APPROVED",
          targetType: "submission",
          targetId: sub.id,
          beforeJson: reqRow.currentDetails as unknown as Record<
            string,
            unknown
          >,
          afterJson: {
            ...(reqRow.requestedDetails as unknown as Record<string, unknown>),
            requestId: id,
            resolutionNote: json.resolutionNote ?? null,
          },
          requestId,
        });

        return {
          kind: "resolved" as const,
          examCycleId: reqRow.examCycleId,
          request: updated,
        };
      });

      if (result.kind === "not_found") {
        return c.json({ error: "Change request not found" }, 404);
      }
      if (result.kind === "already_resolved") {
        return c.json({ error: `Request was already ${result.status}` }, 409);
      }

      await publishCacheInvalidation(
        CACHE_INVALIDATION_CHANNELS.analytics,
        result.examCycleId,
      );
      return c.json({ request: result.request });
    }),
  )
  // --- Legacy exact roll-number lookup (preserved for Ctrl+K quick jump) ---
  .get(
    "/lookup",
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

      const candidates = await db
        .select({
          id: schema.submissions.id,
          examCycleId: schema.submissions.examCycleId,
          userId: schema.submissions.userId,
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
  // --- Streaming CSV Export (SUPER_ADMIN only, audited) ---
  .get(
    "/export",
    requireRole("SUPER_ADMIN"),
    defineHandler({ query: candidateExplorerQuerySchema })(
      async (c, { query }) => {
        const db = getDb();
        if (!db) {
          return c.json({ error: "Database is not configured" }, 503);
        }

        const actor = getAuthUser(c);
        const requestId = c.res.headers.get("x-request-id") ?? null;
        const { sort, cursor: _ignored, limit: _lim, ...filter } = query;

        const [cycle] = await db
          .select({ slug: schema.examCycles.slug })
          .from(schema.examCycles)
          .where(eq(schema.examCycles.id, filter.examCycleId))
          .limit(1);

        const summary = await queryExplorerSummary(filter);

        await db.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: "SUPER_ADMIN",
          action: "CANDIDATE_EXPORT_CSV",
          targetType: "exam_cycle",
          targetId: filter.examCycleId,
          beforeJson: null,
          afterJson: {
            filter,
            sort,
            estimatedRowCount: summary.totalMatched,
          },
          requestId,
        });

        const encoder = new TextEncoder();
        const header = [
          "id",
          "rollNumber",
          "candidateName",
          "dob",
          "examDate",
          "examTime",
          "shiftKey",
          "venue",
          "examSubject",
          "verticalCategory",
          "horizontalCategory",
          "gender",
          "regionCode",
          "paperLanguage",
          "sourceType",
          "isQuarantined",
          "hasPasscode",
          "rawScore",
          "normalizedScore",
          "bonusMarks",
          "accuracyPct",
          "rightCount",
          "wrongCount",
          "unattemptedCount",
          "snapshotStage",
          "finalDiff",
          "parserVersion",
          "parserStrategy",
          "createdAt",
        ].join(",");

        const stream = new ReadableStream({
          async start(controller) {
            try {
              controller.enqueue(encoder.encode(`${header}\n`));
              let nextCursor: ExplorerCursorPayload | null = null;
              const chunkSize = 500;
              while (true) {
                const batch = await queryExplorerRows({
                  filter,
                  sort,
                  cursor: nextCursor,
                  limit: chunkSize,
                });
                if (batch.length === 0) break;

                const lines = batch.map((row) => {
                  const mapped = mapExplorerRow(row);
                  return [
                    mapped.id,
                    mapped.rollNumber,
                    mapped.candidateName,
                    mapped.dob,
                    mapped.examDate,
                    mapped.examTime,
                    mapped.shiftKey,
                    mapped.venue,
                    mapped.examSubject,
                    mapped.verticalCategory,
                    mapped.horizontalCategory,
                    mapped.gender,
                    mapped.regionCode,
                    mapped.paperLanguage,
                    mapped.sourceType,
                    mapped.isQuarantined,
                    mapped.hasPasscode,
                    mapped.rawScore,
                    mapped.normalizedScore,
                    mapped.bonusMarks,
                    mapped.accuracyPct,
                    mapped.rightCount,
                    mapped.wrongCount,
                    mapped.unattemptedCount,
                    mapped.snapshotStage,
                    mapped.finalDiff,
                    mapped.parserVersion,
                    mapped.matchedStrategyType,
                    mapped.createdAt,
                  ]
                    .map(escapeCsvCell)
                    .join(",");
                });

                controller.enqueue(encoder.encode(`${lines.join("\n")}\n`));

                if (batch.length < chunkSize) break;
                const last = batch[batch.length - 1];
                if (!last) break;
                nextCursor = {
                  sort,
                  v: cursorValueForRow(sort, last),
                  id: last.id,
                };
              }
              controller.close();
            } catch (err) {
              controller.error(err);
            }
          },
        });

        const safeSlug = (cycle?.slug ?? "cycle").replace(
          /[^a-zA-Z0-9_-]/g,
          "_",
        );
        const dateStamp = new Date().toISOString().slice(0, 10);
        return new Response(stream, {
          status: 200,
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="candidates-${safeSlug}-${dateStamp}.csv"`,
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
          },
        });
      },
    ),
  )
  // --- Bulk Action (IDs or verified filter scope capped at 500) ---
  .post(
    "/bulk-action",
    requireRole("KEY_MODERATOR", "SUPER_ADMIN"),
    defineHandler({ json: candidateBulkActionSchema })(async (c, { json }) => {
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const actor = getAuthUser(c);
      const actorRole = toAdminRole(actor.role);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      let targetIds: string[];
      if (json.scope === "ids") {
        targetIds = [...new Set(json.ids)];
      } else {
        const liveSummary = await queryExplorerSummary(json.filter);
        if (liveSummary.totalMatched !== json.expectedCount) {
          return c.json(
            {
              error: `Filter results changed (${liveSummary.totalMatched} match now vs ${json.expectedCount} expected). Refresh and try again.`,
              code: "STALE_FILTER_COUNT",
              liveCount: liveSummary.totalMatched,
            },
            409,
          );
        }
        if (liveSummary.totalMatched > 500) {
          return c.json(
            {
              error:
                "Bulk filter actions are capped at 500 matching rows. Narrow your filters first.",
              code: "FILTER_CAP_EXCEEDED",
            },
            400,
          );
        }
        targetIds = await queryMatchingSubmissionIds(json.filter, 500);
      }

      const succeeded: string[] = [];
      const failed: Array<{ id: string; error: string }> = [];
      let skippedPartialCount = 0;
      const touchedCycles = new Set<string>();

      if (json.action === "RESCORE") {
        // Automatically skip in-flight partial rows during bulk rescore.
        const partialCheckRows =
          targetIds.length > 0
            ? await db
                .select({ id: schema.submissions.id })
                .from(schema.submissions)
                .where(
                  and(
                    inArray(schema.submissions.id, targetIds),
                    eq(schema.submissions.isPartial, true),
                  ),
                )
            : [];
        const partialIds = new Set(partialCheckRows.map((r) => r.id));
        skippedPartialCount = partialIds.size;

        const markingSchemeCache = new Map<
          string,
          (typeof schema.examCycles.$inferSelect)["markingScheme"]
        >();
        for (const id of targetIds) {
          if (partialIds.has(id)) continue;
          const outcome = await rescoreSingleCandidate({
            submissionId: id,
            reason: json.reason,
            actor: { id: actor.id, role: actorRole },
            requestId,
            markingSchemeCache,
          });
          if (outcome.ok) {
            succeeded.push(id);
            touchedCycles.add(outcome.examCycleId);
          } else {
            failed.push({ id, error: outcome.error });
          }
        }
      } else if (targetIds.length > 0) {
        // Single-transaction batched QUARANTINE / RESTORE (skipping in-flight partial rows on QUARANTINE).
        const targetQuarantined = json.action === "QUARANTINE";
        const now = new Date();
        await db.transaction(async (tx) => {
          const existingRows = await tx
            .select({
              id: schema.submissions.id,
              examCycleId: schema.submissions.examCycleId,
              rollNumber: schema.submissions.rollNumber,
              isQuarantined: schema.submissions.isQuarantined,
              isPartial: schema.submissions.isPartial,
              rawHtmlStorageKey: schema.submissions.rawHtmlStorageKey,
              parsedPayload: schema.submissions.parsedPayload,
            })
            .from(schema.submissions)
            .where(inArray(schema.submissions.id, targetIds));

          const existingById = new Map(existingRows.map((r) => [r.id, r]));
          const foundRows: typeof existingRows = [];
          for (const id of targetIds) {
            const row = existingById.get(id);
            if (!row) {
              failed.push({ id, error: "Candidate submission not found" });
              continue;
            }
            if (targetQuarantined && row.isPartial) {
              skippedPartialCount += 1;
              continue;
            }
            foundRows.push(row);
            succeeded.push(row.id);
            touchedCycles.add(row.examCycleId);
          }

          if (foundRows.length === 0) return;
          const foundIds = foundRows.map((r) => r.id);

          // 1) Batch update submissions.
          await tx
            .update(schema.submissions)
            .set({ isQuarantined: targetQuarantined, updatedAt: now })
            .where(inArray(schema.submissions.id, foundIds));

          // 2) Batch reconcile quarantine rows.
          if (targetQuarantined) {
            const openQRows = await tx
              .select({ submissionId: schema.quarantine.submissionId })
              .from(schema.quarantine)
              .where(
                and(
                  inArray(schema.quarantine.submissionId, foundIds),
                  inArray(schema.quarantine.status, ["PENDING", "ESCALATED"]),
                ),
              );
            const hasOpenQ = new Set(
              openQRows
                .map((r) => r.submissionId)
                .filter((sid): sid is string => Boolean(sid)),
            );
            const toInsert = foundRows
              .filter((r) => !hasOpenQ.has(r.id))
              .map((r) => ({
                examCycleId: r.examCycleId,
                submissionId: r.id,
                rollNumber: r.rollNumber,
                reason: "TAMPERED_HTML_CHECKSUM" as const,
                details: {
                  manualQuarantine: true,
                  reason: json.reason,
                },
                rawHtmlStorageKey: r.rawHtmlStorageKey,
                rawPayload: r.parsedPayload,
                status: "PENDING" as const,
              }));
            if (toInsert.length > 0) {
              await tx.insert(schema.quarantine).values(toInsert);
            }
          } else {
            await tx
              .update(schema.quarantine)
              .set({
                status: "APPROVED",
                reviewedBy: actor.id,
                reviewedAt: now,
                resolutionNote: `Restored from Candidate Explorer: ${json.reason}`,
              })
              .where(
                and(
                  inArray(schema.quarantine.submissionId, foundIds),
                  inArray(schema.quarantine.status, ["PENDING", "ESCALATED"]),
                ),
              );
          }

          // 3) Single batched audit_logs insert.
          await tx.insert(schema.auditLogs).values(
            foundRows.map((row) => ({
              actorUserId: actor.id,
              actorRole,
              action: targetQuarantined
                ? "CANDIDATE_QUARANTINE"
                : "CANDIDATE_RESTORE",
              targetType: "submission",
              targetId: row.id,
              beforeJson: { isQuarantined: row.isQuarantined },
              afterJson: {
                isQuarantined: targetQuarantined,
                reason: json.reason,
                bulk: true,
              },
              requestId,
            })),
          );
        });
      }

      for (const cycleId of touchedCycles) {
        await publishCacheInvalidation(
          CACHE_INVALIDATION_CHANNELS.analytics,
          cycleId,
        );
      }

      return c.json({
        action: json.action,
        scope: json.scope,
        totalTargeted: targetIds.length,
        succeeded,
        failed,
        skippedPartialCount,
      });
    }),
  )
  // --- 360° Candidate Inspection ---
  .get(
    "/:id/inspect",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR", "SUPPORT"),
    async (c) => {
      const id = c.req.param("id");
      if (!id || !uuidParamSchema.safeParse(id).success) {
        return c.json({ error: "Invalid submission UUID" }, 400);
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const [sub] = await db
        .select({
          id: schema.submissions.id,
          examCycleId: schema.submissions.examCycleId,
          userId: schema.submissions.userId,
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
          sourceUrl: schema.submissions.sourceUrl,
          rawHtmlStorageKey: schema.submissions.rawHtmlStorageKey,
          parsedPayload: schema.submissions.parsedPayload,
          parserProfileId: schema.submissions.parserProfileId,
          matchedParserProfileId: schema.submissions.matchedParserProfileId,
          isQuarantined: schema.submissions.isQuarantined,
          hasPasscode: sql<boolean>`${schema.submissions.passwordHash} IS NOT NULL`,
          createdAt: schema.submissions.createdAt,
          updatedAt: schema.submissions.updatedAt,
        })
        .from(schema.submissions)
        .where(eq(schema.submissions.id, id))
        .limit(1);

      if (!sub) {
        return c.json({ error: "Candidate submission not found" }, 404);
      }

      const effectiveParserId =
        sub.matchedParserProfileId ?? sub.parserProfileId;

      const [
        parserRows,
        snapshotRows,
        diffRows,
        objectionRows,
        quarantineRows,
      ] = await Promise.all([
        db
          .select({
            id: schema.parserProfiles.id,
            version: schema.parserProfiles.version,
            variantKey: schema.parserProfiles.variantKey,
            strategyType: schema.parserProfiles.strategyType,
            checksum: schema.parserProfiles.checksum,
          })
          .from(schema.parserProfiles)
          .where(eq(schema.parserProfiles.id, effectiveParserId))
          .limit(1),
        db
          .select()
          .from(schema.scoreSnapshots)
          .where(eq(schema.scoreSnapshots.submissionId, id))
          .orderBy(desc(schema.scoreSnapshots.version)),
        db
          .select()
          .from(schema.questionScoreDiffs)
          .where(eq(schema.questionScoreDiffs.submissionId, id))
          .orderBy(desc(schema.questionScoreDiffs.createdAt)),
        db
          .select()
          .from(schema.objectionReviews)
          .where(
            and(
              eq(schema.objectionReviews.examCycleId, sub.examCycleId),
              eq(schema.objectionReviews.shiftKey, sub.shiftKey),
            ),
          ),
        db
          .select({ id: schema.quarantine.id })
          .from(schema.quarantine)
          .where(eq(schema.quarantine.submissionId, id))
          .orderBy(desc(schema.quarantine.createdAt)),
      ]);

      const qIds = quarantineRows.map((q) => q.id);
      const auditWhere =
        qIds.length > 0
          ? or(
              and(
                eq(schema.auditLogs.targetType, "submission"),
                eq(schema.auditLogs.targetId, id),
              ),
              and(
                eq(schema.auditLogs.targetType, "quarantine"),
                inArray(schema.auditLogs.targetId, qIds),
              ),
            )
          : and(
              eq(schema.auditLogs.targetType, "submission"),
              eq(schema.auditLogs.targetId, id),
            );

      const auditRows = await db
        .select({
          id: schema.auditLogs.id,
          actorUserId: schema.auditLogs.actorUserId,
          actorRole: schema.auditLogs.actorRole,
          action: schema.auditLogs.action,
          targetType: schema.auditLogs.targetType,
          targetId: schema.auditLogs.targetId,
          beforeJson: schema.auditLogs.beforeJson,
          afterJson: schema.auditLogs.afterJson,
          createdAt: schema.auditLogs.createdAt,
        })
        .from(schema.auditLogs)
        .where(auditWhere)
        .orderBy(desc(schema.auditLogs.createdAt))
        .limit(100);

      const snapshots: CandidateInspectSnapshot[] = snapshotRows.map((s) => ({
        id: s.id,
        version: s.version,
        snapshotStage: s.snapshotStage,
        answerKeyVersion: s.answerKeyVersion,
        rawScore: s.rawScore,
        bonusMarks: s.bonusMarks,
        bonusIncludedInTotal: s.bonusIncludedInTotal,
        normalizedScore: s.normalizedScore,
        accuracyPct: s.accuracyPct,
        scoreDiffFromPrevious: s.scoreDiffFromPrevious,
        attemptedCount: s.attemptedCount,
        unattemptedCount: s.unattemptedCount,
        rightCount: s.rightCount,
        wrongCount: s.wrongCount,
        subjectBreakdown: s.subjectBreakdown,
        rankMetrics: s.rankMetrics ?? null,
        createdAt: s.createdAt.toISOString(),
      }));

      const latestSnapshot = snapshots[0] ?? null;
      const tentativeSnapshot =
        [...snapshots].reverse().find((s) => s.snapshotStage === "TENTATIVE") ??
        null;
      const finalDiff =
        latestSnapshot &&
        tentativeSnapshot &&
        (latestSnapshot.snapshotStage === "REVISED" ||
          latestSnapshot.snapshotStage === "FINAL")
          ? formatDecimal(
              parseDecimal(latestSnapshot.rawScore) -
                parseDecimal(tentativeSnapshot.rawScore),
            )
          : null;

      const diffByQid = new Map<string, (typeof diffRows)[number]>();
      for (const d of diffRows) {
        if (!diffByQid.has(d.questionId)) {
          diffByQid.set(d.questionId, d);
        }
      }

      const objByQid = new Map(objectionRows.map((o) => [o.questionId, o]));
      const rawQuestions = Array.isArray(sub.parsedPayload?.questions)
        ? (sub.parsedPayload.questions as ParsedQuestion[])
        : [];

      const questions: CandidateInspectQuestion[] = rawQuestions.map((q) => {
        const diff = diffByQid.get(q.questionId);
        const obj = objByQid.get(q.questionId);
        return {
          questionId: q.questionId,
          section: q.rawSection ?? q.normalizedSubject ?? "",
          normalizedSubject: q.normalizedSubject,
          chosenOption: q.chosenOption ?? null,
          officialKey: q.officialKey ?? null,
          status: q.status,
          flipState: diff?.flipState ?? null,
          tentativeStatus: diff?.tentativeStatus ?? null,
          finalStatus: diff?.finalStatus ?? null,
          scoreDelta: diff?.scoreDelta ?? null,
          objectionDecision: obj?.decision ?? null,
          objectionNote: obj?.pinnedNote ?? null,
        };
      });

      const ownerInfo = sub.userId
        ? await (async () => {
            const [uRow] = await db
              .select({
                id: schema.user.id,
                name: schema.user.name,
                email: schema.user.email,
                role: schema.user.role,
              })
              .from(schema.user)
              .where(eq(schema.user.id, sub.userId as string))
              .limit(1);
            if (!uRow) return null;
            const accts = await db
              .select({ providerId: schema.account.providerId })
              .from(schema.account)
              .where(eq(schema.account.userId, uRow.id));
            return {
              ...uRow,
              providers: [...new Set(accts.map((a) => a.providerId))],
            };
          })()
        : null;

      return c.json({
        candidate: {
          id: sub.id,
          examCycleId: sub.examCycleId,
          rollNumber: sub.rollNumber,
          candidateName: sub.candidateName,
          dob: sub.dob?.toISOString() ?? null,
          examDate: sub.examDate?.toISOString() ?? null,
          examTime: sub.examTime,
          shiftKey: sub.shiftKey,
          venue: sub.venue,
          examSubject: sub.examSubject,
          verticalCategory: sub.verticalCategory,
          horizontalCategory: sub.horizontalCategory,
          gender: sub.gender,
          regionCode: sub.regionCode,
          paperLanguage: sub.paperLanguage,
          extraFields: sub.extraFields,
          sourceType: sub.sourceType,
          sourceUrl: sub.sourceUrl,
          isQuarantined: sub.isQuarantined,
          hasPasscode: sub.hasPasscode,
          hasHtmlCapture: Boolean(sub.rawHtmlStorageKey),
          linkedQuarantineId: qIds[0] ?? null,
          owner: ownerInfo,
          createdAt: sub.createdAt.toISOString(),
          updatedAt: sub.updatedAt.toISOString(),
        },
        parserProfile: parserRows[0] ?? null,
        latestSnapshot,
        tentativeSnapshot,
        finalDiff,
        snapshots,
        questions,
        auditLogs: auditRows.map((a) => ({
          ...a,
          createdAt: a.createdAt.toISOString(),
        })),
      });
    },
  )
  // --- Sandboxed HTML Preview (in-memory strip only; stored HTML untouched) ---
  .get(
    "/:id/html-preview",
    requireRole("KEY_MODERATOR", "SUPER_ADMIN"),
    async (c) => {
      const id = c.req.param("id");
      if (!id || !uuidParamSchema.safeParse(id).success) {
        return c.json({ error: "Invalid submission UUID" }, 400);
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const [sub] = await db
        .select({
          id: schema.submissions.id,
          rawHtmlStorageKey: schema.submissions.rawHtmlStorageKey,
        })
        .from(schema.submissions)
        .where(eq(schema.submissions.id, id))
        .limit(1);

      if (!sub) {
        return c.json({ error: "Candidate submission not found" }, 404);
      }
      if (!sub.rawHtmlStorageKey) {
        return c.json(
          { error: "No original HTML file is stored for this submission." },
          404,
        );
      }

      try {
        const rawHtml = await readUnstrippedCapture({
          storageKey: sub.rawHtmlStorageKey,
          encryptionKeyBase64: env.CAPTURE_ENCRYPTION_KEY,
        });
        c.header("Cache-Control", "no-store");
        c.header("X-Content-Type-Options", "nosniff");
        return c.json({
          id: sub.id,
          byteLength: Buffer.byteLength(rawHtml, "utf8"),
          sanitized: true as const,
          html: stripUntrustedHtmlForPreview(rawHtml),
        });
      } catch (err) {
        return c.json(
          {
            error:
              err instanceof Error
                ? `Could not read stored HTML: ${err.message}`
                : "Could not read stored HTML file",
          },
          404,
        );
      }
    },
  )
  // --- Download original unstripped HTML capture ---
  .get("/:id/html", requireRole("KEY_MODERATOR", "SUPER_ADMIN"), async (c) => {
    const id = c.req.param("id");
    if (!uuidParamSchema.safeParse(id).success) {
      return c.json({ error: "Invalid submission UUID" }, 400);
    }

    const db = getDb();
    if (!db) {
      return c.json({ error: "Database is not configured" }, 503);
    }

    const [sub] = await db
      .select({
        id: schema.submissions.id,
        rollNumber: schema.submissions.rollNumber,
        rawHtmlStorageKey: schema.submissions.rawHtmlStorageKey,
      })
      .from(schema.submissions)
      .where(eq(schema.submissions.id, id))
      .limit(1);

    if (!sub) {
      return c.json({ error: "Candidate submission not found" }, 404);
    }
    if (!sub.rawHtmlStorageKey) {
      return c.json(
        { error: "No original HTML file is stored for this submission." },
        404,
      );
    }

    try {
      const rawHtml = await readUnstrippedCapture({
        storageKey: sub.rawHtmlStorageKey,
        encryptionKeyBase64: env.CAPTURE_ENCRYPTION_KEY,
      });
      const safeRoll = sub.rollNumber.replace(/[^a-zA-Z0-9_-]/g, "_");
      return new Response(rawHtml, {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Disposition": `attachment; filename="candidate-${safeRoll}.html"`,
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch (err) {
      return c.json(
        {
          error:
            err instanceof Error
              ? `Could not read stored HTML: ${err.message}`
              : "Could not read stored HTML file",
        },
        404,
      );
    }
  })
  // --- Reset optional login passcode ---
  .post(
    "/:id/reset-passcode",
    requireRole("SUPPORT", "SUPER_ADMIN"),
    defineHandler({ json: candidatePasscodeResetSchema })(
      async (c, { json }) => {
        const id = c.req.param("id");
        if (!id || !uuidParamSchema.safeParse(id).success) {
          return c.json({ error: "Invalid submission UUID" }, 400);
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
              rollNumber: schema.submissions.rollNumber,
              hasPasscode: sql<boolean>`${schema.submissions.passwordHash} IS NOT NULL`,
            })
            .from(schema.submissions)
            .where(eq(schema.submissions.id, id))
            .limit(1);

          if (!existing) return null;

          await tx
            .update(schema.submissions)
            .set({ passwordHash: null, updatedAt: new Date() })
            .where(eq(schema.submissions.id, id));

          await tx.insert(schema.auditLogs).values({
            actorUserId: actor.id,
            actorRole: toAdminRole(actor.role),
            action: "CANDIDATE_PASSCODE_RESET",
            targetType: "submission",
            targetId: id,
            beforeJson: { hasPasscode: existing.hasPasscode },
            afterJson: { hasPasscode: false, reason: json.reason },
            requestId,
          });

          return { id: existing.id, hasPasscode: false };
        });

        if (!updated) {
          return c.json({ error: "Candidate submission not found" }, 404);
        }

        return c.json(updated);
      },
    ),
  )
  // --- Unclaim candidate scorecard ownership (SUPER_ADMIN only, audited) ---
  .post(
    "/:id/unclaim",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: candidateUnclaimSchema })(async (c, { json }) => {
      const id = c.req.param("id");
      if (!id || !uuidParamSchema.safeParse(id).success) {
        return c.json({ error: "Invalid submission UUID" }, 400);
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      const result = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select({
            id: schema.submissions.id,
            userId: schema.submissions.userId,
          })
          .from(schema.submissions)
          .where(eq(schema.submissions.id, id))
          .limit(1);

        if (!existing) return { kind: "not_found" as const };
        if (!existing.userId) return { kind: "already_unclaimed" as const };

        await tx
          .update(schema.submissions)
          .set({ userId: null, updatedAt: new Date() })
          .where(eq(schema.submissions.id, id));

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: toAdminRole(actor.role),
          action: "ADMIN_UNCLAIMED_SUBMISSION",
          targetType: "submission",
          targetId: id,
          beforeJson: { userId: existing.userId },
          afterJson: { userId: null, reason: json.reason },
          requestId,
        });

        return {
          kind: "unclaimed" as const,
          id: existing.id,
          previousUserId: existing.userId,
        };
      });

      if (result.kind === "not_found") {
        return c.json({ error: "Candidate submission not found" }, 404);
      }
      if (result.kind === "already_unclaimed") {
        return c.json({ error: "Scorecard is already unclaimed." }, 409);
      }

      return c.json({
        id: result.id,
        unclaimed: true,
        previousUserId: result.previousUserId,
      });
    }),
  )
  // --- Update candidate profile & exam extra fields ---
  .patch(
    "/:id/profile",
    requireRole("SUPPORT", "SUPER_ADMIN"),
    defineHandler({ json: candidateProfileUpdateSchema })(
      async (c, { json }) => {
        const id = c.req.param("id");
        if (!id || !uuidParamSchema.safeParse(id).success) {
          return c.json({ error: "Invalid submission UUID" }, 400);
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
              shiftKey: schema.submissions.shiftKey,
              isVerified: schema.submissions.isVerified,
              isQuarantined: schema.submissions.isQuarantined,
              isPartial: schema.submissions.isPartial,
              verticalCategory: schema.submissions.verticalCategory,
              horizontalCategory: schema.submissions.horizontalCategory,
              gender: schema.submissions.gender,
              regionCode: schema.submissions.regionCode,
              paperLanguage: schema.submissions.paperLanguage,
              extraFields: schema.submissions.extraFields,
            })
            .from(schema.submissions)
            .where(eq(schema.submissions.id, id))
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
              ...(json.gender !== undefined ? { gender: json.gender } : {}),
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
            .where(eq(schema.submissions.id, id))
            .returning({
              id: schema.submissions.id,
              examCycleId: schema.submissions.examCycleId,
              rollNumber: schema.submissions.rollNumber,
              verticalCategory: schema.submissions.verticalCategory,
              horizontalCategory: schema.submissions.horizontalCategory,
              gender: schema.submissions.gender,
              regionCode: schema.submissions.regionCode,
              paperLanguage: schema.submissions.paperLanguage,
              extraFields: schema.submissions.extraFields,
              updatedAt: schema.submissions.updatedAt,
            });

          if (row) {
            await shiftSubmissionHistogramBucket(tx, {
              submissionId: id,
              examCycleId: existing.examCycleId,
              shiftKey: existing.shiftKey,
              isVerified: existing.isVerified,
              isQuarantined: existing.isQuarantined,
              isPartial: existing.isPartial,
              oldVertical: existing.verticalCategory,
              oldGender: existing.gender,
              newVertical: row.verticalCategory,
              newGender: row.gender,
            });
          }

          await tx.insert(schema.auditLogs).values({
            actorUserId: actor.id,
            actorRole: toAdminRole(actor.role),
            action: "CANDIDATE_PROFILE_UPDATE",
            targetType: "submission",
            targetId: id,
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
      },
    ),
  )
  // --- Legacy tag update route (preserved for backward compatibility) ---
  .patch(
    "/:submissionId/tags",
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
  // --- Quarantine / Restore toggle ---
  .post(
    "/:id/quarantine-toggle",
    requireRole("KEY_MODERATOR", "SUPER_ADMIN"),
    defineHandler({ json: candidateQuarantineToggleSchema })(
      async (c, { json }) => {
        const id = c.req.param("id");
        if (!id || !uuidParamSchema.safeParse(id).success) {
          return c.json({ error: "Invalid submission UUID" }, 400);
        }

        const actor = getAuthUser(c);
        const requestId = c.res.headers.get("x-request-id") ?? null;
        const outcome = await toggleSingleCandidateQuarantine({
          submissionId: id,
          action: json.action,
          reason: json.reason,
          actor: { id: actor.id, role: toAdminRole(actor.role) },
          requestId,
        });

        if (!outcome.ok) {
          return c.json({ error: outcome.error }, outcome.status);
        }

        await publishCacheInvalidation(
          CACHE_INVALIDATION_CHANNELS.analytics,
          outcome.examCycleId,
        );

        return c.json({
          submissionId: id,
          isQuarantined: outcome.isQuarantined,
        });
      },
    ),
  )
  // --- Re-parse / Re-score single submission ---
  .post(
    "/:id/rescore",
    requireRole("KEY_MODERATOR", "SUPER_ADMIN"),
    async (c) => {
      const id = c.req.param("id");
      if (!id || !uuidParamSchema.safeParse(id).success) {
        return c.json({ error: "Invalid submission UUID" }, 400);
      }

      let reason = "Manual re-score from Candidate Explorer";
      try {
        const body = (await c.req.json()) as { reason?: unknown };
        if (typeof body?.reason === "string" && body.reason.trim().length > 0) {
          reason = body.reason.trim().slice(0, 500);
        }
      } catch {
        // Optional body; use default audit reason.
      }

      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;
      const outcome = await rescoreSingleCandidate({
        submissionId: id,
        reason,
        actor: { id: actor.id, role: toAdminRole(actor.role) },
        requestId,
      });

      if (!outcome.ok) {
        return c.json({ error: outcome.error }, outcome.status);
      }

      await publishCacheInvalidation(
        CACHE_INVALIDATION_CHANNELS.analytics,
        outcome.examCycleId,
      );

      return c.json(outcome.result);
    },
  )
  // --- Explicit deletion ---
  .delete(
    "/:submissionId",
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
  );
