import {
  createExamBlueprintSchema,
  updateExamBlueprintSchema,
} from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import {
  applyBlueprintToDiscoveryPayload,
  listEnabledExamBlueprints,
  matchExamBlueprint,
  toExamBlueprintDto,
} from "../../discovery/blueprints/blueprints";
import { asc, eq, getDb, schema } from "../../lib/infra/db";
import {
  type AuthVariables,
  getAuthUser,
  requireRole,
} from "../../middleware/rbac";

import { uuidParamSchema } from "../shared/params";

export const adminExamBlueprintsRouter = new Hono<{
  Variables: AuthVariables;
}>()
  .get(
    "/",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR", "SUPPORT"),
    async (c) => {
      c.header("Cache-Control", "no-store");
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }
      const rows = await db
        .select()
        .from(schema.examConfigTemplates)
        .orderBy(
          asc(schema.examConfigTemplates.priority),
          asc(schema.examConfigTemplates.displayName),
        );
      return c.json({ blueprints: rows.map(toExamBlueprintDto) });
    },
  )
  .post(
    "/",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: createExamBlueprintSchema })(async (c, { json }) => {
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }
      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      try {
        const created = await db.transaction(async (tx) => {
          const [row] = await tx
            .insert(schema.examConfigTemplates)
            .values({
              slugKey: json.slugKey,
              displayName: json.displayName,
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
              defaultParserTemplateKey: json.defaultParserTemplateKey ?? null,
              defaultNormalizationPresetKey:
                json.defaultNormalizationPresetKey ?? null,
              matchKeywords: json.matchKeywords,
              hostPatterns: json.hostPatterns,
              priority: json.priority,
              enabled: json.enabled,
              notes: json.notes ?? null,
              updatedBy: actor.id,
            })
            .returning();

          if (!row) return null;

          await tx.insert(schema.auditLogs).values({
            actorUserId: actor.id,
            actorRole: "SUPER_ADMIN",
            action: "EXAM_BLUEPRINT_CREATE",
            targetType: "exam_config_template",
            targetId: row.id,
            beforeJson: null,
            afterJson: row as unknown as Record<string, unknown>,
            requestId,
          });

          return row;
        });

        if (!created) {
          return c.json({ error: "Failed to create blueprint" }, 500);
        }
        return c.json({ blueprint: toExamBlueprintDto(created) }, 201);
      } catch (err) {
        const pgErr = err as { code?: string };
        if (pgErr.code === "23505") {
          return c.json(
            { error: "A blueprint with that slugKey already exists" },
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
    defineHandler({ json: updateExamBlueprintSchema })(async (c, { json }) => {
      const id = c.req.param("id");
      if (!id || !uuidParamSchema.safeParse(id).success) {
        return c.json({ error: "Valid blueprint UUID is required" }, 400);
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
          .from(schema.examConfigTemplates)
          .where(eq(schema.examConfigTemplates.id, id))
          .limit(1);
        if (!existing) return null;

        const [row] = await tx
          .update(schema.examConfigTemplates)
          .set({
            ...(json.displayName !== undefined
              ? { displayName: json.displayName }
              : {}),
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
            ...(json.defaultParserTemplateKey !== undefined
              ? { defaultParserTemplateKey: json.defaultParserTemplateKey }
              : {}),
            ...(json.defaultNormalizationPresetKey !== undefined
              ? {
                  defaultNormalizationPresetKey:
                    json.defaultNormalizationPresetKey,
                }
              : {}),
            ...(json.matchKeywords !== undefined
              ? { matchKeywords: json.matchKeywords }
              : {}),
            ...(json.hostPatterns !== undefined
              ? { hostPatterns: json.hostPatterns }
              : {}),
            ...(json.priority !== undefined ? { priority: json.priority } : {}),
            ...(json.enabled !== undefined ? { enabled: json.enabled } : {}),
            ...(json.notes !== undefined ? { notes: json.notes } : {}),
            updatedBy: actor.id,
            updatedAt: new Date(),
          })
          .where(eq(schema.examConfigTemplates.id, id))
          .returning();

        if (!row) return null;

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: "SUPER_ADMIN",
          action: "EXAM_BLUEPRINT_UPDATE",
          targetType: "exam_config_template",
          targetId: id,
          beforeJson: existing as unknown as Record<string, unknown>,
          afterJson: row as unknown as Record<string, unknown>,
          requestId,
        });

        return row;
      });

      if (!updated) {
        return c.json({ error: "Blueprint not found" }, 404);
      }
      return c.json({ blueprint: toExamBlueprintDto(updated) });
    }),
  )
  .delete("/:id", requireRole("SUPER_ADMIN"), async (c) => {
    const id = c.req.param("id");
    if (!id || !uuidParamSchema.safeParse(id).success) {
      return c.json({ error: "Valid blueprint UUID is required" }, 400);
    }
    const db = getDb();
    if (!db) {
      return c.json({ error: "Database is not configured" }, 503);
    }
    const actor = getAuthUser(c);
    const requestId = c.res.headers.get("x-request-id") ?? null;

    const deleted = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(schema.examConfigTemplates)
        .where(eq(schema.examConfigTemplates.id, id))
        .limit(1);
      if (!existing) return null;

      await tx
        .delete(schema.examConfigTemplates)
        .where(eq(schema.examConfigTemplates.id, id));

      await tx.insert(schema.auditLogs).values({
        actorUserId: actor.id,
        actorRole: "SUPER_ADMIN",
        action: "EXAM_BLUEPRINT_DELETE",
        targetType: "exam_config_template",
        targetId: id,
        beforeJson: existing as unknown as Record<string, unknown>,
        afterJson: null,
        requestId,
      });

      return existing;
    });

    if (!deleted) {
      return c.json({ error: "Blueprint not found" }, 404);
    }
    return c.json({ deleted: true, id: deleted.id, slugKey: deleted.slugKey });
  })
  .post("/reapply-discovery", requireRole("SUPER_ADMIN"), async (c) => {
    const db = getDb();
    if (!db) {
      return c.json({ error: "Database is not configured" }, 503);
    }
    const actor = getAuthUser(c);
    const requestId = c.res.headers.get("x-request-id") ?? null;
    const blueprints = await listEnabledExamBlueprints();

    const stats = await db.transaction(async (tx) => {
      const pendingItems = await tx
        .select()
        .from(schema.examDiscoveryItems)
        .where(eq(schema.examDiscoveryItems.status, "PENDING"));

      let matched = 0;
      let cleared = 0;
      const now = new Date();

      for (const item of pendingItems) {
        const bp = matchExamBlueprint(
          item.rawTitle,
          item.detectedHosts,
          blueprints,
        );
        const currentPayload = item.suggestedPayload as unknown as Record<
          string,
          unknown
        >;
        if (bp) {
          const nextPayload = applyBlueprintToDiscoveryPayload(
            item.suggestedPayload as Parameters<
              typeof applyBlueprintToDiscoveryPayload
            >[0],
            item.detectedHosts,
            bp,
          );
          await tx
            .update(schema.examDiscoveryItems)
            .set({ suggestedPayload: nextPayload, updatedAt: now })
            .where(eq(schema.examDiscoveryItems.id, item.id));
          matched++;
        } else if (currentPayload.blueprintId) {
          const flags = Array.isArray(currentPayload.verifyFlags)
            ? [
                ...new Set([
                  ...(currentPayload.verifyFlags as string[]),
                  "MARKING_SCHEME",
                ]),
              ]
            : ["MARKING_SCHEME"];
          await tx
            .update(schema.examDiscoveryItems)
            .set({
              suggestedPayload: {
                ...currentPayload,
                blueprintId: null,
                blueprintName: null,
                confidence: "MEDIUM",
                verifyFlags: flags,
              } as unknown as typeof item.suggestedPayload,
              updatedAt: now,
            })
            .where(eq(schema.examDiscoveryItems.id, item.id));
          cleared++;
        }
      }

      await tx.insert(schema.auditLogs).values({
        actorUserId: actor.id,
        actorRole: "SUPER_ADMIN",
        action: "EXAM_BLUEPRINT_REAPPLY_DISCOVERY",
        targetType: "exam_discovery",
        targetId: "pending-items",
        beforeJson: null,
        afterJson: {
          scanned: pendingItems.length,
          matched,
          cleared,
        },
        requestId,
      });

      return { scanned: pendingItems.length, matched, cleared };
    });

    return c.json(stats);
  });
