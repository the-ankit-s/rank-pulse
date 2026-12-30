import {
  importDiscoveryUrlSchema,
  latestExamBulkActionSchema,
  latestExamScanRequestSchema,
  updateLatestExamSchema,
  updateLatestExamsSettingsSchema,
} from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import { z } from "zod";
import {
  computeLatestExamsKpis,
  toLatestExamDetailDto,
} from "../../discovery/latest-exams/queries";
import {
  getCycleSlugMap,
  getLatestExamSettings,
  purgeExpiredLatestExams,
} from "../../discovery/latest-exams/settings";
import {
  getLatestExamsScanStatus,
  ingestLatestExamDetailUrl,
  startLatestExamsBackfillJob,
  stopLatestExamsScan,
} from "../../discovery/latest-exams/sync";
import { desc, eq, getDb, inArray, schema, sql } from "../../lib/infra/db";
import {
  CACHE_INVALIDATION_CHANNELS,
  publishCacheInvalidation,
} from "../../lib/storage/cache";
import {
  type AuthVariables,
  getAuthUser,
  requireRole,
} from "../../middleware/rbac";

const RUNTIME_SETTINGS_ID = 1;

import { uuidParamSchema } from "../shared/params";

const listQuerySchema = z.object({
  status: z.enum(["ALL", "PUBLISHED", "DRAFT", "HIDDEN"]).default("ALL"),
  lifecycle: z
    .enum(["ALL", "OPEN", "UPCOMING", "CLOSING_SOON", "CLOSED"])
    .default("ALL"),
  board: z.string().trim().max(40).default("ALL"),
  q: z.string().trim().max(120).default(""),
});

export const adminLatestExamsRouter = new Hono<{ Variables: AuthVariables }>()
  .get(
    "/",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    defineHandler({ query: listQuerySchema })(async (c, { query }) => {
      c.header("Cache-Control", "no-store");
      const db = getDb();
      if (!db) return c.json({ error: "Database is not configured" }, 503);

      const [rows, settings, cycleSlugMap] = await Promise.all([
        db
          .select()
          .from(schema.latestExams)
          .orderBy(
            sql`${schema.latestExams.publishedAtSource} desc nulls last`,
            desc(schema.latestExams.createdAt),
          )
          .limit(250),
        getLatestExamSettings(),
        getCycleSlugMap(),
      ]);

      const allDtos = rows.map((r) => toLatestExamDetailDto(r, cycleSlugMap));
      const kpis = computeLatestExamsKpis(allDtos);

      const boardFilter = query.board.toUpperCase();
      const qLower = query.q.toLowerCase();
      const items = allDtos.filter((item) => {
        if (query.status !== "ALL" && item.status !== query.status) {
          return false;
        }
        if (query.lifecycle !== "ALL" && item.lifecycle !== query.lifecycle) {
          return false;
        }
        if (boardFilter && boardFilter !== "ALL") {
          if (boardFilter === "BANKING") {
            if (
              !/IBPS|SBI|RBI|LIC|BANK|INSURANCE/.test(
                item.examBody.toUpperCase(),
              )
            ) {
              return false;
            }
          } else if (boardFilter === "PSC") {
            if (
              !/UPSC|UPPSC|MPPSC|BPSC|RPSC|HPPSC|APSC|TNPSC|KPSC|UKPSC|JKPSC|HSSC|UPSSSC|UPESSC|HIGH_COURT/.test(
                item.examBody.toUpperCase(),
              )
            ) {
              return false;
            }
          } else if (item.examBody.toUpperCase() !== boardFilter) {
            return false;
          }
        }
        if (qLower) {
          const hay =
            `${item.title} ${item.examBody} ${item.advertisementNo ?? ""} ${item.updateNote ?? ""}`.toLowerCase();
          if (!hay.includes(qLower)) return false;
        }
        return true;
      });

      return c.json({
        items,
        kpis,
        settings,
        scanStatus: getLatestExamsScanStatus(),
      });
    }),
  )
  .get(
    "/scan-status",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    async (c) => {
      c.header("Cache-Control", "no-store");
      return c.json({ scanStatus: getLatestExamsScanStatus() });
    },
  )
  .post(
    "/scan-now",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: latestExamScanRequestSchema.optional() })(
      async (c, { json }) => {
        const db = getDb();
        if (!db) return c.json({ error: "Database is not configured" }, 503);

        const mode = json?.mode ?? (json?.deep ? "FULL_ACTIVE" : "RSS");
        const actor = getAuthUser(c);
        const requestId = c.res.headers.get("x-request-id") ?? null;
        const { started, status } = startLatestExamsBackfillJob(mode);

        if (started) {
          await db.insert(schema.auditLogs).values({
            actorUserId: actor.id,
            actorRole: "SUPER_ADMIN",
            action: "LATEST_EXAMS_SCAN",
            targetType: "latest_exams",
            targetId: mode,
            beforeJson: null,
            afterJson: { mode, startedAt: status.startedAt },
            requestId,
          });
        }

        return c.json({ started, scanStatus: status }, started ? 202 : 200);
      },
    ),
  )
  .post("/scan-stop", requireRole("SUPER_ADMIN"), async (c) => {
    const status = stopLatestExamsScan();
    return c.json({ scanStatus: status });
  })
  .post("/purge-expired", requireRole("SUPER_ADMIN"), async (c) => {
    const db = getDb();
    if (!db) return c.json({ error: "Database is not configured" }, 503);

    const actor = getAuthUser(c);
    const requestId = c.res.headers.get("x-request-id") ?? null;
    const result = await purgeExpiredLatestExams();

    await db.insert(schema.auditLogs).values({
      actorUserId: actor.id,
      actorRole: "SUPER_ADMIN",
      action: "LATEST_EXAMS_PURGE_EXPIRED",
      targetType: "latest_exams",
      targetId: "expired-sweep",
      beforeJson: null,
      afterJson: result,
      requestId,
    });

    return c.json(result);
  })
  .post(
    "/import-url",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: importDiscoveryUrlSchema })(async (c, { json }) => {
      const db = getDb();
      if (!db) return c.json({ error: "Database is not configured" }, 503);

      const settings = await getLatestExamSettings();
      const res = await ingestLatestExamDetailUrl({
        url: json.url,
        fallbackTitle: json.titleOverride,
        autoPublish: settings.autoPublish,
        supportedOnly: false,
        refreshIfExists: true,
        postExamGraceDays: settings.postExamGraceDays,
        awaitingExamGraceDays: settings.awaitingExamGraceDays,
      });

      if (res.outcome === "BLOCKED" || res.outcome === "ERROR") {
        return c.json({ error: res.reason ?? "Failed to import job URL" }, 422);
      }
      if (!res.row) {
        return c.json({ error: "Job URL could not be imported" }, 422);
      }

      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;
      await db.insert(schema.auditLogs).values({
        actorUserId: actor.id,
        actorRole: "SUPER_ADMIN",
        action: "LATEST_EXAMS_IMPORT_URL",
        targetType: "latest_exam",
        targetId: res.row.id,
        beforeJson: null,
        afterJson: {
          sourceUrl: res.row.sourceUrl,
          title: res.row.title,
          outcome: res.outcome,
          updateNote: res.updateNote ?? null,
        },
        requestId,
      });

      await publishCacheInvalidation(
        CACHE_INVALIDATION_CHANNELS.analytics,
        "latest-exams",
      );
      const cycleSlugMap = await getCycleSlugMap();
      return c.json(
        {
          item: toLatestExamDetailDto(res.row, cycleSlugMap),
          inserted: res.outcome === "INSERTED",
          updated: res.outcome === "UPDATED",
          updateNote: res.updateNote ?? null,
        },
        res.outcome === "INSERTED" ? 201 : 200,
      );
    }),
  )
  .post("/:id/resync", requireRole("SUPER_ADMIN"), async (c) => {
    const id = c.req.param("id");
    if (!id || !uuidParamSchema.safeParse(id).success) {
      return c.json({ error: "Valid latest exam UUID is required" }, 400);
    }
    const db = getDb();
    if (!db) return c.json({ error: "Database is not configured" }, 503);

    const [existing] = await db
      .select()
      .from(schema.latestExams)
      .where(eq(schema.latestExams.id, id))
      .limit(1);
    if (!existing) return c.json({ error: "Latest exam not found" }, 404);

    const settings = await getLatestExamSettings();
    const res = await ingestLatestExamDetailUrl({
      url: existing.sourceUrl,
      fallbackTitle: existing.rawTitle,
      fallbackPublishedAt: existing.publishedAtSource,
      refreshIfExists: true,
      existingRow: existing,
      postExamGraceDays: settings.postExamGraceDays,
      awaitingExamGraceDays: settings.awaitingExamGraceDays,
    });

    if (res.outcome === "BLOCKED" || res.outcome === "ERROR") {
      return c.json({ error: res.reason ?? "Failed to re-sync notice" }, 422);
    }

    const actor = getAuthUser(c);
    const requestId = c.res.headers.get("x-request-id") ?? null;
    await db.insert(schema.auditLogs).values({
      actorUserId: actor.id,
      actorRole: "SUPER_ADMIN",
      action: "LATEST_EXAMS_RESYNC",
      targetType: "latest_exam",
      targetId: id,
      beforeJson: {
        examDateIso: existing.examDateIso,
        lastDateApply: existing.lastDateApply,
      },
      afterJson: {
        outcome: res.outcome,
        updateNote: res.updateNote ?? null,
        examDateIso: res.row?.examDateIso ?? existing.examDateIso,
        lastDateApply: res.row?.lastDateApply ?? existing.lastDateApply,
      },
      requestId,
    });

    if (res.outcome === "UPDATED") {
      await publishCacheInvalidation(
        CACHE_INVALIDATION_CHANNELS.analytics,
        "latest-exams",
      );
    }
    const cycleSlugMap = await getCycleSlugMap();
    return c.json({
      item: toLatestExamDetailDto(res.row ?? existing, cycleSlugMap),
      changed: res.outcome === "UPDATED",
      updateNote: res.updateNote ?? null,
    });
  })
  .post("/:id/bump", requireRole("SUPER_ADMIN"), async (c) => {
    const id = c.req.param("id");
    if (!id || !uuidParamSchema.safeParse(id).success) {
      return c.json({ error: "Valid latest exam UUID is required" }, 400);
    }
    const db = getDb();
    if (!db) return c.json({ error: "Database is not configured" }, 503);
    const actor = getAuthUser(c);
    const requestId = c.res.headers.get("x-request-id") ?? null;
    const now = new Date();

    const bumped = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(schema.latestExams)
        .where(eq(schema.latestExams.id, id))
        .limit(1);
      if (!existing) return null;

      const [row] = await tx
        .update(schema.latestExams)
        .set({
          publishedAtSource: now,
          updatedBy: actor.id,
          updatedAt: now,
        })
        .where(eq(schema.latestExams.id, id))
        .returning();

      if (!row) return null;

      await tx.insert(schema.auditLogs).values({
        actorUserId: actor.id,
        actorRole: "SUPER_ADMIN",
        action: "LATEST_EXAMS_BUMP_TOP",
        targetType: "latest_exam",
        targetId: id,
        beforeJson: {
          title: existing.title,
          publishedAtSource: existing.publishedAtSource?.toISOString() ?? null,
        },
        afterJson: {
          title: row.title,
          publishedAtSource: row.publishedAtSource?.toISOString() ?? null,
        },
        requestId,
      });

      return row;
    });

    if (!bumped) return c.json({ error: "Latest exam not found" }, 404);
    await publishCacheInvalidation(
      CACHE_INVALIDATION_CHANNELS.analytics,
      "latest-exams",
    );
    const cycleSlugMap = await getCycleSlugMap();
    return c.json({ item: toLatestExamDetailDto(bumped, cycleSlugMap) });
  })
  .patch(
    "/settings",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: updateLatestExamsSettingsSchema })(
      async (c, { json }) => {
        const db = getDb();
        if (!db) return c.json({ error: "Database is not configured" }, 503);
        const actor = getAuthUser(c);
        const requestId = c.res.headers.get("x-request-id") ?? null;
        const before = await getLatestExamSettings();

        const patch = {
          ...(json.enabled !== undefined
            ? { latestExamsEnabled: json.enabled }
            : {}),
          ...(json.autoPublish !== undefined
            ? { latestExamsAutoPublish: json.autoPublish }
            : {}),
          ...(json.supportedOnly !== undefined
            ? { latestExamsSupportedOnly: json.supportedOnly }
            : {}),
          ...(json.listingUrl !== undefined
            ? { latestExamsListingUrl: json.listingUrl.trim() }
            : {}),
          ...(json.topListSyncEnabled !== undefined
            ? { latestExamsTopListSyncEnabled: json.topListSyncEnabled }
            : {}),
          ...(json.topListIntervalHours !== undefined
            ? { latestExamsTopListIntervalHours: json.topListIntervalHours }
            : {}),
          ...(json.postExamGraceDays !== undefined
            ? { latestExamsPostExamGraceDays: json.postExamGraceDays }
            : {}),
          ...(json.awaitingExamGraceDays !== undefined
            ? { latestExamsAwaitingExamGraceDays: json.awaitingExamGraceDays }
            : {}),
          ...(json.backfillClosedWindowDays !== undefined
            ? {
                latestExamsBackfillClosedWindowDays:
                  json.backfillClosedWindowDays,
              }
            : {}),
          ...(json.keepLinkedCycles !== undefined
            ? { latestExamsKeepLinkedCycles: json.keepLinkedCycles }
            : {}),
          updatedAt: new Date(),
        };

        await db.transaction(async (tx) => {
          await tx
            .insert(schema.runtimeSettings)
            .values({ id: RUNTIME_SETTINGS_ID, ...patch })
            .onConflictDoUpdate({
              target: schema.runtimeSettings.id,
              set: patch,
            });
          await tx.insert(schema.auditLogs).values({
            actorUserId: actor.id,
            actorRole: "SUPER_ADMIN",
            action: "LATEST_EXAMS_SETTINGS_UPDATE",
            targetType: "runtime_settings",
            targetId: String(RUNTIME_SETTINGS_ID),
            beforeJson: before as unknown as Record<string, unknown>,
            afterJson: patch as unknown as Record<string, unknown>,
            requestId,
          });
        });

        const settings = await getLatestExamSettings();
        return c.json({ settings });
      },
    ),
  )
  .patch(
    "/:id",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: updateLatestExamSchema })(async (c, { json }) => {
      const id = c.req.param("id");
      if (!id || !uuidParamSchema.safeParse(id).success) {
        return c.json({ error: "Valid latest exam UUID is required" }, 400);
      }
      const db = getDb();
      if (!db) return c.json({ error: "Database is not configured" }, 503);
      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      const updated = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(schema.latestExams)
          .where(eq(schema.latestExams.id, id))
          .limit(1);
        if (!existing) return null;

        const [row] = await tx
          .update(schema.latestExams)
          .set({
            ...(json.title !== undefined ? { title: json.title } : {}),
            ...(json.examBody !== undefined ? { examBody: json.examBody } : {}),
            ...(json.advertisementNo !== undefined
              ? { advertisementNo: json.advertisementNo }
              : {}),
            ...(json.shortSummary !== undefined
              ? { shortSummary: json.shortSummary }
              : {}),
            ...(json.totalVacancies !== undefined
              ? { totalVacancies: json.totalVacancies }
              : {}),
            ...(json.applicationBeginAt !== undefined
              ? { applicationBeginAt: json.applicationBeginAt }
              : {}),
            ...(json.lastDateApply !== undefined
              ? { lastDateApply: json.lastDateApply }
              : {}),
            ...(json.examDateIso !== undefined
              ? { examDateIso: json.examDateIso }
              : {}),
            ...(json.expiresAt !== undefined
              ? { expiresAt: json.expiresAt ? new Date(json.expiresAt) : null }
              : {}),
            ...(json.linkedExamCycleId !== undefined
              ? { linkedExamCycleId: json.linkedExamCycleId }
              : {}),
            ...(json.status !== undefined ? { status: json.status } : {}),
            updatedBy: actor.id,
            updatedAt: new Date(),
          })
          .where(eq(schema.latestExams.id, id))
          .returning();

        if (!row) return null;

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: "SUPER_ADMIN",
          action: "LATEST_EXAMS_UPDATE",
          targetType: "latest_exam",
          targetId: id,
          beforeJson: {
            title: existing.title,
            status: existing.status,
            examDateIso: existing.examDateIso,
            expiresAt: existing.expiresAt?.toISOString() ?? null,
            linkedExamCycleId: existing.linkedExamCycleId,
          },
          afterJson: {
            title: row.title,
            status: row.status,
            examDateIso: row.examDateIso,
            expiresAt: row.expiresAt?.toISOString() ?? null,
            linkedExamCycleId: row.linkedExamCycleId,
          },
          requestId,
        });

        return row;
      });

      if (!updated) return c.json({ error: "Latest exam not found" }, 404);
      await publishCacheInvalidation(
        CACHE_INVALIDATION_CHANNELS.analytics,
        "latest-exams",
      );
      const cycleSlugMap = await getCycleSlugMap();
      return c.json({ item: toLatestExamDetailDto(updated, cycleSlugMap) });
    }),
  )
  .delete("/:id", requireRole("SUPER_ADMIN"), async (c) => {
    const id = c.req.param("id");
    if (!id || !uuidParamSchema.safeParse(id).success) {
      return c.json({ error: "Valid latest exam UUID is required" }, 400);
    }
    const db = getDb();
    if (!db) return c.json({ error: "Database is not configured" }, 503);
    const actor = getAuthUser(c);
    const requestId = c.res.headers.get("x-request-id") ?? null;

    const deleted = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(schema.latestExams)
        .where(eq(schema.latestExams.id, id))
        .limit(1);
      if (!existing) return null;

      await tx.delete(schema.latestExams).where(eq(schema.latestExams.id, id));
      await tx.insert(schema.auditLogs).values({
        actorUserId: actor.id,
        actorRole: "SUPER_ADMIN",
        action: "LATEST_EXAMS_DELETE",
        targetType: "latest_exam",
        targetId: id,
        beforeJson: { title: existing.title, slug: existing.slug },
        afterJson: null,
        requestId,
      });
      return existing;
    });

    if (!deleted) return c.json({ error: "Latest exam not found" }, 404);
    await publishCacheInvalidation(
      CACHE_INVALIDATION_CHANNELS.analytics,
      "latest-exams",
    );
    return c.json({ deleted: true, id: deleted.id });
  })
  .post(
    "/bulk-action",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: latestExamBulkActionSchema })(async (c, { json }) => {
      const db = getDb();
      if (!db) return c.json({ error: "Database is not configured" }, 503);
      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;
      const uniqueIds = [...new Set(json.ids)];

      const affectedIds = await db.transaction(async (tx) => {
        let rows: Array<{ id: string }> = [];
        if (json.action === "DELETE") {
          rows = await tx
            .delete(schema.latestExams)
            .where(inArray(schema.latestExams.id, uniqueIds))
            .returning({ id: schema.latestExams.id });
        } else {
          const nextStatus = json.action === "PUBLISH" ? "PUBLISHED" : "HIDDEN";
          rows = await tx
            .update(schema.latestExams)
            .set({
              status: nextStatus,
              updatedBy: actor.id,
              updatedAt: new Date(),
            })
            .where(inArray(schema.latestExams.id, uniqueIds))
            .returning({ id: schema.latestExams.id });
        }

        const ids = rows.map((r) => r.id);
        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: "SUPER_ADMIN",
          action: "LATEST_EXAMS_BULK_ACTION",
          targetType: "latest_exams",
          targetId: json.action.toLowerCase(),
          beforeJson: { requestedIds: uniqueIds },
          afterJson: {
            action: json.action,
            affectedCount: ids.length,
            affectedIds: ids,
          },
          requestId,
        });
        return ids;
      });

      await publishCacheInvalidation(
        CACHE_INVALIDATION_CHANNELS.analytics,
        "latest-exams",
      );
      return c.json({
        action: json.action,
        affectedCount: affectedIds.length,
        affectedIds,
      });
    }),
  );
