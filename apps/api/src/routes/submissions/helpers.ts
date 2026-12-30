import type {
  Gender,
  HorizontalCategory,
  PaperLanguage,
  RegionCode,
  SubmissionOutcome,
  VerticalCategory,
} from "@repo/shared";
import { env } from "../../env";
import {
  checkExamIdentityMatch,
  findMatchingActiveCycle,
} from "../../ingestion/scoring/exam-identity";
import { recordParseAttempt } from "../../ingestion/scoring/failure-tracker";
import { persistParsedSubmission } from "../../ingestion/worker/persist";
import { getDb, schema } from "../../lib/infra/db";
import { hashPasswordArgon2id } from "../../lib/security/password";
import { getRuntimeSettings } from "../../lib/settings/runtime-settings";
import { storage } from "../../lib/storage/cache";
import {
  sha256Hex,
  storeUnstrippedCapture,
} from "../../lib/storage/capture-storage";
import { logger } from "../../logger";
import { createScopedRateLimiter } from "../../middleware/rate-limit";
import {
  ParseFailureError,
  parseMultiPartResponseSheets,
  parseResponseSheetHtmlWithTrace,
} from "../../parser";
import { getActiveExamCycleContext } from "../../parser/profile-cache";
import { dispatchParseStrategy } from "../../parser/strategies/registry";

export const submissionRateLimiter = createScopedRateLimiter({
  scope: "submissions",
  windowMs: 60_000,
  limit: async () => (await getRuntimeSettings()).rateLimitSubmissionsPerMin,
});

export const jobPollRateLimiter = createScopedRateLimiter({
  scope: "fetch-job-poll",
  windowMs: 60_000,
  limit: async () => (await getRuntimeSettings()).rateLimitJobPollPerMin,
});

export const loginRateLimiter = createScopedRateLimiter({
  scope: "roll-login",
  windowMs: 60_000,
  limit: async () => (await getRuntimeSettings()).rateLimitRollLoginPerMin,
});

export const profileChangeRateLimiter = createScopedRateLimiter({
  scope: "profile-change-request",
  windowMs: 60_000,
  limit: async () => (await getRuntimeSettings()).rateLimitProfileChangePerMin,
});

export const HARD_UPLOAD_BODY_CEILING_BYTES = 12 * 1024 * 1024;
export const REFRESH_COOLDOWN_MS = 15 * 60_000;
const REFRESH_COOLDOWN_PREFIX = "refresh-final-key:cooldown:";

export async function getRemainingRefreshCooldownMs(
  submissionId: string,
  nowMs = Date.now(),
): Promise<number> {
  const entry = await storage.getItem<{ expiresAt?: number }>(
    `${REFRESH_COOLDOWN_PREFIX}${submissionId}`,
  );
  if (!entry || typeof entry.expiresAt !== "number") return 0;
  return Math.max(0, entry.expiresAt - nowMs);
}

export async function setRefreshCooldown(
  submissionId: string,
  nowMs = Date.now(),
): Promise<void> {
  await storage.setItem(
    `${REFRESH_COOLDOWN_PREFIX}${submissionId}`,
    { expiresAt: nowMs + REFRESH_COOLDOWN_MS },
    { ttl: Math.ceil(REFRESH_COOLDOWN_MS / 1000) },
  );
}

export function formatBytesMb(bytes: number): string {
  const mb = Math.round((bytes / (1024 * 1024)) * 10) / 10;
  return `${mb} MB`;
}

export interface IngestionMeta {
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
  userId?: string | null;
}

export function isAllowedHtmlFilename(filename: string): boolean {
  const lower = filename.toLowerCase();
  return lower.endsWith(".html") || lower.endsWith(".htm");
}

export function getEffectiveAllowedHosts(
  cycleHosts: string[],
  profileHosts: string[],
): string[] {
  return [...new Set([...cycleHosts, ...profileHosts])];
}

export async function ingestHtml(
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

  const identityCheck = checkExamIdentityMatch({
    cycleSlug: context.slug,
    cycleName: context.name,
    url: meta.sourceUrl ?? null,
    examSubject: parsed.metadata.examSubject,
    examMatch: matchedProfile.integrity?.examMatch,
  });
  if (!identityCheck.ok) {
    const suggestedCycle = await findMatchingActiveCycle(
      identityCheck.detectedFamily,
      meta.examCycleId,
    );
    return {
      ok: false,
      status: 422,
      body: {
        error: identityCheck.reason,
        code: identityCheck.code,
        suggestedCycle,
      },
    };
  }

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
    userId: meta.userId ?? null,
  });

  return { ok: true, data: outcome };
}
