import { claimSubmissionInputSchema } from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import { binarySearchRank } from "../../analytics/aggregator/curves";
import { getOrLoadStatsSnapshot } from "../../analytics/aggregator/snapshot-cache";
import { canonicalizeSheetUrl } from "../../ingestion/fetch/url-canonical";
import { and, desc, eq, getDb, inArray, schema, sql } from "../../lib/infra/db";
import { verifyPasswordArgon2id } from "../../lib/security/password";
import { signShareToken } from "../../lib/security/share-token";
import { getAuthUser, requireSession } from "../../middleware/rbac";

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
        role: schema.user.role,
        emailVerified: schema.user.emailVerified,
        createdAt: schema.user.createdAt,
      })
      .from(schema.user)
      .where(eq(schema.user.id, authUser.id))
      .limit(1);

    if (!userRow) return c.json({ error: "Account not found" }, 404);

    const [countsRow] = await db
      .select({
        submissionsCount: sql<number>`count(*)::int`,
        verifiedCount: sql<number>`count(*) filter (where ${schema.submissions.isVerified} = true and ${schema.submissions.isQuarantined} = false)::int`,
      })
      .from(schema.submissions)
      .where(eq(schema.submissions.userId, authUser.id));

    const [pendingRow] = await db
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
      );

    return c.json({
      id: userRow.id,
      name: userRow.name,
      email: userRow.email,
      role: userRow.role,
      emailVerified: userRow.emailVerified,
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
        rollNumber: schema.submissions.rollNumber,
        candidateName: schema.submissions.candidateName,
        shiftKey: schema.submissions.shiftKey,
        verticalCategory: schema.submissions.verticalCategory,
        isVerified: schema.submissions.isVerified,
        isQuarantined: schema.submissions.isQuarantined,
        isPartial: schema.submissions.isPartial,
        sourceType: schema.submissions.sourceType,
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
      })
      .from(schema.scoreSnapshots)
      .where(inArray(schema.scoreSnapshots.submissionId, subIds))
      .orderBy(desc(schema.scoreSnapshots.version));

    const latestSnapMap = new Map<
      string,
      { rawScore: string; normalizedScore: string | null }
    >();
    for (const s of snaps) {
      if (!latestSnapMap.has(s.submissionId)) {
        latestSnapMap.set(s.submissionId, {
          rawScore: s.rawScore,
          normalizedScore: s.normalizedScore,
        });
      }
    }

    const uniqueCycleIds = [...new Set(rows.map((r) => r.examCycleId))];
    const snapshotMap = new Map<
      string,
      Awaited<ReturnType<typeof getOrLoadStatsSnapshot>>
    >();
    await Promise.all(
      uniqueCycleIds.map(async (cid) => {
        try {
          snapshotMap.set(cid, await getOrLoadStatsSnapshot(cid));
        } catch {
          // Graceful fallback if stats snapshot not ready yet.
        }
      }),
    );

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
        overallRank: overall?.rank ?? null,
        overallTotal: overallCurve?.total ?? 0,
        shiftRank: shift?.rank ?? null,
        shiftTotal: shiftCurve?.total ?? 0,
        categoryRank: cat?.rank ?? null,
        categoryTotal: catCurve?.total ?? 0,
        isVerified: r.isVerified,
        isQuarantined: r.isQuarantined,
        isPartial: r.isPartial,
        sourceType: r.sourceType,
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
  .post(
    "/claim-submission",
    defineHandler({ json: claimSubmissionInputSchema })(async (c, { json }) => {
      const authUser = getAuthUser(c);
      const db = getDb();
      if (!db) return c.json({ error: "Database is not configured" }, 503);

      let target:
        | {
            id: string;
            userId: string | null;
            examCycleId: string;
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
        const candidates = await db
          .select({
            id: schema.submissions.id,
            userId: schema.submissions.userId,
            examCycleId: schema.submissions.examCycleId,
            passwordHash: schema.submissions.passwordHash,
            dob: schema.submissions.dob,
            sourceUrl: schema.submissions.sourceUrl,
            sourceType: schema.submissions.sourceType,
          })
          .from(schema.submissions)
          .where(
            and(
              eq(schema.submissions.sourceType, "URL"),
              eq(schema.submissions.isQuarantined, false),
            ),
          );
        target = candidates.find((row) => {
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
        if (!target) {
          return c.json(
            {
              error: "No verified scorecard matches that exact official URL.",
              code: "CLAIM_NOT_FOUND",
            },
            404,
          );
        }
        claimMethod = "OFFICIAL_URL";
      } else if (json.submissionId && json.password) {
        const [row] = await db
          .select({
            id: schema.submissions.id,
            userId: schema.submissions.userId,
            examCycleId: schema.submissions.examCycleId,
            passwordHash: schema.submissions.passwordHash,
            dob: schema.submissions.dob,
            sourceUrl: schema.submissions.sourceUrl,
            sourceType: schema.submissions.sourceType,
          })
          .from(schema.submissions)
          .where(eq(schema.submissions.id, json.submissionId))
          .limit(1);
        if (!row) {
          return c.json({ error: "Scorecard not found" }, 404);
        }
        if (!row.passwordHash) {
          return c.json(
            {
              error:
                "This scorecard has no passcode. Claim it using your official URL or Exam + Roll No. + DOB.",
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
          return c.json(
            {
              error: "Incorrect scorecard passcode.",
              code: "INVALID_PASSCODE",
            },
            403,
          );
        }
        target = row;
        claimMethod = "LEGACY_PASSCODE";
      } else if (json.examCycleId && json.rollNumber && json.dob) {
        const [row] = await db
          .select({
            id: schema.submissions.id,
            userId: schema.submissions.userId,
            examCycleId: schema.submissions.examCycleId,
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
          return c.json({ error: "Scorecard not found" }, 404);
        }
        if (row.passwordHash) {
          return c.json(
            {
              error:
                "This scorecard is passcode-protected. Claim it with your passcode or exact official URL.",
              code: "PASSCODE_REQUIRED",
            },
            403,
          );
        }
        const savedDob = row.dob ? row.dob.toISOString().slice(0, 10) : null;
        if (!savedDob || savedDob !== json.dob) {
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

      if (target.userId === authUser.id) {
        return c.json({
          claimed: true,
          alreadyOwned: true,
          submissionId: target.id,
        });
      }
      if (target.userId && target.userId !== authUser.id) {
        return c.json(
          {
            error: "This scorecard is already linked to another account.",
            code: "ALREADY_CLAIMED",
          },
          409,
        );
      }

      const requestId = c.res.headers.get("x-request-id") ?? null;
      await db.transaction(async (tx) => {
        await tx
          .update(schema.submissions)
          .set({
            userId: authUser.id,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(schema.submissions.id, target.id),
              sql`${schema.submissions.userId} IS NULL`,
            ),
          );

        await tx.insert(schema.auditLogs).values({
          actorUserId: authUser.id,
          actorRole: "SUPPORT",
          action: "USER_CLAIMED_SUBMISSION",
          targetType: "submission",
          targetId: target.id,
          beforeJson: { userId: null },
          afterJson: { userId: authUser.id, claimMethod },
          requestId,
        });
      });

      return c.json({
        claimed: true,
        alreadyOwned: false,
        submissionId: target.id,
        claimMethod,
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
