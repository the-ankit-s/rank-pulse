import { Hono } from "hono";
import {
  computeLatestExamsFacetCounts,
  getOrLoadLatestExamDetailBySlug,
  toLatestExamListItemDto,
} from "../../discovery/latest-exams/queries";
import {
  getCycleSlugMap,
} from "../../discovery/latest-exams/settings";
import {
  and,
  desc,
  eq,
  getDb,
  gte,
  isNull,
  or,
  schema,
  sql,
} from "../../lib/infra/db";
import { CATALOG_CACHE_TTL_MS, latestExamsCatalogCache } from "./cache";

export const publicLatestExamsRouter = new Hono()
  .get("/latest-exams", async (c) => {
    const db = getDb();
    if (!db) return c.json({ error: "Database is not configured" }, 503);

    const nowMs = Date.now();
    const nowDate = new Date(nowMs);
    let allItems = latestExamsCatalogCache.items;
    if (
      latestExamsCatalogCache.loadedAtMs === 0 ||
      nowMs - latestExamsCatalogCache.loadedAtMs > CATALOG_CACHE_TTL_MS
    ) {
      const [rows, cycleSlugMap] = await Promise.all([
        db
          .select()
          .from(schema.latestExams)
          .where(
            and(
              eq(schema.latestExams.status, "PUBLISHED"),
              or(
                isNull(schema.latestExams.expiresAt),
                gte(schema.latestExams.expiresAt, nowDate),
              ),
            ),
          )
          .orderBy(
            sql`${schema.latestExams.publishedAtSource} desc nulls last`,
            desc(schema.latestExams.createdAt),
          )
          .limit(200),
        getCycleSlugMap(),
      ]);
      allItems = rows.map((r) =>
        toLatestExamListItemDto(r, cycleSlugMap, nowMs),
      );
      latestExamsCatalogCache.items = allItems;
      latestExamsCatalogCache.loadedAtMs = nowMs;
    }

    const facetCounts = computeLatestExamsFacetCounts(allItems);

    const board = (c.req.query("board") ?? "").trim().toUpperCase();
    const lifecycle = (c.req.query("lifecycle") ?? "").trim().toUpperCase();
    const sort = (c.req.query("sort") ?? "NEWEST_PUBLISHED")
      .trim()
      .toUpperCase();
    const qualRaw = (c.req.query("qual") ?? "").trim().toUpperCase();
    const quals = qualRaw
      ? qualRaw
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    const fee = (c.req.query("fee") ?? "ALL").trim().toUpperCase();
    const ageParam = Number.parseInt(c.req.query("age") ?? "", 10);
    const ageFilter =
      Number.isFinite(ageParam) && ageParam >= 14 && ageParam <= 65
        ? ageParam
        : null;
    const minVacParam = Number.parseInt(c.req.query("minVacancies") ?? "", 10);
    const minVacancies =
      Number.isFinite(minVacParam) && minVacParam > 0 ? minVacParam : null;
    const state = (c.req.query("state") ?? "ALL").trim().toUpperCase();
    const hasExamDate = c.req.query("hasExamDate") === "1";
    const hasBreakdown = c.req.query("hasBreakdown") === "1";
    const liveOnly = c.req.query("liveOnly") === "1";
    const linkedOnly = c.req.query("linkedOnly") === "1";
    const recentlyUpdated = c.req.query("recentlyUpdated") === "1";
    const admitCardOnly = c.req.query("admitCard") === "1";
    const q = (c.req.query("q") ?? "").trim().toLowerCase();
    const limitParam = Number.parseInt(c.req.query("limit") ?? "120", 10);
    const limit = Number.isFinite(limitParam)
      ? Math.max(1, Math.min(200, limitParam))
      : 120;

    const filtered = allItems.filter((item) => {
      if (board && board !== "ALL") {
        const bodyUpper = item.examBody.toUpperCase();
        if (board === "BANKING") {
          if (!/IBPS|SBI|RBI|LIC|BANK|INSURANCE/.test(bodyUpper)) return false;
        } else if (board === "PSC") {
          if (
            !/UPSC|UPPSC|MPPSC|BPSC|RPSC|HPPSC|APSC|TNPSC|KPSC|UKPSC|JKPSC|HSSC|UPSSSC|UPESSC|HIGH_COURT/.test(
              bodyUpper,
            )
          ) {
            return false;
          }
        } else if (board === "DEFENCE") {
          if (!/DEFENCE|AIRFORCE|NAVY|ARMY|ESIC|DRDO|PSU/.test(bodyUpper)) {
            return false;
          }
        } else if (board === "STATE") {
          if (
            /SSC|RRB|RAILWAY|IBPS|SBI|RBI|LIC|BANK|INSURANCE|UPSC|NTA|DEFENCE|PSU/.test(
              bodyUpper,
            )
          ) {
            return false;
          }
        } else if (bodyUpper !== board) {
          return false;
        }
      }
      if (lifecycle && lifecycle !== "ALL" && item.lifecycle !== lifecycle) {
        return false;
      }
      if (quals.length > 0) {
        if (!quals.some((req) => item.qualifications.includes(req as never))) {
          return false;
        }
      }
      if (fee && fee !== "ALL") {
        if (fee === "FREE" && !item.hasZeroFee) return false;
        if (fee === "FEMALE_FREE" && !item.femaleExempt && !item.hasZeroFee) {
          return false;
        }
        if (
          fee === "LTE_100" &&
          !(
            item.hasZeroFee ||
            (item.feeGeneralInr !== null && item.feeGeneralInr <= 100)
          )
        ) {
          return false;
        }
        if (
          fee === "LTE_500" &&
          !(
            item.hasZeroFee ||
            (item.feeGeneralInr !== null && item.feeGeneralInr <= 500)
          )
        ) {
          return false;
        }
      }
      if (ageFilter !== null) {
        if (item.minAgeYears === null && item.maxAgeYears === null) {
          return false;
        }
        if (item.minAgeYears !== null && ageFilter < item.minAgeYears) {
          return false;
        }
        if (item.maxAgeYears !== null && ageFilter > item.maxAgeYears) {
          return false;
        }
      }
      if (minVacancies !== null) {
        if ((item.totalVacancies ?? 0) < minVacancies) return false;
      }
      if (state && state !== "ALL") {
        if (!item.stateTags.includes(state)) return false;
      }
      if (hasExamDate && !item.hasExamDate) return false;
      if (hasBreakdown && !item.hasBreakdown) return false;
      if (liveOnly && !item.hasLiveApplyLink) return false;
      if (linkedOnly && !item.linkedExamCycleSlug) return false;
      if (recentlyUpdated && !item.isRecentlyUpdated) return false;
      if (
        admitCardOnly &&
        !(
          item.admitCard &&
          (item.admitCard.status === "LIVE_LINK" ||
            item.admitCard.status === "DATED" ||
            item.admitCard.status === "RELATIVE")
        )
      ) {
        return false;
      }
      if (q) {
        const hay =
          `${item.title} ${item.examBody} ${item.advertisementNo ?? ""} ${item.updateNote ?? ""} ${item.qualifications.join(" ")} ${item.stateTags.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      if (sort === "CLOSING_SOONEST") {
        const aClosed = a.lifecycle === "CLOSED" ? 1 : 0;
        const bClosed = b.lifecycle === "CLOSED" ? 1 : 0;
        if (aClosed !== bClosed) return aClosed - bClosed;
        const ad = a.lastDateApply ?? "9999-12-31";
        const bd = b.lastDateApply ?? "9999-12-31";
        return ad.localeCompare(bd);
      }
      if (sort === "MOST_VACANCIES") {
        return (b.totalVacancies ?? -1) - (a.totalVacancies ?? -1);
      }
      if (sort === "RECENTLY_UPDATED") {
        const am = Date.parse(
          a.lastSourceUpdateAt ?? a.publishedAtSource ?? a.createdAt,
        );
        const bm = Date.parse(
          b.lastSourceUpdateAt ?? b.publishedAtSource ?? b.createdAt,
        );
        return bm - am;
      }
      if (sort === "EXAM_DATE_SOONEST") {
        const ad = a.examDateIso ?? "9999-12-31";
        const bd = b.examDateIso ?? "9999-12-31";
        return ad.localeCompare(bd);
      }
      // Default: strict NEWEST_PUBLISHED (latest -> oldest).
      const am = Date.parse(a.publishedAtSource ?? a.createdAt);
      const bm = Date.parse(b.publishedAtSource ?? b.createdAt);
      return bm - am;
    });

    c.header("Cache-Control", "public, max-age=60, stale-while-revalidate=120");
    return c.json({
      items: sorted.slice(0, limit),
      total: sorted.length,
      catalogTotal: allItems.length,
      facetCounts,
    });
  })
  .get("/latest-exams/:slug", async (c) => {
    const slug = c.req.param("slug");
    const result = await getOrLoadLatestExamDetailBySlug(slug);
    if (!result) return c.json({ error: "Latest exam not found" }, 404);

    c.header("ETag", result.etag);
    c.header(
      "Cache-Control",
      "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
    );
    const ifNoneMatch = c.req.header("if-none-match");
    if (ifNoneMatch && ifNoneMatch === result.etag) {
      return c.body(null, 304);
    }
    return c.json({
      item: { ...result.item, sourceUrl: "" },
      related: result.related,
    });
  });
