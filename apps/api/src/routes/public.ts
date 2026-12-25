import {
  divBigIntRoundHalfUp,
  formatDecimal,
  NORMALIZED_SUBJECTS,
  parseDecimal,
  SCALE_FACTOR,
  type SubjectScore,
  subDecimal,
  VERTICAL_CATEGORIES,
  type VerticalCategory,
} from "@repo/shared";
import { Hono } from "hono";
import { z } from "zod";
import { computeShiftDifficulty } from "../analytics/shift-stats";
import {
  DEFAULT_OBJECTION_THRESHOLDS,
  detectWrongQuestions,
} from "../analytics/wrong-question";
import { and, desc, eq, getDb, schema, sql } from "../lib/db";

const uuidParamSchema = z.uuid();

function latestSnapshotVersionSubquery(examCycleId: string) {
  return sql`${schema.scoreSnapshots.version} = (
    SELECT MAX(ss2.version)
    FROM score_snapshots ss2
    WHERE ss2.submission_id = ${schema.submissions.id}
      AND ss2.exam_cycle_id = ${examCycleId}
  )`;
}

function avgDecimalStrings(values: string[]): string | null {
  if (values.length === 0) return null;
  let sum = 0n;
  for (const val of values) {
    sum += parseDecimal(val);
  }
  return formatDecimal(divBigIntRoundHalfUp(sum, BigInt(values.length)));
}

function computeRankAndPct(
  scores: bigint[],
  target: bigint,
): { rank: number; total: number; percentile: string } {
  const total = scores.length;
  if (total === 0) return { rank: 0, total: 0, percentile: "0.00000" };
  let higher = 0;
  let atOrBelow = 0;
  for (const s of scores) {
    if (s > target) higher++;
    else atOrBelow++;
  }
  const rank = higher + 1;
  const pctScaled = divBigIntRoundHalfUp(
    BigInt(atOrBelow) * 100n * SCALE_FACTOR,
    BigInt(total),
  );
  return { rank, total, percentile: formatDecimal(pctScaled) };
}

export const publicRouter = new Hono()
  .get("/exam-cycles", async (c) => {
    const db = getDb();
    if (!db) {
      return c.json({ error: "Database is not configured" }, 503);
    }

    const cycles = await db
      .select({
        id: schema.examCycles.id,
        slug: schema.examCycles.slug,
        name: schema.examCycles.name,
        examBody: schema.examCycles.examBody,
        regionType: schema.examCycles.regionType,
        supportedLanguages: schema.examCycles.supportedLanguages,
        markingScheme: schema.examCycles.markingScheme,
        extraFieldsSchema: schema.examCycles.extraFieldsSchema,
        challengeFeeInr: schema.examCycles.challengeFeeInr,
        status: schema.examCycles.status,
        examStartAt: schema.examCycles.examStartAt,
        examEndAt: schema.examCycles.examEndAt,
        rankRefreshAt: schema.examCycles.rankRefreshAt,
        activeParserProfileId: schema.examCycles.activeParserProfileId,
        activeNormalizationFormulaId:
          schema.examCycles.activeNormalizationFormulaId,
        activeAnswerKeyReleaseId: schema.examCycles.activeAnswerKeyReleaseId,
      })
      .from(schema.examCycles)
      .where(sql`${schema.examCycles.status} <> 'ARCHIVED'`)
      .orderBy(desc(schema.examCycles.createdAt));

    const counts = await db
      .select({
        examCycleId: schema.submissions.examCycleId,
        count: sql<number>`count(*)::int`,
      })
      .from(schema.submissions)
      .where(eq(schema.submissions.isQuarantined, false))
      .groupBy(schema.submissions.examCycleId);

    const countById = new Map(counts.map((r) => [r.examCycleId, r.count]));

    return c.json({
      examCycles: cycles.map((cycle) => ({
        ...cycle,
        candidateCount: countById.get(cycle.id) ?? 0,
      })),
    });
  })
  .get("/exam-cycles/:slugOrId", async (c) => {
    const slugOrId = c.req.param("slugOrId");
    const db = getDb();
    if (!db) {
      return c.json({ error: "Database is not configured" }, 503);
    }

    const isUuid = uuidParamSchema.safeParse(slugOrId).success;
    const [cycle] = await db
      .select({
        id: schema.examCycles.id,
        slug: schema.examCycles.slug,
        name: schema.examCycles.name,
        examBody: schema.examCycles.examBody,
        regionType: schema.examCycles.regionType,
        supportedLanguages: schema.examCycles.supportedLanguages,
        markingScheme: schema.examCycles.markingScheme,
        extraFieldsSchema: schema.examCycles.extraFieldsSchema,
        challengeFeeInr: schema.examCycles.challengeFeeInr,
        status: schema.examCycles.status,
        examStartAt: schema.examCycles.examStartAt,
        examEndAt: schema.examCycles.examEndAt,
        rankRefreshAt: schema.examCycles.rankRefreshAt,
        activeParserProfileId: schema.examCycles.activeParserProfileId,
        activeNormalizationFormulaId:
          schema.examCycles.activeNormalizationFormulaId,
        activeAnswerKeyReleaseId: schema.examCycles.activeAnswerKeyReleaseId,
      })
      .from(schema.examCycles)
      .where(
        isUuid
          ? eq(schema.examCycles.id, slugOrId)
          : eq(schema.examCycles.slug, slugOrId),
      )
      .limit(1);

    if (!cycle) {
      return c.json({ error: "Exam cycle not found" }, 404);
    }

    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.submissions)
      .where(
        and(
          eq(schema.submissions.examCycleId, cycle.id),
          eq(schema.submissions.isQuarantined, false),
        ),
      );

    return c.json({
      examCycle: {
        ...cycle,
        candidateCount: countRow?.count ?? 0,
      },
    });
  })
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
        parserProfileId: schema.submissions.parserProfileId,
        parsedPayload: schema.submissions.parsedPayload,
        isQuarantined: schema.submissions.isQuarantined,
        createdAt: schema.submissions.createdAt,
      })
      .from(schema.submissions)
      .where(eq(schema.submissions.id, submissionId))
      .limit(1);

    if (!submission) {
      return c.json({ error: "Scorecard not found" }, 404);
    }

    const [cycle] = await db
      .select({
        id: schema.examCycles.id,
        slug: schema.examCycles.slug,
        name: schema.examCycles.name,
        examBody: schema.examCycles.examBody,
        regionType: schema.examCycles.regionType,
        markingScheme: schema.examCycles.markingScheme,
        challengeFeeInr: schema.examCycles.challengeFeeInr,
        objectionThresholds: schema.examCycles.objectionThresholds,
        activeAnswerKeyReleaseId: schema.examCycles.activeAnswerKeyReleaseId,
        activeNormalizationFormulaId:
          schema.examCycles.activeNormalizationFormulaId,
        rankRefreshAt: schema.examCycles.rankRefreshAt,
      })
      .from(schema.examCycles)
      .where(eq(schema.examCycles.id, submission.examCycleId))
      .limit(1);

    if (!cycle) {
      return c.json({ error: "Exam cycle not found" }, 404);
    }

    const [latestSnap] = await db
      .select()
      .from(schema.scoreSnapshots)
      .where(
        and(
          eq(schema.scoreSnapshots.examCycleId, cycle.id),
          eq(schema.scoreSnapshots.submissionId, submission.id),
        ),
      )
      .orderBy(desc(schema.scoreSnapshots.version))
      .limit(1);

    if (!latestSnap) {
      return c.json({ error: "Score snapshot not found" }, 404);
    }

    const [parserProfile] = await db
      .select({ version: schema.parserProfiles.version })
      .from(schema.parserProfiles)
      .where(eq(schema.parserProfiles.id, submission.parserProfileId))
      .limit(1);

    // Load all clean submissions + latest snapshots for this cycle (strictly excluding quarantined rows).
    const peerRows = await db
      .select({
        id: schema.submissions.id,
        rollNumber: schema.submissions.rollNumber,
        candidateName: schema.submissions.candidateName,
        shiftKey: schema.submissions.shiftKey,
        verticalCategory: schema.submissions.verticalCategory,
        horizontalCategory: schema.submissions.horizontalCategory,
        gender: schema.submissions.gender,
        regionCode: schema.submissions.regionCode,
        paperLanguage: schema.submissions.paperLanguage,
        parsedPayload: schema.submissions.parsedPayload,
        rawScore: schema.scoreSnapshots.rawScore,
        normalizedScore: schema.scoreSnapshots.normalizedScore,
        subjectBreakdown: schema.scoreSnapshots.subjectBreakdown,
      })
      .from(schema.submissions)
      .innerJoin(
        schema.scoreSnapshots,
        and(
          eq(schema.scoreSnapshots.submissionId, schema.submissions.id),
          eq(schema.scoreSnapshots.examCycleId, cycle.id),
          latestSnapshotVersionSubquery(cycle.id),
        ),
      )
      .where(
        and(
          eq(schema.submissions.examCycleId, cycle.id),
          eq(schema.submissions.isQuarantined, false),
        ),
      );

    const viewParam =
      c.req.query("view") === "normalized" ? "normalized" : "raw";
    const histCatParam = c.req.query("histCat") ?? "ALL";
    const targetScoreStr =
      viewParam === "normalized"
        ? (latestSnap.normalizedScore ?? latestSnap.rawScore)
        : latestSnap.rawScore;
    const targetScoreScaled = parseDecimal(targetScoreStr);
    const targetRawScaled = parseDecimal(latestSnap.rawScore);

    const peerRawScoreStrings = peerRows.map((p) => p.rawScore);
    const peerScoreScaled = peerRows.map((p) =>
      parseDecimal(
        viewParam === "normalized"
          ? (p.normalizedScore ?? p.rawScore)
          : p.rawScore,
      ),
    );

    const shiftPeers = peerRows.filter(
      (p) => p.shiftKey === submission.shiftKey,
    );
    const catPeers = peerRows.filter(
      (p) => p.verticalCategory === submission.verticalCategory,
    );
    const shiftGenderPeers = shiftPeers.filter(
      (p) => p.gender === submission.gender,
    );
    const catGenderPeers = catPeers.filter(
      (p) => p.gender === submission.gender,
    );

    const toScaled = (rows: typeof peerRows) =>
      rows.map((p) =>
        parseDecimal(
          viewParam === "normalized"
            ? (p.normalizedScore ?? p.rawScore)
            : p.rawScore,
        ),
      );

    const allAvg = avgDecimalStrings(peerRawScoreStrings);
    const shiftAvg = avgDecimalStrings(shiftPeers.map((p) => p.rawScore));
    const catAvg = avgDecimalStrings(catPeers.map((p) => p.rawScore));

    const deltaOrNull = (avg: string | null) =>
      avg === null
        ? null
        : formatDecimal(subDecimal(targetRawScaled, parseDecimal(avg)));

    // Subject-wise averages across clean peers
    const subjectAverages: Record<string, string | null> = {};
    for (const subject of NORMALIZED_SUBJECTS) {
      const vals: string[] = [];
      for (const peer of peerRows) {
        const match = (peer.subjectBreakdown as SubjectScore[]).find(
          (s) => s.subject === subject,
        );
        if (match) vals.push(match.marks);
      }
      subjectAverages[subject] = avgDecimalStrings(vals);
    }

    // Shift difficulty table
    const shifts = computeShiftDifficulty(
      peerRows.map((p) => ({
        shiftKey: p.shiftKey,
        rawScore: p.rawScore,
        isQuarantined: false,
      })),
    );

    // Histogram buckets (scoped by optional histCat)
    const histRows =
      histCatParam !== "ALL" &&
      VERTICAL_CATEGORIES.includes(histCatParam as VerticalCategory)
        ? peerRows.filter((p) => p.verticalCategory === histCatParam)
        : peerRows;

    const bucketMap = new Map<string, number>();
    const maxMarksNum = Math.max(
      1,
      Number(cycle.markingScheme.maxMarks) || 100,
    );
    const stepSize = maxMarksNum >= 150 ? 2 : 1;
    for (const row of histRows) {
      const scoreNum = Number(
        viewParam === "normalized"
          ? (row.normalizedScore ?? row.rawScore)
          : row.rawScore,
      );
      const start = Math.floor(scoreNum / stepSize) * stepSize;
      const key = String(start);
      bucketMap.set(key, (bucketMap.get(key) ?? 0) + 1);
    }
    const histogramBuckets = Array.from(bucketMap.entries())
      .map(([start, count]) => ({ start: Number(start), count }))
      .sort((a, b) => a.start - b.start);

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

    // Real wrong-question objection detection for candidate's shift
    const objections = detectWrongQuestions({
      examCycleId: cycle.id,
      shiftKey: submission.shiftKey,
      challengeFeeInr: cycle.challengeFeeInr ?? null,
      thresholds: cycle.objectionThresholds ?? DEFAULT_OBJECTION_THRESHOLDS,
      submissions: shiftPeers.map((row) => {
        const rawQuestions = Array.isArray(row.parsedPayload?.questions)
          ? (row.parsedPayload.questions as {
              questionId?: string;
              chosenCanonicalOptionKey?: string | null;
              officialCanonicalOptionKey?: string | null;
              status?: string;
            }[])
          : [];
        return {
          id: row.id,
          shiftKey: row.shiftKey,
          rawScore: row.rawScore,
          isQuarantined: false,
          attempts: rawQuestions
            .filter((q) => typeof q.questionId === "string")
            .map((q) => ({
              questionId: q.questionId as string,
              chosenCanonicalOptionKey: q.chosenCanonicalOptionKey ?? null,
              officialCanonicalOptionKey: q.officialCanonicalOptionKey ?? null,
              attempted: q.status !== "UNATTEMPTED",
            })),
        };
      }),
    });

    // Real post/zone vacancies for cutoff simulator
    const vacancies = await db
      .select({
        id: schema.postVacancies.id,
        postCode: schema.postVacancies.postCode,
        postName: schema.postVacancies.postName,
        regionCode: schema.postVacancies.regionCode,
        verticalCategory: schema.postVacancies.verticalCategory,
        vacancies: schema.postVacancies.vacancies,
        cutoffLow: schema.postVacancies.cutoffLow,
        cutoffMid: schema.postVacancies.cutoffMid,
        cutoffHigh: schema.postVacancies.cutoffHigh,
      })
      .from(schema.postVacancies)
      .where(eq(schema.postVacancies.examCycleId, cycle.id));

    // Top 100 rankers from clean submissions
    const topRankers = [...peerRows]
      .sort((a, b) => {
        const scoreA = parseDecimal(
          viewParam === "normalized"
            ? (a.normalizedScore ?? a.rawScore)
            : a.rawScore,
        );
        const scoreB = parseDecimal(
          viewParam === "normalized"
            ? (b.normalizedScore ?? b.rawScore)
            : b.rawScore,
        );
        return scoreB > scoreA ? 1 : scoreB < scoreA ? -1 : 0;
      })
      .slice(0, 100)
      .map((row, idx) => ({
        rank: idx + 1,
        rollNumber: row.rollNumber,
        candidateName: row.candidateName,
        shiftKey: row.shiftKey,
        verticalCategory: row.verticalCategory,
        horizontalCategory: row.horizontalCategory,
        gender: row.gender,
        regionCode: row.regionCode ?? "",
        paperLanguage: row.paperLanguage,
        rawScore: row.rawScore,
        normalizedScore: row.normalizedScore,
        isCurrentCandidate: row.id === submission.id,
      }));

    // Unstripped raw metadata strings from parsedPayload when available
    const payloadMeta = (
      submission.parsedPayload as { metadata?: Record<string, string> }
    )?.metadata;

    return c.json({
      examCycle: cycle,
      submission: {
        submissionId: submission.id,
        isQuarantined: submission.isQuarantined,
        parserProfileVersion: parserProfile?.version ?? 1,
        verticalCategory: submission.verticalCategory,
        horizontalCategory: submission.horizontalCategory,
        gender: submission.gender,
        regionCode: submission.regionCode ?? "",
        paperLanguage: submission.paperLanguage,
        shiftKey: submission.shiftKey,
        metadata: {
          candidateName: payloadMeta?.candidateName ?? submission.candidateName,
          rollNumber: payloadMeta?.rollNumber ?? submission.rollNumber,
          dob:
            payloadMeta?.dob ??
            submission.dob?.toISOString().slice(0, 10) ??
            "",
          examDate:
            payloadMeta?.examDate ??
            submission.examDate?.toISOString().slice(0, 10) ??
            "",
          examTime: payloadMeta?.examTime ?? submission.examTime ?? "",
          venue: payloadMeta?.venue ?? submission.venue ?? "",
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
        normalizedScore: latestSnap.normalizedScore,
        scoreDiffFromPrevious: latestSnap.scoreDiffFromPrevious,
        snapshotStage: latestSnap.snapshotStage,
        rankMetrics: latestSnap.rankMetrics,
        subjectBreakdown: latestSnap.subjectBreakdown,
      },
      ranks: {
        overall: computeRankAndPct(peerScoreScaled, targetScoreScaled),
        shift: computeRankAndPct(toScaled(shiftPeers), targetScoreScaled),
        category: computeRankAndPct(toScaled(catPeers), targetScoreScaled),
        shiftGender: computeRankAndPct(
          toScaled(shiftGenderPeers),
          targetScoreScaled,
        ),
        categoryGender: computeRankAndPct(
          toScaled(catGenderPeers),
          targetScoreScaled,
        ),
      },
      averages: {
        all: { avg: allAvg, delta: deltaOrNull(allAvg) },
        shift: { avg: shiftAvg, delta: deltaOrNull(shiftAvg) },
        category: { avg: catAvg, delta: deltaOrNull(catAvg) },
      },
      subjectAverages,
      shifts,
      histogram: {
        stepSize,
        totalCandidates: histRows.length,
        buckets: histogramBuckets,
      },
      questionDiffs,
      objections: objections.items,
      vacancies,
      topRankers,
      availableShifts: Array.from(new Set(peerRows.map((p) => p.shiftKey))),
    });
  });
