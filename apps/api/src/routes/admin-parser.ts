import {
  cloneGlobalTemplateSchema,
  createGlobalTemplateSchema,
  type ParserFixtureCase,
  type ParserProfileConfig,
  parserAssignSchema,
  parserPublishSchema,
  parserRegressionRequestSchema,
  parserRollbackSchema,
  parserRouterTestRequestSchema,
  parserSandboxRequestSchema,
  parserSkeletonRequestSchema,
  parserTestFetchRequestSchema,
  updateGlobalTemplateSchema,
  variantReorderSchema,
  variantRollbackSchema,
  variantUpdateSchema,
} from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import { z } from "zod";
import { env } from "../env";
import { fetchResponseSheetSafely } from "../ingestion/fetcher";
import { SsrfBlockedError } from "../ingestion/ssrf";
import { readUnstrippedCapture, sha256Hex } from "../lib/capture-storage";
import { and, desc, eq, getDb, inArray, schema, sql } from "../lib/db";
import { getRuntimeSettings } from "../lib/runtime-settings";
import {
  type AuthVariables,
  getAuthUser,
  requireRole,
} from "../middleware/rbac";
import { BUILTIN_PARSER_PRESETS } from "../parser/presets";
import {
  getActiveExamCycleContext,
  invalidateParserProfileCache,
} from "../parser/profile-cache";
import { routeAndParseWithVariants } from "../parser/router";
import { generateDomSkeleton } from "../parser/skeleton";
import {
  dispatchParseStrategy,
  dispatchTraceStrategy,
} from "../parser/strategies/registry";

export interface FixtureResult {
  id: string;
  passed: boolean;
  questionCount: number;
  expectedQuestionCount: number;
  rollNumber: string | null;
  candidateName: string | null;
  error: string | null;
}

export function runParserFixtureSuite(
  profile: ParserProfileConfig,
  fixtures: ParserFixtureCase[],
): {
  passCount: number;
  totalCount: number;
  allPassed: boolean;
  results: FixtureResult[];
} {
  const results: FixtureResult[] = fixtures.map((fixture) => {
    try {
      const parsed = dispatchParseStrategy(fixture.html, profile);
      const countOk = parsed.questions.length === fixture.expectedQuestionCount;
      const rollOk =
        !fixture.expectedRollNumber ||
        parsed.metadata.rollNumber === fixture.expectedRollNumber;
      const nameOk =
        !fixture.expectedCandidateName ||
        parsed.metadata.candidateName === fixture.expectedCandidateName;
      const passed = countOk && rollOk && nameOk;

      const mismatchReasons: string[] = [];
      if (!countOk) {
        mismatchReasons.push(
          `Expected ${fixture.expectedQuestionCount} questions, got ${parsed.questions.length}`,
        );
      }
      if (!rollOk) {
        mismatchReasons.push(
          `Expected rollNumber "${fixture.expectedRollNumber}", got "${parsed.metadata.rollNumber}"`,
        );
      }
      if (!nameOk) {
        mismatchReasons.push(
          `Expected candidateName "${fixture.expectedCandidateName}", got "${parsed.metadata.candidateName}"`,
        );
      }

      return {
        id: fixture.id,
        passed,
        questionCount: parsed.questions.length,
        expectedQuestionCount: fixture.expectedQuestionCount,
        rollNumber: parsed.metadata.rollNumber,
        candidateName: parsed.metadata.candidateName,
        error: mismatchReasons.length > 0 ? mismatchReasons.join("; ") : null,
      };
    } catch (err) {
      return {
        id: fixture.id,
        passed: false,
        questionCount: 0,
        expectedQuestionCount: fixture.expectedQuestionCount,
        rollNumber: null,
        candidateName: null,
        error: err instanceof Error ? err.message : "Parse error",
      };
    }
  });

  const passCount = results.filter((r) => r.passed).length;
  const totalCount = results.length;
  return {
    passCount,
    totalCount,
    allPassed: passCount === totalCount && totalCount > 0,
    results,
  };
}

const uuidParamSchema = z.uuid();

export const adminParserRouter = new Hono<{ Variables: AuthVariables }>()
  .get("/presets", requireRole("SUPER_ADMIN", "KEY_MODERATOR"), (c) =>
    c.json({ presets: BUILTIN_PARSER_PRESETS }),
  )
  .get(
    "/versions/:examCycleId/:versionId",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    async (c) => {
      const examCycleId = c.req.param("examCycleId");
      const versionId = c.req.param("versionId");
      if (
        !uuidParamSchema.safeParse(examCycleId).success ||
        !uuidParamSchema.safeParse(versionId).success
      ) {
        return c.json({ error: "Invalid UUID parameter" }, 400);
      }
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }
      const [row] = await db
        .select()
        .from(schema.parserProfiles)
        .where(
          and(
            eq(schema.parserProfiles.examCycleId, examCycleId),
            eq(schema.parserProfiles.id, versionId),
          ),
        )
        .limit(1);
      if (!row) {
        return c.json({ error: "Parser profile version not found" }, 404);
      }
      return c.json({ profile: row });
    },
  )
  .post(
    "/fetch-test",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    defineHandler({ json: parserTestFetchRequestSchema })(
      async (c, { json }) => {
        const start = performance.now();
        try {
          const { maxHtmlBytes } = await getRuntimeSettings();
          const result = await fetchResponseSheetSafely({
            url: json.url,
            allowedHosts: json.fetch.allowedHosts,
            timeoutMs: json.fetch.timeoutMs,
            headers: json.fetch.allowedHeaders,
            encoding: json.fetch.encoding,
            retryCount: json.fetch.retryCount,
            maxBytes: maxHtmlBytes,
            devLoopbackHosts:
              env.NODE_ENV !== "production"
                ? env.DEV_ALLOWED_LOOPBACK_HOSTS
                : [],
          });
          return c.json({
            ok: true,
            status: 200,
            finalUrl: result.finalUrl,
            byteLength: result.byteLength,
            contentType: result.contentType,
            durationMs: Math.round((performance.now() - start) * 100) / 100,
            html: result.html,
          });
        } catch (err) {
          if (err instanceof SsrfBlockedError) {
            return c.json(
              {
                ok: false,
                error: err.message,
                code: err.code,
                durationMs: Math.round((performance.now() - start) * 100) / 100,
              },
              403,
            );
          }
          return c.json(
            {
              ok: false,
              error:
                err instanceof Error ? err.message : "Failed to fetch live URL",
              durationMs: Math.round((performance.now() - start) * 100) / 100,
            },
            502,
          );
        }
      },
    ),
  )
  .get(
    "/versions/:examCycleId",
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

      const versions = await db
        .select({
          id: schema.parserProfiles.id,
          examCycleId: schema.parserProfiles.examCycleId,
          version: schema.parserProfiles.version,
          strategyType: schema.parserProfiles.strategyType,
          variantKey: schema.parserProfiles.variantKey,
          checksum: schema.parserProfiles.checksum,
          fixturePassCount: schema.parserProfiles.fixturePassCount,
          fixtureTotalCount: schema.parserProfiles.fixtureTotalCount,
          notes: schema.parserProfiles.notes,
          createdBy: schema.parserProfiles.createdBy,
          createdAt: schema.parserProfiles.createdAt,
        })
        .from(schema.parserProfiles)
        .where(eq(schema.parserProfiles.examCycleId, examCycleId))
        .orderBy(desc(schema.parserProfiles.version));

      return c.json({ examCycleId, versions });
    },
  )
  .post(
    "/sandbox",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    defineHandler({ json: parserSandboxRequestSchema })((c, { json }) => {
      try {
        const traced = dispatchTraceStrategy(json.html, json.profile);
        if (!traced.parsed) {
          return c.json(
            {
              ok: false,
              code: traced.code ?? "PARSE_FAILED",
              error: traced.error ?? "Parser sandbox error",
              failedFields: traced.failedFields ?? [],
              trace: traced.trace,
              durationMs: traced.durationMs,
              ...(traced.partialQuestions
                ? {
                    questionCount: traced.partialQuestions.length,
                    sampleQuestions: traced.partialQuestions,
                    metadata: traced.partialMetadata,
                    watermarkRollHint: traced.watermarkRollHint ?? null,
                  }
                : {}),
            },
            422,
          );
        }

        const parsed = traced.parsed;
        return c.json({
          ok: true,
          metadata: parsed.metadata,
          questionCount: parsed.questions.length,
          declaredChecksum: parsed.declaredChecksum,
          answerDigestSha256: parsed.answerDigestSha256,
          warnings: parsed.warnings ?? [],
          sampleQuestions: parsed.questions,
          trace: traced.trace,
          durationMs: traced.durationMs,
        });
      } catch (err) {
        return c.json(
          {
            ok: false,
            error: err instanceof Error ? err.message : "Parser sandbox error",
          },
          400,
        );
      }
    }),
  )
  .post(
    "/skeleton",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    defineHandler({ json: parserSkeletonRequestSchema })((c, { json }) => {
      const result = generateDomSkeleton(json.html, {
        maxLines: json.maxLines,
        collapseRepeats: json.collapseRepeats,
      });
      return c.json(result);
    }),
  )
  .post(
    "/regression",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    defineHandler({ json: parserRegressionRequestSchema })((c, { json }) => {
      const suite = runParserFixtureSuite(json.profile, json.fixtures);
      return c.json(suite, suite.allPassed ? 200 : 422);
    }),
  )
  .post(
    "/router-test",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    defineHandler({ json: parserRouterTestRequestSchema })(
      async (c, { json }) => {
        const context = await getActiveExamCycleContext(json.examCycleId);
        if (!context) {
          return c.json(
            { error: "Exam cycle or active parser variants not found" },
            404,
          );
        }
        const routed = routeAndParseWithVariants({
          html: json.html,
          variants: context.variants,
          sourceUrl: json.sourceUrl,
        });
        return c.json({
          ok: Boolean(routed.parsed && routed.winner),
          winner: routed.winner
            ? {
                variantId: routed.winner.variantId,
                profileId: routed.winner.profileId,
                version: routed.winner.version,
                variantKey: routed.winner.variantKey,
                label: routed.winner.label,
                strategyType: routed.winner.strategyType,
              }
            : null,
          diagnostics: routed.diagnostics,
          totalDurationMs: routed.totalDurationMs,
          questionCount: routed.parsed?.questions.length ?? 0,
          metadata: routed.parsed?.metadata ?? null,
          trace: routed.trace,
        });
      },
    ),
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
  )
  .post(
    "/publish",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: parserPublishSchema })(async (c, { json }) => {
      // Hard publish gate: minimum 5 HTML fixtures and 100% pass required.
      if (json.fixtures.length < 5) {
        return c.json(
          {
            error:
              "Publish blocked: at least 5 regression HTML fixtures are required",
            code: "INSUFFICIENT_FIXTURES",
            fixtureTotalCount: json.fixtures.length,
          },
          400,
        );
      }

      const suite = runParserFixtureSuite(json.profile, json.fixtures);
      if (!suite.allPassed) {
        return c.json(
          {
            error:
              "Publish blocked: all regression HTML fixtures must pass before publishing",
            code: "FIXTURE_REGRESSION_FAILED",
            fixturePassCount: suite.passCount,
            fixtureTotalCount: suite.totalCount,
            results: suite.results,
          },
          422,
        );
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;
      const checksum = sha256Hex(JSON.stringify(json.profile));

      const published = await db.transaction(async (tx) => {
        const [cycle] = await tx
          .select()
          .from(schema.examCycles)
          .where(eq(schema.examCycles.id, json.examCycleId))
          .limit(1);
        if (!cycle) return null;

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
            strategyType: json.profile.strategyType,
            variantKey: json.variantKey,
            priority: json.priority ?? 100,
            isGlobalTemplate: false,
            fingerprint: json.profile.fingerprint ?? {
              hostPatterns: [],
              requiredSelectors: [],
              forbiddenSelectors: [],
              textMarkers: [],
            },
            profileJson: json.profile,
            checksum,
            fixturePassCount: suite.passCount,
            fixtureTotalCount: suite.totalCount,
            notes: json.notes ?? null,
            createdBy: actor.id,
          })
          .returning();

        if (!inserted) return null;

        await tx
          .update(schema.examCycles)
          .set({
            activeParserProfileId: inserted.id,
            updatedAt: new Date(),
          })
          .where(eq(schema.examCycles.id, json.examCycleId));

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: "SUPER_ADMIN",
          action: "PARSER_PROFILE_PUBLISH",
          targetType: "exam_cycle",
          targetId: json.examCycleId,
          beforeJson: {
            activeParserProfileId: cycle.activeParserProfileId,
          },
          afterJson: {
            activeParserProfileId: inserted.id,
            version: inserted.version,
            checksum,
            fixturePassCount: suite.passCount,
            fixtureTotalCount: suite.totalCount,
          },
          requestId,
        });

        return inserted;
      });

      if (!published) {
        return c.json({ error: "Exam cycle not found" }, 404);
      }

      await invalidateParserProfileCache(json.examCycleId);
      return c.json(
        {
          parserProfile: published,
          regression: suite,
        },
        201,
      );
    }),
  )
  .post(
    "/assign",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: parserAssignSchema })(async (c, { json }) => {
      if (json.source === "cycle" && json.sourceId === json.examCycleId) {
        return c.json(
          { error: "Source and target exam cycle must be different" },
          400,
        );
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      const assigned = await db.transaction(async (tx) => {
        const [cycle] = await tx
          .select()
          .from(schema.examCycles)
          .where(eq(schema.examCycles.id, json.examCycleId))
          .limit(1);
        if (!cycle) return { error: "Exam cycle not found" as const };

        let targetRow: typeof schema.parserProfiles.$inferSelect | undefined;
        let reused = false;

        if (json.source === "version") {
          const [existing] = await tx
            .select()
            .from(schema.parserProfiles)
            .where(
              and(
                eq(schema.parserProfiles.id, json.sourceId),
                eq(schema.parserProfiles.examCycleId, json.examCycleId),
                eq(schema.parserProfiles.isGlobalTemplate, false),
              ),
            )
            .limit(1);
          if (!existing) {
            return {
              error: "Parser version not found for this exam cycle" as const,
            };
          }
          targetRow = existing;
        } else {
          let sourceProfile:
            | typeof schema.parserProfiles.$inferSelect
            | undefined;
          let noteLabel = "";

          if (json.source === "template") {
            const [tpl] = await tx
              .select()
              .from(schema.parserProfiles)
              .where(
                and(
                  eq(schema.parserProfiles.id, json.sourceId),
                  eq(schema.parserProfiles.isGlobalTemplate, true),
                ),
              )
              .limit(1);
            sourceProfile = tpl;
            if (tpl) {
              noteLabel = `Assigned from global template "${tpl.variantKey}"`;
            }
          } else {
            const [srcCycle] = await tx
              .select()
              .from(schema.examCycles)
              .where(eq(schema.examCycles.id, json.sourceId))
              .limit(1);
            if (srcCycle?.activeParserProfileId) {
              const [srcProfile] = await tx
                .select()
                .from(schema.parserProfiles)
                .where(
                  eq(schema.parserProfiles.id, srcCycle.activeParserProfileId),
                )
                .limit(1);
              sourceProfile = srcProfile;
              if (srcProfile) {
                noteLabel = `Assigned from cycle "${srcCycle.name}" (v${srcProfile.version})`;
              }
            }
          }

          if (!sourceProfile) {
            return {
              error:
                json.source === "template"
                  ? ("Global parser template not found" as const)
                  : ("Source cycle active parser profile not found" as const),
            };
          }

          const [existingMatch] = await tx
            .select()
            .from(schema.parserProfiles)
            .where(
              and(
                eq(schema.parserProfiles.examCycleId, json.examCycleId),
                eq(schema.parserProfiles.isGlobalTemplate, false),
                eq(schema.parserProfiles.checksum, sourceProfile.checksum),
                eq(schema.parserProfiles.variantKey, sourceProfile.variantKey),
              ),
            )
            .orderBy(desc(schema.parserProfiles.version))
            .limit(1);

          if (existingMatch) {
            targetRow = existingMatch;
            reused = true;
          } else {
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
                strategyType: sourceProfile.strategyType,
                variantKey: sourceProfile.variantKey,
                priority: sourceProfile.priority,
                isGlobalTemplate: false,
                fingerprint: sourceProfile.fingerprint,
                profileJson: sourceProfile.profileJson,
                checksum: sourceProfile.checksum,
                fixturePassCount: sourceProfile.fixturePassCount,
                fixtureTotalCount: sourceProfile.fixtureTotalCount,
                notes: json.notes?.trim() || noteLabel || null,
                createdBy: actor.id,
              })
              .returning();
            if (!inserted) {
              return { error: "Failed to insert parser profile" as const };
            }
            targetRow = inserted;
          }
        }

        const cycleHostSet = new Set(
          cycle.allowedHosts.map((h) => h.trim().toLowerCase()),
        );
        const profileHosts = Array.isArray(
          (targetRow.profileJson as { fetch?: { allowedHosts?: unknown } })
            ?.fetch?.allowedHosts,
        )
          ? (
              targetRow.profileJson as {
                fetch: { allowedHosts: string[] };
              }
            ).fetch.allowedHosts
          : [];
        const missingAllowedHosts = profileHosts.filter(
          (h) => !cycleHostSet.has(h.trim().toLowerCase()),
        );

        await tx
          .update(schema.examCycles)
          .set({
            activeParserProfileId: targetRow.id,
            updatedAt: new Date(),
          })
          .where(eq(schema.examCycles.id, json.examCycleId));

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: "SUPER_ADMIN",
          action: "PARSER_PROFILE_ASSIGN",
          targetType: "exam_cycle",
          targetId: json.examCycleId,
          beforeJson: {
            activeParserProfileId: cycle.activeParserProfileId,
          },
          afterJson: {
            activeParserProfileId: targetRow.id,
            version: targetRow.version,
            strategyType: targetRow.strategyType,
            variantKey: targetRow.variantKey,
            source: json.source,
            sourceId: json.sourceId,
            reused,
          },
          requestId,
        });

        return {
          parserProfile: targetRow,
          reused,
          missingAllowedHosts,
        };
      });

      if ("error" in assigned) {
        return c.json({ error: assigned.error }, 404);
      }

      await invalidateParserProfileCache(json.examCycleId);
      return c.json({
        parserProfile: assigned.parserProfile,
        reused: assigned.reused,
        missingAllowedHosts: assigned.missingAllowedHosts,
      });
    }),
  )
  .post(
    "/rollback",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: parserRollbackSchema })(async (c, { json }) => {
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      const target = await db.transaction(async (tx) => {
        const [cycle] = await tx
          .select()
          .from(schema.examCycles)
          .where(eq(schema.examCycles.id, json.examCycleId))
          .limit(1);
        if (!cycle) return null;

        const [profileRow] = await tx
          .select()
          .from(schema.parserProfiles)
          .where(
            and(
              eq(schema.parserProfiles.examCycleId, json.examCycleId),
              eq(schema.parserProfiles.version, json.targetVersion),
            ),
          )
          .limit(1);
        if (!profileRow) return null;

        await tx
          .update(schema.examCycles)
          .set({
            activeParserProfileId: profileRow.id,
            updatedAt: new Date(),
          })
          .where(eq(schema.examCycles.id, json.examCycleId));

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: "SUPER_ADMIN",
          action: "PARSER_PROFILE_ROLLBACK",
          targetType: "exam_cycle",
          targetId: json.examCycleId,
          beforeJson: {
            activeParserProfileId: cycle.activeParserProfileId,
          },
          afterJson: {
            activeParserProfileId: profileRow.id,
            version: profileRow.version,
          },
          requestId,
        });

        return profileRow;
      });

      if (!target) {
        return c.json(
          { error: "Exam cycle or target parser profile version not found" },
          404,
        );
      }

      await invalidateParserProfileCache(json.examCycleId);
      return c.json({ parserProfile: target });
    }),
  )
  .get(
    "/failed-captures",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    async (c) => {
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const examCycleId = c.req.query("examCycleId");
      const captures = examCycleId
        ? await db
            .select()
            .from(schema.quarantine)
            .where(
              and(
                eq(schema.quarantine.examCycleId, examCycleId),
                eq(schema.quarantine.reason, "PARSE_FAILURE_CAPTURE"),
              ),
            )
            .orderBy(desc(schema.quarantine.createdAt))
            .limit(100)
        : await db
            .select()
            .from(schema.quarantine)
            .where(eq(schema.quarantine.reason, "PARSE_FAILURE_CAPTURE"))
            .orderBy(desc(schema.quarantine.createdAt))
            .limit(100);

      return c.json({ captures });
    },
  )
  .get(
    "/failed-captures/:quarantineId/html",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    async (c) => {
      const quarantineId = c.req.param("quarantineId");
      if (!uuidParamSchema.safeParse(quarantineId).success) {
        return c.json({ error: "Invalid quarantineId UUID" }, 400);
      }
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const [row] = await db
        .select()
        .from(schema.quarantine)
        .where(eq(schema.quarantine.id, quarantineId))
        .limit(1);

      if (!row?.rawHtmlStorageKey) {
        return c.json({ error: "Captured HTML not found" }, 404);
      }

      const html = await readUnstrippedCapture({
        storageKey: row.rawHtmlStorageKey,
        encryptionKeyBase64: env.CAPTURE_ENCRYPTION_KEY,
      });

      const safeFilename = `capture-${row.id.replace(/[^a-zA-Z0-9_-]/g, "")}.html`;
      return new Response(html, {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "X-Content-Type-Options": "nosniff",
          "Content-Disposition": `attachment; filename="${safeFilename}"`,
          "Cache-Control": "no-store",
        },
      });
    },
  );
