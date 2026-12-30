import {
  parserAssignSchema,
  parserPublishSchema,
  parserRegressionRequestSchema,
  parserRollbackSchema,
  parserRouterTestRequestSchema,
  parserSandboxRequestSchema,
  parserSkeletonRequestSchema,
  parserTestFetchRequestSchema,
} from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import { env } from "../../../env";
import { fetchResponseSheetSafely } from "../../../ingestion/fetch/fetcher";
import { SsrfBlockedError } from "../../../ingestion/fetch/ssrf";
import { sha256Hex } from "../../../lib/storage/capture-storage";
import { and, desc, eq, getDb, schema } from "../../../lib/infra/db";
import { getRuntimeSettings } from "../../../lib/settings/runtime-settings";
import {
  type AuthVariables,
  getAuthUser,
  requireRole,
} from "../../../middleware/rbac";
import {
  getActiveExamCycleContext,
  invalidateParserProfileCache,
} from "../../../parser/profile-cache";
import { routeAndParseWithVariants } from "../../../parser/router";
import { generateDomSkeleton } from "../../../parser/skeleton";
import { dispatchTraceStrategy } from "../../../parser/strategies/registry";
import { uuidParamSchema } from "../../shared/params";
import { runParserFixtureSuite } from "./fixture-suite";

export const adminParserVersionsAndSandboxRouter = new Hono<{
  Variables: AuthVariables;
}>()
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
  );
