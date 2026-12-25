import {
  goldenTestCaseSchema,
  normalizationFormulaConfigSchema,
  normalizationVariablesSchema,
} from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import { z } from "zod";
import { and, desc, eq, getDb, schema } from "../lib/db";
import { requireRole } from "../middleware/rbac";
import {
  AstValidationError,
  parseNormalizationAst,
} from "../normalization/ast";
import { invalidateFormulaCache } from "../normalization/formula-cache";
import { runGoldenDataset } from "../normalization/golden-runner";
import { runShadowDryRun } from "../normalization/shadow-dry-run";

const validateBodySchema = z.object({
  config: normalizationFormulaConfigSchema,
  goldenCases: z.array(goldenTestCaseSchema).min(1),
});

const dryRunBodySchema = z.object({
  draftConfig: normalizationFormulaConfigSchema,
  activeConfig: normalizationFormulaConfigSchema,
  candidates: z
    .array(
      z.object({
        id: z.string().min(1),
        shiftKey: z.string().min(1),
        isQuarantined: z.boolean().optional(),
        shiftSampleCount: z.number().int().positive(),
        variables: normalizationVariablesSchema,
      }),
    )
    .min(1)
    .max(10_000),
});

const publishBodySchema = z.object({
  examCycleId: z.uuid(),
  config: normalizationFormulaConfigSchema,
  goldenTestsPassed: z.boolean(),
  shadowDryRunPassed: z.boolean(),
});

const rollbackBodySchema = z.object({
  examCycleId: z.uuid(),
  targetVersion: z.number().int().positive(),
});

export const adminNormalizationRouter = new Hono()
  .post(
    "/validate",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    defineHandler({ json: validateBodySchema })((c, { json }) => {
      try {
        parseNormalizationAst(json.config.expression);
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
    defineHandler({ json: dryRunBodySchema })((c, { json }) => {
      try {
        return c.json(
          runShadowDryRun(json.draftConfig, json.activeConfig, json.candidates),
        );
      } catch (err) {
        if (err instanceof AstValidationError) {
          return c.json({ error: err.message, code: "INVALID_AST" }, 400);
        }
        throw err;
      }
    }),
  )
  .post(
    "/publish",
    defineHandler({ json: publishBodySchema })(
      requireRole("SUPER_ADMIN"),
      async (c, { json }) => {
        // Hard publish gate: both golden-dataset (0.00001 precision) and shadow dry-run must pass.
        if (!json.goldenTestsPassed || !json.shadowDryRunPassed) {
          return c.json(
            {
              error:
                "Publish blocked: goldenTestsPassed and shadowDryRunPassed must both be true",
            },
            400,
          );
        }

        try {
          parseNormalizationAst(json.config.expression);
        } catch (err) {
          if (err instanceof AstValidationError) {
            return c.json({ error: err.message, code: "INVALID_AST" }, 400);
          }
          throw err;
        }

        const db = getDb();
        if (!db) {
          return c.json({ error: "Database is not configured" }, 503);
        }

        const actor = c.get("authUser");
        const requestId = c.res.headers.get("x-request-id") ?? null;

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

          const nextVersion = (latest?.version ?? 0) + 1;
          const [inserted] = await tx
            .insert(schema.normalizationFormulas)
            .values({
              examCycleId: json.examCycleId,
              version: nextVersion,
              presetName: json.config.presetName ?? null,
              expression: json.config.expression,
              scoreFloor: json.config.scoreFloor,
              scoreCeiling: json.config.scoreCeiling,
              minSampleCount: json.config.minSampleCount,
              shadowDryRunPassed: json.shadowDryRunPassed,
              goldenTestsPassed: json.goldenTestsPassed,
              notes: json.config.notes ?? null,
              createdBy: actor.id,
            })
            .returning();

          if (!inserted) return null;

          await tx
            .update(schema.examCycles)
            .set({
              activeNormalizationFormulaId: inserted.id,
              updatedAt: new Date(),
            })
            .where(eq(schema.examCycles.id, json.examCycleId));

          await tx.insert(schema.auditLogs).values({
            actorUserId: actor.id,
            actorRole: "SUPER_ADMIN",
            action: "NORMALIZATION_FORMULA_PUBLISH",
            targetType: "exam_cycle",
            targetId: json.examCycleId,
            beforeJson: {
              activeNormalizationFormulaId: cycle.activeNormalizationFormulaId,
            },
            afterJson: {
              activeNormalizationFormulaId: inserted.id,
              version: inserted.version,
            },
            requestId,
          });

          return inserted;
        });

        if (!published) {
          return c.json({ error: "Exam cycle not found" }, 404);
        }

        await invalidateFormulaCache(json.examCycleId);
        return c.json({ formula: published }, 201);
      },
    ),
  )
  .post(
    "/rollback",
    defineHandler({ json: rollbackBodySchema })(
      requireRole("SUPER_ADMIN"),
      async (c, { json }) => {
        const db = getDb();
        if (!db) {
          return c.json({ error: "Database is not configured" }, 503);
        }

        const actor = c.get("authUser");
        const requestId = c.res.headers.get("x-request-id") ?? null;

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
              ),
            )
            .limit(1);
          if (!formula) return null;

          await tx
            .update(schema.examCycles)
            .set({
              activeNormalizationFormulaId: formula.id,
              updatedAt: new Date(),
            })
            .where(eq(schema.examCycles.id, json.examCycleId));

          await tx.insert(schema.auditLogs).values({
            actorUserId: actor.id,
            actorRole: "SUPER_ADMIN",
            action: "NORMALIZATION_FORMULA_ROLLBACK",
            targetType: "exam_cycle",
            targetId: json.examCycleId,
            beforeJson: {
              activeNormalizationFormulaId: cycle.activeNormalizationFormulaId,
            },
            afterJson: {
              activeNormalizationFormulaId: formula.id,
              version: formula.version,
            },
            requestId,
          });

          return formula;
        });

        if (!target) {
          return c.json(
            { error: "Exam cycle or target formula version not found" },
            404,
          );
        }

        await invalidateFormulaCache(json.examCycleId);
        return c.json({ formula: target });
      },
    ),
  );
