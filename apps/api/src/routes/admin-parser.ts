import {
  type ParserFixtureCase,
  type ParserProfileConfig,
  parserPublishSchema,
  parserRegressionRequestSchema,
  parserRollbackSchema,
  parserSandboxRequestSchema,
} from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import { z } from "zod";
import { env } from "../env";
import { readUnstrippedCapture, sha256Hex } from "../lib/capture-storage";
import { and, desc, eq, getDb, schema } from "../lib/db";
import {
  type AuthVariables,
  getAuthUser,
  requireRole,
} from "../middleware/rbac";
import { ParseFailureError, parseResponseSheetHtml } from "../parser/engine";
import { invalidateParserProfileCache } from "../parser/profile-cache";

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
      const parsed = parseResponseSheetHtml(fixture.html, profile);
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
        const parsed = parseResponseSheetHtml(json.html, json.profile);
        return c.json({
          ok: true,
          metadata: parsed.metadata,
          questionCount: parsed.questions.length,
          declaredChecksum: parsed.declaredChecksum,
          answerDigestSha256: parsed.answerDigestSha256,
          sampleQuestions: parsed.questions.slice(0, 10),
        });
      } catch (err) {
        if (err instanceof ParseFailureError) {
          return c.json(
            {
              ok: false,
              code: err.code,
              error: err.message,
              failedFields: err.failedFields,
            },
            422,
          );
        }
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
    "/regression",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    defineHandler({ json: parserRegressionRequestSchema })((c, { json }) => {
      const suite = runParserFixtureSuite(json.profile, json.fixtures);
      return c.json(suite, suite.allPassed ? 200 : 422);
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
