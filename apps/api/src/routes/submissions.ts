import {
  candidateSubmissionFieldsSchema,
  fetchUrlSubmissionSchema,
  type Gender,
  type GenericCalcRequest,
  genericCalcRequestSchema,
  genericCalcResponseSchema,
  type HorizontalCategory,
  type PaperLanguage,
  type RegionCode,
  rollNumberLoginSchema,
  type SubmissionOutcome,
  type VerticalCategory,
} from "@repo/shared";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { defineHandler } from "hono/handler";
import { env } from "../env";
import { recordParseAttempt } from "../ingestion/failure-tracker";
import { fetchResponseSheetSafely, MAX_HTML_BYTES } from "../ingestion/fetcher";
import { evaluateQuarantine } from "../ingestion/quarantine";
import {
  calculateGenericScore,
  scoreParsedQuestions,
} from "../ingestion/scoring";
import { SsrfBlockedError } from "../ingestion/ssrf";
import { sha256Hex, storeUnstrippedCapture } from "../lib/capture-storage";
import { and, desc, eq, getDb, schema } from "../lib/db";
import { hashPasswordArgon2id, verifyPasswordArgon2id } from "../lib/password";
import { logger } from "../logger";
import { createScopedRateLimiter } from "../middleware/rate-limit";
import {
  extractMultiPartLinks,
  ParseFailureError,
  parseMultiPartResponseSheets,
} from "../parser/engine";
import { getActiveExamCycleContext } from "../parser/profile-cache";
import { routeAndParseWithVariants } from "../parser/router";

const submissionRateLimiter = createScopedRateLimiter({
  scope: "submissions",
  windowMs: 60_000,
  limit: 30,
});

const loginRateLimiter = createScopedRateLimiter({
  scope: "roll-login",
  windowMs: 60_000,
  limit: 20,
});

interface IngestionMeta {
  examCycleId: string;
  verticalCategory: VerticalCategory;
  horizontalCategory: HorizontalCategory;
  gender: Gender;
  regionCode?: RegionCode;
  paperLanguage: PaperLanguage;
  password?: string;
  extraFields: Record<string, unknown>;
  sourceType: "URL" | "HTML_UPLOAD";
  sourceUrl?: string;
  fileName?: string;
}

function parseDobToDate(rawDob: string): Date | null {
  const isoLike = Date.parse(rawDob);
  if (!Number.isNaN(isoLike)) return new Date(isoLike);
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(rawDob.trim());
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]) - 1;
    const year = Number(dmy[3]);
    const d = new Date(Date.UTC(year, month, day));
    if (!Number.isNaN(d.getTime())) return d;
  }
  return null;
}

function isAllowedHtmlFilename(filename: string): boolean {
  const lower = filename.toLowerCase();
  return lower.endsWith(".html") || lower.endsWith(".htm");
}

function getEffectiveAllowedHosts(
  cycleHosts: string[],
  profileHosts: string[],
): string[] {
  return [...new Set([...cycleHosts, ...profileHosts])];
}

async function ingestHtml(
  html: string,
  meta: IngestionMeta,
  additionalHtmlPages: string[] = [],
): Promise<
  | { ok: true; data: SubmissionOutcome }
  | { ok: false; status: 404 | 422; body: Record<string, unknown> }
> {
  const context = await getActiveExamCycleContext(meta.examCycleId);
  if (!context) {
    return {
      ok: false,
      status: 404,
      body: { error: "Exam cycle or active parser profile not found" },
    };
  }

  let parsed: ReturnType<typeof parseMultiPartResponseSheets>;
  let matchedProfileId = context.parserProfileId;
  let matchedProfileVersion = context.parserProfileVersion;
  let matchedProfile = context.profile;
  let matchedStrategyType = context.profile.strategyType;

  try {
    if (additionalHtmlPages.length > 0) {
      const routeTry = routeAndParseWithVariants({
        html,
        variants: context.variants,
        sourceUrl: meta.sourceUrl,
      });
      if (routeTry.winner) {
        matchedProfileId = routeTry.winner.profileId;
        matchedProfileVersion = routeTry.winner.version;
        matchedProfile = routeTry.winner.profile;
        matchedStrategyType = routeTry.winner.strategyType;
      }
      parsed = parseMultiPartResponseSheets(
        [html, ...additionalHtmlPages],
        matchedProfile,
      );
    } else {
      const routed = routeAndParseWithVariants({
        html,
        variants: context.variants,
        sourceUrl: meta.sourceUrl,
      });
      if (!routed.parsed || !routed.winner) {
        const firstErr = routed.diagnostics.find((d) => d.error)?.error;
        throw new ParseFailureError(
          firstErr ?? "No active parser variant matched this response sheet",
          routed.trace.filter((t) => t.status === "FAILED").map((t) => t.field),
        );
      }
      parsed = routed.parsed;
      matchedProfileId = routed.winner.profileId;
      matchedProfileVersion = routed.winner.version;
      matchedProfile = routed.winner.profile;
      matchedStrategyType = routed.winner.strategyType;
    }
  } catch (err) {
    const failStats = await recordParseAttempt({
      examCycleId: meta.examCycleId,
      failed: true,
      thresholdPct: context.parseFailureThresholdPct,
    });

    let captureStorageKey: string | null = null;
    if (failStats.shouldCapture) {
      const stored = await storeUnstrippedCapture({
        examCycleId: meta.examCycleId,
        html,
        reasonTag: "parse-failure",
        encryptionKeyBase64: env.CAPTURE_ENCRYPTION_KEY,
      });
      captureStorageKey = stored.storageKey;

      const db = getDb();
      if (db) {
        await db.insert(schema.quarantine).values({
          examCycleId: meta.examCycleId,
          reason: "PARSE_FAILURE_CAPTURE",
          details: {
            failureRatePct: failStats.failureRatePct,
            windowTotal: failStats.total,
            windowFailed: failStats.failed,
            failedFields:
              err instanceof ParseFailureError ? err.failedFields : [],
            sourceType: meta.sourceType,
            sourceUrl: meta.sourceUrl ?? null,
            fileName: meta.fileName ?? null,
          },
          rawHtmlStorageKey: captureStorageKey,
          rawPayload: {
            sourceType: meta.sourceType,
            sourceUrl: meta.sourceUrl ?? null,
            fileName: meta.fileName ?? null,
            meta: {
              verticalCategory: meta.verticalCategory,
              horizontalCategory: meta.horizontalCategory,
              gender: meta.gender,
              regionCode: meta.regionCode ?? null,
              paperLanguage: meta.paperLanguage,
              extraFields: meta.extraFields,
            },
          },
          status: "PENDING",
        });
      }

      logger.warn(
        {
          examCycleId: meta.examCycleId,
          failureRatePct: failStats.failureRatePct,
          captureStorageKey,
        },
        "Parse failure rate exceeded threshold; captured unstripped HTML privately",
      );
    }

    return {
      ok: false,
      status: 422,
      body: {
        error:
          err instanceof Error
            ? err.message
            : "Failed to parse response sheet HTML",
        code: err instanceof ParseFailureError ? err.code : "PARSE_FAILED",
        failedFields: err instanceof ParseFailureError ? err.failedFields : [],
        failureRatePct: failStats.failureRatePct,
        captureRecorded: Boolean(captureStorageKey),
      },
    };
  }

  await recordParseAttempt({
    examCycleId: meta.examCycleId,
    failed: false,
    thresholdPct: context.parseFailureThresholdPct,
  });

  const { score, subjectBreakdown } = scoreParsedQuestions(
    parsed.questions,
    context.markingScheme,
  );
  const rawHtmlSha256 = sha256Hex(html);
  const db = getDb();

  let existingAnswerDigest: string | null = null;
  if (db) {
    const [existing] = await db
      .select({ parsedPayload: schema.submissions.parsedPayload })
      .from(schema.submissions)
      .where(
        and(
          eq(schema.submissions.examCycleId, meta.examCycleId),
          eq(schema.submissions.rollNumber, parsed.metadata.rollNumber),
        ),
      )
      .orderBy(desc(schema.submissions.createdAt))
      .limit(1);

    const digest = existing?.parsedPayload?.answerDigestSha256;
    if (typeof digest === "string") {
      existingAnswerDigest = digest;
    }
  }

  const quarantineEval = evaluateQuarantine({
    html,
    parsed,
    profile: matchedProfile,
    markingScheme: context.markingScheme,
    score,
    existingAnswerDigest,
  });

  let rawHtmlStorageKey: string | null = null;
  if (quarantineEval.quarantined) {
    const stored = await storeUnstrippedCapture({
      examCycleId: meta.examCycleId,
      html,
      reasonTag: "quarantine",
      encryptionKeyBase64: env.CAPTURE_ENCRYPTION_KEY,
    });
    rawHtmlStorageKey = stored.storageKey;
  }

  let submissionId: string | null = null;
  let quarantineId: string | null = null;

  if (db) {
    const passwordHash = meta.password
      ? await hashPasswordArgon2id(meta.password)
      : null;

    await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(schema.submissions)
        .values({
          examCycleId: meta.examCycleId,
          rollNumber: parsed.metadata.rollNumber,
          passwordHash,
          candidateName: parsed.metadata.candidateName,
          dob: parseDobToDate(parsed.metadata.dob),
          examDate: parseDobToDate(parsed.metadata.examDate),
          examTime: parsed.metadata.examTime,
          shiftKey: `${parsed.metadata.examDate}|${parsed.metadata.examTime}`,
          venue: parsed.metadata.venue,
          examSubject: parsed.metadata.examSubject,
          verticalCategory: meta.verticalCategory,
          horizontalCategory: meta.horizontalCategory,
          gender: meta.gender,
          regionCode: meta.regionCode ?? null,
          paperLanguage: meta.paperLanguage,
          extraFields: meta.extraFields,
          sourceType: meta.sourceType,
          sourceUrl: meta.sourceUrl ?? null,
          rawHtmlStorageKey,
          rawHtmlSha256,
          parsedPayload: parsed as unknown as Record<string, unknown>,
          parserProfileId: matchedProfileId,
          matchedParserProfileId: matchedProfileId,
          matchedStrategyType,
          isQuarantined: quarantineEval.quarantined,
        })
        .returning({ id: schema.submissions.id });

      submissionId = inserted?.id ?? null;

      if (submissionId) {
        await tx.insert(schema.scoreSnapshots).values({
          submissionId,
          examCycleId: meta.examCycleId,
          version: 1,
          snapshotStage: "TENTATIVE",
          answerKeyVersion: 1,
          rawScore: score.rawScore,
          bonusMarks: score.bonusMarks,
          bonusIncludedInTotal: score.bonusIncludedInTotal,
          accuracyPct: score.accuracyPct,
          attemptedCount: score.attemptedCount,
          unattemptedCount: score.unattemptedCount,
          rightCount: score.rightCount,
          wrongCount: score.wrongCount,
          subjectBreakdown,
        });
      }

      if (quarantineEval.quarantined && quarantineEval.reasons[0]) {
        const [qRow] = await tx
          .insert(schema.quarantine)
          .values({
            examCycleId: meta.examCycleId,
            submissionId,
            rollNumber: parsed.metadata.rollNumber,
            reason: quarantineEval.reasons[0],
            details: {
              allReasons: quarantineEval.reasons,
              ...quarantineEval.details,
            },
            rawHtmlStorageKey,
            rawPayload: {
              metadata: parsed.metadata,
              parsed,
              score,
              subjectBreakdown,
            },
            status: "PENDING",
          })
          .returning({ id: schema.quarantine.id });
        quarantineId = qRow?.id ?? null;
      }
    });
  }

  return {
    ok: true,
    data: {
      submissionId,
      quarantineId,
      isQuarantined: quarantineEval.quarantined,
      quarantineReasons: quarantineEval.reasons,
      metadata: parsed.metadata,
      score,
      subjectBreakdown,
      parserProfileVersion: matchedProfileVersion,
    },
  };
}

export const submissionsRouter = new Hono()
  .post(
    "/generic-calculate",
    defineHandler({
      json: genericCalcRequestSchema,
      response: genericCalcResponseSchema,
    })((_c, { json }: { json: GenericCalcRequest }) =>
      calculateGenericScore(json),
    ),
  )
  .post(
    "/fetch-url",
    submissionRateLimiter,
    defineHandler({ json: fetchUrlSubmissionSchema })(async (c, { json }) => {
      const context = await getActiveExamCycleContext(json.examCycleId);
      if (!context) {
        return c.json(
          { error: "Exam cycle or active parser profile not found" },
          404,
        );
      }

      const allowedHosts = getEffectiveAllowedHosts(
        context.allowedHosts,
        context.profile.fetch.allowedHosts,
      );

      let fetched: Awaited<ReturnType<typeof fetchResponseSheetSafely>>;
      try {
        fetched = await fetchResponseSheetSafely({
          url: json.url,
          allowedHosts,
          timeoutMs: context.profile.fetch.timeoutMs,
          headers: context.profile.fetch.allowedHeaders,
          encoding: context.profile.fetch.encoding,
          retryCount: context.profile.fetch.retryCount,
          maxBytes: MAX_HTML_BYTES,
          devLoopbackHosts:
            env.NODE_ENV !== "production" ? env.DEV_ALLOWED_LOOPBACK_HOSTS : [],
        });
      } catch (err) {
        if (err instanceof SsrfBlockedError) {
          return c.json({ error: err.message, code: err.code }, 403);
        }
        return c.json(
          {
            error:
              err instanceof Error
                ? err.message
                : "Failed to fetch response sheet URL",
          },
          502,
        );
      }

      // Auto-fetch sibling multi-part pages (e.g. Eduquity PART-A..PART-D = 100 Qs total)
      const siblingUrls = extractMultiPartLinks(
        fetched.html,
        context.profile,
        fetched.finalUrl,
      );
      const additionalHtmlPages: string[] = [];
      for (const siblingUrl of siblingUrls) {
        try {
          const siblingFetched = await fetchResponseSheetSafely({
            url: siblingUrl,
            allowedHosts,
            timeoutMs: context.profile.fetch.timeoutMs,
            headers: context.profile.fetch.allowedHeaders,
            encoding: context.profile.fetch.encoding,
            retryCount: context.profile.fetch.retryCount,
            maxBytes: MAX_HTML_BYTES,
            devLoopbackHosts:
              env.NODE_ENV !== "production"
                ? env.DEV_ALLOWED_LOOPBACK_HOSTS
                : [],
          });
          additionalHtmlPages.push(siblingFetched.html);
        } catch (err) {
          if (err instanceof SsrfBlockedError) {
            return c.json({ error: err.message, code: err.code }, 403);
          }
          logger.warn(
            {
              err,
              examCycleId: json.examCycleId,
              siblingUrl,
            },
            "Failed to fetch multi-part sibling response sheet page",
          );
        }
      }

      const outcome = await ingestHtml(
        fetched.html,
        {
          examCycleId: json.examCycleId,
          verticalCategory: json.verticalCategory,
          horizontalCategory: json.horizontalCategory,
          gender: json.gender,
          regionCode: json.regionCode,
          paperLanguage: json.paperLanguage,
          password: json.password,
          extraFields: json.extraFields,
          sourceType: "URL",
          sourceUrl: fetched.finalUrl,
        },
        additionalHtmlPages,
      );

      if (!outcome.ok) {
        return c.json(outcome.body, outcome.status);
      }
      return c.json(outcome.data, outcome.data.isQuarantined ? 202 : 201);
    }),
  )
  .post(
    "/upload",
    submissionRateLimiter,
    bodyLimit({
      maxSize: MAX_HTML_BYTES,
      onError: (c) =>
        c.json({ error: "Uploaded HTML file exceeds 2 MB limit" }, 413),
    }),
    async (c) => {
      const formData = await c.req.formData();
      const file = formData.get("file");
      if (!(file instanceof File)) {
        return c.json({ error: "Missing .html file field" }, 400);
      }
      if (!isAllowedHtmlFilename(file.name)) {
        return c.json({ error: "Only .html and .htm files are allowed" }, 400);
      }
      if (file.size > MAX_HTML_BYTES) {
        return c.json({ error: "Uploaded HTML file exceeds 2 MB limit" }, 413);
      }

      let extraFields: Record<string, unknown> = {};
      const rawExtra = formData.get("extraFields");
      if (typeof rawExtra === "string" && rawExtra.trim().length > 0) {
        try {
          const parsedExtra: unknown = JSON.parse(rawExtra);
          if (
            typeof parsedExtra === "object" &&
            parsedExtra !== null &&
            !Array.isArray(parsedExtra)
          ) {
            extraFields = parsedExtra as Record<string, unknown>;
          }
        } catch {
          return c.json({ error: "Invalid JSON in extraFields" }, 400);
        }
      }

      const fieldsCheck = candidateSubmissionFieldsSchema.safeParse({
        examCycleId: formData.get("examCycleId"),
        verticalCategory: formData.get("verticalCategory"),
        horizontalCategory: formData.get("horizontalCategory") ?? "NONE",
        gender: formData.get("gender") ?? "NONE",
        regionCode: formData.get("regionCode") || undefined,
        paperLanguage: formData.get("paperLanguage") ?? "EN",
        password: formData.get("password") || undefined,
        extraFields,
      });

      if (!fieldsCheck.success) {
        return c.json(
          {
            error: "Validation failed",
            issues: fieldsCheck.error.issues.map((issue) => ({
              path: issue.path.join("."),
              message: issue.message,
            })),
          },
          400,
        );
      }

      const html = await file.text();
      const outcome = await ingestHtml(html, {
        ...fieldsCheck.data,
        sourceType: "HTML_UPLOAD",
        fileName: file.name,
      });

      if (!outcome.ok) {
        return c.json(outcome.body, outcome.status);
      }
      return c.json(outcome.data, outcome.data.isQuarantined ? 202 : 201);
    },
  )
  .post(
    "/login",
    loginRateLimiter,
    defineHandler({ json: rollNumberLoginSchema })(async (c, { json }) => {
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const [submission] = await db
        .select({
          id: schema.submissions.id,
          examCycleId: schema.submissions.examCycleId,
          rollNumber: schema.submissions.rollNumber,
          passwordHash: schema.submissions.passwordHash,
          candidateName: schema.submissions.candidateName,
          shiftKey: schema.submissions.shiftKey,
          verticalCategory: schema.submissions.verticalCategory,
          horizontalCategory: schema.submissions.horizontalCategory,
          isQuarantined: schema.submissions.isQuarantined,
          createdAt: schema.submissions.createdAt,
        })
        .from(schema.submissions)
        .where(
          and(
            eq(schema.submissions.examCycleId, json.examCycleId),
            eq(schema.submissions.rollNumber, json.rollNumber),
          ),
        )
        .orderBy(desc(schema.submissions.createdAt))
        .limit(1);

      if (!submission) {
        return c.json({ error: "Submission not found" }, 404);
      }

      if (submission.passwordHash) {
        if (!json.password) {
          return c.json({ error: "Password required" }, 401);
        }
        const valid = await verifyPasswordArgon2id(
          json.password,
          submission.passwordHash,
        );
        if (!valid) {
          return c.json({ error: "Invalid credentials" }, 401);
        }
      }

      // Never return passwordHash or raw HTML in API payloads.
      const { passwordHash: _omitted, ...publicRecord } = submission;
      return c.json({ submission: publicRecord }, 200);
    }),
  );
