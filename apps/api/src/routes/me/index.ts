import {
  claimSubmissionInputSchema,
  formatCompactSubjectLabel,
  formatDecimal,
  parseDecimal,
  type SubjectScore,
} from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import { binarySearchRank } from "../../analytics/aggregator/curves";
import { getOrLoadStatsSnapshot } from "../../analytics/aggregator/snapshot-cache";
import { canonicalizeSheetUrl } from "../../ingestion/fetch/url-canonical";
import { checkExamIdentityMatch } from "../../ingestion/scoring/exam-identity";
import { and, desc, eq, getDb, inArray, schema, sql } from "../../lib/infra/db";
import {
  evaluateClaimRisk,
  getFailedClaimAttempts,
  getRecentSuccessfulClaims,
  recordFailedClaimAttempt,
  recordSuccessfulClaim,
} from "../../lib/security/claim-risk";
import { verifyPasswordArgon2id } from "../../lib/security/password";
import { signShareToken } from "../../lib/security/share-token";
import { createScopedRateLimiter } from "../../middleware/rate-limit";
import { getAuthUser, requireSession } from "../../middleware/rbac";
import { getCachedParserMeta } from "../public/cache";
import { uuidParamSchema } from "../shared/params";

const claimRateLimiter = createScopedRateLimiter({
  scope: "me-claim-submission",
  windowMs: 15 * 60_000,
  limit: async () => 10,
});

const localClaimCheckRateLimiter = createScopedRateLimiter({
  scope: "me-local-claim-check",
  windowMs: 60_000,
  limit: async () => 30,
});

/** Extracts case-sensitive `enckey` query value from a stored official sheet URL. */
export function extractUrlEncKey(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    for (const [key, value] of parsed.searchParams.entries()) {
      if (key.toLowerCase() === "enckey") {
        const trimmed = value.trim();
        return trimmed.length >= 6 ? trimmed : null;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/** Normalizes a pasted bare `enckey` token (optionally prefixed with `enckey=`). */
export function normalizeEncKeyInput(raw: string): string {
  const trimmed = raw.trim();
  const stripped = trimmed.replace(/^enckey=/i, "").trim();
  try {
    return decodeURIComponent(stripped);
  } catch {
    return stripped;
  }
}

function toAuditActorRole(
  role: string | null | undefined,
): "SUPER_ADMIN" | "KEY_MODERATOR" | "SUPPORT" {
  if (role === "SUPER_ADMIN") return "SUPER_ADMIN";
  if (role === "KEY_MODERATOR") return "KEY_MODERATOR";
  return "SUPPORT";
}

/** Atomically claims an unowned submission and prevents double-claims across races or duplicate roll rows. */
async function atomicClaimSubmission(params: {
  db: NonNullable<ReturnType<typeof getDb>>;
  target: {
    id: string;
    userId: string | null;
    examCycleId: string;
    candidateKey?: string | null;
  };
  authUserId: string;
  actorRole: "SUPER_ADMIN" | "KEY_MODERATOR" | "SUPPORT";
  claimMethod: string;
  riskScore: number;
  riskSignals: string[];
  requestId: string | null;
}): Promise<
  | { outcome: "CLAIMED"; submissionId: string }
  | { outcome: "ALREADY_OWNED"; submissionId: string }
  | { outcome: "ALREADY_CLAIMED"; submissionId: string }
> {
  const {
    db,
    target,
    authUserId,
    actorRole,
    claimMethod,
    riskScore,
    riskSignals,
    requestId,
  } = params;

  if (target.userId === authUserId) {
    return { outcome: "ALREADY_OWNED", submissionId: target.id };
  }
  if (target.userId && target.userId !== authUserId) {
    return { outcome: "ALREADY_CLAIMED", submissionId: target.id };
  }

  return db.transaction(async (tx) => {
    // Prevent another user from claiming a duplicate row of the same (examCycleId, candidateKey).
    if (target.candidateKey) {
      const [otherOwned] = await tx
        .select({ id: schema.submissions.id })
        .from(schema.submissions)
        .where(
          and(
            eq(schema.submissions.examCycleId, target.examCycleId),
            eq(schema.submissions.candidateKey, target.candidateKey),
            sql`${schema.submissions.userId} IS NOT NULL`,
            sql`${schema.submissions.userId} <> ${authUserId}`,
          ),
        )
        .limit(1);
      if (otherOwned) {
        return { outcome: "ALREADY_CLAIMED" as const, submissionId: target.id };
      }
    }

    const updated = await tx
      .update(schema.submissions)
      .set({
        userId: authUserId,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.submissions.id, target.id),
          sql`${schema.submissions.userId} IS NULL`,
        ),
      )
      .returning({ id: schema.submissions.id });

    if (updated.length === 0) {
      const [current] = await tx
        .select({ userId: schema.submissions.userId })
        .from(schema.submissions)
        .where(eq(schema.submissions.id, target.id))
        .limit(1);
      if (current?.userId === authUserId) {
        return { outcome: "ALREADY_OWNED" as const, submissionId: target.id };
      }
      return { outcome: "ALREADY_CLAIMED" as const, submissionId: target.id };
    }

    await tx.insert(schema.auditLogs).values({
      actorUserId: authUserId,
      actorRole,
      action: "USER_CLAIMED_SUBMISSION",
      targetType: "submission",
      targetId: target.id,
      beforeJson: { userId: null },
      afterJson: { userId: authUserId, claimMethod, riskScore, riskSignals },
      requestId,
    });

    return { outcome: "CLAIMED" as const, submissionId: target.id };
  });
}

export const meRouter = new Hono()
  .use("*", requireSession)
  .get("/profile", async (c) => {
    const authUser = getAuthUser(c);
    const db = getDb();
    if (!db) return c.json({ error: "Database is not configured" }, 503);

    const [userRow] = await db
      .select({
        id: schema.user.id,
        name: schema.user.name,
        email: schema.user.email,
        image: schema.user.image,
        role: schema.user.role,
        emailVerified: schema.user.emailVerified,
        createdAt: schema.user.createdAt,
      })
      .from(schema.user)
      .where(eq(schema.user.id, authUser.id))
      .limit(1);

    if (!userRow) return c.json({ error: "Account not found" }, 404);

    const [accountRows, countsRow, pendingRow] = await Promise.all([
      db
        .select({
          providerId: schema.account.providerId,
          hasPassword: sql<boolean>`(${schema.account.password} IS NOT NULL)`,
        })
        .from(schema.account)
        .where(eq(schema.account.userId, authUser.id)),
      db
        .select({
          submissionsCount: sql<number>`count(*)::int`,
          verifiedCount: sql<number>`count(*) filter (where ${schema.submissions.isVerified} = true and ${schema.submissions.isQuarantined} = false)::int`,
        })
        .from(schema.submissions)
        .where(eq(schema.submissions.userId, authUser.id))
        .then((r) => r[0] ?? null),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.profileChangeRequests)
        .innerJoin(
          schema.submissions,
          eq(schema.profileChangeRequests.submissionId, schema.submissions.id),
        )
        .where(
          and(
            eq(schema.submissions.userId, authUser.id),
            eq(schema.profileChangeRequests.status, "PENDING"),
          ),
        )
        .then((r) => r[0] ?? null),
    ]);

    const providers = [...new Set(accountRows.map((a) => a.providerId))];
    const hasPasswordAccount = accountRows.some((a) => a.hasPassword);

    return c.json({
      id: userRow.id,
      name: userRow.name,
      email: userRow.email,
      image: userRow.image ?? null,
      role: userRow.role,
      emailVerified: userRow.emailVerified,
      providers,
      hasPasswordAccount,
      createdAt: userRow.createdAt.toISOString(),
      stats: {
        submissionsCount: countsRow?.submissionsCount ?? 0,
        verifiedCount: countsRow?.verifiedCount ?? 0,
        pendingChangesCount: pendingRow?.count ?? 0,
      },
    });
  })
  .get("/submissions", async (c) => {
    const authUser = getAuthUser(c);
    const db = getDb();
    if (!db) return c.json({ error: "Database is not configured" }, 503);

    const rows = await db
      .select({
        id: schema.submissions.id,
        examCycleId: schema.submissions.examCycleId,
        examCycleName: schema.examCycles.name,
        examCycleSlug: schema.examCycles.slug,
        parserProfileId: schema.submissions.parserProfileId,
        matchedParserProfileId: schema.submissions.matchedParserProfileId,
        rollNumber: schema.submissions.rollNumber,
        candidateName: schema.submissions.candidateName,
        shiftKey: schema.submissions.shiftKey,
        verticalCategory: schema.submissions.verticalCategory,
        isVerified: schema.submissions.isVerified,
        isQuarantined: schema.submissions.isQuarantined,
        isPartial: schema.submissions.isPartial,
        sourceType: schema.submissions.sourceType,
        hasSourceUrl: sql<boolean>`(${schema.submissions.sourceUrl} IS NOT NULL AND btrim(${schema.submissions.sourceUrl}) <> '')`,
        hasPasscode: sql<boolean>`(${schema.submissions.passwordHash} IS NOT NULL)`,
        createdAt: schema.submissions.createdAt,
      })
      .from(schema.submissions)
      .innerJoin(
        schema.examCycles,
        eq(schema.submissions.examCycleId, schema.examCycles.id),
      )
      .where(eq(schema.submissions.userId, authUser.id))
      .orderBy(desc(schema.submissions.createdAt));

    if (rows.length === 0) {
      return c.json({ submissions: [] });
    }

    const subIds = rows.map((r) => r.id);
    const snaps = await db
      .select({
        submissionId: schema.scoreSnapshots.submissionId,
        version: schema.scoreSnapshots.version,
        rawScore: schema.scoreSnapshots.rawScore,
        normalizedScore: schema.scoreSnapshots.normalizedScore,
        accuracyPct: schema.scoreSnapshots.accuracyPct,
        rightCount: schema.scoreSnapshots.rightCount,
        wrongCount: schema.scoreSnapshots.wrongCount,
        unattemptedCount: schema.scoreSnapshots.unattemptedCount,
        subjectBreakdown: schema.scoreSnapshots.subjectBreakdown,
      })
      .from(schema.scoreSnapshots)
      .where(inArray(schema.scoreSnapshots.submissionId, subIds))
      .orderBy(desc(schema.scoreSnapshots.version));

    const latestSnapMap = new Map<
      string,
      {
        rawScore: string;
        normalizedScore: string | null;
        accuracyPct: string;
        rightCount: number;
        wrongCount: number;
        unattemptedCount: number;
        subjectBreakdown: SubjectScore[];
      }
    >();
    for (const s of snaps) {
      if (!latestSnapMap.has(s.submissionId)) {
        latestSnapMap.set(s.submissionId, {
          rawScore: s.rawScore,
          normalizedScore: s.normalizedScore,
          accuracyPct: s.accuracyPct,
          rightCount: s.rightCount,
          wrongCount: s.wrongCount,
          unattemptedCount: s.unattemptedCount,
          subjectBreakdown: Array.isArray(s.subjectBreakdown)
            ? s.subjectBreakdown
            : [],
        });
      }
    }

    const uniqueCycleIds = [...new Set(rows.map((r) => r.examCycleId))];
    const uniqueParserIds = [
      ...new Set(
        rows.map((r) => r.matchedParserProfileId ?? r.parserProfileId),
      ),
    ];
    const snapshotMap = new Map<
      string,
      Awaited<ReturnType<typeof getOrLoadStatsSnapshot>>
    >();
    const parserMetaMap = new Map<string, Record<string, string>>();
    await Promise.all([
      ...uniqueCycleIds.map(async (cid) => {
        try {
          snapshotMap.set(cid, await getOrLoadStatsSnapshot(cid));
        } catch {
          // Graceful fallback if stats snapshot not ready yet.
        }
      }),
      ...uniqueParserIds.map(async (pid) => {
        try {
          const meta = await getCachedParserMeta(pid);
          parserMetaMap.set(pid, meta.subjectLabels);
        } catch {
          // Fallback to canonical Subject-1..4 labels.
        }
      }),
    ]);

    const submissions = rows.map((r) => {
      const snap = latestSnapMap.get(r.id);
      const stats = snapshotMap.get(r.examCycleId);
      const rawScore = snap?.rawScore ?? null;
      const effectiveNorm =
        snap?.normalizedScore ??
        (rawScore && stats
          ? (stats.normByShift[r.shiftKey]?.[rawScore] ?? null)
          : null);

      const overallCurve = stats?.rawCurves.overall;
      const shiftCurve = stats?.rawCurves.byShift[r.shiftKey];
      const catCurve = stats?.rawCurves.byCategory[r.verticalCategory];

      const canRank = Boolean(r.isVerified && !r.isQuarantined && rawScore);
      const overall =
        canRank && overallCurve && rawScore
          ? binarySearchRank(overallCurve, rawScore)
          : null;
      const shift =
        canRank && shiftCurve && rawScore
          ? binarySearchRank(shiftCurve, rawScore)
          : null;
      const cat =
        canRank && catCurve && rawScore
          ? binarySearchRank(catCurve, rawScore)
          : null;

      const overallAvgRaw = stats?.overallAvgRaw ?? null;
      const shiftAvgRaw = stats?.shiftAverages?.[r.shiftKey] ?? null;
      const deltaVsOverallAvg =
        rawScore && overallAvgRaw
          ? formatDecimal(parseDecimal(rawScore) - parseDecimal(overallAvgRaw))
          : null;

      // Exact BigInt section delta vs cohort average with human-readable subject labels.
      let strongestSubject: { label: string; delta: string } | null = null;
      let weakestSubject: { label: string; delta: string } | null = null;
      const labelMap =
        parserMetaMap.get(r.matchedParserProfileId ?? r.parserProfileId) ??
        null;
      if (snap?.subjectBreakdown && stats?.subjectAverages) {
        const deltas: Array<{ label: string; delta5: bigint }> = [];
        for (const sub of snap.subjectBreakdown) {
          const avg = stats.subjectAverages[sub.subject];
          if (!avg) continue;
          const displayLabel = labelMap?.[sub.subject]
            ? formatCompactSubjectLabel(labelMap[sub.subject] as string)
            : sub.subject;
          deltas.push({
            label: displayLabel,
            delta5: parseDecimal(sub.marks) - parseDecimal(avg),
          });
        }
        if (deltas.length > 0) {
          deltas.sort((a, b) =>
            a.delta5 < b.delta5 ? 1 : a.delta5 > b.delta5 ? -1 : 0,
          );
          const best = deltas[0];
          const worst = deltas[deltas.length - 1];
          if (best) {
            strongestSubject = {
              label: best.label,
              delta: formatDecimal(best.delta5),
            };
          }
          if (worst && worst.label !== best?.label) {
            weakestSubject = {
              label: worst.label,
              delta: formatDecimal(worst.delta5),
            };
          }
        }
      }

      return {
        id: r.id,
        examCycleId: r.examCycleId,
        examCycleName: r.examCycleName,
        examCycleSlug: r.examCycleSlug,
        rollNumber: r.rollNumber,
        candidateName: r.candidateName,
        shiftKey: r.shiftKey,
        verticalCategory: r.verticalCategory,
        rawScore,
        normalizedScore: effectiveNorm,
        accuracyPct: snap?.accuracyPct ?? null,
        rightCount: snap?.rightCount ?? 0,
        wrongCount: snap?.wrongCount ?? 0,
        unattemptedCount: snap?.unattemptedCount ?? 0,
        overallAvgRaw,
        shiftAvgRaw,
        deltaVsOverallAvg,
        strongestSubject,
        weakestSubject,
        overallRank: overall?.rank ?? null,
        overallTotal: overallCurve?.total ?? 0,
        overallPercentile: overall?.percentile ?? null,
        shiftRank: shift?.rank ?? null,
        shiftTotal: shiftCurve?.total ?? 0,
        categoryRank: cat?.rank ?? null,
        categoryTotal: catCurve?.total ?? 0,
        isVerified: r.isVerified,
        isQuarantined: r.isQuarantined,
        isPartial: r.isPartial,
        sourceType: r.sourceType,
        hasSourceUrl: Boolean(r.hasSourceUrl),
        hasPasscode: Boolean(r.hasPasscode),
        shareToken: r.isQuarantined ? null : signShareToken(r.id),
        createdAt: r.createdAt.toISOString(),
      };
    });

    return c.json({ submissions });
  })
  .get("/profile-change-requests", async (c) => {
    const authUser = getAuthUser(c);
    const db = getDb();
    if (!db) return c.json({ error: "Database is not configured" }, 503);

    const rows = await db
      .select({
        id: schema.profileChangeRequests.id,
        submissionId: schema.profileChangeRequests.submissionId,
        examCycleName: schema.examCycles.name,
        rollNumber: schema.profileChangeRequests.rollNumber,
        status: schema.profileChangeRequests.status,
        currentDetails: schema.profileChangeRequests.currentDetails,
        requestedDetails: schema.profileChangeRequests.requestedDetails,
        reasonNote: schema.profileChangeRequests.reasonNote,
        resolutionNote: schema.profileChangeRequests.resolutionNote,
        createdAt: schema.profileChangeRequests.createdAt,
        reviewedAt: schema.profileChangeRequests.reviewedAt,
      })
      .from(schema.profileChangeRequests)
      .innerJoin(
        schema.submissions,
        eq(schema.profileChangeRequests.submissionId, schema.submissions.id),
      )
      .innerJoin(
        schema.examCycles,
        eq(schema.profileChangeRequests.examCycleId, schema.examCycles.id),
      )
      .where(eq(schema.submissions.userId, authUser.id))
      .orderBy(desc(schema.profileChangeRequests.createdAt))
      .limit(100);

    return c.json({
      requests: rows.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
        reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
      })),
    });
  })
  .get("/local-claim-check", localClaimCheckRateLimiter, async (c) => {
    const db = getDb();
    if (!db) return c.json({ error: "Database is not configured" }, 503);

    const rawIds = (c.req.query("ids") ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const validIds = [
      ...new Set(rawIds.filter((id) => uuidParamSchema.safeParse(id).success)),
    ].slice(0, 10);

    if (validIds.length === 0) {
      return c.json({ unclaimedIds: [] });
    }

    // Return strictly whether each candidate submissionId is still unowned and non-quarantined.
    const rows = await db
      .select({ id: schema.submissions.id })
      .from(schema.submissions)
      .where(
        and(
          inArray(schema.submissions.id, validIds),
          sql`${schema.submissions.userId} IS NULL`,
          eq(schema.submissions.isQuarantined, false),
        ),
      );

    return c.json({ unclaimedIds: rows.map((r) => r.id) });
  })
  .post(
    "/claim-submission",
    claimRateLimiter,
    defineHandler({ json: claimSubmissionInputSchema })(async (c, { json }) => {
      const authUser = getAuthUser(c);
      const db = getDb();
      if (!db) return c.json({ error: "Database is not configured" }, 503);

      let target:
        | {
            id: string;
            userId: string | null;
            examCycleId: string;
            candidateKey: string | null;
            candidateName: string;
            gender: string;
            verticalCategory: string;
            passwordHash: string | null;
            dob: Date | null;
            sourceUrl: string | null;
            sourceType: string;
          }
        | undefined;
      let claimMethod = "URL";

      if (json.sourceUrl) {
        let incomingHash: string;
        try {
          incomingHash = canonicalizeSheetUrl(json.sourceUrl).canonicalUrlHash;
        } catch {
          return c.json({ error: "Invalid official response-sheet URL" }, 400);
        }
        const urlFilters = [
          eq(schema.submissions.sourceType, "URL"),
          eq(schema.submissions.isQuarantined, false),
          ...(json.examCycleId
            ? [eq(schema.submissions.examCycleId, json.examCycleId)]
            : []),
        ];
        const candidates = await db
          .select({
            id: schema.submissions.id,
            userId: schema.submissions.userId,
            examCycleId: schema.submissions.examCycleId,
            candidateKey: schema.submissions.candidateKey,
            candidateName: schema.submissions.candidateName,
            gender: schema.submissions.gender,
            verticalCategory: schema.submissions.verticalCategory,
            cycleSlug: schema.examCycles.slug,
            cycleName: schema.examCycles.name,
            examSubject: schema.submissions.examSubject,
            passwordHash: schema.submissions.passwordHash,
            dob: schema.submissions.dob,
            sourceUrl: schema.submissions.sourceUrl,
            sourceType: schema.submissions.sourceType,
          })
          .from(schema.submissions)
          .innerJoin(
            schema.examCycles,
            eq(schema.submissions.examCycleId, schema.examCycles.id),
          )
          .where(and(...urlFilters));
        const urlMatches = candidates.filter((row) => {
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
        target =
          urlMatches.find(
            (r) =>
              checkExamIdentityMatch({
                cycleSlug: r.cycleSlug,
                cycleName: r.cycleName,
                url: r.sourceUrl,
                examSubject: r.examSubject,
              }).ok,
          ) ?? urlMatches[0];
        if (!target) {
          await recordFailedClaimAttempt(authUser.id);
          return c.json(
            {
              error: "No verified scorecard matches that exact official URL.",
              code: "CLAIM_NOT_FOUND",
            },
            404,
          );
        }
        claimMethod = "OFFICIAL_URL";
      } else if (json.enckey) {
        const needle = normalizeEncKeyInput(json.enckey);
        if (needle.length < 6) {
          return c.json(
            {
              error: "Enter a valid enckey token (at least 6 characters).",
              code: "INVALID_ENCKEY",
            },
            400,
          );
        }
        const encFilters = [
          eq(schema.submissions.sourceType, "URL"),
          eq(schema.submissions.isQuarantined, false),
          ...(json.examCycleId
            ? [eq(schema.submissions.examCycleId, json.examCycleId)]
            : []),
        ];
        const candidates = await db
          .select({
            id: schema.submissions.id,
            userId: schema.submissions.userId,
            examCycleId: schema.submissions.examCycleId,
            candidateKey: schema.submissions.candidateKey,
            candidateName: schema.submissions.candidateName,
            gender: schema.submissions.gender,
            verticalCategory: schema.submissions.verticalCategory,
            cycleSlug: schema.examCycles.slug,
            cycleName: schema.examCycles.name,
            examSubject: schema.submissions.examSubject,
            passwordHash: schema.submissions.passwordHash,
            dob: schema.submissions.dob,
            sourceUrl: schema.submissions.sourceUrl,
            sourceType: schema.submissions.sourceType,
          })
          .from(schema.submissions)
          .innerJoin(
            schema.examCycles,
            eq(schema.submissions.examCycleId, schema.examCycles.id),
          )
          .where(and(...encFilters));
        const rawMatches = candidates.filter((row) => {
          if (!row.sourceUrl) return false;
          return extractUrlEncKey(row.sourceUrl) === needle;
        });
        const cleanMatches = rawMatches.filter(
          (r) =>
            checkExamIdentityMatch({
              cycleSlug: r.cycleSlug,
              cycleName: r.cycleName,
              url: r.sourceUrl,
              examSubject: r.examSubject,
            }).ok,
        );
        const matches = cleanMatches.length > 0 ? cleanMatches : rawMatches;
        if (matches.length === 0) {
          await recordFailedClaimAttempt(authUser.id);
          return c.json(
            {
              error:
                "No verified scorecard matches that enckey. Try pasting the full official URL from your browser history.",
              code: "CLAIM_NOT_FOUND",
            },
            404,
          );
        }
        if (matches.length > 1) {
          return c.json(
            {
              error:
                "Multiple scorecards matched that enckey. Select the exam or paste the full official URL.",
              code: "AMBIGUOUS_ENCKEY",
            },
            409,
          );
        }
        target = matches[0];
        claimMethod = "ENCKEY";
      } else if (
        (json.submissionId || (json.examCycleId && json.rollNumber)) &&
        json.password
      ) {
        const [row] = await db
          .select({
            id: schema.submissions.id,
            userId: schema.submissions.userId,
            examCycleId: schema.submissions.examCycleId,
            candidateKey: schema.submissions.candidateKey,
            candidateName: schema.submissions.candidateName,
            gender: schema.submissions.gender,
            verticalCategory: schema.submissions.verticalCategory,
            passwordHash: schema.submissions.passwordHash,
            dob: schema.submissions.dob,
            sourceUrl: schema.submissions.sourceUrl,
            sourceType: schema.submissions.sourceType,
          })
          .from(schema.submissions)
          .where(
            json.submissionId
              ? eq(schema.submissions.id, json.submissionId)
              : and(
                  eq(
                    schema.submissions.examCycleId,
                    json.examCycleId as string,
                  ),
                  eq(schema.submissions.rollNumber, json.rollNumber as string),
                ),
          )
          .orderBy(desc(schema.submissions.createdAt))
          .limit(1);
        if (!row) {
          await recordFailedClaimAttempt(authUser.id);
          return c.json({ error: "Scorecard not found" }, 404);
        }
        if (!row.passwordHash) {
          return c.json(
            {
              error:
                "This scorecard has no passcode. Claim it using your official link (or Roll No. + DOB for exams that include DOB).",
              code: "PASSCODE_NOT_SET",
            },
            400,
          );
        }
        const ok = await verifyPasswordArgon2id(
          json.password,
          row.passwordHash,
        );
        if (!ok) {
          await recordFailedClaimAttempt(authUser.id);
          return c.json(
            {
              error: "Incorrect scorecard passcode.",
              code: "INVALID_PASSCODE",
            },
            403,
          );
        }
        target = row;
        claimMethod = json.submissionId ? "LEGACY_PASSCODE" : "ROLL_PASSCODE";
      } else if (json.examCycleId && json.rollNumber && json.dob) {
        const [row] = await db
          .select({
            id: schema.submissions.id,
            userId: schema.submissions.userId,
            examCycleId: schema.submissions.examCycleId,
            candidateKey: schema.submissions.candidateKey,
            candidateName: schema.submissions.candidateName,
            gender: schema.submissions.gender,
            verticalCategory: schema.submissions.verticalCategory,
            passwordHash: schema.submissions.passwordHash,
            dob: schema.submissions.dob,
            sourceUrl: schema.submissions.sourceUrl,
            sourceType: schema.submissions.sourceType,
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
        if (!row) {
          await recordFailedClaimAttempt(authUser.id);
          return c.json({ error: "Scorecard not found" }, 404);
        }
        if (row.passwordHash) {
          return c.json(
            {
              error:
                "This scorecard is passcode-protected. Claim it with your passcode or exact official link.",
              code: "PASSCODE_REQUIRED",
            },
            403,
          );
        }
        const savedDob = row.dob ? row.dob.toISOString().slice(0, 10) : null;
        if (!savedDob) {
          return c.json(
            {
              error:
                "This exam's answer key does not include Date of Birth. Please claim it using the Official Link tab instead.",
              code: "URL_OR_PASSCODE_REQUIRED",
            },
            400,
          );
        }
        if (savedDob !== json.dob) {
          await recordFailedClaimAttempt(authUser.id);
          return c.json(
            {
              error: "Date of Birth did not match our saved record.",
              code: "DOB_MISMATCH",
            },
            403,
          );
        }
        target = row;
        claimMethod = "ROLL_DOB";
      }

      if (!target) {
        return c.json({ error: "Unable to match scorecard" }, 400);
      }

      const requestId = c.res.headers.get("x-request-id") ?? null;

      if (target.userId === authUser.id) {
        return c.json({
          claimed: true,
          alreadyOwned: true,
          submissionId: target.id,
        });
      }
      if (target.userId && target.userId !== authUser.id) {
        await recordFailedClaimAttempt(authUser.id);
        return c.json(
          {
            error: "This scorecard is already linked to another account.",
            code: "ALREADY_CLAIMED",
          },
          409,
        );
      }

      const [
        userRow,
        pastOwnedRows,
        recentFailedAttempts,
        recentSuccessfulClaims,
      ] = await Promise.all([
        db
          .select({ name: schema.user.name, role: schema.user.role })
          .from(schema.user)
          .where(eq(schema.user.id, authUser.id))
          .limit(1)
          .then((r) => r[0] ?? null),
        db
          .select({
            examCycleId: schema.submissions.examCycleId,
            candidateKey: schema.submissions.candidateKey,
            candidateName: schema.submissions.candidateName,
            dob: schema.submissions.dob,
            gender: schema.submissions.gender,
            verticalCategory: schema.submissions.verticalCategory,
          })
          .from(schema.submissions)
          .where(
            and(
              eq(schema.submissions.userId, authUser.id),
              eq(schema.submissions.isVerified, true),
              eq(schema.submissions.isQuarantined, false),
            ),
          ),
        getFailedClaimAttempts(authUser.id),
        getRecentSuccessfulClaims(authUser.id),
      ]);

      const actorRole = toAuditActorRole(userRow?.role ?? authUser.role);
      const risk = evaluateClaimRisk({
        isAdminBypass: (userRow?.role ?? authUser.role) === "SUPER_ADMIN",
        accountName: userRow?.name ?? authUser.name,
        target: {
          examCycleId: target.examCycleId,
          candidateKey: target.candidateKey,
          candidateName: target.candidateName,
          dobIso: target.dob ? target.dob.toISOString().slice(0, 10) : null,
          gender: target.gender,
          verticalCategory: target.verticalCategory,
          hasExistingPasscode: Boolean(target.passwordHash),
        },
        providedPasscodeVerified:
          claimMethod === "LEGACY_PASSCODE" || claimMethod === "ROLL_PASSCODE",
        pastOwned: pastOwnedRows.map((r) => ({
          examCycleId: r.examCycleId,
          candidateKey: r.candidateKey,
          candidateName: r.candidateName,
          dobIso: r.dob ? r.dob.toISOString().slice(0, 10) : null,
          gender: r.gender,
          verticalCategory: r.verticalCategory,
        })),
        recentFailedAttempts,
        recentSuccessfulClaims,
      });

      if (risk.verdict === "BLOCK") {
        await recordFailedClaimAttempt(authUser.id);
        await db.insert(schema.auditLogs).values({
          actorUserId: authUser.id,
          actorRole,
          action: "USER_CLAIM_BLOCKED_SUSPICIOUS",
          targetType: "submission",
          targetId: target.id,
          beforeJson: { userId: null },
          afterJson: {
            userId: authUser.id,
            claimMethod,
            riskScore: risk.score,
            riskSignals: risk.signals,
          },
          requestId,
        });
        return c.json(
          {
            error:
              risk.userMessage ??
              "This claim was blocked to protect student scorecards.",
            code: "SUSPICIOUS_CLAIM",
            signals: risk.signals,
          },
          403,
        );
      }

      const claimResult = await atomicClaimSubmission({
        db,
        target,
        authUserId: authUser.id,
        actorRole,
        claimMethod,
        riskScore: risk.score,
        riskSignals: risk.signals,
        requestId,
      });

      if (claimResult.outcome === "ALREADY_OWNED") {
        return c.json({
          claimed: true,
          alreadyOwned: true,
          submissionId: claimResult.submissionId,
        });
      }
      if (claimResult.outcome === "ALREADY_CLAIMED") {
        await recordFailedClaimAttempt(authUser.id);
        return c.json(
          {
            error: "This scorecard is already linked to another account.",
            code: "ALREADY_CLAIMED",
          },
          409,
        );
      }

      await recordSuccessfulClaim(authUser.id);

      return c.json({
        claimed: true,
        alreadyOwned: false,
        submissionId: claimResult.submissionId,
        claimMethod,
        ...(risk.verdict === "WARN" && risk.userMessage
          ? { warning: risk.userMessage }
          : {}),
      });
    }),
  )
  .get("/export", async (c) => {
    const authUser = getAuthUser(c);
    const db = getDb();
    if (!db) return c.json({ error: "Database is not configured" }, 503);

    const [userRow] = await db
      .select({
        id: schema.user.id,
        name: schema.user.name,
        email: schema.user.email,
        role: schema.user.role,
        emailVerified: schema.user.emailVerified,
        createdAt: schema.user.createdAt,
      })
      .from(schema.user)
      .where(eq(schema.user.id, authUser.id))
      .limit(1);

    const ownedSubmissions = await db
      .select({
        id: schema.submissions.id,
        examCycleId: schema.submissions.examCycleId,
        rollNumber: schema.submissions.rollNumber,
        candidateName: schema.submissions.candidateName,
        dob: schema.submissions.dob,
        examDate: schema.submissions.examDate,
        examTime: schema.submissions.examTime,
        shiftKey: schema.submissions.shiftKey,
        venue: schema.submissions.venue,
        examSubject: schema.submissions.examSubject,
        verticalCategory: schema.submissions.verticalCategory,
        horizontalCategory: schema.submissions.horizontalCategory,
        gender: schema.submissions.gender,
        regionCode: schema.submissions.regionCode,
        paperLanguage: schema.submissions.paperLanguage,
        extraFields: schema.submissions.extraFields,
        sourceType: schema.submissions.sourceType,
        isVerified: schema.submissions.isVerified,
        isQuarantined: schema.submissions.isQuarantined,
        createdAt: schema.submissions.createdAt,
      })
      .from(schema.submissions)
      .where(eq(schema.submissions.userId, authUser.id))
      .orderBy(desc(schema.submissions.createdAt));

    const changeRequests = await db
      .select({
        id: schema.profileChangeRequests.id,
        submissionId: schema.profileChangeRequests.submissionId,
        status: schema.profileChangeRequests.status,
        currentDetails: schema.profileChangeRequests.currentDetails,
        requestedDetails: schema.profileChangeRequests.requestedDetails,
        reasonNote: schema.profileChangeRequests.reasonNote,
        resolutionNote: schema.profileChangeRequests.resolutionNote,
        createdAt: schema.profileChangeRequests.createdAt,
        reviewedAt: schema.profileChangeRequests.reviewedAt,
      })
      .from(schema.profileChangeRequests)
      .innerJoin(
        schema.submissions,
        eq(schema.profileChangeRequests.submissionId, schema.submissions.id),
      )
      .where(eq(schema.submissions.userId, authUser.id))
      .orderBy(desc(schema.profileChangeRequests.createdAt));

    c.header(
      "Content-Disposition",
      `attachment; filename="rankpulse-profile-${new Date().toISOString().slice(0, 10)}.json"`,
    );
    c.header("Cache-Control", "private, no-store");
    return c.json({
      exportedAt: new Date().toISOString(),
      account: userRow,
      submissions: ownedSubmissions,
      profileChangeRequests: changeRequests,
    });
  });
