import { normalizeTelegramChannelHandle } from "@repo/shared";
import * as cheerio from "cheerio";
import { ofetch } from "ofetch";
import { sha256Hex } from "../../lib/storage/capture-storage";

export interface RawDiscoveredItem {
  sourceType: "SARKARI_WEB" | "TELEGRAM_WEB" | "MANUAL_URL";
  sourceUrl: string;
  rawTitle: string;
  publishedAtSource: Date | null;
  sourceRank: number | null;
  links: Array<{ label: string; url: string }>;
}

export interface FetchCacheMeta {
  etag: string | null;
  lastModified: string | null;
  bodySha256: string | null;
}

export type SourceFetchResult<T> =
  | { kind: "OK"; items: T; meta?: FetchCacheMeta }
  | { kind: "NOT_MODIFIED"; meta?: FetchCacheMeta }
  | { kind: "BLOCKED"; reason: string }
  | { kind: "ERROR"; reason: string };

const USER_AGENT =
  "RankPulseDiscovery/1.0 (+https://rankpulse.in; polite-polling)";

const ANSWER_KEY_TITLE_RE = /answer\s*key|response\s*sheet|question\s*paper/i;

export function looksLikeAntiBotBlock(
  status: number,
  html: string,
): string | null {
  if (status === 403 || status === 429 || status === 503) {
    return `Upstream returned HTTP ${status}`;
  }
  const lower = html.toLowerCase();
  if (
    lower.includes("cf-challenge") ||
    lower.includes("cdn-cgi/challenge-platform") ||
    lower.includes("just a moment...") ||
    lower.includes("verify you are human") ||
    lower.includes("g-recaptcha") ||
    lower.includes("hcaptcha") ||
    lower.includes("turnstile")
  ) {
    return "Anti-bot / CAPTCHA gate detected — stopping politely without bypassing.";
  }
  return null;
}

export async function fetchPublicHtml(
  url: string,
  options?: {
    signal?: AbortSignal;
    etag?: string | null;
    lastModified?: string | null;
    lastContentSha256?: string | null;
  },
): Promise<SourceFetchResult<string>> {
  try {
    const headers: Record<string, string> = {
      "User-Agent": USER_AGENT,
      Accept:
        "text/html,application/xhtml+xml,application/rss+xml,application/xml;q=0.9,*/*;q=0.8",
    };
    if (options?.etag) headers["If-None-Match"] = options.etag;
    if (options?.lastModified) {
      headers["If-Modified-Since"] = options.lastModified;
    }

    const res = await ofetch.raw(url, {
      method: "GET",
      responseType: "text",
      timeout: 15_000,
      retry: 0,
      ignoreResponseError: true,
      signal: options?.signal,
      headers,
    });

    const etag = res.headers.get("etag");
    const lastModified = res.headers.get("last-modified");

    if (res.status === 304) {
      return {
        kind: "NOT_MODIFIED",
        meta: {
          etag: etag ?? options?.etag ?? null,
          lastModified: lastModified ?? options?.lastModified ?? null,
          bodySha256: options?.lastContentSha256 ?? null,
        },
      };
    }

    const html = typeof res._data === "string" ? res._data : "";
    const blockReason = looksLikeAntiBotBlock(res.status, html);
    if (blockReason) {
      return { kind: "BLOCKED", reason: blockReason };
    }
    if (res.status < 200 || res.status >= 300) {
      return { kind: "ERROR", reason: `HTTP ${res.status} from ${url}` };
    }
    if (!html.trim()) {
      return { kind: "ERROR", reason: `Empty response body from ${url}` };
    }

    const bodySha256 = sha256Hex(html);
    if (
      options?.lastContentSha256 &&
      bodySha256 === options.lastContentSha256
    ) {
      return {
        kind: "NOT_MODIFIED",
        meta: { etag, lastModified, bodySha256 },
      };
    }

    return {
      kind: "OK",
      items: html,
      meta: { etag, lastModified, bodySha256 },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Network error";
    return { kind: "ERROR", reason: message };
  }
}

const MONTH_INDEX: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

/** Parses Sarkari Result "Post Date / Update: 28 December 2026 | 06:34 PM" as IST (+05:30). */
export function parseSarkariPostDate(html: string): Date | null {
  const text = cheerio.load(html)("body").text().replace(/\s+/g, " ");
  const match =
    /(?:post\s*date\s*(?:\/\s*update)?|updated\s*on)\s*:?\s*(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})(?:\s*[|,-]?\s*(\d{1,2}):(\d{2})\s*(AM|PM)?)?/i.exec(
      text,
    );
  if (!match) return null;
  const day = Number.parseInt(match[1] ?? "", 10);
  const monthKey = (match[2] ?? "").toLowerCase();
  const year = Number.parseInt(match[3] ?? "", 10);
  const month = MONTH_INDEX[monthKey];
  if (
    month === undefined ||
    !Number.isFinite(day) ||
    !Number.isFinite(year) ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }

  let hour = match[4] ? Number.parseInt(match[4], 10) : 12;
  const minute = match[5] ? Number.parseInt(match[5], 10) : 0;
  const ampm = match[6]?.toUpperCase();
  if (ampm === "PM" && hour < 12) hour += 12;
  if (ampm === "AM" && hour === 12) hour = 0;

  const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00+05:30`;
  const parsed = new Date(iso);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

export function parseSarkariRssAllItems(xml: string): Array<{
  title: string;
  detailUrl: string;
  publishedAtSource: Date | null;
  sourceRank: number;
}> {
  const $ = cheerio.load(xml, { xmlMode: true });
  const results: Array<{
    title: string;
    detailUrl: string;
    publishedAtSource: Date | null;
    sourceRank: number;
  }> = [];
  const seen = new Set<string>();

  $("item").each((_, el) => {
    const title = $(el)
      .find("title")
      .first()
      .text()
      .replace(/\s+/g, " ")
      .trim();
    const detailUrl = $(el).find("link").first().text().trim();
    const pubDateStr = $(el).find("pubDate").first().text().trim();
    if (!title || !detailUrl) return;
    if (seen.has(detailUrl)) return;
    seen.add(detailUrl);

    const parsedDate = pubDateStr ? new Date(pubDateStr) : null;
    results.push({
      title,
      detailUrl,
      publishedAtSource:
        parsedDate && Number.isFinite(parsedDate.getTime()) ? parsedDate : null,
      sourceRank: results.length,
    });
  });

  return results.slice(0, 60);
}

export function parseSarkariRssFeedXml(xml: string): Array<{
  title: string;
  detailUrl: string;
  publishedAtSource: Date | null;
  sourceRank: number;
}> {
  return parseSarkariRssAllItems(xml)
    .filter((item) => ANSWER_KEY_TITLE_RE.test(item.title))
    .slice(0, 40)
    .map((item, idx) => ({ ...item, sourceRank: idx }));
}

export function parseSarkariAnswerKeyListingHtml(
  html: string,
  baseUrl: string,
): Array<{ title: string; detailUrl: string }> {
  const $ = cheerio.load(html);
  const seen = new Set<string>();
  const results: Array<{ title: string; detailUrl: string }> = [];

  $("#post a[href], .post a[href], main a[href], ul li a[href]").each(
    (_, el) => {
      const href = $(el).attr("href")?.trim();
      const title = $(el).text().replace(/\s+/g, " ").trim();
      if (!href || title.length < 6 || title.length > 220) return;
      if (!ANSWER_KEY_TITLE_RE.test(title)) return;
      let absUrl: string;
      try {
        absUrl = new URL(href, baseUrl).toString();
      } catch {
        return;
      }
      if (seen.has(absUrl)) return;
      seen.add(absUrl);
      results.push({ title, detailUrl: absUrl });
    },
  );

  return results.slice(0, 40);
}

export function parseDetailPageLinksHtml(
  html: string,
  baseUrl: string,
): {
  title: string | null;
  publishedAtSource: Date | null;
  links: Array<{ label: string; url: string }>;
} {
  const $ = cheerio.load(html);
  const h1 = $("h1").first().text().replace(/\s+/g, " ").trim();
  const titleTag = $("title").first().text().replace(/\s+/g, " ").trim();
  const publishedAtSource = parseSarkariPostDate(html);
  const links: Array<{ label: string; url: string }> = [];

  $("table a[href], a[href]").each((_, el) => {
    const href = $(el).attr("href")?.trim();
    if (!href || href.startsWith("#") || href.startsWith("javascript:")) return;
    let absUrl: string;
    try {
      absUrl = new URL(href, baseUrl).toString();
    } catch {
      return;
    }
    const rowLabel = $(el)
      .closest("tr")
      .text()
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120);
    const label = rowLabel || $(el).text().replace(/\s+/g, " ").trim();
    links.push({ label, url: absUrl });
  });

  return {
    title: h1 || titleTag || null,
    publishedAtSource,
    links: links.slice(0, 80),
  };
}

export function parseTelegramChannelPreviewHtml(
  html: string,
  channelHandle: string,
): RawDiscoveredItem[] {
  const $ = cheerio.load(html);
  const items: RawDiscoveredItem[] = [];
  const seen = new Set<string>();

  $(".tgme_widget_message_wrap").each((_, wrap) => {
    const msg = $(wrap).find(".tgme_widget_message");
    const postAttr = msg.attr("data-post") ?? "";
    const textEl = msg.find(".tgme_widget_message_text");
    const rawText = textEl.text().replace(/\s+/g, " ").trim();
    if (!rawText) return;
    if (!/answer\s*key|response\s*sheet/i.test(rawText)) return;

    const firstLineHtml = textEl.html()?.split(/<br\s*\/?>/i)[0] ?? "";
    const firstLine =
      (firstLineHtml
        ? cheerio.load(firstLineHtml).text().replace(/\s+/g, " ").trim()
        : "") || rawText.slice(0, 140);

    const postUrl = postAttr
      ? `https://t.me/${postAttr}`
      : `https://t.me/${channelHandle}`;
    if (seen.has(postUrl)) return;
    seen.add(postUrl);

    const timeStr = msg.find("time[datetime]").attr("datetime");
    const publishedAt = timeStr ? new Date(timeStr) : null;

    const links: Array<{ label: string; url: string }> = [];
    textEl.find("a[href]").each((__, a) => {
      const href = $(a).attr("href")?.trim();
      if (!href) return;
      links.push({
        label: $(a).text().replace(/\s+/g, " ").trim() || href,
        url: href,
      });
    });

    items.push({
      sourceType: "TELEGRAM_WEB",
      sourceUrl: postUrl,
      rawTitle: firstLine.slice(0, 200),
      publishedAtSource:
        publishedAt && Number.isFinite(publishedAt.getTime())
          ? publishedAt
          : null,
      sourceRank: null,
      links,
    });
  });

  // Assign newest-first sourceRank based on publishedAtSource descending.
  const sorted = [...items].sort((a, b) => {
    const am = a.publishedAtSource?.getTime() ?? 0;
    const bm = b.publishedAtSource?.getTime() ?? 0;
    return bm - am;
  });
  return sorted.slice(0, 30).map((item, idx) => ({ ...item, sourceRank: idx }));
}

export async function fetchSarkariRssFeed(
  rssUrl: string,
  options?: {
    etag?: string | null;
    lastModified?: string | null;
    lastContentSha256?: string | null;
    maxDetailFetches?: number;
    shouldFetchDetail?: (title: string, detailUrl: string) => boolean;
    onRawFeedXml?: (xml: string) => Promise<void> | void;
    signal?: AbortSignal;
  },
): Promise<SourceFetchResult<RawDiscoveredItem[]>> {
  const feedRes = await fetchPublicHtml(rssUrl, {
    signal: options?.signal,
    etag: options?.etag,
    lastModified: options?.lastModified,
    lastContentSha256: options?.lastContentSha256,
  });
  if (feedRes.kind !== "OK") return feedRes;
  if (options?.onRawFeedXml) {
    await options.onRawFeedXml(feedRes.items);
  }

  const entries = parseSarkariRssFeedXml(feedRes.items);
  const maxDetails = Math.min(options?.maxDetailFetches ?? 5, 10);
  const items: RawDiscoveredItem[] = [];
  let detailsFetched = 0;

  for (const entry of entries) {
    let links: Array<{ label: string; url: string }> = [];
    let publishedAtSource = entry.publishedAtSource;
    const wantDetail = options?.shouldFetchDetail
      ? options.shouldFetchDetail(entry.title, entry.detailUrl)
      : true;

    if (wantDetail && detailsFetched < maxDetails) {
      if (detailsFetched > 0) {
        await new Promise((resolve) => setTimeout(resolve, 1_200));
      }
      detailsFetched++;
      const detailRes = await fetchPublicHtml(entry.detailUrl, {
        signal: options?.signal,
      });
      if (detailRes.kind === "BLOCKED") {
        return detailRes;
      }
      if (detailRes.kind === "OK") {
        const parsed = parseDetailPageLinksHtml(
          detailRes.items,
          entry.detailUrl,
        );
        links = parsed.links;
        if (!publishedAtSource && parsed.publishedAtSource) {
          publishedAtSource = parsed.publishedAtSource;
        }
      }
    }

    items.push({
      sourceType: "SARKARI_WEB",
      sourceUrl: entry.detailUrl,
      rawTitle: entry.title,
      publishedAtSource,
      sourceRank: entry.sourceRank,
      links,
    });
  }

  return { kind: "OK", items, meta: feedRes.meta };
}

export async function fetchSarkariAnswerKeys(
  listUrl: string,
  options?: {
    maxDetailFetches?: number;
    etag?: string | null;
    lastModified?: string | null;
    lastContentSha256?: string | null;
    shouldFetchDetail?: (title: string, detailUrl: string) => boolean;
    signal?: AbortSignal;
  },
): Promise<SourceFetchResult<RawDiscoveredItem[]>> {
  const listRes = await fetchPublicHtml(listUrl, {
    signal: options?.signal,
    etag: options?.etag,
    lastModified: options?.lastModified,
    lastContentSha256: options?.lastContentSha256,
  });
  if (listRes.kind !== "OK") return listRes;

  const listing = parseSarkariAnswerKeyListingHtml(listRes.items, listUrl);
  const maxDetails = Math.min(options?.maxDetailFetches ?? 5, 10);
  const items: RawDiscoveredItem[] = [];
  let detailsFetched = 0;

  for (let i = 0; i < listing.length; i++) {
    const entry = listing[i];
    if (!entry) continue;
    let links: Array<{ label: string; url: string }> = [];
    let publishedAtSource: Date | null = null;

    const wantDetail = options?.shouldFetchDetail
      ? options.shouldFetchDetail(entry.title, entry.detailUrl)
      : true;

    if (wantDetail && detailsFetched < maxDetails) {
      if (detailsFetched > 0) {
        await new Promise((resolve) => setTimeout(resolve, 1_200));
      }
      detailsFetched++;
      const detailRes = await fetchPublicHtml(entry.detailUrl, {
        signal: options?.signal,
      });
      if (detailRes.kind === "BLOCKED") {
        return detailRes;
      }
      if (detailRes.kind === "OK") {
        const parsed = parseDetailPageLinksHtml(
          detailRes.items,
          entry.detailUrl,
        );
        links = parsed.links;
        publishedAtSource = parsed.publishedAtSource;
      }
    }

    items.push({
      sourceType: "SARKARI_WEB",
      sourceUrl: entry.detailUrl,
      rawTitle: entry.title,
      publishedAtSource,
      sourceRank: i,
      links,
    });
  }

  return { kind: "OK", items, meta: listRes.meta };
}

export async function fetchTelegramPublicChannel(
  rawHandle: string,
  signal?: AbortSignal,
  options?: { lastContentSha256?: string | null },
): Promise<SourceFetchResult<RawDiscoveredItem[]>> {
  const handle = normalizeTelegramChannelHandle(rawHandle);
  if (!handle) {
    return { kind: "ERROR", reason: "Invalid Telegram channel handle" };
  }
  const previewUrl = `https://t.me/s/${encodeURIComponent(handle)}`;
  const res = await fetchPublicHtml(previewUrl, {
    signal,
    lastContentSha256: options?.lastContentSha256,
  });
  if (res.kind !== "OK") return res;
  return {
    kind: "OK",
    items: parseTelegramChannelPreviewHtml(res.items, handle),
    meta: res.meta,
  };
}

export async function fetchManualDiscoveryUrl(
  url: string,
  titleOverride?: string,
  signal?: AbortSignal,
): Promise<SourceFetchResult<RawDiscoveredItem>> {
  const res = await fetchPublicHtml(url, { signal });
  if (res.kind !== "OK") {
    if (titleOverride?.trim()) {
      let host = url;
      try {
        host = new URL(url).hostname;
      } catch {
        // ignore
      }
      return {
        kind: "OK",
        items: {
          sourceType: "MANUAL_URL",
          sourceUrl: url,
          rawTitle: titleOverride.trim(),
          publishedAtSource: new Date(),
          sourceRank: 0,
          links: [{ label: host, url }],
        },
      };
    }
    return res;
  }

  const parsed = parseDetailPageLinksHtml(res.items, url);
  const finalTitle = titleOverride?.trim() || parsed.title || url;
  return {
    kind: "OK",
    items: {
      sourceType: "MANUAL_URL",
      sourceUrl: url,
      rawTitle: finalTitle.slice(0, 200),
      publishedAtSource: parsed.publishedAtSource ?? new Date(),
      sourceRank: 0,
      links: [{ label: finalTitle, url }, ...parsed.links],
    },
  };
}
