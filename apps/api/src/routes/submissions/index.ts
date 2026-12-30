import {
  candidateSubmissionFieldsSchema,
  fetchUrlSubmissionSchema,
  finalKeyRefreshRequestSchema,
  type GenericCalcRequest,
  genericCalcRequestSchema,
  isRegionCodeValidForType,
  profileChangeRequestInputSchema,
  type RegionCode,
  resetPasscodeByUrlSchema,
  rollNumberLoginSchema,
} from "@repo/shared";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { defineHandler } from "hono/handler";
import { env } from "../../env";
import {
  SsrfBlockedError,
  validateOutboundUrl,
} from "../../ingestion/fetch/ssrf";
import { canonicalizeSheetUrl } from "../../ingestion/fetch/url-canonical";
import {
  checkExamIdentityMatch,
  findMatchingActiveCycle,
} from "../../ingestion/scoring/exam-identity";
import { calculateGenericScore } from "../../ingestion/scoring/scoring";
import {
  enqueueUrlFetchJob,
  getFetchJobStatus,
} from "../../ingestion/worker/enqueue-status";
import {
  evaluateProfileChangeAutoApproval,
  profileDetailsDiffer,
  shiftSubmissionHistogramBucket,
} from "../../lib/domain/histogram-shift";
import { runWithIdempotency } from "../../lib/domain/idempotency";
import { and, desc, eq, getDb, schema, sql } from "../../lib/infra/db";
import { computeCandidateKey } from "../../lib/security/candidate-key";
import {
  hashPasswordArgon2id,
  verifyPasswordArgon2id,
} from "../../lib/security/password";
import { signShareToken } from "../../lib/security/share-token";
import { getRuntimeSettings } from "../../lib/settings/runtime-settings";
import {
  CACHE_INVALIDATION_CHANNELS,
  publishCacheInvalidation,
} from "../../lib/storage/cache";
import { sha256Hex } from "../../lib/storage/capture-storage";
import {
  getAuthUser,
  getOptionalSessionUser,
  requireSession,
} from "../../middleware/rbac";
import { getActiveExamCycleContext } from "../../parser/profile-cache";
import {
  maskPublicCandidateName,
  maskPublicRollNumber,
} from "../shared/masking";
import { uuidParamSchema } from "../shared/params";
import {
  formatBytesMb,
  getEffectiveAllowedHosts,
  getRemainingRefreshCooldownMs,
  HARD_UPLOAD_BODY_CEILING_BYTES,
  ingestHtml,
  isAllowedHtmlFilename,
  jobPollRateLimiter,
  loginRateLimiter,
  profileChangeRateLimiter,
  setRefreshCooldown,
  submissionRateLimiter,
} from "./helpers";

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

      // Fail fast with 422 before DNS lookup or queuing when URL clearly belongs to a different exam family.
      const urlIdentity = checkExamIdentityMatch({
        cycleSlug: context.slug,
        cycleName: context.name,
        url: json.url,
        examMatch: context.profile.integrity?.examMatch,
      });
      if (!urlIdentity.ok) {
        const suggestedCycle = await findMatchingActiveCycle(
          urlIdentity.detectedFamily,
          context.examCycleId,
        );
        return c.json(
          {
            error: urlIdentity.reason,
            code: urlIdentity.code,
            detectedFamily: urlIdentity.detectedFamily,
            expectedFamily: urlIdentity.expectedFamily,
            suggestedCycle,
          },
          422,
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

      const sessionUser = await getOptionalSessionUser(c);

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
            userId: sessionUser?.id ?? null,
          });

          if (enqueued.kind === "rejected") {
            return {
              status: enqueued.status,
              body: {
                error: enqueued.error,
                code: enqueued.code,
                ...(enqueued.suggestedCycle
                  ? { suggestedCycle: enqueued.suggestedCycle }
                  : {}),
              },
            };
          }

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
      const sessionUser = await getOptionalSessionUser(c);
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
              userId: sessionUser?.id ?? null,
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
          userId: schema.submissions.userId,
          rollNumber: schema.submissions.rollNumber,
          dob: schema.submissions.dob,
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

      const viewer = await getOptionalSessionUser(c);
      const isSignedInOwner = Boolean(
        viewer && submission.userId && viewer.id === submission.userId,
      );

      if (!isSignedInOwner) {
        if (submission.passwordHash) {
          if (!json.password) {
            return c.json(
              {
                error: "Passcode required for this scorecard",
                code: "PASSCODE_REQUIRED",
              },
              401,
            );
          }
          const valid = await verifyPasswordArgon2id(
            json.password,
            submission.passwordHash,
          );
          if (!valid) {
            return c.json({ error: "Invalid credentials" }, 401);
          }
        } else {
          // No passcode set and viewer is not the signed-in owner: return a privacy-safe
          // guest preview token (/s/[token]) instead of blocking on missing DOB.
          if (submission.isQuarantined) {
            return c.json(
              {
                error:
                  "This scorecard is currently under quarantine review. Sign in and claim it using your official link to check status.",
                code: "QUARANTINED_PREVIEW_UNAVAILABLE",
              },
              403,
            );
          }
          const {
            passwordHash: _omitted,
            dob: _omittedDob,
            userId: _omittedUser,
            ...publicRecord
          } = submission;
          return c.json(
            {
              accessMode: "guest_preview" as const,
              shareToken: signShareToken(submission.id),
              submission: {
                ...publicRecord,
                candidateName: maskPublicCandidateName(
                  publicRecord.candidateName,
                ),
                rollNumber: maskPublicRollNumber(publicRecord.rollNumber),
              },
            },
            200,
          );
        }
      }

      // Signed-in owner or passcode-verified lookup: grant full scorecard access.
      const {
        passwordHash: _omitted,
        dob: _omittedDob,
        userId: _omittedUser,
        ...publicRecord
      } = submission;
      return c.json(
        {
          accessMode: "full" as const,
          shareToken: submission.isQuarantined
            ? null
            : signShareToken(submission.id),
          submission: publicRecord,
        },
        200,
      );
    }),
  )
  .post(
    "/reset-passcode",
    requireSession,
    loginRateLimiter,
    defineHandler({ json: resetPasscodeByUrlSchema })(async (c, { json }) => {
      const authUser = getAuthUser(c);
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      let incomingHash: string;
      try {
        incomingHash = canonicalizeSheetUrl(json.sourceUrl).canonicalUrlHash;
      } catch {
        return c.json({ error: "Invalid official response-sheet URL" }, 400);
      }

      const candidates = await db
        .select({
          id: schema.submissions.id,
          userId: schema.submissions.userId,
          sourceUrl: schema.submissions.sourceUrl,
          isQuarantined: schema.submissions.isQuarantined,
        })
        .from(schema.submissions)
        .where(
          and(
            eq(schema.submissions.examCycleId, json.examCycleId),
            eq(schema.submissions.sourceType, "URL"),
            eq(schema.submissions.isQuarantined, false),
          ),
        );

      const matched = candidates.find((row) => {
        if (!row.sourceUrl) return false;
        try {
          return (
            canonicalizeSheetUrl(row.sourceUrl).canonicalUrlHash ===
            incomingHash
          );
        } catch {
          return false;
        }
      });

      if (!matched) {
        return c.json(
          {
            error:
              "No verified URL submission matches that exact official link.",
            code: "URL_NOT_FOUND",
          },
          404,
        );
      }

      if (!matched.userId) {
        return c.json(
          {
            error:
              "Claim this scorecard with your signed-in account first before resetting or clearing its passcode.",
            code: "CLAIM_REQUIRED",
          },
          403,
        );
      }

      if (matched.userId !== authUser.id) {
        return c.json(
          {
            error:
              "This scorecard is owned by another account. Only the owner can change its passcode.",
            code: "NOT_SUBMISSION_OWNER",
          },
          403,
        );
      }

      const nextHash = json.newPassword
        ? await hashPasswordArgon2id(json.newPassword)
        : null;
      const requestId = c.res.headers.get("x-request-id") ?? null;

      await db.transaction(async (tx) => {
        await tx
          .update(schema.submissions)
          .set({
            passwordHash: nextHash,
            updatedAt: new Date(),
          })
          .where(eq(schema.submissions.id, matched.id));

        await tx.insert(schema.auditLogs).values({
          actorUserId: authUser.id,
          actorRole: "SUPPORT",
          action: "CANDIDATE_PASSCODE_RESET_BY_URL",
          targetType: "submission",
          targetId: matched.id,
          beforeJson: { passcodeResetRequested: true },
          afterJson: { passcodeSet: Boolean(nextHash) },
          requestId,
        });
      });

      return c.json({
        submissionId: matched.id,
        passcodeSet: Boolean(nextHash),
      });
    }),
  )
  .post(
    "/:submissionId/refresh-final-key",
    requireSession,
    submissionRateLimiter,
    defineHandler({ json: finalKeyRefreshRequestSchema })(
      async (c, { json }) => {
        const authUser = getAuthUser(c);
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

        const db = getDb();
        if (!db) {
          return c.json({ error: "Database is not configured" }, 503);
        }

        const [sub] = await db
          .select({
            id: schema.submissions.id,
            examCycleId: schema.submissions.examCycleId,
            userId: schema.submissions.userId,
            candidateKey: schema.submissions.candidateKey,
            rollNumber: schema.submissions.rollNumber,
            sourceUrl: schema.submissions.sourceUrl,
            verticalCategory: schema.submissions.verticalCategory,
            horizontalCategory: schema.submissions.horizontalCategory,
            gender: schema.submissions.gender,
            regionCode: schema.submissions.regionCode,
            paperLanguage: schema.submissions.paperLanguage,
            extraFields: schema.submissions.extraFields,
          })
          .from(schema.submissions)
          .where(eq(schema.submissions.id, submissionId))
          .limit(1);
        if (!sub) {
          return c.json({ error: "Submission not found" }, 404);
        }

        if (!sub.userId) {
          return c.json(
            {
              error:
                "Claim this scorecard in your profile before checking for final answer key updates.",
              code: "CLAIM_REQUIRED",
            },
            403,
          );
        }
        if (sub.userId !== authUser.id) {
          return c.json(
            {
              error: "This scorecard belongs to a different account.",
              code: "NOT_SUBMISSION_OWNER",
            },
            403,
          );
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

        const remainingMs = await getRemainingRefreshCooldownMs(submissionId);
        if (remainingMs > 0) {
          return c.json(
            {
              error: `Already checked recently. Try again in ${Math.ceil(remainingMs / 60_000)} minute(s).`,
              code: "REFRESH_COOLDOWN",
            },
            429,
          );
        }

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
          expectedCandidateKey:
            sub.candidateKey ?? computeCandidateKey(sub.rollNumber),
          refreshSubmissionId: sub.id,
        });

        if (enqueued.kind === "rejected") {
          return c.json(
            {
              error: enqueued.error,
              code: enqueued.code,
            },
            enqueued.status,
          );
        }

        await setRefreshCooldown(submissionId);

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
    requireSession,
    profileChangeRateLimiter,
    defineHandler({ json: profileChangeRequestInputSchema })(
      async (c, { json }) => {
        const authUser = getAuthUser(c);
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
            userId: schema.submissions.userId,
            rollNumber: schema.submissions.rollNumber,
            shiftKey: schema.submissions.shiftKey,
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

        if (!sub.userId) {
          return c.json(
            {
              error:
                "Claim this scorecard in your profile before requesting profile changes.",
              code: "CLAIM_REQUIRED",
            },
            403,
          );
        }
        if (sub.userId !== authUser.id) {
          return c.json(
            {
              error: "This scorecard belongs to a different account.",
              code: "NOT_SUBMISSION_OWNER",
            },
            403,
          );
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

            const decision = evaluateProfileChangeAutoApproval({
              isVerified: sub.isVerified,
              isQuarantined: sub.isQuarantined,
              isPartial: sub.isPartial,
              createdAt: sub.createdAt,
              priorAutoOrApprovedCount: priorCountRow?.count ?? 0,
              ownerUserVerified: true,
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
