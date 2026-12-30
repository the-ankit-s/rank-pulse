import {
  finalKeyAlertResolveSchema,
  finalKeyReleaseInputSchema,
  finalKeyRollbackSchema,
  type ParsedQuestion,
} from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import {
  buildStatsSnapshot,
  rebuildCycleHistograms,
} from "../../analytics/aggregator/snapshot-builder";
import {
  computeFinalKeyImpactPreview,
  runChunkedFinalKeyRescore,
} from "../../ingestion/keys/rescore";
import { and, desc, eq, getDb, schema } from "../../lib/infra/db";
import { getRuntimeSettings } from "../../lib/settings/runtime-settings";
import {
  CACHE_INVALIDATION_CHANNELS,
  publishCacheInvalidation,
} from "../../lib/storage/cache";
import { rescoreRateLimiter } from "../../middleware/rate-limit";
import {
  type AuthVariables,
  getAuthUser,
  requireRole,
} from "../../middleware/rbac";

import { uuidParamSchema } from "../shared/params";

export const adminFinalKeyRouter = new Hono<{ Variables: AuthVariables }>()
  .get(
    "/sync-status/:examCycleId",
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

      const [rt, openAlerts, recentAutoApplied, rawObs] = await Promise.all([
        getRuntimeSettings(),
        db
          .select()
          .from(schema.answerKeySyncAlerts)
          .where(
            and(
              eq(schema.answerKeySyncAlerts.examCycleId, examCycleId),
              eq(schema.answerKeySyncAlerts.status, "OPEN"),
            ),
          )
          .orderBy(desc(schema.answerKeySyncAlerts.updatedAt)),
        db
          .select()
          .from(schema.answerKeySyncAlerts)
          .where(
            and(
              eq(schema.answerKeySyncAlerts.examCycleId, examCycleId),
              eq(schema.answerKeySyncAlerts.alertType, "AUTO_APPLIED"),
            ),
          )
          .orderBy(desc(schema.answerKeySyncAlerts.createdAt))
          .limit(10),
        db
          .select({
            shiftKey: schema.answerKeyObservations.shiftKey,
            questionId: schema.answerKeyObservations.questionId,
            officialKey: schema.answerKeyObservations.officialKey,
            transition: schema.answerKeyObservations.transition,
            candidateKey: schema.answerKeyObservations.candidateKey,
          })
          .from(schema.answerKeyObservations)
          .where(eq(schema.answerKeyObservations.examCycleId, examCycleId)),
      ]);

      // Group pending observations by (shiftKey, questionId, officialKey, transition)
      const [cycle] = await db
        .select({
          activeAnswerKeyReleaseId: schema.examCycles.activeAnswerKeyReleaseId,
        })
        .from(schema.examCycles)
        .where(eq(schema.examCycles.id, examCycleId))
        .limit(1);

      const appliedSet = new Set<string>();
      if (cycle?.activeAnswerKeyReleaseId) {
        const [activeRel] = await db
          .select({ keyPayload: schema.answerKeyReleases.keyPayload })
          .from(schema.answerKeyReleases)
          .where(
            eq(schema.answerKeyReleases.id, cycle.activeAnswerKeyReleaseId),
          )
          .limit(1);
        for (const e of activeRel?.keyPayload ?? []) {
          appliedSet.add(
            `${e.shiftKey}||${e.questionId}||${e.officialKey.toLowerCase()}||${e.transition}`,
          );
        }
      }

      const voteGroups = new Map<
        string,
        {
          shiftKey: string;
          questionId: string;
          officialKey: string;
          transition: "RIGHT" | "BONUS" | "DROPPED";
          voters: Set<string>;
        }
      >();
      for (const o of rawObs) {
        const trans =
          o.transition === "BONUS" || o.transition === "DROPPED"
            ? o.transition
            : "RIGHT";
        const appliedKey = `${o.shiftKey}||${o.questionId}||${o.officialKey.toLowerCase()}||${trans}`;
        if (appliedSet.has(appliedKey)) continue;
        let grp = voteGroups.get(appliedKey);
        if (!grp) {
          grp = {
            shiftKey: o.shiftKey,
            questionId: o.questionId,
            officialKey: o.officialKey,
            transition: trans,
            voters: new Set(),
          };
          voteGroups.set(appliedKey, grp);
        }
        grp.voters.add(o.candidateKey);
      }

      const collectingQuorum = [...voteGroups.values()]
        .map((g) => ({
          shiftKey: g.shiftKey,
          questionId: g.questionId,
          officialKey: g.officialKey,
          transition: g.transition,
          voteCount: g.voters.size,
          requiredQuorum: rt.autoRescoreMinQuorum,
        }))
        .sort((a, b) => b.voteCount - a.voteCount)
        .slice(0, 50);

      const toDto = (r: typeof schema.answerKeySyncAlerts.$inferSelect) => ({
        ...r,
        resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      });

      return c.json({
        examCycleId,
        autoRescoreEnabled: rt.autoRescoreEnabled,
        minQuorum: rt.autoRescoreMinQuorum,
        maxFlipPct: rt.autoRescoreMaxFlipPct,
        openAlerts: openAlerts.map(toDto),
        collectingQuorum,
        recentAutoApplied: recentAutoApplied.map(toDto),
      });
    },
  )
  .post(
    "/alerts/:alertId/resolve",
    rescoreRateLimiter,
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: finalKeyAlertResolveSchema })(async (c, { json }) => {
      const alertId = c.req.param("alertId");
      if (!alertId || !uuidParamSchema.safeParse(alertId).success) {
        return c.json({ error: "Invalid alertId UUID" }, 400);
      }
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }
      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      const [alert] = await db
        .select()
        .from(schema.answerKeySyncAlerts)
        .where(eq(schema.answerKeySyncAlerts.id, alertId))
        .limit(1);
      if (!alert) {
        return c.json({ error: "Sync alert not found" }, 404);
      }

      if (json.action === "DISMISS") {
        await db.transaction(async (tx) => {
          await tx
            .update(schema.answerKeySyncAlerts)
            .set({
              status: "DISMISSED",
              resolutionNote: json.note ?? "Dismissed by admin",
              resolvedBy: actor.id,
              resolvedAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(schema.answerKeySyncAlerts.id, alert.id));

          await tx.insert(schema.auditLogs).values({
            actorUserId: actor.id,
            actorRole: "SUPER_ADMIN",
            action: "FINAL_KEY_ALERT_DISMISS",
            targetType: "answer_key_sync_alert",
            targetId: alert.id,
            beforeJson: { status: alert.status, alertType: alert.alertType },
            afterJson: { status: "DISMISSED", note: json.note ?? null },
            requestId,
          });
        });
        return c.json({ ok: true, status: "DISMISSED" });
      }

      // APPLY resolution: requires officialKey + transition (for CONFLICT alerts)
      if (!alert.questionId || !json.officialKey || !json.transition) {
        return c.json(
          {
            error:
              "Select a winning officialKey and transition to resolve this alert.",
          },
          400,
        );
      }

      const rescore = await runChunkedFinalKeyRescore({
        examCycleId: alert.examCycleId,
        stage: "FINAL",
        entries: [
          {
            shiftKey: alert.shiftKey,
            questionId: alert.questionId,
            officialKey: json.officialKey,
            transition: json.transition,
          },
        ],
        chunkSize: 200,
        triggerSource: "MANUAL",
        notes: json.note ?? `Admin resolved ${alert.alertType} alert`,
        actorUserId: actor.id,
        actorRole: "SUPER_ADMIN",
        requestId,
      });

      await rebuildCycleHistograms(alert.examCycleId, 1);
      await buildStatsSnapshot(alert.examCycleId, {
        forceRebuildHistograms: true,
      });

      await db.transaction(async (tx) => {
        await tx
          .update(schema.answerKeySyncAlerts)
          .set({
            status: "RESOLVED",
            appliedReleaseId: rescore?.releaseId ?? null,
            resolutionNote:
              json.note ?? `Applied ${json.officialKey} (${json.transition})`,
            resolvedBy: actor.id,
            resolvedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(schema.answerKeySyncAlerts.id, alert.id));

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: "SUPER_ADMIN",
          action: "FINAL_KEY_ALERT_RESOLVE",
          targetType: "answer_key_sync_alert",
          targetId: alert.id,
          beforeJson: { status: alert.status, alertType: alert.alertType },
          afterJson: {
            status: "RESOLVED",
            officialKey: json.officialKey,
            transition: json.transition,
            releaseId: rescore?.releaseId ?? null,
          },
          requestId,
        });
      });

      return c.json({ ok: true, status: "RESOLVED", rescore });
    }),
  )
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
