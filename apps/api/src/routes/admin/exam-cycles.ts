import { createExamCycleSchema, updateExamCycleSchema } from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import {
  buildStatsSnapshot,
} from "../../analytics/aggregator/snapshot-builder";
import { and, desc, eq, getDb, inArray, schema, sql } from "../../lib/infra/db";
import {
  CACHE_INVALIDATION_CHANNELS,
  publishCacheInvalidation,
} from "../../lib/storage/cache";
import {
  type AuthVariables,
  getAuthUser,
  requireRole,
} from "../../middleware/rbac";
import { ensureCycleHasPrimaryFormula } from "../../normalization/runtime/auto-provision";

import { uuidParamSchema } from "../shared/params";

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

      const parserIds = [
        ...new Set(
          cycles
            .map((cycle) => cycle.activeParserProfileId)
            .filter((id): id is string => Boolean(id)),
        ),
      ];
      const cycleIds = cycles.map((cycle) => cycle.id);

      const [parserRows, submissionCounts] = await Promise.all([
        parserIds.length > 0
          ? db
              .select({
                id: schema.parserProfiles.id,
                version: schema.parserProfiles.version,
                variantKey: schema.parserProfiles.variantKey,
                strategyType: schema.parserProfiles.strategyType,
              })
              .from(schema.parserProfiles)
              .where(inArray(schema.parserProfiles.id, parserIds))
          : Promise.resolve([]),
        cycleIds.length > 0
          ? db
              .select({
                examCycleId: schema.submissions.examCycleId,
                total: sql<number>`count(${schema.submissions.id})::int`,
              })
              .from(schema.submissions)
              .where(inArray(schema.submissions.examCycleId, cycleIds))
              .groupBy(schema.submissions.examCycleId)
          : Promise.resolve([]),
      ]);

      const parserMap = new Map(parserRows.map((p) => [p.id, p]));
      const countMap = new Map(
        submissionCounts.map((row) => [row.examCycleId, Number(row.total)]),
      );

      const enriched = cycles.map((cycle) => ({
        ...cycle,
        activeParserSummary: cycle.activeParserProfileId
          ? (parserMap.get(cycle.activeParserProfileId) ?? null)
          : null,
        submissionCount: countMap.get(cycle.id) ?? 0,
      }));

      return c.json({ examCycles: enriched });
    },
  )
  .get(
    "/:id",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR", "SUPPORT"),
    async (c) => {
      const id = c.req.param("id");
      if (!uuidParamSchema.safeParse(id).success) {
        return c.json({ error: "Invalid exam cycle UUID" }, 400);
      }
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
        const result = await db.transaction(async (tx) => {
          let sourceProfile:
            | typeof schema.parserProfiles.$inferSelect
            | undefined;
          let assignNote = "";

          if (json.assignParser) {
            if (json.assignParser.source === "template") {
              const [tpl] = await tx
                .select()
                .from(schema.parserProfiles)
                .where(
                  and(
                    eq(schema.parserProfiles.id, json.assignParser.sourceId),
                    eq(schema.parserProfiles.isGlobalTemplate, true),
                  ),
                )
                .limit(1);
              if (!tpl) {
                return { error: "Selected global parser template not found" };
              }
              sourceProfile = tpl;
              assignNote = `Assigned from global template "${tpl.variantKey}" on creation`;
            } else {
              const [srcCycle] = await tx
                .select()
                .from(schema.examCycles)
                .where(eq(schema.examCycles.id, json.assignParser.sourceId))
                .limit(1);
              if (!srcCycle?.activeParserProfileId) {
                return {
                  error:
                    "Selected source exam cycle has no active parser profile",
                };
              }
              const [srcProfile] = await tx
                .select()
                .from(schema.parserProfiles)
                .where(
                  eq(schema.parserProfiles.id, srcCycle.activeParserProfileId),
                )
                .limit(1);
              if (!srcProfile) {
                return {
                  error: "Selected source cycle parser profile not found",
                };
              }
              sourceProfile = srcProfile;
              assignNote = `Assigned from cycle "${srcCycle.name}" (v${srcProfile.version}) on creation`;
            }
          }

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

          if (!row) return { error: "Failed to create exam cycle" };

          let finalRow = row;
          let activeParserSummary: {
            id: string;
            version: number;
            variantKey: string;
            strategyType: (typeof schema.parserProfiles.$inferSelect)["strategyType"];
          } | null = null;

          if (sourceProfile) {
            const [insertedProfile] = await tx
              .insert(schema.parserProfiles)
              .values({
                examCycleId: row.id,
                version: 1,
                strategyType: sourceProfile.strategyType,
                variantKey: sourceProfile.variantKey,
                priority: sourceProfile.priority,
                isGlobalTemplate: false,
                fingerprint: sourceProfile.fingerprint,
                profileJson: sourceProfile.profileJson,
                checksum: sourceProfile.checksum,
                fixturePassCount: sourceProfile.fixturePassCount,
                fixtureTotalCount: sourceProfile.fixtureTotalCount,
                notes: json.assignParser?.notes?.trim() || assignNote,
                createdBy: actor.id,
              })
              .returning();

            if (insertedProfile) {
              const [updatedCycle] = await tx
                .update(schema.examCycles)
                .set({
                  activeParserProfileId: insertedProfile.id,
                  updatedAt: new Date(),
                })
                .where(eq(schema.examCycles.id, row.id))
                .returning();
              if (updatedCycle) {
                finalRow = updatedCycle;
              }
              activeParserSummary = {
                id: insertedProfile.id,
                version: insertedProfile.version,
                variantKey: insertedProfile.variantKey,
                strategyType: insertedProfile.strategyType,
              };

              await tx.insert(schema.auditLogs).values({
                actorUserId: actor.id,
                actorRole: "SUPER_ADMIN",
                action: "PARSER_PROFILE_ASSIGN",
                targetType: "exam_cycle",
                targetId: row.id,
                beforeJson: { activeParserProfileId: null },
                afterJson: {
                  activeParserProfileId: insertedProfile.id,
                  version: insertedProfile.version,
                  strategyType: insertedProfile.strategyType,
                  variantKey: insertedProfile.variantKey,
                  source: json.assignParser?.source ?? null,
                  sourceId: json.assignParser?.sourceId ?? null,
                },
                requestId,
              });
            }
          }

          const autoNorm = await ensureCycleHasPrimaryFormula(
            tx,
            finalRow,
            actor.id,
            json.normalizationPresetKey ?? null,
          );
          if (autoNorm.formulaId) {
            finalRow = {
              ...finalRow,
              activeNormalizationFormulaId: autoNorm.formulaId,
            };
          }

          await tx.insert(schema.auditLogs).values({
            actorUserId: actor.id,
            actorRole: "SUPER_ADMIN",
            action: "EXAM_CYCLE_CREATE",
            targetType: "exam_cycle",
            targetId: finalRow.id,
            beforeJson: null,
            afterJson: finalRow as unknown as Record<string, unknown>,
            requestId,
          });

          return {
            examCycle: {
              ...finalRow,
              activeParserSummary,
              submissionCount: 0,
            },
          };
        });

        if ("error" in result) {
          return c.json({ error: result.error }, 404);
        }

        await publishCacheInvalidation(
          CACHE_INVALIDATION_CHANNELS.parserProfile,
          result.examCycle.id,
        );
        if (result.examCycle.status === "ACTIVE") {
          void buildStatsSnapshot(result.examCycle.id, { force: true }).catch(
            () => undefined,
          );
        }

        return c.json({ examCycle: result.examCycle }, 201);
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
      if (!id || !uuidParamSchema.safeParse(id).success) {
        return c.json({ error: "Valid exam cycle UUID is required" }, 400);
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
  .delete("/:id", requireRole("SUPER_ADMIN"), async (c) => {
    const id = c.req.param("id");
    if (!id || !uuidParamSchema.safeParse(id).success) {
      return c.json({ error: "Valid exam cycle UUID is required" }, 400);
    }

    const confirmSlug = (c.req.query("confirmSlug") ?? "").trim();
    const db = getDb();
    if (!db) {
      return c.json({ error: "Database is not configured" }, 503);
    }

    const actor = getAuthUser(c);
    const requestId = c.res.headers.get("x-request-id") ?? null;

    const deleted = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(schema.examCycles)
        .where(eq(schema.examCycles.id, id))
        .limit(1);

      if (!existing)
        return { status: 404 as const, error: "Exam cycle not found" };
      if (!confirmSlug || confirmSlug !== existing.slug) {
        return {
          status: 400 as const,
          error: `Confirmation slug mismatch. Pass ?confirmSlug=${existing.slug}`,
        };
      }

      // Delete dependent rows in strict FK order; never touch global parser templates.
      const diffsDel = await tx
        .delete(schema.questionScoreDiffs)
        .where(eq(schema.questionScoreDiffs.examCycleId, id))
        .returning({ id: schema.questionScoreDiffs.id });
      const snapsDel = await tx
        .delete(schema.scoreSnapshots)
        .where(eq(schema.scoreSnapshots.examCycleId, id))
        .returning({ id: schema.scoreSnapshots.id });
      const quarDel = await tx
        .delete(schema.quarantine)
        .where(eq(schema.quarantine.examCycleId, id))
        .returning({ id: schema.quarantine.id });
      const subsDel = await tx
        .delete(schema.submissions)
        .where(eq(schema.submissions.examCycleId, id))
        .returning({ id: schema.submissions.id });
      const variantsDel = await tx
        .delete(schema.examCycleParserVariants)
        .where(eq(schema.examCycleParserVariants.examCycleId, id))
        .returning({ id: schema.examCycleParserVariants.id });
      const profilesDel = await tx
        .delete(schema.parserProfiles)
        .where(
          and(
            eq(schema.parserProfiles.examCycleId, id),
            eq(schema.parserProfiles.isGlobalTemplate, false),
          ),
        )
        .returning({ id: schema.parserProfiles.id });
      const formulasDel = await tx
        .delete(schema.normalizationFormulas)
        .where(eq(schema.normalizationFormulas.examCycleId, id))
        .returning({ id: schema.normalizationFormulas.id });
      const releasesDel = await tx
        .delete(schema.answerKeyReleases)
        .where(eq(schema.answerKeyReleases.examCycleId, id))
        .returning({ id: schema.answerKeyReleases.id });
      const objectionsDel = await tx
        .delete(schema.objectionReviews)
        .where(eq(schema.objectionReviews.examCycleId, id))
        .returning({ id: schema.objectionReviews.id });
      const attendanceDel = await tx
        .delete(schema.expectedAttendance)
        .where(eq(schema.expectedAttendance.examCycleId, id))
        .returning({ id: schema.expectedAttendance.id });
      const vacanciesDel = await tx
        .delete(schema.postVacancies)
        .where(eq(schema.postVacancies.examCycleId, id))
        .returning({ id: schema.postVacancies.id });
      const broadcastsDel = await tx
        .delete(schema.broadcastNotes)
        .where(eq(schema.broadcastNotes.examCycleId, id))
        .returning({ id: schema.broadcastNotes.id });

      await tx.delete(schema.examCycles).where(eq(schema.examCycles.id, id));

      const deletedCounts = {
        submissions: subsDel.length,
        scoreSnapshots: snapsDel.length,
        questionScoreDiffs: diffsDel.length,
        quarantine: quarDel.length,
        parserProfiles: profilesDel.length,
        parserVariants: variantsDel.length,
        normalizationFormulas: formulasDel.length,
        answerKeyReleases: releasesDel.length,
        objectionReviews: objectionsDel.length,
        expectedAttendance: attendanceDel.length,
        postVacancies: vacanciesDel.length,
        broadcastNotes: broadcastsDel.length,
      };

      await tx.insert(schema.auditLogs).values({
        actorUserId: actor.id,
        actorRole: "SUPER_ADMIN",
        action: "EXAM_CYCLE_DELETE",
        targetType: "exam_cycle",
        targetId: id,
        beforeJson: {
          cycle: existing as unknown as Record<string, unknown>,
          deletedCounts,
        },
        afterJson: null,
        requestId,
      });

      return {
        status: 200 as const,
        body: {
          deleted: true,
          examCycleId: id,
          slug: existing.slug,
          deletedCounts,
        },
      };
    });

    if (deleted.status !== 200) {
      return c.json({ error: deleted.error }, deleted.status);
    }

    await Promise.all([
      publishCacheInvalidation(CACHE_INVALIDATION_CHANNELS.parserProfile, id),
      publishCacheInvalidation(CACHE_INVALIDATION_CHANNELS.analytics, id),
    ]);

    return c.json(deleted.body);
  })
  .post(
    "/:id/refresh-ranks",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    async (c) => {
      const id = c.req.param("id");
      if (!id || !uuidParamSchema.safeParse(id).success) {
        return c.json({ error: "Valid exam cycle UUID is required" }, 400);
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
