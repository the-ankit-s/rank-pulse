import {
  adminRoleSchema,
  formatDecimal,
  parseDecimal,
  subDecimal,
} from "@repo/shared";
import { Hono } from "hono";
import {
  binarySearchRank,
  computeExactScoreCounts,
  computeInclusivePercentileFormatted,
} from "../../analytics/aggregator/curves";
import { getOrLoadStatsSnapshot } from "../../analytics/aggregator/snapshot-cache";
import { getCachedObjectionSummary } from "../../analytics/core/wrong-question";
import { and, desc, eq, getDb, schema, sql } from "../../lib/infra/db";
import {
  signShareToken,
  verifyShareToken,
} from "../../lib/security/share-token";
import { getRuntimeSettings } from "../../lib/settings/runtime-settings";
import { getOptionalSessionUser } from "../../middleware/rbac";
import { computeNextScheduledRefreshLabel } from "../../normalization/runtime/schedule";
import {
  maskPublicCandidateName,
  maskPublicRollNumber,
} from "../shared/masking";
import { uuidParamSchema } from "../shared/params";
import {
  broadcastCache,
  CATALOG_CACHE_TTL_MS,
  getCachedCycleMeta,
  getCachedParserMeta,
} from "./cache";

export async function buildSafeSharedSummary(
  token: string,
  viewerUserId?: string | null,
) {
  const verified = verifyShareToken(token);
  if (!verified) return null;

  const db = getDb();
  if (!db) {
    throw new Error("Database is not configured");
  }

  const [submission] = await db
    .select({
      id: schema.submissions.id,
      examCycleId: schema.submissions.examCycleId,
      userId: schema.submissions.userId,
      candidateName: schema.submissions.candidateName,
      shiftKey: schema.submissions.shiftKey,
      verticalCategory: schema.submissions.verticalCategory,
      gender: schema.submissions.gender,
      regionCode: schema.submissions.regionCode,
      parserProfileId: schema.submissions.parserProfileId,
      isQuarantined: schema.submissions.isQuarantined,
      isVerified: schema.submissions.isVerified,
      isPartial: schema.submissions.isPartial,
    })
    .from(schema.submissions)
    .where(eq(schema.submissions.id, verified.submissionId))
    .limit(1);

  if (!submission || submission.isQuarantined) {
    return null;
  }

  const [cycleMeta, parserMeta, latestSnapRows] = await Promise.all([
    getCachedCycleMeta(submission.examCycleId),
    getCachedParserMeta(submission.parserProfileId),
    db
      .select()
      .from(schema.scoreSnapshots)
      .where(
        and(
          eq(schema.scoreSnapshots.examCycleId, submission.examCycleId),
          eq(schema.scoreSnapshots.submissionId, submission.id),
        ),
      )
      .orderBy(desc(schema.scoreSnapshots.version))
      .limit(1),
  ]);
  const cycle = cycleMeta?.cycle;
  const latestSnap = latestSnapRows[0];

  if (!cycle || !latestSnap) return null;

  const snapshot = await getOrLoadStatsSnapshot(cycle.id);
  const snapshotNormScore =
    snapshot.normByShift[submission.shiftKey]?.[latestSnap.rawScore] ?? null;
  const effectiveNormScore = snapshotNormScore;
  const zeroRank = { rank: 0, total: 0, percentile: "0.00000" };

  const computeRank = (
    curve: (typeof snapshot.rawCurves)["overall"] | undefined,
    scoreStr: string | null,
  ) => {
    if (!submission.isVerified || scoreStr === null || !curve) {
      return { ...zeroRank, total: curve?.total ?? 0 };
    }
    return binarySearchRank(curve, scoreStr);
  };

  const subjects = latestSnap.subjectBreakdown.map((sub) => {
    const curve = submission.isVerified
      ? snapshot.subjectCurves?.[sub.subject]
      : undefined;
    const rankObj =
      curve && curve.total > 0 ? binarySearchRank(curve, sub.marks) : null;
    const accuracyPct =
      sub.attempted > 0 ? Math.round((sub.right / sub.attempted) * 100) : 0;
    return {
      subject: sub.subject,
      attempted: sub.attempted,
      unattempted: sub.unattempted,
      right: sub.right,
      wrong: sub.wrong,
      marks: sub.marks,
      accuracyPct,
      subjectRank: rankObj && rankObj.rank > 0 ? rankObj.rank : null,
    };
  });

  const shiftRow = snapshot.shifts.find(
    (s) => s.shiftKey === submission.shiftKey,
  );

  const isClaimed = Boolean(submission.userId);
  const isOwner = Boolean(
    viewerUserId && submission.userId && viewerUserId === submission.userId,
  );

  return {
    token,
    viewerAccess: {
      isClaimed,
      isOwner,
      ownerSubmissionId: isOwner ? submission.id : null,
    },
    examCycle: {
      id: cycle.id,
      slug: cycle.slug,
      name: cycle.name,
      maxMarks: cycle.markingScheme.maxMarks,
      challengeFeeInr: cycle.challengeFeeInr,
    },
    candidate: {
      displayName: maskPublicCandidateName(submission.candidateName),
      category: submission.verticalCategory,
      regionCode: submission.regionCode ?? "",
      gender: submission.gender,
      shiftKey: submission.shiftKey,
      shiftMeanRawScore: shiftRow?.meanRawScore ?? null,
      isVerified: submission.isVerified,
      isPartial: submission.isPartial,
      snapshotStage: latestSnap.snapshotStage,
    },
    score: {
      rawScore: latestSnap.rawScore,
      normalizedScore: effectiveNormScore,
      primaryFormulaLabel: snapshot.primaryFormulaLabel ?? "Formula-1",
      bonusMarks: latestSnap.bonusMarks,
      accuracyPct: latestSnap.accuracyPct,
      attemptedCount: latestSnap.attemptedCount,
      unattemptedCount: latestSnap.unattemptedCount,
      rightCount: latestSnap.rightCount,
      wrongCount: latestSnap.wrongCount,
    },
    ranks: {
      overall: computeRank(snapshot.rawCurves.overall, latestSnap.rawScore),
      shift: computeRank(
        snapshot.rawCurves.byShift[submission.shiftKey],
        latestSnap.rawScore,
      ),
      category: computeRank(
        snapshot.rawCurves.byCategory[submission.verticalCategory],
        latestSnap.rawScore,
      ),
      overallNormalized: computeRank(
        snapshot.normCurves.overall,
        effectiveNormScore,
      ),
      categoryNormalized: computeRank(
        snapshot.normCurves.byCategory[submission.verticalCategory],
        effectiveNormScore,
      ),
    },
    subjects,
    subjectLabels: parserMeta.subjectLabels,
    averages: {
      all: snapshot.overallAvgRaw,
      shift: snapshot.shiftAverages[submission.shiftKey] ?? null,
      category: snapshot.categoryAverages[submission.verticalCategory] ?? null,
    },
    snapshotBuiltAt: snapshot.builtAt,
  };
}

export const publicScorecardsRouter = new Hono()
  .get("/scorecards/:submissionId", async (c) => {
    const submissionId = c.req.param("submissionId");
    if (!uuidParamSchema.safeParse(submissionId).success) {
      return c.json({ error: "Invalid submissionId UUID" }, 400);
    }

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
        parserProfileId: schema.submissions.parserProfileId,
        parsedPayload: schema.submissions.parsedPayload,
        isQuarantined: schema.submissions.isQuarantined,
        isVerified: schema.submissions.isVerified,
        isPartial: schema.submissions.isPartial,
        partialProgress: schema.submissions.partialProgress,
        createdAt: schema.submissions.createdAt,
      })
      .from(schema.submissions)
      .where(eq(schema.submissions.id, submissionId))
      .limit(1);

    if (!submission) {
      return c.json({ error: "Scorecard not found" }, 404);
    }

    const [cycleMeta, latestSnapRows, parserMeta, snapshot, runtimeSettings] =
      await Promise.all([
        getCachedCycleMeta(submission.examCycleId),
        db
          .select()
          .from(schema.scoreSnapshots)
          .where(
            and(
              eq(schema.scoreSnapshots.examCycleId, submission.examCycleId),
              eq(schema.scoreSnapshots.submissionId, submission.id),
            ),
          )
          .orderBy(desc(schema.scoreSnapshots.version))
          .limit(1),
        getCachedParserMeta(submission.parserProfileId),
        getOrLoadStatsSnapshot(submission.examCycleId),
        getRuntimeSettings(),
      ]);

    const cycle = cycleMeta?.cycle;
    if (!cycle) {
      return c.json({ error: "Exam cycle not found" }, 404);
    }
    const latestSnap = latestSnapRows[0];
    if (!latestSnap) {
      return c.json({ error: "Score snapshot not found" }, 404);
    }
    const vacancies = cycleMeta?.vacancies ?? [];

    const viewParam =
      c.req.query("view") === "normalized" ? "normalized" : "raw";
    const histCatParam = c.req.query("histCat") ?? "ALL";
    const histGenderRaw = c.req.query("histGender") ?? "ALL";
    const histGenderParam =
      histGenderRaw === "MALE" || histGenderRaw === "FEMALE"
        ? histGenderRaw
        : "ALL";

    // Prefer active PRIMARY formula output so stale pre-change scores never leak when gated out.
    const snapshotNormScore =
      snapshot.normByShift[submission.shiftKey]?.[latestSnap.rawScore] ?? null;
    const effectiveNormScore = snapshotNormScore;
    const useNorm = viewParam === "normalized" && effectiveNormScore !== null;
    const targetScoreStr = useNorm ? effectiveNormScore : latestSnap.rawScore;
    const targetScoreScaled = parseDecimal(targetScoreStr);

    const allAvg = useNorm
      ? (snapshot.normOverallAvg ?? null)
      : snapshot.overallAvgRaw;
    const shiftAvg = useNorm
      ? (snapshot.normShiftAverages?.[submission.shiftKey] ?? null)
      : (snapshot.shiftAverages[submission.shiftKey] ?? null);
    const catAvg = useNorm
      ? (snapshot.normCategoryAverages?.[submission.verticalCategory] ?? null)
      : (snapshot.categoryAverages[submission.verticalCategory] ?? null);

    const deltaOrNull = (avg: string | null) =>
      avg === null
        ? null
        : formatDecimal(subDecimal(targetScoreScaled, parseDecimal(avg)));

    const activeCurves = useNorm ? snapshot.normCurves : snapshot.rawCurves;
    const pctPlaces =
      snapshot.primaryFormulaMeta?.percentileDecimals === 5 ? 5 : 7;
    const userShiftPercentileInclusive = submission.isVerified
      ? computeInclusivePercentileFormatted(
          snapshot.rawCurves.byShift[submission.shiftKey],
          latestSnap.rawScore,
          pctPlaces,
        )
      : null;
    const exactCounts = submission.isVerified
      ? computeExactScoreCounts(activeCurves.overall, targetScoreStr)
      : {
          atOrAbove: 0,
          below: 0,
          exact: 0,
          total: snapshot.rawCurves.overall.total,
        };
    const sgKey = `${submission.shiftKey}||${submission.gender}`;
    const cgKey = `${submission.verticalCategory}||${submission.gender}`;

    const zeroRank = { rank: 0, total: 0, percentile: "0.00000" };
    const computeRankSet = (
      curves: typeof snapshot.rawCurves,
      scoreStr: string | null,
    ) => {
      if (!submission.isVerified || scoreStr === null) {
        return {
          overall: {
            ...zeroRank,
            total: curves.overall.total,
          },
          shift: {
            ...zeroRank,
            total: curves.byShift[submission.shiftKey]?.total ?? 0,
          },
          category: {
            ...zeroRank,
            total: curves.byCategory[submission.verticalCategory]?.total ?? 0,
          },
          overallGender: {
            ...zeroRank,
            total: curves.byGender?.[submission.gender]?.total ?? 0,
          },
          shiftGender: {
            ...zeroRank,
            total: curves.byShiftGender[sgKey]?.total ?? 0,
          },
          categoryGender: {
            ...zeroRank,
            total: curves.byCategoryGender[cgKey]?.total ?? 0,
          },
        };
      }
      return {
        overall: binarySearchRank(curves.overall, scoreStr),
        shift: binarySearchRank(curves.byShift[submission.shiftKey], scoreStr),
        category: binarySearchRank(
          curves.byCategory[submission.verticalCategory],
          scoreStr,
        ),
        overallGender: binarySearchRank(
          curves.byGender?.[submission.gender],
          scoreStr,
        ),
        shiftGender: binarySearchRank(curves.byShiftGender[sgKey], scoreStr),
        categoryGender: binarySearchRank(
          curves.byCategoryGender[cgKey],
          scoreStr,
        ),
      };
    };

    const histogramBuckets =
      histGenderParam !== "ALL"
        ? (snapshot.histogramBuckets.byCategoryGender?.[
            `${histCatParam}||${histGenderParam}`
          ] ?? [])
        : (snapshot.histogramBuckets.byCategory[histCatParam] ??
          snapshot.histogramBuckets.byCategory.ALL ??
          []);
    const histTotalCandidates = histogramBuckets.reduce(
      (sum, b) => sum + b.count,
      0,
    );

    // Real per-subject rank from snapshot subjectCurves (only for verified submissions).
    const subjectBreakdownWithRanks = latestSnap.subjectBreakdown.map((sub) => {
      if (!submission.isVerified) return { ...sub, subjectRank: undefined };
      const curve = snapshot.subjectCurves?.[sub.subject];
      if (!curve || curve.total <= 0) return { ...sub, subjectRank: undefined };
      const r = binarySearchRank(curve, sub.marks);
      return { ...sub, subjectRank: r.rank > 0 ? r.rank : undefined };
    });

    // Secondary normalization slot scores (e.g., Formula-1 vs Formula-2 comparison).
    const secondaryNormalizedScores = (snapshot.secondaryNormSlots ?? []).map(
      (slot) => ({
        slot: slot.slot,
        label: slot.label,
        strategyType: slot.strategyType,
        score: slot.byShift[submission.shiftKey]?.[latestSnap.rawScore] ?? null,
      }),
    );

    // Public Top Rankers preview: send top 5 rows inline; full modal uses cached paginated /leaderboard.
    const allMaskedRankers = runtimeSettings.championsEnabled
      ? snapshot.topRankers.map((row) => {
          const isSelf = row.submissionId === submission.id;
          return {
            rank: row.rank,
            rollNumber: isSelf
              ? row.rollNumber
              : maskPublicRollNumber(row.rollNumber),
            candidateName: isSelf
              ? row.candidateName
              : maskPublicCandidateName(row.candidateName),
            shiftKey: row.shiftKey,
            verticalCategory: row.verticalCategory,
            horizontalCategory: row.horizontalCategory,
            gender: row.gender,
            regionCode: row.regionCode,
            paperLanguage: row.paperLanguage,
            rawScore: row.rawScore,
            normalizedScore: row.normalizedScore,
            isCurrentCandidate: isSelf,
          };
        })
      : [];
    const topRankers = allMaskedRankers.slice(0, 7);
    const topRankersTotal = allMaskedRankers.length;

    // Cached real Telegram broadcast notes for this exam cycle (zero fake posts).
    let recentBroadcasts: Array<{
      id: string;
      channel: string;
      title: string;
      body: string;
      categoryTag: string;
      publishedAt: string;
    }> = [];
    const cachedBc = broadcastCache.get(cycle.id);
    if (cachedBc && Date.now() - cachedBc.loadedAtMs < CATALOG_CACHE_TTL_MS) {
      recentBroadcasts = cachedBc.items;
    } else {
      const bcRows = await db
        .select({
          id: schema.broadcastNotes.id,
          channel: schema.broadcastNotes.channel,
          title: schema.broadcastNotes.title,
          body: schema.broadcastNotes.body,
          categoryTag: schema.broadcastNotes.categoryTag,
          publishedAt: schema.broadcastNotes.publishedAt,
          createdAt: schema.broadcastNotes.createdAt,
        })
        .from(schema.broadcastNotes)
        .where(
          and(
            eq(schema.broadcastNotes.examCycleId, cycle.id),
            eq(schema.broadcastNotes.status, "PUBLISHED"),
          ),
        )
        .orderBy(desc(schema.broadcastNotes.publishedAt))
        .limit(3);
      recentBroadcasts = bcRows.map((b) => ({
        id: b.id,
        channel: b.channel,
        title: b.title,
        body: b.body,
        categoryTag: b.categoryTag,
        publishedAt: (b.publishedAt ?? b.createdAt).toISOString(),
      }));
      broadcastCache.set(cycle.id, {
        items: recentBroadcasts,
        loadedAtMs: Date.now(),
      });
    }

    const categoryStats = Object.entries(snapshot.categoryAverages).map(
      ([category, avgRawScore]) => ({
        category,
        avgRawScore,
        candidateCount: snapshot.categoryCounts?.[category] ?? 0,
      }),
    );
    const genderStats = Object.entries(snapshot.genderAverages ?? {}).map(
      ([gender, avgRawScore]) => ({
        gender,
        avgRawScore,
        candidateCount: snapshot.genderCounts?.[gender] ?? 0,
      }),
    );

    c.header("Cache-Control", "private, no-store");
    c.header("X-Content-Type-Options", "nosniff");

    // Active answer-key question score diffs for this submission
    const questionDiffs = cycle.activeAnswerKeyReleaseId
      ? await db
          .select({
            questionId: schema.questionScoreDiffs.questionId,
            flipState: schema.questionScoreDiffs.flipState,
            tentativeStatus: schema.questionScoreDiffs.tentativeStatus,
            finalStatus: schema.questionScoreDiffs.finalStatus,
            scoreDelta: schema.questionScoreDiffs.scoreDelta,
          })
          .from(schema.questionScoreDiffs)
          .where(
            and(
              eq(
                schema.questionScoreDiffs.releaseId,
                cycle.activeAnswerKeyReleaseId,
              ),
              eq(schema.questionScoreDiffs.submissionId, submission.id),
            ),
          )
      : [];

    // Read cached wrong-question summary (never scan full shift rows on scorecard requests).
    const cachedObjections = await getCachedObjectionSummary(
      cycle.id,
      submission.shiftKey,
    );

    // Unstripped raw metadata strings from parsedPayload when available
    const payloadMeta = (
      submission.parsedPayload as { metadata?: Record<string, string> }
    )?.metadata;

    // Fetch pending and most-recently-resolved profile-change requests (no admin PII exposed).
    const [
      pendingChange,
      latestResolvedChange,
      priorChangesRow,
      hasPasscodeRow,
    ] = await Promise.all([
      db
        .select({
          id: schema.profileChangeRequests.id,
          requestedDetails: schema.profileChangeRequests.requestedDetails,
          reasonNote: schema.profileChangeRequests.reasonNote,
          createdAt: schema.profileChangeRequests.createdAt,
        })
        .from(schema.profileChangeRequests)
        .where(
          and(
            eq(schema.profileChangeRequests.submissionId, submission.id),
            eq(schema.profileChangeRequests.status, "PENDING"),
          ),
        )
        .limit(1)
        .then((r) => r[0] ?? null),
      db
        .select({
          id: schema.profileChangeRequests.id,
          status: schema.profileChangeRequests.status,
          currentDetails: schema.profileChangeRequests.currentDetails,
          requestedDetails: schema.profileChangeRequests.requestedDetails,
          resolutionNote: schema.profileChangeRequests.resolutionNote,
          reviewedAt: schema.profileChangeRequests.reviewedAt,
          createdAt: schema.profileChangeRequests.createdAt,
        })
        .from(schema.profileChangeRequests)
        .where(
          and(
            eq(schema.profileChangeRequests.submissionId, submission.id),
            sql`${schema.profileChangeRequests.status} IN ('APPROVED', 'AUTO_APPROVED', 'REJECTED')`,
          ),
        )
        .orderBy(
          desc(
            sql`COALESCE(${schema.profileChangeRequests.reviewedAt}, ${schema.profileChangeRequests.createdAt})`,
          ),
        )
        .limit(1)
        .then((r) => r[0] ?? null),
      db
        .select({
          count: sql<number>`count(*)::int`,
        })
        .from(schema.profileChangeRequests)
        .where(
          and(
            eq(schema.profileChangeRequests.submissionId, submission.id),
            sql`${schema.profileChangeRequests.status} IN ('AUTO_APPROVED', 'APPROVED')`,
          ),
        )
        .then((r) => r[0] ?? null),
      db
        .select({
          hasPasscode: sql<boolean>`(${schema.submissions.passwordHash} IS NOT NULL)`,
        })
        .from(schema.submissions)
        .where(eq(schema.submissions.id, submission.id))
        .limit(1)
        .then((r) => r[0] ?? null),
    ]);

    const viewer = await getOptionalSessionUser(c);
    const isAdminViewer = viewer
      ? adminRoleSchema.safeParse(viewer.role).success
      : false;
    const isOwner = Boolean(
      viewer && submission.userId && viewer.id === submission.userId,
    );
    const isClaimed = Boolean(submission.userId);
    const canViewUnmasked = isOwner || isAdminViewer;

    c.header("Cache-Control", "private, no-store");
    c.header("X-Robots-Tag", "noindex, nofollow");

    const eligibleShiftCount =
      snapshot.eligibleShiftCount ??
      snapshot.shifts.filter(
        (s) => s.candidateCount >= snapshot.minShiftSamplesForNorm,
      ).length;
    const totalShiftCount = snapshot.totalShiftCount ?? snapshot.shifts.length;

    return c.json({
      provisional: true,
      snapshotBuiltAt: snapshot.builtAt,
      minShiftSamplesForNorm: snapshot.minShiftSamplesForNorm,
      shiftSampleCount: snapshot.shiftCounts[submission.shiftKey] ?? 0,
      eligibleShiftCount,
      totalShiftCount,
      overallUnweightedShiftAvgRaw:
        snapshot.overallUnweightedShiftAvgRaw ?? null,
      primaryFormulaMeta: snapshot.primaryFormulaMeta ?? null,
      userShiftPercentileInclusive,
      exactOverallAtOrAbove: exactCounts.atOrAbove,
      exactOverallBelow: exactCounts.below,
      exactOverallBand: exactCounts.exact,
      normScheduleSummary: computeNextScheduledRefreshLabel({
        mode: runtimeSettings.normScheduleMode,
        dailyRunTimeIst: runtimeSettings.normDailyRunTimeIst,
        intervalMs: runtimeSettings.aggregatorIntervalMs,
      }),
      viewerAccess: {
        isAuthenticated: Boolean(viewer),
        isOwner,
        isClaimed,
        isAdmin: isAdminViewer,
        canMutate: isOwner,
      },
      flags: {
        chartsEnabled: runtimeSettings.chartsEnabled,
        championsEnabled: runtimeSettings.championsEnabled,
      },
      examCycle: cycle,
      submission: {
        submissionId: submission.id,
        shareToken: submission.isQuarantined
          ? null
          : signShareToken(submission.id),
        isQuarantined: submission.isQuarantined,
        isVerified: submission.isVerified,
        isPartial: submission.isPartial,
        partialProgress: submission.partialProgress ?? null,
        parserProfileVersion: parserMeta.version,
        verticalCategory: submission.verticalCategory,
        horizontalCategory: submission.horizontalCategory,
        gender: submission.gender,
        regionCode: submission.regionCode ?? "",
        paperLanguage: submission.paperLanguage,
        shiftKey: submission.shiftKey,
        metadata: {
          candidateName: canViewUnmasked
            ? (payloadMeta?.candidateName ?? submission.candidateName)
            : maskPublicCandidateName(
                payloadMeta?.candidateName ?? submission.candidateName,
              ),
          rollNumber: canViewUnmasked
            ? (payloadMeta?.rollNumber ?? submission.rollNumber)
            : maskPublicRollNumber(
                payloadMeta?.rollNumber ?? submission.rollNumber,
              ),
          dob: canViewUnmasked
            ? (payloadMeta?.dob ??
              submission.dob?.toISOString().slice(0, 10) ??
              "")
            : "",
          examDate:
            payloadMeta?.examDate ??
            submission.examDate?.toISOString().slice(0, 10) ??
            "",
          examTime: payloadMeta?.examTime ?? submission.examTime ?? "",
          venue: canViewUnmasked
            ? (payloadMeta?.venue ?? submission.venue ?? "")
            : "",
          examSubject: payloadMeta?.examSubject ?? submission.examSubject ?? "",
        },
        score: {
          rawScore: latestSnap.rawScore,
          bonusMarks: latestSnap.bonusMarks,
          bonusIncludedInTotal: latestSnap.bonusIncludedInTotal,
          totalScore: latestSnap.rawScore,
          accuracyPct: latestSnap.accuracyPct,
          attemptedCount: latestSnap.attemptedCount,
          unattemptedCount: latestSnap.unattemptedCount,
          rightCount: latestSnap.rightCount,
          wrongCount: latestSnap.wrongCount,
        },
        normalizedScore: effectiveNormScore,
        primaryFormulaLabel: snapshot.primaryFormulaLabel ?? "Formula-1",
        secondaryNormalizedScores,
        scoreDiffFromPrevious: latestSnap.scoreDiffFromPrevious,
        snapshotStage: latestSnap.snapshotStage,
        rankMetrics: latestSnap.rankMetrics,
        subjectBreakdown: subjectBreakdownWithRanks,
        subjectLabels: parserMeta.subjectLabels,
      },
      ranks: computeRankSet(activeCurves, targetScoreStr),
      normalizedRanks:
        effectiveNormScore !== null && snapshot.normCurves.overall.total > 0
          ? computeRankSet(snapshot.normCurves, effectiveNormScore)
          : undefined,
      averages: {
        all: { avg: allAvg, delta: deltaOrNull(allAvg) },
        shift: { avg: shiftAvg, delta: deltaOrNull(shiftAvg) },
        category: { avg: catAvg, delta: deltaOrNull(catAvg) },
      },
      categoryStats,
      genderStats,
      subjectAverages: snapshot.subjectAverages,
      subjectAccuracyAverages: snapshot.subjectAccuracyAverages ?? {},
      seriousCandidateCount:
        snapshot.seriousCandidateCount ?? snapshot.totalVerified,
      seriousThresholdMarks: snapshot.seriousThresholdMarks ?? "0.00000",
      seriousFallbackUsed: Boolean(snapshot.seriousFallbackUsed),
      shifts: snapshot.shifts,
      histogram: {
        stepSize: snapshot.histogramBuckets.stepSize,
        totalCandidates: histTotalCandidates,
        buckets: histogramBuckets,
        byCategory: snapshot.histogramBuckets.byCategory,
        byCategoryGender: snapshot.histogramBuckets.byCategoryGender ?? {},
      },
      pendingProfileChangeRequest:
        canViewUnmasked && pendingChange
          ? {
              id: pendingChange.id,
              requestedDetails: pendingChange.requestedDetails,
              reasonNote: pendingChange.reasonNote,
              createdAt: pendingChange.createdAt.toISOString(),
            }
          : null,
      latestResolvedProfileChange:
        canViewUnmasked && latestResolvedChange
          ? {
              id: latestResolvedChange.id,
              status: latestResolvedChange.status as
                | "AUTO_APPROVED"
                | "APPROVED"
                | "REJECTED",
              currentDetails: latestResolvedChange.currentDetails,
              requestedDetails: latestResolvedChange.requestedDetails,
              resolutionNote: latestResolvedChange.resolutionNote,
              reviewedAt: (
                latestResolvedChange.reviewedAt ??
                latestResolvedChange.createdAt
              ).toISOString(),
            }
          : null,
      usedProfileCorrections: priorChangesRow?.count ?? 0,
      hasPasscode: Boolean(hasPasscodeRow?.hasPasscode),
      questionDiffs,
      objections: cachedObjections?.items ?? [],
      vacancies,
      topRankers,
      topRankersTotal,
      recentBroadcasts,
      availableShifts: snapshot.availableShifts,
    });
  })
  .get("/shared/:token", async (c) => {
    const db = getDb();
    if (!db) {
      return c.json({ error: "Database is not configured" }, 503);
    }
    const token = c.req.param("token");
    const viewer = await getOptionalSessionUser(c);
    const summary = await buildSafeSharedSummary(token, viewer?.id ?? null);
    if (!summary) {
      return c.json({ error: "Shared scorecard not found or invalid" }, 404);
    }
    c.header("Cache-Control", "private, no-store");
    c.header("X-Content-Type-Options", "nosniff");
    return c.json(summary);
  });
