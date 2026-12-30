import {
  compatNormalizationConfigSchema,
  goldenTestCaseSchema,
  NORMALIZATION_FORMULA_SLOTS,
  type NormalizationFormulaConfig,
  type NormalizationFormulaSlot,
  normalizationFormulaSlotSchema,
  normalizationPublishRequestSchema,
  type SubjectScore,
  shadowDryRunRequestSchema,
} from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import { z } from "zod";
import {
  buildStatsSnapshot,
} from "../../analytics/aggregator/snapshot-builder";
import { and, desc, eq, getDb, schema, sql } from "../../lib/infra/db";
import {
  type AuthVariables,
  getAuthUser,
  requireRole,
} from "../../middleware/rbac";
import {
  buildCohortDryRunCandidates,
  validateNormalizationConfig,
} from "../../normalization";
import { AstValidationError } from "../../normalization/core/ast";
import { GLOBAL_FORMULA_TEMPLATES } from "../../normalization/presets/templates";
import { runGoldenDataset } from "../../normalization/runners/golden-runner";
import { runShadowDryRun } from "../../normalization/runners/shadow-dry-run";
import {
  hydrateFormulaRowConfig,
  invalidateFormulaCache,
} from "../../normalization/runtime/formula-cache";

const validateBodySchema = z.object({
  config: compatNormalizationConfigSchema,
  goldenCases: z.array(goldenTestCaseSchema).min(1),
});

const rollbackBodySchema = z.object({
  examCycleId: z.uuid(),
  formulaSlot: normalizationFormulaSlotSchema.default("PRIMARY"),
  targetVersion: z.number().int().positive(),
});

import { uuidParamSchema } from "../shared/params";

const RAW_PASSTHROUGH_CONFIG: NormalizationFormulaConfig = {
  strategyType: "algebraic_ast",
  displayLabel: "Raw Score (No Active Formula)",
  expression: "M_ij",
  topCohortPct: "0.10000",
  baseShiftRule: "all_shifts_mean",
  scope: "overall",
  prorateDroppedQuestions: false,
  roundingMode: "ROUND_HALF_UP",
  decimalPlaces: 5,
  scoreFloor: null,
  scoreCeiling: null,
  minSampleCount: 1,
  zeroDivisionFallback: "raw_passthrough",
  confidenceIntervalLevel: "95",
  confidenceZ: "1.96000",
};

function latestSnapshotVersionPredicate(examCycleId: string) {
  return sql`${schema.scoreSnapshots.version} = (
    SELECT MAX(ss2.version)
    FROM score_snapshots ss2
    WHERE ss2.submission_id = ${schema.submissions.id}
      AND ss2.exam_cycle_id = ${examCycleId}
  )`;
}

export const adminNormalizationRouter = new Hono<{
  Variables: AuthVariables;
}>()
  .get(
    "/global-templates",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    async (c) => {
      const db = getDb();
      const dbRows = db
        ? await db
            .select()
            .from(schema.normalizationFormulas)
            .where(eq(schema.normalizationFormulas.isGlobalTemplate, true))
            .orderBy(schema.normalizationFormulas.createdAt)
        : [];

      const byLabel = new Map(
        dbRows.map((row) => [row.displayLabel ?? row.presetName ?? "", row]),
      );

      const templates = GLOBAL_FORMULA_TEMPLATES.map((tpl) => {
        const dbRow = byLabel.get(tpl.displayLabel);
        return {
          id: dbRow?.id ?? tpl.slugKey,
          slugKey: tpl.slugKey,
          displayLabel: tpl.displayLabel,
          board: tpl.board,
          description: tpl.description,
          priority: tpl.priority,
          config: dbRow ? hydrateFormulaRowConfig(dbRow) : tpl.config,
          goldenCases: tpl.goldenCases,
          seededInDb: Boolean(dbRow),
        };
      });

      return c.json({ templates });
    },
  )
  .get(
    "/versions/:examCycleId",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    async (c) => {
      const examCycleId = c.req.param("examCycleId");
      if (!uuidParamSchema.safeParse(examCycleId).success) {
        return c.json({ error: "Invalid examCycleId UUID" }, 400);
      }
      const slotParam = c.req.query("slot");
      const slotParsed = slotParam
        ? normalizationFormulaSlotSchema.safeParse(slotParam)
        : null;
      if (slotParsed && !slotParsed.success) {
        return c.json({ error: "Invalid formula slot parameter" }, 400);
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const whereCond = slotParsed?.success
        ? and(
            eq(schema.normalizationFormulas.examCycleId, examCycleId),
            eq(schema.normalizationFormulas.formulaSlot, slotParsed.data),
          )
        : eq(schema.normalizationFormulas.examCycleId, examCycleId);

      const [versions, slotRows, cycleRows] = await Promise.all([
        db
          .select({
            id: schema.normalizationFormulas.id,
            examCycleId: schema.normalizationFormulas.examCycleId,
            version: schema.normalizationFormulas.version,
            strategyType: schema.normalizationFormulas.strategyType,
            formulaSlot: schema.normalizationFormulas.formulaSlot,
            displayLabel: schema.normalizationFormulas.displayLabel,
            presetName: schema.normalizationFormulas.presetName,
            expression: schema.normalizationFormulas.expression,
            config: schema.normalizationFormulas.config,
            scoreFloor: schema.normalizationFormulas.scoreFloor,
            scoreCeiling: schema.normalizationFormulas.scoreCeiling,
            minSampleCount: schema.normalizationFormulas.minSampleCount,
            goldenTestsPassed: schema.normalizationFormulas.goldenTestsPassed,
            shadowDryRunPassed: schema.normalizationFormulas.shadowDryRunPassed,
            dryRunVerifiedAt: schema.normalizationFormulas.dryRunVerifiedAt,
            dryRunSnapshotDigest:
              schema.normalizationFormulas.dryRunSnapshotDigest,
            notes: schema.normalizationFormulas.notes,
            createdBy: schema.normalizationFormulas.createdBy,
            createdAt: schema.normalizationFormulas.createdAt,
          })
          .from(schema.normalizationFormulas)
          .where(whereCond)
          .orderBy(desc(schema.normalizationFormulas.version)),
        db
          .select({
            formulaSlot: schema.examCycleFormulaSlots.formulaSlot,
            activeFormulaId: schema.examCycleFormulaSlots.activeFormulaId,
          })
          .from(schema.examCycleFormulaSlots)
          .where(eq(schema.examCycleFormulaSlots.examCycleId, examCycleId)),
        db
          .select({
            activeNormalizationFormulaId:
              schema.examCycles.activeNormalizationFormulaId,
          })
          .from(schema.examCycles)
          .where(eq(schema.examCycles.id, examCycleId))
          .limit(1),
      ]);

      const activeSlots: Record<NormalizationFormulaSlot, string | null> = {
        PRIMARY: cycleRows[0]?.activeNormalizationFormulaId ?? null,
        SECONDARY_1: null,
        SECONDARY_2: null,
      };
      for (const sr of slotRows) {
        activeSlots[sr.formulaSlot] = sr.activeFormulaId;
      }

      return c.json({ examCycleId, activeSlots, versions });
    },
  )
  .post(
    "/validate",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    defineHandler({ json: validateBodySchema })((c, { json }) => {
      try {
        validateNormalizationConfig(json.config);
      } catch (err) {
        if (err instanceof AstValidationError) {
          return c.json({ error: err.message, code: "INVALID_AST" }, 400);
        }
        throw err;
      }

      const result = runGoldenDataset(json.config, json.goldenCases);
      return c.json(result, result.passed ? 200 : 422);
    }),
  )
  .post(
    "/dry-run",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    defineHandler({ json: shadowDryRunRequestSchema })(async (c, { json }) => {
      try {
        validateNormalizationConfig(json.draftConfig);
        if (json.activeConfig) {
          validateNormalizationConfig(json.activeConfig);
        }
      } catch (err) {
        if (err instanceof AstValidationError) {
          return c.json({ error: err.message, code: "INVALID_AST" }, 400);
        }
        throw err;
      }

      if (json.source === "synthetic") {
        const candidates = json.candidates ?? [];
        if (candidates.length === 0) {
          return c.json(
            { error: "Synthetic dry-run requires at least 1 candidate" },
            400,
          );
        }
        return c.json(
          runShadowDryRun(
            json.draftConfig,
            json.activeConfig ?? RAW_PASSTHROUGH_CONFIG,
            candidates,
            "synthetic",
          ),
        );
      }

      if (!json.examCycleId) {
        return c.json(
          { error: "Live Postgres dry-run requires examCycleId" },
          400,
        );
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const [cycle] = await db
        .select({
          id: schema.examCycles.id,
          markingScheme: schema.examCycles.markingScheme,
          activeNormalizationFormulaId:
            schema.examCycles.activeNormalizationFormulaId,
        })
        .from(schema.examCycles)
        .where(eq(schema.examCycles.id, json.examCycleId))
        .limit(1);
      if (!cycle) {
        return c.json({ error: "Exam cycle not found" }, 404);
      }

      // Resolve active slot formula (falls back to raw passthrough if unset).
      let activeConfig: NormalizationFormulaConfig =
        json.activeConfig ?? RAW_PASSTHROUGH_CONFIG;
      if (!json.activeConfig) {
        const [slotPtr] = await db
          .select({
            activeFormulaId: schema.examCycleFormulaSlots.activeFormulaId,
          })
          .from(schema.examCycleFormulaSlots)
          .where(
            and(
              eq(schema.examCycleFormulaSlots.examCycleId, json.examCycleId),
              eq(schema.examCycleFormulaSlots.formulaSlot, json.formulaSlot),
            ),
          )
          .limit(1);
        const formulaId =
          slotPtr?.activeFormulaId ??
          (json.formulaSlot === "PRIMARY"
            ? cycle.activeNormalizationFormulaId
            : null);
        if (formulaId) {
          const [fRow] = await db
            .select()
            .from(schema.normalizationFormulas)
            .where(eq(schema.normalizationFormulas.id, formulaId))
            .limit(1);
          if (fRow) {
            activeConfig = hydrateFormulaRowConfig(fRow);
          }
        }
      }

      // Read-only load of clean non-quarantined submissions + latest snapshot scores.
      const rows = await db
        .select({
          id: schema.submissions.id,
          shiftKey: schema.submissions.shiftKey,
          rawScore: schema.scoreSnapshots.rawScore,
          attemptedCount: schema.scoreSnapshots.attemptedCount,
          unattemptedCount: schema.scoreSnapshots.unattemptedCount,
          subjectBreakdown: schema.scoreSnapshots.subjectBreakdown,
        })
        .from(schema.submissions)
        .innerJoin(
          schema.scoreSnapshots,
          and(
            eq(schema.scoreSnapshots.submissionId, schema.submissions.id),
            eq(schema.scoreSnapshots.examCycleId, json.examCycleId),
            latestSnapshotVersionPredicate(json.examCycleId),
          ),
        )
        .where(
          and(
            eq(schema.submissions.examCycleId, json.examCycleId),
            eq(schema.submissions.isQuarantined, false),
            eq(schema.submissions.isVerified, true),
          ),
        );

      const topCohortPct =
        json.draftConfig.strategyType === "algebraic_ast"
          ? json.draftConfig.topCohortPct
          : "0.10000";
      const baseShiftRule =
        json.draftConfig.strategyType === "algebraic_ast" ||
        json.draftConfig.strategyType === "equipercentile"
          ? json.draftConfig.baseShiftRule
          : "all_shifts_mean";
      const customBaseShiftKey =
        json.draftConfig.strategyType === "algebraic_ast" ||
        json.draftConfig.strategyType === "equipercentile"
          ? json.draftConfig.customBaseShiftKey
          : undefined;

      const candidates = buildCohortDryRunCandidates({
        rows: rows.map((r) => {
          const breakdown = Array.isArray(r.subjectBreakdown)
            ? (r.subjectBreakdown as SubjectScore[])
            : [];
          const dropped = breakdown.reduce((s, b) => s + (b.dropped ?? 0), 0);
          const totalQ = breakdown.reduce(
            (s, b) => s + b.attempted + b.unattempted,
            0,
          );
          const subjectScores: Partial<
            Record<SubjectScore["subject"], string>
          > = {};
          for (const b of breakdown) {
            subjectScores[b.subject] = b.marks;
          }
          return {
            id: r.id,
            shiftKey: r.shiftKey,
            rawScore: r.rawScore,
            maxMarks: cycle.markingScheme.maxMarks,
            totalQuestions:
              totalQ > 0 ? totalQ : r.attemptedCount + r.unattemptedCount,
            droppedQuestions: dropped,
            subjectScores,
          };
        }),
        topCohortPct,
        baseShiftRule,
        customBaseShiftKey,
      });

      return c.json(
        runShadowDryRun(json.draftConfig, activeConfig, candidates, "live"),
      );
    }),
  )
  .post(
    "/publish",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: normalizationPublishRequestSchema })(
      async (c, { json }) => {
        try {
          validateNormalizationConfig(json.config);
        } catch (err) {
          if (err instanceof AstValidationError) {
            return c.json({ error: err.message, code: "INVALID_AST" }, 400);
          }
          throw err;
        }

        const goldenResult = runGoldenDataset(json.config, json.goldenCases);
        if (!goldenResult.passed) {
          return c.json(
            {
              error:
                "Publish blocked: server-side golden dataset verification failed (tolerance 0.00001)",
              code: "GOLDEN_TEST_FAILED",
              goldenResult,
            },
            422,
          );
        }

        if (!json.shadowDryRunPassed || !json.dryRunSnapshotDigest) {
          return c.json(
            {
              error:
                "Publish blocked: shadowDryRunPassed and dryRunSnapshotDigest are required",
              code: "SHADOW_DRY_RUN_REQUIRED",
            },
            400,
          );
        }

        const db = getDb();
        if (!db) {
          return c.json({ error: "Database is not configured" }, 503);
        }

        const actor = getAuthUser(c);
        const requestId = c.res.headers.get("x-request-id") ?? null;
        const slot = json.formulaSlot ?? "PRIMARY";

        const published = await db.transaction(async (tx) => {
          const [cycle] = await tx
            .select()
            .from(schema.examCycles)
            .where(eq(schema.examCycles.id, json.examCycleId))
            .limit(1);
          if (!cycle) return null;

          const [latest] = await tx
            .select({ version: schema.normalizationFormulas.version })
            .from(schema.normalizationFormulas)
            .where(
              eq(schema.normalizationFormulas.examCycleId, json.examCycleId),
            )
            .orderBy(desc(schema.normalizationFormulas.version))
            .limit(1);

          const [existingSlot] = await tx
            .select()
            .from(schema.examCycleFormulaSlots)
            .where(
              and(
                eq(schema.examCycleFormulaSlots.examCycleId, json.examCycleId),
                eq(schema.examCycleFormulaSlots.formulaSlot, slot),
              ),
            )
            .limit(1);

          const nextVersion = (latest?.version ?? 0) + 1;
          const [inserted] = await tx
            .insert(schema.normalizationFormulas)
            .values({
              examCycleId: json.examCycleId,
              version: nextVersion,
              strategyType: json.config.strategyType,
              formulaSlot: slot,
              displayLabel:
                json.config.displayLabel ??
                json.config.presetName ??
                json.config.strategyType,
              isGlobalTemplate: false,
              presetName: json.config.presetName ?? null,
              expression: json.config.expression,
              config: json.config,
              scoreFloor: json.config.scoreFloor,
              scoreCeiling: json.config.scoreCeiling,
              minSampleCount: json.config.minSampleCount,
              shadowDryRunPassed: json.shadowDryRunPassed,
              goldenTestsPassed: goldenResult.passed,
              dryRunVerifiedAt: new Date(),
              dryRunSnapshotDigest: json.dryRunSnapshotDigest,
              notes: json.config.notes ?? null,
              createdBy: actor.id,
            })
            .returning();

          if (!inserted) return null;

          await tx
            .insert(schema.examCycleFormulaSlots)
            .values({
              examCycleId: json.examCycleId,
              formulaSlot: slot,
              activeFormulaId: inserted.id,
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: [
                schema.examCycleFormulaSlots.examCycleId,
                schema.examCycleFormulaSlots.formulaSlot,
              ],
              set: {
                activeFormulaId: inserted.id,
                updatedAt: new Date(),
              },
            });

          if (slot === "PRIMARY") {
            await tx
              .update(schema.examCycles)
              .set({
                activeNormalizationFormulaId: inserted.id,
                updatedAt: new Date(),
              })
              .where(eq(schema.examCycles.id, json.examCycleId));
          }

          await tx.insert(schema.auditLogs).values({
            actorUserId: actor.id,
            actorRole: "SUPER_ADMIN",
            action: "NORMALIZATION_FORMULA_PUBLISH",
            targetType: "exam_cycle",
            targetId: json.examCycleId,
            beforeJson: {
              formulaSlot: slot,
              activeFormulaId:
                existingSlot?.activeFormulaId ??
                (slot === "PRIMARY"
                  ? cycle.activeNormalizationFormulaId
                  : null),
            },
            afterJson: {
              formulaSlot: slot,
              activeNormalizationFormulaId: inserted.id,
              version: inserted.version,
              strategyType: inserted.strategyType,
              displayLabel: inserted.displayLabel,
              goldenTotalCases: goldenResult.totalCases,
              goldenFailedCases: goldenResult.failedCases,
              tolerance: goldenResult.tolerance,
              dryRunSnapshotDigest: json.dryRunSnapshotDigest,
            },
            requestId,
          });

          return inserted;
        });

        if (!published) {
          return c.json({ error: "Exam cycle not found" }, 404);
        }

        await invalidateFormulaCache(json.examCycleId);
        try {
          await buildStatsSnapshot(json.examCycleId, { force: true });
        } catch {
          // Non-fatal: background scheduler retries automatically.
        }
        return c.json({ formula: published, goldenResult }, 201);
      },
    ),
  )
  .post(
    "/rollback",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: rollbackBodySchema })(async (c, { json }) => {
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;
      const slot = json.formulaSlot ?? "PRIMARY";

      const target = await db.transaction(async (tx) => {
        const [cycle] = await tx
          .select()
          .from(schema.examCycles)
          .where(eq(schema.examCycles.id, json.examCycleId))
          .limit(1);
        if (!cycle) return null;

        const [formula] = await tx
          .select()
          .from(schema.normalizationFormulas)
          .where(
            and(
              eq(schema.normalizationFormulas.examCycleId, json.examCycleId),
              eq(schema.normalizationFormulas.version, json.targetVersion),
              eq(schema.normalizationFormulas.formulaSlot, slot),
            ),
          )
          .limit(1);
        if (!formula) return null;

        await tx
          .insert(schema.examCycleFormulaSlots)
          .values({
            examCycleId: json.examCycleId,
            formulaSlot: slot,
            activeFormulaId: formula.id,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: [
              schema.examCycleFormulaSlots.examCycleId,
              schema.examCycleFormulaSlots.formulaSlot,
            ],
            set: {
              activeFormulaId: formula.id,
              updatedAt: new Date(),
            },
          });

        if (slot === "PRIMARY") {
          await tx
            .update(schema.examCycles)
            .set({
              activeNormalizationFormulaId: formula.id,
              updatedAt: new Date(),
            })
            .where(eq(schema.examCycles.id, json.examCycleId));
        }

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: "SUPER_ADMIN",
          action: "NORMALIZATION_FORMULA_ROLLBACK",
          targetType: "exam_cycle",
          targetId: json.examCycleId,
          beforeJson: {
            formulaSlot: slot,
            activeNormalizationFormulaId: cycle.activeNormalizationFormulaId,
          },
          afterJson: {
            formulaSlot: slot,
            activeNormalizationFormulaId: formula.id,
            version: formula.version,
          },
          requestId,
        });

        return formula;
      });

      if (!target) {
        return c.json(
          {
            error: `Exam cycle or target formula v${json.targetVersion} in slot ${slot} not found`,
          },
          404,
        );
      }

      await invalidateFormulaCache(json.examCycleId);
      try {
        await buildStatsSnapshot(json.examCycleId, { force: true });
      } catch {
        // Non-fatal: background scheduler retries automatically.
      }
      return c.json({
        formula: target,
        activeSlots: NORMALIZATION_FORMULA_SLOTS,
      });
    }),
  )
  .post("/run-now/:examCycleId", requireRole("SUPER_ADMIN"), async (c) => {
    const examCycleId = c.req.param("examCycleId");
    if (!uuidParamSchema.safeParse(examCycleId).success) {
      return c.json({ error: "Invalid examCycleId UUID" }, 400);
    }
    const db = getDb();
    if (!db) {
      return c.json({ error: "Database is not configured" }, 503);
    }
    const actor = getAuthUser(c);
    const snapshot = await buildStatsSnapshot(examCycleId, { force: true });
    if (!snapshot) {
      return c.json({ error: "Exam cycle not found or locked" }, 404);
    }
    await db.insert(schema.auditLogs).values({
      actorUserId: actor.id,
      actorRole: "SUPER_ADMIN",
      action: "NORMALIZATION_REBUILD_MANUAL",
      targetType: "exam_cycle",
      targetId: examCycleId,
      beforeJson: null,
      afterJson: {
        totalVerified: snapshot.totalVerified,
        minShiftSamplesForNorm: snapshot.minShiftSamplesForNorm,
        builtAt: snapshot.builtAt,
      },
      requestId: c.res.headers.get("x-request-id") ?? null,
    });
    return c.json({
      builtAt: snapshot.builtAt,
      totalVerified: snapshot.totalVerified,
      minShiftSamplesForNorm: snapshot.minShiftSamplesForNorm,
    });
  })
  .post("/run-now/:examCycleId", requireRole("SUPER_ADMIN"), async (c) => {
    const examCycleId = c.req.param("examCycleId");
    if (!uuidParamSchema.safeParse(examCycleId).success) {
      return c.json({ error: "Invalid examCycleId UUID" }, 400);
    }
    const db = getDb();
    if (!db) {
      return c.json({ error: "Database is not configured" }, 503);
    }
    const actor = getAuthUser(c);
    const snapshot = await buildStatsSnapshot(examCycleId, { force: true });
    if (!snapshot) {
      return c.json({ error: "Exam cycle not found or locked" }, 404);
    }
    await db.insert(schema.auditLogs).values({
      actorUserId: actor.id,
      actorRole: "SUPER_ADMIN",
      action: "NORMALIZATION_REBUILD_MANUAL",
      targetType: "exam_cycle",
      targetId: examCycleId,
      beforeJson: null,
      afterJson: {
        totalVerified: snapshot.totalVerified,
        minShiftSamplesForNorm: snapshot.minShiftSamplesForNorm,
        builtAt: snapshot.builtAt,
      },
      requestId: c.res.headers.get("x-request-id") ?? null,
    });
    return c.json({
      builtAt: snapshot.builtAt,
      totalVerified: snapshot.totalVerified,
      minShiftSamplesForNorm: snapshot.minShiftSamplesForNorm,
    });
  });
