import { Hono } from "hono";
import { getOrLoadStatsSnapshot } from "../../analytics/aggregator/snapshot-cache";
import { env } from "../../env";
import { getPublicSiteConfig } from "../../lib/alerts/telegram-settings";
import { eq, getDb, schema } from "../../lib/infra/db";
import { uuidParamSchema } from "../shared/params";
import { loadPublicExamCyclesCached } from "./cache";

export const publicExamCyclesRouter = new Hono()
  .get("/exam-cycles", async (c) => {
    const db = getDb();
    if (!db) {
      return c.json({ error: "Database is not configured" }, 503);
    }

    const examCycles = await loadPublicExamCyclesCached();
    c.header("Cache-Control", "public, max-age=10, stale-while-revalidate=30");
    return c.json({ examCycles });
  })
  .get("/exam-cycles/:slugOrId", async (c) => {
    const slugOrId = c.req.param("slugOrId");
    const db = getDb();
    if (!db) {
      return c.json({ error: "Database is not configured" }, 503);
    }

    const isUuid = uuidParamSchema.safeParse(slugOrId).success;
    const cachedList = await loadPublicExamCyclesCached();
    const cachedMatch = cachedList.find((item) =>
      isUuid ? item.id === slugOrId : item.slug === slugOrId,
    );
    if (cachedMatch) {
      c.header(
        "Cache-Control",
        "public, max-age=10, stale-while-revalidate=30",
      );
      return c.json({ examCycle: cachedMatch });
    }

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

    const snap = await getOrLoadStatsSnapshot(cycle.id);
    c.header("Cache-Control", "public, max-age=10, stale-while-revalidate=30");
    return c.json({
      examCycle: {
        ...cycle,
        candidateCount: snap.totalVerified,
      },
    });
  })
  .get("/site-config", async (c) => {
    const config = await getPublicSiteConfig();
    c.header("Cache-Control", "public, max-age=30, stale-while-revalidate=60");
    return c.json({
      ...config,
      googleAuthEnabled: Boolean(
        env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET,
      ),
    });
  });
