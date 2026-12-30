import { Hono } from "hono";
import { z } from "zod";
import {
  getOrLoadStatsSnapshot,
} from "../../analytics/aggregator/snapshot-cache";
import { getDb } from "../../lib/infra/db";
import { getRuntimeSettings } from "../../lib/settings/runtime-settings";
import { createScopedRateLimiter } from "../../middleware/rate-limit";
import {
  maskPublicCandidateName,
  maskPublicRollNumber,
} from "../shared/masking";
import { uuidParamSchema } from "../shared/params";
import { loadPublicExamCyclesCached } from "./cache";

const leaderboardRateLimiter = createScopedRateLimiter({
  scope: "leaderboard",
  windowMs: 60_000,
  limit: 60,
});

export const publicLeaderboardRouter = new Hono().get(
  "/leaderboard/:slugOrId",
  leaderboardRateLimiter,
  async (c) => {
    const slugOrId = c.req.param("slugOrId");
    const db = getDb();
    if (!db) {
      return c.json({ error: "Database is not configured" }, 503);
    }
    const isUuid = uuidParamSchema.safeParse(slugOrId).success;
    let examCycleId = isUuid ? slugOrId : null;
    if (!examCycleId) {
      const cachedList = await loadPublicExamCyclesCached();
      const match = cachedList.find((item) => item.slug === slugOrId);
      examCycleId = match?.id ?? null;
    }
    if (!examCycleId) {
      return c.json({ error: "Exam cycle not found" }, 404);
    }

    const querySchema = z.object({
      page: z.coerce.number().int().min(1).max(10).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(25),
      category: z.enum(["ALL", "UR", "OBC", "EWS", "SC", "ST"]).default("ALL"),
      shift: z.string().max(120).default("ALL"),
      q: z.string().max(64).default(""),
      view: z.enum(["raw", "normalized"]).default("raw"),
      selfId: z.uuid().optional(),
    });
    const parsedQuery = querySchema.safeParse({
      page: c.req.query("page"),
      limit: c.req.query("limit"),
      category: c.req.query("category"),
      shift: c.req.query("shift"),
      q: c.req.query("q"),
      view: c.req.query("view"),
      selfId: c.req.query("selfId") || undefined,
    });
    if (!parsedQuery.success) {
      return c.json({ error: "Invalid leaderboard query parameters" }, 400);
    }
    const { page, limit, category, shift, q, view, selfId } = parsedQuery.data;

    const [snapshot, runtimeSettings] = await Promise.all([
      getOrLoadStatsSnapshot(examCycleId),
      getRuntimeSettings(),
    ]);

    if (!runtimeSettings.championsEnabled) {
      c.header("Cache-Control", "public, max-age=15");
      return c.json({
        rows: [],
        total: 0,
        page: 1,
        limit,
        totalPages: 0,
        hasNormalized: false,
        availableShifts: [],
        snapshotBuiltAt: snapshot.builtAt,
        paused: true,
      });
    }

    // Read strictly from in-memory snapshot.topRankers (hard-capped at 100 — zero DB queries!).
    const baseMasked = snapshot.topRankers.map((row) => {
      const isSelf = Boolean(selfId && row.submissionId === selfId);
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
    });

    const hasNormalized = baseMasked.some((r) => r.normalizedScore !== null);
    const effectiveView =
      view === "normalized" && hasNormalized ? "normalized" : "raw";
    const availableShifts = [
      ...new Set(baseMasked.map((r) => r.shiftKey)),
    ].sort();

    const needle = q.trim().toLowerCase();
    let filtered = baseMasked.filter((row) => {
      if (category !== "ALL" && row.verticalCategory !== category) return false;
      if (shift !== "ALL" && row.shiftKey !== shift) return false;
      if (!needle) return true;
      return (
        row.candidateName.toLowerCase().includes(needle) ||
        row.shiftKey.toLowerCase().includes(needle) ||
        row.verticalCategory.toLowerCase().includes(needle)
      );
    });

    if (effectiveView === "normalized") {
      filtered = [...filtered].sort(
        (a, b) =>
          (Number(b.normalizedScore ?? b.rawScore) || 0) -
          (Number(a.normalizedScore ?? a.rawScore) || 0),
      );
    }

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * limit;
    const rows = filtered.slice(start, start + limit).map((row, idx) => ({
      ...row,
      displayRank: start + idx + 1,
    }));

    c.header(
      "Cache-Control",
      selfId
        ? "private, max-age=15"
        : "public, max-age=30, stale-while-revalidate=60",
    );
    c.header("X-Content-Type-Options", "nosniff");
    return c.json({
      rows,
      total,
      page: safePage,
      limit,
      totalPages,
      hasNormalized,
      availableShifts,
      snapshotBuiltAt: snapshot.builtAt,
      paused: false,
    });
  },
);
