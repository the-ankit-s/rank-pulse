import {
  candidateSubmissionFieldsSchema,
  fetchUrlSubmissionSchema,
  finalKeyRefreshRequestSchema,
  type Gender,
  type GenericCalcRequest,
  genericCalcRequestSchema,
  type HorizontalCategory,
  isRegionCodeValidForType,
  type PaperLanguage,
  profileChangeRequestInputSchema,
  type RegionCode,
  rollNumberLoginSchema,
  type SubmissionOutcome,
  type VerticalCategory,
} from "@repo/shared";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { defineHandler } from "hono/handler";
import { z } from "zod";
import { env } from "../env";
import { recordParseAttempt } from "../ingestion/failure-tracker";
import {
  enqueueUrlFetchJob,
  getFetchJobStatus,
  persistParsedSubmission,
} from "../ingestion/fetch-worker";
import { calculateGenericScore } from "../ingestion/scoring";
import { SsrfBlockedError, validateOutboundUrl } from "../ingestion/ssrf";
import { verifySubmissionOwnerToken } from "../lib/candidate-key";
import { sha256Hex, storeUnstrippedCapture } from "../lib/capture-storage";
import { and, desc, eq, getDb, schema, sql } from "../lib/db";
import {
  evaluateProfileChangeAutoApproval,
  profileDetailsDiffer,
  shiftSubmissionHistogramBucket,
} from "../lib/histogram-shift";
import { runWithIdempotency } from "../lib/idempotency";
import { hashPasswordArgon2id, verifyPasswordArgon2id } from "../lib/password";
import { getRuntimeSettings } from "../lib/runtime-settings";
import {
  CACHE_INVALIDATION_CHANNELS,
  publishCacheInvalidation,
} from "../lib/storage";
import { logger } from "../logger";
import { createScopedRateLimiter } from "../middleware/rate-limit";
import {
  ParseFailureError,
  parseMultiPartResponseSheets,
  parseResponseSheetHtmlWithTrace,
} from "../parser/engine";
import { getActiveExamCycleContext } from "../parser/profile-cache";
import { dispatchParseStrategy } from "../parser/strategies/registry";

const uuidParamSchema = z.uuid();
const submissionRateLimiter = createScopedRateLimiter({
  scope: "submissions",
  windowMs: 60_000,
  limit: async () => (await getRuntimeSettings()).rateLimitSubmissionsPerMin,
});

const jobPollRateLimiter = createScopedRateLimiter({
  scope: "fetch-job-poll",
  windowMs: 60_000,
  limit: async () => (await getRuntimeSettings()).rateLimitJobPollPerMin,
});

const loginRateLimiter = createScopedRateLimiter({
  scope: "roll-login",
  windowMs: 60_000,
  limit: async () => (await getRuntimeSettings()).rateLimitRollLoginPerMin,
});

const profileChangeRateLimiter = createScopedRateLimiter({
  scope: "profile-change-request",
  windowMs: 60_000,
  limit: async () => (await getRuntimeSettings()).rateLimitProfileChangePerMin,
});

const refreshFinalKeyCooldown = new Map<string, number>();
const HARD_UPLOAD_BODY_CEILING_BYTES = 12 * 1024 * 1024; // Outer DoS ceiling; runtime_settings.maxHtmlBytes enforces live cap (0.5–10 MB).
const REFRESH_COOLDOWN_MS = 15 * 60_000; // 1 refresh per 15 min per submission

function formatBytesMb(bytes: number): string {
  const mb = Math.round((bytes / (1024 * 1024)) * 10) / 10;
  return `${mb} MB`;
}

interface IngestionMeta {
  examCycleId: string;
  verticalCategory: VerticalCategory;
  horizontalCategory: HorizontalCategory;
  gender: Gender;
  regionCode: RegionCode;
  paperLanguage: PaperLanguage;
  password?: string;
  extraFields: Record<string, unknown>;
  sourceType: "URL" | "HTML_UPLOAD";
  sourceUrl?: string;
  fileName?: string;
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
  const matchedProfileId = context.parserProfileId;
  const matchedProfileVersion = context.parserProfileVersion;
  const matchedProfile = context.profile;

  try {
    // Strictly execute only the single admin-assigned parser profile for this exam cycle.
    parsed =
      additionalHtmlPages.length > 0
        ? parseMultiPartResponseSheets(
            [html, ...additionalHtmlPages],
            matchedProfile,
          )
        : dispatchParseStrategy(html, matchedProfile);
  } catch (err) {
    const failStats = await recordParseAttempt({
      examCycleId: meta.examCycleId,
      failed: true,
      thresholdPct: context.parseFailureThresholdPct,
    });

    let captureStorageKey: string | null = null;
    if (failStats.shouldCapture) {
      const fullRawHtml =
        additionalHtmlPages.length > 0
          ? [html, ...additionalHtmlPages].join("\n")
          : html;
      const stored = await storeUnstrippedCapture({
        examCycleId: meta.examCycleId,
        html: fullRawHtml,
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

    const isPartialEduquityPart =
      additionalHtmlPages.length === 0 &&
      err instanceof ParseFailureError &&
      err.failedFields.length > 0 &&
      err.failedFields.every((f) => f.startsWith("metadata."));
    const partialDiag = isPartialEduquityPart
      ? parseResponseSheetHtmlWithTrace(html, matchedProfile)
      : null;
    const responseCode =
      partialDiag?.code === "INCOMPLETE_PART_METADATA"
        ? partialDiag.code
        : err instanceof ParseFailureError
          ? err.code
          : "PARSE_FAILED";
    const responseMessage =
      partialDiag?.code === "INCOMPLETE_PART_METADATA" && partialDiag.error
        ? partialDiag.error
        : err instanceof Error
          ? err.message
          : "Failed to parse response sheet HTML";

    return {
      ok: false,
      status: 422,
      body: {
        error: responseMessage,
        code: responseCode,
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

  const fullRawHtml =
    additionalHtmlPages.length > 0
      ? [html, ...additionalHtmlPages].join("\n")
      : html;
  const rawHtmlSha256 = sha256Hex(fullRawHtml);
  const passwordHash = meta.password
    ? await hashPasswordArgon2id(meta.password)
    : null;

  // Fallback manual HTML uploads are saved encrypted, scored immediately, marked unverified,
  // and excluded from official ranks/averages/normalization.
  const isVerified = meta.sourceType === "URL";
  const outcome = await persistParsedSubmission({
    examCycleId: meta.examCycleId,
    parsed,
    rawHtml: fullRawHtml,
    rawHtmlStorageKey: null,
    rawHtmlSha256,
    profileId: matchedProfileId,
    profileVersion: matchedProfileVersion,
    profile: matchedProfile,
    markingScheme: context.markingScheme,
    verticalCategory: meta.verticalCategory,
    horizontalCategory: meta.horizontalCategory,
    gender: meta.gender,
    regionCode: meta.regionCode ?? null,
    paperLanguage: meta.paperLanguage,
    passwordHash,
    extraFields: meta.extraFields,
    sourceType: meta.sourceType,
    sourceUrl: meta.sourceUrl ?? null,
    isVerified,
  });

  return { ok: true, data: outcome };
}

export const submissionsRouter = new Hono()
  .post(
    "/generic-calculate",
    defineHandler({
      json: genericCalcRequestSchema,
    })((c, { json }: { json: GenericCalcRequest }) =>
      runWithIdempotency({
        c,
        scope: "generic_calc",
        payloadForHash: json,
        execute: async () => ({
          status: 200,
          body: calculateGenericScore(json),
        }),
      }),
    ),
  )
  .get("/jobs/:jobId", jobPollRateLimiter, async (c) => {
    const jobId = c.req.param("jobId");
    if (!uuidParamSchema.safeParse(jobId).success) {
      return c.json({ error: "Invalid jobId UUID" }, 400);
    }
    const status = await getFetchJobStatus(jobId);
    if (!status) {
      return c.json({ error: "Fetch job not found" }, 404);
    }
    return c.json(status);
  })
  .post(
    "/fetch-url",
    submissionRateLimiter,
    defineHandler({ json: fetchUrlSubmissionSchema })(async (c, { json }) => {
      const runtimeSettings = await getRuntimeSettings();
      if (runtimeSettings.submissionsPaused) {
        return c.json(
          {
            error:
              "New submissions are temporarily paused due to high load. Existing scorecards remain readable.",
            code: "SUBMISSIONS_PAUSED",
          },
          503,
        );
      }

      const context = await getActiveExamCycleContext(json.examCycleId);
      if (!context) {
        return c.json(
          { error: "Exam cycle or active parser profile not found" },
          404,
        );
      }

      if (
        context.regionType &&
        !isRegionCodeValidForType(json.regionCode, context.regionType)
      ) {
        return c.json(
          {
            error:
              context.regionType === "RRB_ZONES_21"
                ? "Please select a valid RRB Zone for this railway exam."
                : "Please select a valid Indian State / UT for this exam.",
            code: "REGION_TYPE_MISMATCH",
          },
          400,
        );
      }

      const allowedHosts = getEffectiveAllowedHosts(
        context.allowedHosts,
        context.profile.fetch.allowedHosts,
      );

      // Fail fast with 403 on disallowed SSRF hosts/private IPs before queuing.
      try {
        await validateOutboundUrl(json.url, allowedHosts, undefined, {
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
                : "Failed to validate response sheet URL",
          },
          400,
        );
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      return runWithIdempotency({
        c,
        scope: "fetch_url",
        payloadForHash: {
          ...json,
          password: json.password ? sha256Hex(json.password) : undefined,
        },
        execute: async () => {
          const enqueued = await enqueueUrlFetchJob({
            examCycleId: json.examCycleId,
            url: json.url,
            verticalCategory: json.verticalCategory,
            horizontalCategory: json.horizontalCategory,
            gender: json.gender,
            regionCode: json.regionCode,
            paperLanguage: json.paperLanguage,
            password: json.password,
            extraFields: json.extraFields,
          });

          if (enqueued.kind === "completed_local") {
            return {
              status: enqueued.outcome.isQuarantined ? 202 : 201,
              body: enqueued.outcome,
            };
          }

          return {
            status: 202,
            body: {
              queued: true as const,
              jobId: enqueued.jobId,
              status: enqueued.status,
              position: enqueued.position,
              estimatedWaitSeconds: enqueued.estimatedWaitSeconds,
              deduplicated: enqueued.deduplicated,
              message: enqueued.message,
              ...(enqueued.submissionId
                ? { submissionId: enqueued.submissionId }
                : {}),
            },
          };
        },
      });
    }),
  )
  .post(
    "/upload",
    submissionRateLimiter,
    bodyLimit({
      maxSize: HARD_UPLOAD_BODY_CEILING_BYTES,
      onError: (c) =>
        c.json({ error: "Uploaded HTML file exceeds 12 MB ceiling" }, 413),
    }),
    async (c) => {
      const { maxHtmlBytes } = await getRuntimeSettings();
      const formData = await c.req.formData();
      const uploadedFiles = formData
        .getAll("file")
        .filter((item): item is File => item instanceof File);
      if (uploadedFiles.length === 0) {
        return c.json({ error: "Missing .html file field" }, 400);
      }
      if (uploadedFiles.length > 4) {
        return c.json(
          { error: "Upload at most 4 response-sheet HTML files together" },
          400,
        );
      }
      let totalBytes = 0;
      for (const f of uploadedFiles) {
        if (!isAllowedHtmlFilename(f.name)) {
          return c.json(
            { error: "Only .html and .htm files are allowed" },
            400,
          );
        }
        totalBytes += f.size;
      }
      if (totalBytes > maxHtmlBytes) {
        return c.json(
          {
            error: `Uploaded HTML files exceed ${formatBytesMb(maxHtmlBytes)} combined limit`,
          },
          413,
        );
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

      const uploadContext = await getActiveExamCycleContext(
        fieldsCheck.data.examCycleId,
      );
      if (
        uploadContext?.regionType &&
        !isRegionCodeValidForType(
          fieldsCheck.data.regionCode,
          uploadContext.regionType,
        )
      ) {
        return c.json(
          {
            error:
              uploadContext.regionType === "RRB_ZONES_21"
                ? "Please select a valid RRB Zone for this railway exam."
                : "Please select a valid Indian State / UT for this exam.",
            code: "REGION_TYPE_MISMATCH",
          },
          400,
        );
      }

      const htmlPages = await Promise.all(uploadedFiles.map((f) => f.text()));
      const primaryHtml = htmlPages[0] ?? "";
      const additionalHtmlPages = htmlPages.slice(1);
      return runWithIdempotency({
        c,
        scope: "upload",
        payloadForHash: {
          fields: {
            ...fieldsCheck.data,
            password: fieldsCheck.data.password
              ? sha256Hex(fieldsCheck.data.password)
              : undefined,
          },
          files: uploadedFiles.map((f, idx) => ({
            name: f.name,
            size: f.size,
            sha256: sha256Hex(htmlPages[idx] ?? ""),
          })),
        },
        execute: async () => {
          const outcome = await ingestHtml(
            primaryHtml,
            {
              ...fieldsCheck.data,
              sourceType: "HTML_UPLOAD",
              fileName: uploadedFiles.map((f) => f.name).join(", "),
            },
            additionalHtmlPages,
          );

          if (!outcome.ok) {
            return { status: outcome.status, body: outcome.body };
          }
          return {
            status: outcome.data.isQuarantined ? 202 : 201,
            body: outcome.data,
          };
        },
      });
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
  )
  .post(
    "/:submissionId/refresh-final-key",
    submissionRateLimiter,
    defineHandler({ json: finalKeyRefreshRequestSchema })(
      async (c, { json }) => {
        const submissionId = c.req.param("submissionId");
        if (!submissionId || !uuidParamSchema.safeParse(submissionId).success) {
          return c.json({ error: "Invalid submissionId UUID" }, 400);
        }

        const rt = await getRuntimeSettings();
        if (rt.submissionsPaused) {
          return c.json(
            {
              error:
                "New fetches are temporarily paused due to high load. Please try again later.",
              code: "SUBMISSIONS_PAUSED",
            },
            503,
          );
        }

        const lastRefreshAt = refreshFinalKeyCooldown.get(submissionId) ?? 0;
        const remainingMs = REFRESH_COOLDOWN_MS - (Date.now() - lastRefreshAt);
        if (remainingMs > 0) {
          return c.json(
            {
              error: `Already checked recently. Try again in ${Math.ceil(remainingMs / 60_000)} minute(s).`,
              code: "REFRESH_COOLDOWN",
            },
            429,
          );
        }

        const db = getDb();
        if (!db) {
          return c.json({ error: "Database is not configured" }, 503);
        }

        const [sub] = await db
          .select()
          .from(schema.submissions)
          .where(eq(schema.submissions.id, submissionId))
          .limit(1);
        if (!sub) {
          return c.json({ error: "Submission not found" }, 404);
        }

        const targetUrl = json.url?.trim() || sub.sourceUrl;
        if (!targetUrl) {
          return c.json(
            {
              error:
                "Paste the official SSC/RRB final answer-key URL to check for updates.",
              code: "URL_REQUIRED",
            },
            400,
          );
        }

        const context = await getActiveExamCycleContext(sub.examCycleId);
        if (!context) {
          return c.json({ error: "Exam cycle not found" }, 404);
        }

        const allowedHosts = getEffectiveAllowedHosts(
          context.allowedHosts,
          context.profile.fetch.allowedHosts,
        );

        try {
          await validateOutboundUrl(targetUrl, allowedHosts, undefined, {
            devLoopbackHosts:
              env.NODE_ENV !== "production"
                ? env.DEV_ALLOWED_LOOPBACK_HOSTS
                : [],
          });
        } catch (err) {
          if (err instanceof SsrfBlockedError) {
            return c.json({ error: err.message, code: err.code }, 403);
          }
          return c.json(
            {
              error:
                err instanceof Error ? err.message : "Invalid answer-key URL",
            },
            400,
          );
        }

        refreshFinalKeyCooldown.set(submissionId, Date.now());
        const enqueued = await enqueueUrlFetchJob({
          examCycleId: sub.examCycleId,
          url: targetUrl,
          verticalCategory: sub.verticalCategory,
          horizontalCategory: sub.horizontalCategory,
          gender: sub.gender,
          regionCode: (sub.regionCode as RegionCode | null) ?? undefined,
          paperLanguage: sub.paperLanguage,
          extraFields: (sub.extraFields as Record<string, unknown>) ?? {},
          forceRefetch: true,
        });

        if (enqueued.kind === "completed_local") {
          return c.json({ queued: false, outcome: enqueued.outcome }, 200);
        }

        return c.json(
          {
            queued: true as const,
            jobId: enqueued.jobId,
            status: enqueued.status,
            position: enqueued.position,
            estimatedWaitSeconds: enqueued.estimatedWaitSeconds,
            deduplicated: enqueued.deduplicated,
            message:
              "Queued to politely re-check the official final answer key.",
          },
          202,
        );
      },
    ),
  )
  .post(
    "/:submissionId/request-profile-change",
    profileChangeRateLimiter,
    defineHandler({ json: profileChangeRequestInputSchema })(
      async (c, { json }) => {
        const submissionId = c.req.param("submissionId");
        if (!submissionId || !uuidParamSchema.safeParse(submissionId).success) {
          return c.json({ error: "Invalid submissionId UUID" }, 400);
        }

        const db = getDb();
        if (!db) {
          return c.json({ error: "Database is not configured" }, 503);
        }

        const [sub] = await db
          .select({
            id: schema.submissions.id,
            examCycleId: schema.submissions.examCycleId,
            rollNumber: schema.submissions.rollNumber,
            shiftKey: schema.submissions.shiftKey,
            passwordHash: schema.submissions.passwordHash,
            verticalCategory: schema.submissions.verticalCategory,
            horizontalCategory: schema.submissions.horizontalCategory,
            gender: schema.submissions.gender,
            regionCode: schema.submissions.regionCode,
            paperLanguage: schema.submissions.paperLanguage,
            extraFields: schema.submissions.extraFields,
            isVerified: schema.submissions.isVerified,
            isQuarantined: schema.submissions.isQuarantined,
            isPartial: schema.submissions.isPartial,
            createdAt: schema.submissions.createdAt,
          })
          .from(schema.submissions)
          .where(eq(schema.submissions.id, submissionId))
          .limit(1);

        if (!sub) {
          return c.json({ error: "Submission not found" }, 404);
        }

        const [cycleRow] = await db
          .select({ regionType: schema.examCycles.regionType })
          .from(schema.examCycles)
          .where(eq(schema.examCycles.id, sub.examCycleId))
          .limit(1);
        if (
          cycleRow &&
          !isRegionCodeValidForType(json.regionCode, cycleRow.regionType)
        ) {
          return c.json(
            {
              error:
                cycleRow.regionType === "RRB_ZONES_21"
                  ? "Please select a valid RRB Zone for this railway exam."
                  : "Please select a valid Indian State / UT for this exam.",
              code: "REGION_TYPE_MISMATCH",
            },
            400,
          );
        }

        const currentDetails = {
          verticalCategory: sub.verticalCategory,
          horizontalCategory: sub.horizontalCategory,
          gender: sub.gender,
          regionCode: (sub.regionCode as RegionCode | null) ?? null,
          paperLanguage: sub.paperLanguage,
          extraFields: (sub.extraFields as Record<string, unknown>) ?? {},
        };

        const requestedDetails = {
          verticalCategory: json.verticalCategory,
          horizontalCategory: json.horizontalCategory,
          gender: json.gender,
          regionCode: json.regionCode,
          paperLanguage: json.paperLanguage,
          extraFields: { ...(json.extraFields ?? {}) },
        };

        if (!profileDetailsDiffer(currentDetails, requestedDetails)) {
          return c.json(
            {
              error:
                "Requested details are identical to your currently saved details.",
              code: "NO_CHANGES",
            },
            400,
          );
        }

        return runWithIdempotency({
          c,
          scope: "profile_change",
          payloadForHash: {
            submissionId,
            requestedDetails,
            note: json.note ?? null,
          },
          execute: async () => {
            const [pendingRow] = await db
              .select({ id: schema.profileChangeRequests.id })
              .from(schema.profileChangeRequests)
              .where(
                and(
                  eq(schema.profileChangeRequests.submissionId, submissionId),
                  eq(schema.profileChangeRequests.status, "PENDING"),
                ),
              )
              .limit(1);

            if (pendingRow) {
              return {
                status: 409,
                body: {
                  error:
                    "You already have a pending change request awaiting admin review.",
                  code: "REQUEST_ALREADY_PENDING",
                },
              };
            }

            const [priorCountRow] = await db
              .select({ count: sql<number>`count(*)::int` })
              .from(schema.profileChangeRequests)
              .where(
                and(
                  eq(schema.profileChangeRequests.submissionId, submissionId),
                  sql`${schema.profileChangeRequests.status} IN ('AUTO_APPROVED', 'APPROVED')`,
                ),
              );

            const ownerTokenVerified = verifySubmissionOwnerToken(
              submissionId,
              json.ownerToken,
            );
            const passcodeVerified =
              sub.passwordHash && json.password
                ? await verifyPasswordArgon2id(
                    json.password as string,
                    sub.passwordHash as string,
                  )
                : false;

            const decision = evaluateProfileChangeAutoApproval({
              isVerified: sub.isVerified,
              isQuarantined: sub.isQuarantined,
              isPartial: sub.isPartial,
              createdAt: sub.createdAt,
              priorAutoOrApprovedCount: priorCountRow?.count ?? 0,
              hasPasscode: Boolean(sub.passwordHash),
              passcodeVerified,
              ownerTokenVerified,
              current: currentDetails,
              requested: requestedDetails,
            });

            const requestId = c.res.headers.get("x-request-id") ?? null;

            if (decision.autoApprove) {
              await db.transaction(async (tx) => {
                await tx
                  .update(schema.submissions)
                  .set({
                    verticalCategory: requestedDetails.verticalCategory,
                    horizontalCategory: requestedDetails.horizontalCategory,
                    gender: requestedDetails.gender,
                    regionCode: requestedDetails.regionCode,
                    paperLanguage: requestedDetails.paperLanguage,
                    extraFields: requestedDetails.extraFields,
                    updatedAt: new Date(),
                  })
                  .where(eq(schema.submissions.id, submissionId));

                await shiftSubmissionHistogramBucket(tx, {
                  submissionId,
                  examCycleId: sub.examCycleId,
                  shiftKey: sub.shiftKey,
                  isVerified: sub.isVerified,
                  isQuarantined: sub.isQuarantined,
                  isPartial: sub.isPartial,
                  oldVertical: sub.verticalCategory,
                  oldGender: sub.gender,
                  newVertical: requestedDetails.verticalCategory,
                  newGender: requestedDetails.gender,
                });

                await tx.insert(schema.profileChangeRequests).values({
                  examCycleId: sub.examCycleId,
                  submissionId,
                  rollNumber: sub.rollNumber,
                  currentDetails,
                  requestedDetails,
                  reasonNote: json.note ?? null,
                  status: "AUTO_APPROVED",
                  autoApprovalReason: decision.reason,
                  reviewedBy: "SYSTEM_AUTO",
                  reviewedAt: new Date(),
                  resolutionNote: decision.reason,
                });

                await tx.insert(schema.auditLogs).values({
                  actorUserId: "system:auto-profile-correct",
                  actorRole: "SUPPORT",
                  action: "CANDIDATE_PROFILE_AUTO_UPDATED",
                  targetType: "submission",
                  targetId: submissionId,
                  beforeJson: currentDetails as unknown as Record<
                    string,
                    unknown
                  >,
                  afterJson: {
                    ...(requestedDetails as unknown as Record<string, unknown>),
                    reason: decision.reason,
                    userNote: json.note ?? null,
                  },
                  requestId,
                });
              });

              await publishCacheInvalidation(
                CACHE_INVALIDATION_CHANNELS.analytics,
                sub.examCycleId,
              );

              return {
                status: 200,
                body: {
                  status: "AUTO_APPROVED" as const,
                  reason: decision.reason,
                  updatedDetails: requestedDetails,
                },
              };
            }

            const [created] = await db
              .insert(schema.profileChangeRequests)
              .values({
                examCycleId: sub.examCycleId,
                submissionId,
                rollNumber: sub.rollNumber,
                currentDetails,
                requestedDetails,
                reasonNote: json.note ?? null,
                status: "PENDING",
                autoApprovalReason: decision.reason,
              })
              .onConflictDoNothing()
              .returning({ id: schema.profileChangeRequests.id });

            if (!created) {
              return {
                status: 409,
                body: {
                  error:
                    "You already have a pending change request awaiting admin review.",
                  code: "REQUEST_ALREADY_PENDING",
                },
              };
            }

            return {
              status: 202,
              body: {
                status: "PENDING" as const,
                requestId: created.id,
                reason: decision.reason,
              },
            };
          },
        });
      },
    ),
  );
