import {
  cloneGlobalTemplateSchema,
  createGlobalTemplateSchema,
  updateGlobalTemplateSchema,
  variantReorderSchema,
  variantRollbackSchema,
  variantUpdateSchema,
} from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import {
  and,
  desc,
  eq,
  getDb,
  inArray,
  schema,
  sql,
} from "../../../lib/infra/db";
import { sha256Hex } from "../../../lib/storage/capture-storage";
import {
  type AuthVariables,
  getAuthUser,
  requireRole,
} from "../../../middleware/rbac";
import { BUILTIN_PARSER_PRESETS } from "../../../parser/presets";
import { invalidateParserProfileCache } from "../../../parser/profile-cache";
import { uuidParamSchema } from "../../shared/params";

export const adminParserPresetsAndVariantsRouter = new Hono<{
  Variables: AuthVariables;
}>()
  .get("/presets", requireRole("SUPER_ADMIN", "KEY_MODERATOR"), (c) =>
    c.json({ presets: BUILTIN_PARSER_PRESETS }),
  )
  .get(
    "/global-templates",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    async (c) => {
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }
      const templates = await db
        .select()
        .from(schema.parserProfiles)
        .where(eq(schema.parserProfiles.isGlobalTemplate, true))
        .orderBy(schema.parserProfiles.priority);
      return c.json({ templates });
    },
  )
  .post(
    "/global-templates",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: createGlobalTemplateSchema })(async (c, { json }) => {
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }
      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;
      const checksum = sha256Hex(JSON.stringify(json.profile));

      const result = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select({ id: schema.parserProfiles.id })
          .from(schema.parserProfiles)
          .where(
            and(
              eq(schema.parserProfiles.isGlobalTemplate, true),
              eq(schema.parserProfiles.variantKey, json.variantKey),
            ),
          )
          .limit(1);
        if (existing) {
          return {
            conflict: `Template key "${json.variantKey}" already exists`,
          };
        }

        const [inserted] = await tx
          .insert(schema.parserProfiles)
          .values({
            examCycleId: null,
            version: 1,
            strategyType: json.profile.strategyType,
            variantKey: json.variantKey,
            priority: json.priority,
            isGlobalTemplate: true,
            fingerprint: json.profile.fingerprint ?? {
              hostPatterns: [],
              requiredSelectors: [],
              forbiddenSelectors: [],
              textMarkers: [],
            },
            profileJson: json.profile,
            checksum,
            fixturePassCount: 0,
            fixtureTotalCount: 0,
            notes: json.notes ?? null,
            createdBy: actor.id,
          })
          .returning();
        if (!inserted) {
          return { error: "Failed to create template" };
        }

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: "SUPER_ADMIN",
          action: "PARSER_TEMPLATE_CREATE",
          targetType: "parser_template",
          targetId: inserted.id,
          beforeJson: null,
          afterJson: {
            id: inserted.id,
            variantKey: inserted.variantKey,
            strategyType: inserted.strategyType,
            priority: inserted.priority,
            checksum,
          },
          requestId,
        });

        return { template: inserted };
      });

      if ("conflict" in result) {
        return c.json({ error: result.conflict }, 409);
      }
      if ("error" in result) {
        return c.json({ error: result.error }, 500);
      }
      return c.json({ template: result.template }, 201);
    }),
  )
  .patch(
    "/global-templates/:templateId",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: updateGlobalTemplateSchema })(async (c, { json }) => {
      const templateId = c.req.param("templateId") ?? "";
      if (!uuidParamSchema.safeParse(templateId).success) {
        return c.json({ error: "Invalid templateId UUID" }, 400);
      }
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }
      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      const result = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(schema.parserProfiles)
          .where(
            and(
              eq(schema.parserProfiles.id, templateId),
              eq(schema.parserProfiles.isGlobalTemplate, true),
            ),
          )
          .limit(1);
        if (!existing) return { notFound: true as const };

        if (json.variantKey && json.variantKey !== existing.variantKey) {
          const [dup] = await tx
            .select({ id: schema.parserProfiles.id })
            .from(schema.parserProfiles)
            .where(
              and(
                eq(schema.parserProfiles.isGlobalTemplate, true),
                eq(schema.parserProfiles.variantKey, json.variantKey),
              ),
            )
            .limit(1);
          if (dup) {
            return {
              conflict: `Template key "${json.variantKey}" already exists`,
            };
          }
        }

        const nextProfile = json.profile ?? existing.profileJson;
        const nextChecksum = json.profile
          ? sha256Hex(JSON.stringify(json.profile))
          : existing.checksum;
        const nextFingerprint = json.profile
          ? (json.profile.fingerprint ?? {
              hostPatterns: [],
              requiredSelectors: [],
              forbiddenSelectors: [],
              textMarkers: [],
            })
          : existing.fingerprint;

        const [updated] = await tx
          .update(schema.parserProfiles)
          .set({
            ...(json.variantKey !== undefined
              ? { variantKey: json.variantKey }
              : {}),
            ...(json.notes !== undefined ? { notes: json.notes } : {}),
            ...(json.priority !== undefined ? { priority: json.priority } : {}),
            ...(json.profile
              ? {
                  strategyType: json.profile.strategyType,
                  profileJson: nextProfile,
                  checksum: nextChecksum,
                  fingerprint: nextFingerprint,
                }
              : {}),
          })
          .where(eq(schema.parserProfiles.id, templateId))
          .returning();
        if (!updated) return { notFound: true as const };

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: "SUPER_ADMIN",
          action: "PARSER_TEMPLATE_UPDATE",
          targetType: "parser_template",
          targetId: templateId,
          beforeJson: {
            variantKey: existing.variantKey,
            notes: existing.notes,
            priority: existing.priority,
            checksum: existing.checksum,
          },
          afterJson: {
            variantKey: updated.variantKey,
            notes: updated.notes,
            priority: updated.priority,
            checksum: updated.checksum,
          },
          requestId,
        });

        return { template: updated };
      });

      if ("notFound" in result) {
        return c.json({ error: "Global parser template not found" }, 404);
      }
      if ("conflict" in result) {
        return c.json({ error: result.conflict }, 409);
      }
      return c.json({ template: result.template });
    }),
  )
  .delete(
    "/global-templates/:templateId",
    requireRole("SUPER_ADMIN"),
    async (c) => {
      const templateId = c.req.param("templateId") ?? "";
      if (!uuidParamSchema.safeParse(templateId).success) {
        return c.json({ error: "Invalid templateId UUID" }, 400);
      }
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }
      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      const result = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(schema.parserProfiles)
          .where(
            and(
              eq(schema.parserProfiles.id, templateId),
              eq(schema.parserProfiles.isGlobalTemplate, true),
            ),
          )
          .limit(1);
        if (!existing) return { notFound: true as const };

        const [refCycle] = await tx
          .select({ id: schema.examCycles.id })
          .from(schema.examCycles)
          .where(eq(schema.examCycles.activeParserProfileId, templateId))
          .limit(1);
        const [refSub] = await tx
          .select({ id: schema.submissions.id })
          .from(schema.submissions)
          .where(eq(schema.submissions.matchedParserProfileId, templateId))
          .limit(1);
        const [refVar] = await tx
          .select({ id: schema.examCycleParserVariants.id })
          .from(schema.examCycleParserVariants)
          .where(
            eq(
              schema.examCycleParserVariants.activeParserProfileId,
              templateId,
            ),
          )
          .limit(1);

        if (refCycle || refSub || refVar) {
          return {
            inUse:
              "Template is directly referenced by an exam cycle or submission and cannot be deleted",
          };
        }

        await tx
          .delete(schema.parserProfiles)
          .where(eq(schema.parserProfiles.id, templateId));

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: "SUPER_ADMIN",
          action: "PARSER_TEMPLATE_DELETE",
          targetType: "parser_template",
          targetId: templateId,
          beforeJson: {
            variantKey: existing.variantKey,
            strategyType: existing.strategyType,
            notes: existing.notes,
            checksum: existing.checksum,
          },
          afterJson: null,
          requestId,
        });

        return { deleted: true as const, variantKey: existing.variantKey };
      });

      if ("notFound" in result) {
        return c.json({ error: "Global parser template not found" }, 404);
      }
      if ("inUse" in result) {
        return c.json({ error: result.inUse }, 409);
      }
      return c.json({
        deleted: true,
        templateId,
        variantKey: result.variantKey,
      });
    },
  )
  .post(
    "/global-templates/:templateId/clone",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: cloneGlobalTemplateSchema })(async (c, { json }) => {
      const templateId = c.req.param("templateId") ?? "";
      if (!uuidParamSchema.safeParse(templateId).success) {
        return c.json({ error: "Invalid templateId UUID" }, 400);
      }
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }
      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      const cloned = await db.transaction(async (tx) => {
        const [tpl] = await tx
          .select()
          .from(schema.parserProfiles)
          .where(
            and(
              eq(schema.parserProfiles.id, templateId),
              eq(schema.parserProfiles.isGlobalTemplate, true),
            ),
          )
          .limit(1);
        if (!tpl) return null;

        const [latest] = await tx
          .select({ version: schema.parserProfiles.version })
          .from(schema.parserProfiles)
          .where(eq(schema.parserProfiles.examCycleId, json.examCycleId))
          .orderBy(desc(schema.parserProfiles.version))
          .limit(1);

        const nextVersion = (latest?.version ?? 0) + 1;
        const [inserted] = await tx
          .insert(schema.parserProfiles)
          .values({
            examCycleId: json.examCycleId,
            version: nextVersion,
            strategyType: tpl.strategyType,
            variantKey: json.variantKey,
            priority: json.priority,
            isGlobalTemplate: false,
            fingerprint: tpl.fingerprint,
            profileJson: tpl.profileJson,
            checksum: tpl.checksum,
            fixturePassCount: 0,
            fixtureTotalCount: 0,
            notes: `Cloned from global template "${tpl.variantKey}"`,
            createdBy: actor.id,
          })
          .returning();
        if (!inserted) return null;

        const [variant] = await tx
          .insert(schema.examCycleParserVariants)
          .values({
            examCycleId: json.examCycleId,
            variantKey: json.variantKey,
            label: json.label ?? `${json.variantKey} (${tpl.strategyType})`,
            activeParserProfileId: inserted.id,
            priority: json.priority,
            enabled: true,
          })
          .onConflictDoUpdate({
            target: [
              schema.examCycleParserVariants.examCycleId,
              schema.examCycleParserVariants.variantKey,
            ],
            set: {
              activeParserProfileId: inserted.id,
              priority: json.priority,
              label: json.label ?? `${json.variantKey} (${tpl.strategyType})`,
              updatedAt: new Date(),
            },
          })
          .returning();

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: "SUPER_ADMIN",
          action: "PARSER_TEMPLATE_CLONE",
          targetType: "exam_cycle",
          targetId: json.examCycleId,
          beforeJson: { templateId },
          afterJson: {
            parserProfileId: inserted.id,
            variantKey: json.variantKey,
            strategyType: tpl.strategyType,
          },
          requestId,
        });

        return { profile: inserted, variant };
      });

      if (!cloned) {
        return c.json({ error: "Global template not found" }, 404);
      }

      await invalidateParserProfileCache(json.examCycleId);
      return c.json(cloned, 201);
    }),
  )
  .get(
    "/variants/:examCycleId",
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
      const rows = await db
        .select({
          id: schema.examCycleParserVariants.id,
          examCycleId: schema.examCycleParserVariants.examCycleId,
          variantKey: schema.examCycleParserVariants.variantKey,
          label: schema.examCycleParserVariants.label,
          activeParserProfileId:
            schema.examCycleParserVariants.activeParserProfileId,
          priority: schema.examCycleParserVariants.priority,
          enabled: schema.examCycleParserVariants.enabled,
          updatedAt: schema.examCycleParserVariants.updatedAt,
          version: schema.parserProfiles.version,
          strategyType: schema.parserProfiles.strategyType,
          fingerprint: schema.parserProfiles.fingerprint,
          profileJson: schema.parserProfiles.profileJson,
        })
        .from(schema.examCycleParserVariants)
        .innerJoin(
          schema.parserProfiles,
          eq(
            schema.examCycleParserVariants.activeParserProfileId,
            schema.parserProfiles.id,
          ),
        )
        .where(eq(schema.examCycleParserVariants.examCycleId, examCycleId))
        .orderBy(schema.examCycleParserVariants.priority);

      return c.json({ examCycleId, variants: rows });
    },
  )
  .patch(
    "/variants/:variantId",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: variantUpdateSchema })(async (c, { json }) => {
      const variantId = c.req.param("variantId") ?? "";
      if (!uuidParamSchema.safeParse(variantId).success) {
        return c.json({ error: "Invalid variantId UUID" }, 400);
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
          .from(schema.examCycleParserVariants)
          .where(eq(schema.examCycleParserVariants.id, variantId))
          .limit(1);
        if (!existing) return null;

        const [row] = await tx
          .update(schema.examCycleParserVariants)
          .set({
            ...(json.enabled !== undefined ? { enabled: json.enabled } : {}),
            ...(json.priority !== undefined ? { priority: json.priority } : {}),
            ...(json.label !== undefined ? { label: json.label } : {}),
            updatedAt: new Date(),
          })
          .where(eq(schema.examCycleParserVariants.id, variantId))
          .returning();
        if (!row) return null;

        // Mirror highest-priority enabled variant onto exam_cycles.active_parser_profile_id.
        const [top] = await tx
          .select()
          .from(schema.examCycleParserVariants)
          .where(
            and(
              eq(schema.examCycleParserVariants.examCycleId, row.examCycleId),
              eq(schema.examCycleParserVariants.enabled, true),
            ),
          )
          .orderBy(schema.examCycleParserVariants.priority)
          .limit(1);
        if (top) {
          await tx
            .update(schema.examCycles)
            .set({
              activeParserProfileId: top.activeParserProfileId,
              updatedAt: new Date(),
            })
            .where(eq(schema.examCycles.id, row.examCycleId));
        }

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: "SUPER_ADMIN",
          action: "PARSER_VARIANT_UPDATE",
          targetType: "exam_cycle_parser_variant",
          targetId: variantId,
          beforeJson: existing as unknown as Record<string, unknown>,
          afterJson: row as unknown as Record<string, unknown>,
          requestId,
        });

        return row;
      });

      if (!updated) {
        return c.json({ error: "Parser variant not found" }, 404);
      }

      await invalidateParserProfileCache(updated.examCycleId);
      return c.json({ variant: updated });
    }),
  )
  .post(
    "/variants/:examCycleId/reorder",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: variantReorderSchema })(async (c, { json }) => {
      const examCycleId = c.req.param("examCycleId") ?? "";
      if (!uuidParamSchema.safeParse(examCycleId).success) {
        return c.json({ error: "Invalid examCycleId UUID" }, 400);
      }
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }
      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      await db.transaction(async (tx) => {
        const validIds = json.orderedVariantIds.filter((vid): vid is string =>
          Boolean(vid),
        );
        if (validIds.length > 0) {
          const whenClauses = validIds.map(
            (vid, idx) => sql`WHEN ${vid}::uuid THEN ${(idx + 1) * 10}`,
          );
          await tx
            .update(schema.examCycleParserVariants)
            .set({
              priority: sql`CASE ${schema.examCycleParserVariants.id} ${sql.join(whenClauses, sql` `)} ELSE ${schema.examCycleParserVariants.priority} END`,
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(schema.examCycleParserVariants.examCycleId, examCycleId),
                inArray(schema.examCycleParserVariants.id, validIds),
              ),
            );
        }

        const [top] = await tx
          .select()
          .from(schema.examCycleParserVariants)
          .where(
            and(
              eq(schema.examCycleParserVariants.examCycleId, examCycleId),
              eq(schema.examCycleParserVariants.enabled, true),
            ),
          )
          .orderBy(schema.examCycleParserVariants.priority)
          .limit(1);
        if (top) {
          await tx
            .update(schema.examCycles)
            .set({
              activeParserProfileId: top.activeParserProfileId,
              updatedAt: new Date(),
            })
            .where(eq(schema.examCycles.id, examCycleId));
        }

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: "SUPER_ADMIN",
          action: "PARSER_VARIANT_REORDER",
          targetType: "exam_cycle",
          targetId: examCycleId,
          beforeJson: null,
          afterJson: { orderedVariantIds: json.orderedVariantIds },
          requestId,
        });
      });

      await invalidateParserProfileCache(examCycleId);
      return c.json({ ok: true });
    }),
  )
  .post(
    "/variants/:examCycleId/:variantKey/rollback",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: variantRollbackSchema })(async (c, { json }) => {
      const examCycleId = c.req.param("examCycleId") ?? "";
      const variantKey = c.req.param("variantKey") ?? "";
      if (!uuidParamSchema.safeParse(examCycleId).success || !variantKey) {
        return c.json({ error: "Invalid examCycleId or variantKey" }, 400);
      }
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }
      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      const rolledBack = await db.transaction(async (tx) => {
        const [profileRow] = await tx
          .select()
          .from(schema.parserProfiles)
          .where(
            and(
              eq(schema.parserProfiles.examCycleId, examCycleId),
              eq(schema.parserProfiles.variantKey, variantKey),
              eq(schema.parserProfiles.version, json.targetVersion),
            ),
          )
          .limit(1);
        if (!profileRow) return null;

        const [variant] = await tx
          .update(schema.examCycleParserVariants)
          .set({
            activeParserProfileId: profileRow.id,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(schema.examCycleParserVariants.examCycleId, examCycleId),
              eq(schema.examCycleParserVariants.variantKey, variantKey),
            ),
          )
          .returning();

        const [top] = await tx
          .select()
          .from(schema.examCycleParserVariants)
          .where(
            and(
              eq(schema.examCycleParserVariants.examCycleId, examCycleId),
              eq(schema.examCycleParserVariants.enabled, true),
            ),
          )
          .orderBy(schema.examCycleParserVariants.priority)
          .limit(1);
        if (top) {
          await tx
            .update(schema.examCycles)
            .set({
              activeParserProfileId: top.activeParserProfileId,
              updatedAt: new Date(),
            })
            .where(eq(schema.examCycles.id, examCycleId));
        }

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: "SUPER_ADMIN",
          action: "PARSER_VARIANT_ROLLBACK",
          targetType: "exam_cycle_parser_variant",
          targetId: variant?.id ?? examCycleId,
          beforeJson: { variantKey },
          afterJson: {
            variantKey,
            version: profileRow.version,
            profileId: profileRow.id,
          },
          requestId,
        });

        return { profile: profileRow, variant };
      });

      if (!rolledBack) {
        return c.json(
          { error: "Target parser version for this variant not found" },
          404,
        );
      }

      await invalidateParserProfileCache(examCycleId);
      return c.json(rolledBack);
    }),
  );
