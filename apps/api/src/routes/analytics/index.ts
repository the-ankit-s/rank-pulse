import {
  histogramQuerySchema,
  tieBreakerCandidateSchema,
  tieBreakerRuleSchema,
} from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import { z } from "zod";
import {
  getOrBuildCachedHistogram,
  queryHistogram,
} from "../../analytics/core/histograms";
import { computeShiftDifficulty } from "../../analytics/core/shift-stats";
import { computeTieBreakerPreview } from "../../analytics/core/tie-breaker";
import {
  cacheObjectionSummary,
  DEFAULT_OBJECTION_THRESHOLDS,
  detectWrongQuestions,
  getCachedObjectionSummary,
} from "../../analytics/core/wrong-question";
import { and, eq, getDb, schema, sql } from "../../lib/infra/db";
import { NORMALIZATION_PRESET_CONFIGS } from "../../normalization/presets/presets";
import { uuidParamSchema } from "../shared/params";

const tieBreakerPreviewBodySchema = z.object({
  candidates: z.array(tieBreakerCandidateSchema).min(1).max(500),
  sequence: z.array(tieBreakerRuleSchema).optional(),
});

const DEFAULT_TIE_BREAKER_SEQUENCE = [
  { order: 1, rule: "SECTION_SCORE" as const, subject: "Subject-3" as const },
  { order: 2, rule: "DOB_OLDER_FIRST" as const },
  { order: 3, rule: "ALPHABETICAL_NAME" as const },
];

function latestSnapshotVersionPredicate(examCycleId: string) {
  return sql`${schema.scoreSnapshots.version} = (
    SELECT MAX(ss2.version)
    FROM score_snapshots ss2
    WHERE ss2.submission_id = ${schema.submissions.id}
      AND ss2.exam_cycle_id = ${examCycleId}
  )`;
}

export const analyticsRouter = new Hono()
  .get("/presets", (c) => c.json({ presets: NORMALIZATION_PRESET_CONFIGS }))
  .get("/:examCycleId/shifts", async (c) => {
    const examCycleId = c.req.param("examCycleId");
    if (!uuidParamSchema.safeParse(examCycleId).success) {
      return c.json({ error: "Invalid examCycleId UUID" }, 400);
    }
    const db = getDb();
    if (!db) {
      return c.json({ error: "Database is not configured" }, 503);
    }

    const rows = await db
      .select({
        shiftKey: schema.submissions.shiftKey,
        rawScore: schema.scoreSnapshots.rawScore,
        isQuarantined: schema.submissions.isQuarantined,
      })
      .from(schema.submissions)
      .innerJoin(
        schema.scoreSnapshots,
        and(
          eq(schema.scoreSnapshots.submissionId, schema.submissions.id),
          eq(schema.scoreSnapshots.examCycleId, examCycleId),
          latestSnapshotVersionPredicate(examCycleId),
        ),
      )
      .where(
        and(
          eq(schema.submissions.examCycleId, examCycleId),
          eq(schema.submissions.isQuarantined, false),
          eq(schema.submissions.isVerified, true),
        ),
      );

    return c.json({
      examCycleId,
      shifts: computeShiftDifficulty(rows),
    });
  })
  .get(
    "/:examCycleId/histogram",
    defineHandler({ query: histogramQuerySchema })(async (c, { query }) => {
      const examCycleId = c.req.param("examCycleId");
      if (!examCycleId || !uuidParamSchema.safeParse(examCycleId).success) {
        return c.json({ error: "Invalid examCycleId UUID" }, 400);
      }
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const histogram = await getOrBuildCachedHistogram({
        examCycleId,
        mode: query.mode,
        step: query.step,
        shiftKey: query.shiftKey,
        verticalCategory: query.verticalCategory,
        loadRows: async () => {
          const conditions = [
            eq(schema.submissions.examCycleId, examCycleId),
            eq(schema.submissions.isQuarantined, false),
            eq(schema.submissions.isVerified, true),
          ];
          if (query.shiftKey) {
            conditions.push(eq(schema.submissions.shiftKey, query.shiftKey));
          }
          if (query.verticalCategory) {
            conditions.push(
              eq(schema.submissions.verticalCategory, query.verticalCategory),
            );
          }

          const rows = await db
            .select({
              rawScore: schema.scoreSnapshots.rawScore,
              normalizedScore: schema.scoreSnapshots.normalizedScore,
            })
            .from(schema.submissions)
            .innerJoin(
              schema.scoreSnapshots,
              and(
                eq(schema.scoreSnapshots.submissionId, schema.submissions.id),
                eq(schema.scoreSnapshots.examCycleId, examCycleId),
                latestSnapshotVersionPredicate(examCycleId),
              ),
            )
            .where(and(...conditions));

          return rows.map((r) => ({
            score:
              query.mode === "normalized"
                ? (r.normalizedScore ?? r.rawScore)
                : r.rawScore,
            isQuarantined: false,
          }));
        },
      });

      return c.json(queryHistogram(histogram, query));
    }),
  )
  .get("/:examCycleId/objections", async (c) => {
    const examCycleId = c.req.param("examCycleId");
    if (!uuidParamSchema.safeParse(examCycleId).success) {
      return c.json({ error: "Invalid examCycleId UUID" }, 400);
    }
    const shiftKey = c.req.query("shiftKey") ?? "";
    if (!shiftKey) {
      return c.json({ error: "shiftKey query parameter is required" }, 400);
    }

    const cached = await getCachedObjectionSummary(examCycleId, shiftKey);
    if (cached) return c.json(cached);

    const db = getDb();
    if (!db) {
      return c.json({ error: "Database is not configured" }, 503);
    }

    const [cycle] = await db
      .select({
        challengeFeeInr: schema.examCycles.challengeFeeInr,
        objectionThresholds: schema.examCycles.objectionThresholds,
      })
      .from(schema.examCycles)
      .where(eq(schema.examCycles.id, examCycleId))
      .limit(1);

    const rows = await db
      .select({
        id: schema.submissions.id,
        shiftKey: schema.submissions.shiftKey,
        parsedPayload: schema.submissions.parsedPayload,
        rawScore: schema.scoreSnapshots.rawScore,
      })
      .from(schema.submissions)
      .innerJoin(
        schema.scoreSnapshots,
        and(
          eq(schema.scoreSnapshots.submissionId, schema.submissions.id),
          eq(schema.scoreSnapshots.examCycleId, examCycleId),
          latestSnapshotVersionPredicate(examCycleId),
        ),
      )
      .where(
        and(
          eq(schema.submissions.examCycleId, examCycleId),
          eq(schema.submissions.shiftKey, shiftKey),
          eq(schema.submissions.isQuarantined, false),
          eq(schema.submissions.isVerified, true),
        ),
      );

    const submissions = rows.map((row) => {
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
    });

    const summary = detectWrongQuestions({
      examCycleId,
      shiftKey,
      submissions,
      challengeFeeInr: cycle?.challengeFeeInr ?? null,
      thresholds: cycle?.objectionThresholds ?? DEFAULT_OBJECTION_THRESHOLDS,
    });
    await cacheObjectionSummary(summary);
    return c.json(summary);
  })
  .post(
    "/:examCycleId/tie-breaker-preview",
    defineHandler({ json: tieBreakerPreviewBodySchema })(
      async (c, { json }) => {
        const examCycleId = c.req.param("examCycleId");
        if (!examCycleId || !uuidParamSchema.safeParse(examCycleId).success) {
          return c.json({ error: "Invalid examCycleId UUID" }, 400);
        }
        let sequence = json.sequence;

        if (!sequence) {
          const db = getDb();
          if (db) {
            const [cycle] = await db
              .select({
                tieBreakerSequence: schema.examCycles.tieBreakerSequence,
              })
              .from(schema.examCycles)
              .where(eq(schema.examCycles.id, examCycleId))
              .limit(1);
            if (cycle?.tieBreakerSequence?.length) {
              sequence = cycle.tieBreakerSequence;
            }
          }
        }

        return c.json({
          examCycleId,
          rows: computeTieBreakerPreview(
            json.candidates,
            sequence ?? DEFAULT_TIE_BREAKER_SEQUENCE,
          ),
        });
      },
    ),
  );
