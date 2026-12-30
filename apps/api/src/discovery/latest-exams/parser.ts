import {
  generateFactualExamFaqs,
  type LatestExamActionLink,
  type LatestExamAge,
  type LatestExamCategoryVacancyRow,
  type LatestExamDateItem,
  type LatestExamExtraTable,
  type LatestExamFaqItem,
  type LatestExamFeeItem,
  type LatestExamVacancyRow,
  parseFlexibleNoticeDateToIso,
} from "@repo/shared";
import * as cheerio from "cheerio";
import { sha256Hex } from "../../lib/storage/capture-storage";
import {
  buildCanonicalExamKey,
  inferBoardAndRegion,
  isOfficialPortalHost,
  slugifyExamTitle,
} from "../answer-keys/classifier";
import { parseSarkariPostDate } from "../sources/sources";

export interface ParsedLatestExamListingItem {
  title: string;
  detailUrl: string;
  lastDateApply: string | null;
  isUpdateListing: boolean;
}

export interface ParsedLatestExamDetail {
  title: string;
  rawTitle: string;
  slug: string;
  canonicalExamKey: string;
  examBody: string;
  advertisementNo: string | null;
  shortSummary: string | null;
  totalVacancies: number | null;
  applicationBeginAt: string | null;
  lastDateApply: string | null;
  examDateIso: string | null;
  publishedAtSource: Date | null;
  importantDates: LatestExamDateItem[];
  applicationFees: LatestExamFeeItem[];
  ageLimit: LatestExamAge;
  vacancyRows: LatestExamVacancyRow[];
  categoryVacancies: LatestExamCategoryVacancyRow[];
  extraTables: LatestExamExtraTable[];
  faqs: LatestExamFaqItem[];
  officialLinks: LatestExamActionLink[];
  contentSha256: string;
}

const PROMO_LINK_RE =
  /android\s+app|ios\s+app|mobile\s+app|signature\s+resizer|pdf\s+compress|age\s+calculator|tools|join\s+sarkari|telegram|whatsapp|instagram|twitter|youtube|facebook|linkedin|sarkari\s*result|how\s+to\s+fill/i;

const JOB_TITLE_RE =
  /online\s*form|offline\s*form|application\s*form|recruitment|vacancy|apply\s*online|apprentice|bharti|edit\s*\/?\s*correction|correction\s*form|re-?open|date\s*extended|short\s*notice|walk[- ]?in/i;

const UPDATE_TITLE_RE =
  /edit\s*\/?\s*correction|correction\s*form|date\s*extended|re-?open|revised|corrigendum/i;

const ANSWER_KEY_EXCLUDE_RE =
  /answer\s*key|response\s*sheet|admit\s*card|syllabus|exam\s*city|cutoff|\bresult\b/i;

function normalizeText(raw: string): string {
  return raw
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripBranding(raw: string): string {
  return normalizeText(
    raw
      .replace(/sarkari\s*result\s*®?\s*(?:\(since\s*\d+\))?/gi, "")
      .replace(/www\.sarkariresult\.com/gi, "")
      .replace(/\s{2,}/g, " "),
  );
}

/** Converts DD/MM/YYYY or DD-MM-YYYY into ISO YYYY-MM-DD, or null if invalid. */
export function parseIndianDateToIso(raw: string): string | null {
  const m = /(\d{1,2})[/-](\d{1,2})[/-](20\d{2})/.exec(raw);
  if (!m) return null;
  const day = Number.parseInt(m[1] ?? "", 10);
  const month = Number.parseInt(m[2] ?? "", 10);
  const year = Number.parseInt(m[3] ?? "", 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function cleanJobHeadline(raw: string): string {
  let title = stripBranding(raw)
    .replace(/([a-z0-9])(Online|Offline|Apply|Recruitment)\b/g, "$1 $2")
    .replace(/\|\s*last\s*date\s*:.*$/i, "")
    .replace(/\bapply\s+(?:online|offline)\s*(?:for\s+[\d,]+\s+posts?)?$/i, "")
    .replace(/\b(?:online|offline)\s+form\b/gi, "")
    .replace(/\bfor\s+[\d,]+\s+posts?\b/gi, "")
    .replace(/\bapply\s*$/i, "")
    .replace(/\s*[-–—|:]+\s*$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (!title) title = normalizeText(raw).slice(0, 180);
  return title.slice(0, 180);
}

/**
 * Expanded title-first board classifier.
 * Checks DEFENCE before \bssc\b (Navy "SSC" = Short Service Commission), and
 * NABARD/BANK/LIC/INSURANCE before ibps.in host fallback.
 */
export function classifyNoticeBoard(
  title: string,
  detectedHosts: string[],
): string {
  const t = ` ${title} `.toLowerCase();
  const h = detectedHosts.join(" ").toLowerCase();

  // 1. Defence BEFORE SSC (Indian Navy/Army/Airforce "SSC" = Short Service Commission).
  if (
    /air\s*force|afcat|indian\s+navy|naval\s+dockyard|\bnavy\b|indian\s+army|\barmy\b|\bnda\b|\bcds\b|coast\s+guard|\bbsf\b|\bcrpf\b|\bcisf\b|\bitbp\b|ssb\s+constable/.test(
      t,
    )
  ) {
    return "DEFENCE";
  }
  if (
    /\brrb\b|\brrc\b|railway/.test(t) ||
    h.includes("indianrailways") ||
    h.includes("rrbapply") ||
    h.includes("rrbcdg")
  ) {
    return "RRB";
  }
  if (
    /\blic\b|life\s+insurance|housing\s+finance/.test(t) ||
    h.includes("lic")
  ) {
    return "LIC";
  }
  if (/\buiic\b|\boicl\b|\bniacl\b|\bnicl\b|\bgic\b|insurance/.test(t)) {
    return "INSURANCE";
  }
  if (/\bsbi\b|state\s+bank\s+of\s+india/.test(t) || h.includes("sbi.co.in")) {
    return "SBI";
  }
  if (/\brbi\b|reserve\s+bank/.test(t) || h.includes("rbi.org.in")) {
    return "RBI";
  }
  if (
    /nabard|bank\s+of|punjab\s+and\s+sind|\bbob\b|canara|union\s+bank|indian\s+bank|bank\s+po|bank\s+clerk/.test(
      t,
    )
  ) {
    return "BANK";
  }
  if (/\bibps\b/.test(t)) return "IBPS";
  if (/\bupsc\b/.test(t) || h.includes("upsc.gov.in")) return "UPSC";
  if (/\bnta\b/.test(t) || h.includes("nta.ac.in")) return "NTA";
  if (/\buppsc\b/.test(t)) return "UPPSC";
  if (/\bmppsc\b/.test(t)) return "MPPSC";
  if (/\bbpsc\b/.test(t)) return "BPSC";
  if (/\brpsc\b/.test(t)) return "RPSC";
  if (/\bhppsc\b/.test(t)) return "HPPSC";
  if (/\bapsc\b/.test(t)) return "APSC";
  if (/\btnpsc\b/.test(t)) return "TNPSC";
  if (/\bkpsc\b/.test(t)) return "KPSC";
  if (/\bukpsc\b/.test(t)) return "UKPSC";
  if (/\bjkpsc\b|\bjkssb\b/.test(t)) return "JKPSC";
  if (/\bhssc\b/.test(t)) return "HSSC";
  if (/\bupsssc\b/.test(t)) return "UPSSSC";
  if (/\bupessc\b/.test(t)) return "UPESSC";
  if (/high\s+court|\buphjs\b|judicial\s+service|supreme\s+court/.test(t)) {
    return "HIGH_COURT";
  }
  if (/police|constable|\bdaroga\b|\bsi\b/.test(t)) return "POLICE";
  if (/\bssc\b|staff\s+selection/.test(t) || h.includes("ssc.gov.in")) {
    return "SSC";
  }
  if (
    /kasturba\s+gandhi|\bkgbv\b|madhyamik\s+shiksha|basic\s+education/.test(t)
  ) {
    return "STATE_SCHOOL";
  }
  if (/aiims|pgimer|niper|\besic\b|medical\s+officer/.test(t)) {
    return "MEDICAL";
  }
  if (/\biim\b|\biit\b|\biiit\b|\bnit\b|university/.test(t)) {
    return "INSTITUTE";
  }
  if (
    /\biocl\b|indian\s+oil|\bnlc\b|\bnpc\b|\bntpc\s+limited|\bbhel\b|\bongc\b|\bgail\b|\bpsu\b/.test(
      t,
    )
  ) {
    return "PSU";
  }
  if (/\bisro\b/.test(t)) return "ISRO";
  if (/\bdrdo\b/.test(t)) return "DRDO";
  if (h.includes("ibps.in")) return "IBPS";

  return inferBoardAndRegion(title, detectedHosts).examBody;
}

function extractTotalVacancies(text: string): number | null {
  const m =
    /(?:total\s*(?:post|vacanc(?:y|ies))|for)\s*:?\s*([\d,]{1,8})\s*(?:posts?)?/i.exec(
      text,
    );
  if (!m?.[1]) return null;
  const parsed = Number.parseInt(m[1].replace(/,/g, ""), 10);
  return Number.isFinite(parsed) && parsed > 0 && parsed <= 5_000_000
    ? parsed
    : null;
}

function extractAdvertisementNo(text: string): string | null {
  const m =
    /\b((?:CEN|Advt\.?|Advertisement|No\.?)\s*(?:No\.?)?\s*[A-Za-z0-9/-]*\d[A-Za-z0-9/-]{1,20})\b/i.exec(
      text,
    );
  return m?.[1] ? normalizeText(m[1]).slice(0, 60) : null;
}

function parseBulletPair(line: string): { label: string; value: string } {
  const clean = stripBranding(line);
  const idx = clean.indexOf(":");
  if (idx > 0 && idx < clean.length - 1) {
    return {
      label: clean.slice(0, idx).trim().slice(0, 80),
      value: clean
        .slice(idx + 1)
        .trim()
        .slice(0, 220),
    };
  }
  return { label: clean.slice(0, 80), value: "" };
}

function classifyActionKind(label: string): LatestExamActionLink["kind"] {
  const lower = label.toLowerCase();
  if (/score\s*card/.test(lower)) return "SCORE_CARD";
  if (/admit\s*card|hall\s*ticket|call\s*letter/.test(lower)) {
    return "ADMIT_CARD";
  }
  if (/\bresult\b/.test(lower)) return "RESULT";
  if (lower.includes("apply")) return "APPLY";
  if (lower.includes("notification") || lower.includes("advertisement")) {
    return "NOTIFICATION";
  }
  if (lower.includes("syllabus") || lower.includes("pattern")) {
    return "SYLLABUS";
  }
  if (lower.includes("official website") || lower.includes("portal")) {
    return "WEBSITE";
  }
  return "OTHER";
}

function cleanSectionHeading(raw: string): string {
  const stripped = stripBranding(raw);
  const parts = stripped.split(":");
  const tail = parts.length > 1 ? parts.slice(1).join(":") : stripped;
  const cleaned = normalizeText(tail)
    .replace(/\s*[-–—|:]+\s*$/g, "")
    .replace(/^\s*[-–—|:]+\s*/g, "");
  return (cleaned || stripped).slice(0, 110);
}

export function isLatestJobTitle(title: string): boolean {
  return JOB_TITLE_RE.test(title) && !ANSWER_KEY_EXCLUDE_RE.test(title);
}

/**
 * Extracts active recruitment links strictly from the TOP active <ul> list on /latestjob/
 * (ignoring the 3,600+ historical archive links in subsequent <ul> blocks).
 * Supports category URLs (/bank/, /ssc/, /2026/, /2027/), offline forms, and edit/correction updates.
 */
export function parseLatestJobListingHtml(
  html: string,
  baseUrl: string,
  limit = 120,
): ParsedLatestExamListingItem[] {
  const $ = cheerio.load(html);
  const baseParsed = (() => {
    try {
      return new URL(baseUrl);
    } catch {
      return null;
    }
  })();

  let targetUl = $("main ul").first();
  if (targetUl.length === 0) targetUl = $("#post ul, .post ul").first();
  if (targetUl.length === 0) targetUl = $("ul").first();

  const seen = new Set<string>();
  const results: ParsedLatestExamListingItem[] = [];

  targetUl.find("li").each((_, li) => {
    if (results.length >= limit) return false;
    const anchor = $(li).find("a[href]").first();
    const href = anchor.attr("href")?.trim();
    const fullLiText = normalizeText($(li).text());
    const anchorText = normalizeText(anchor.text());
    const rawText = anchorText.length >= 10 ? anchorText : fullLiText;
    if (!href || href.startsWith("#") || href.startsWith("javascript:")) return;
    if (rawText.length < 10 || rawText.length > 280) return;
    if (!JOB_TITLE_RE.test(rawText) || ANSWER_KEY_EXCLUDE_RE.test(rawText)) {
      return;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(href, baseUrl);
    } catch {
      return;
    }
    if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
      return;
    }
    if (baseParsed && parsedUrl.hostname !== baseParsed.hostname) {
      // Skip off-site promo/social links inside the list.
      return;
    }
    const cleanPath = parsedUrl.pathname.replace(/\/+$/, "");
    if (!cleanPath || cleanPath === "/latestjob") return;
    parsedUrl.hash = "";
    const absUrl = parsedUrl.toString();
    if (seen.has(absUrl)) return;
    seen.add(absUrl);

    const lastDateMatch =
      /last\s*date\s*:?\s*(\d{1,2}[/-]\d{1,2}[/-]20\d{2})/i.exec(fullLiText);
    results.push({
      title: rawText.replace(/\|\s*last\s*date\s*:.*$/i, "").trim(),
      detailUrl: absUrl,
      lastDateApply: lastDateMatch?.[1]
        ? parseIndianDateToIso(lastDateMatch[1])
        : null,
      isUpdateListing: UPDATE_TITLE_RE.test(rawText),
    });
  });

  return results;
}

/** Computes a deterministic hash over factual parsed content to detect real upstream updates. */
export function computeLatestExamContentHash(
  payload: Omit<
    ParsedLatestExamDetail,
    "contentSha256" | "publishedAtSource" | "faqs"
  >,
): string {
  const canonical = JSON.stringify({
    t: payload.title,
    s: payload.shortSummary,
    v: payload.totalVacancies,
    ab: payload.applicationBeginAt,
    ld: payload.lastDateApply,
    ed: payload.examDateIso,
    d: payload.importantDates,
    f: payload.applicationFees,
    a: payload.ageLimit,
    vr: payload.vacancyRows,
    et: payload.extraTables,
    ol: payload.officialLinks,
  });
  return sha256Hex(canonical);
}

/**
 * Extracts factual public recruitment fields from a Sarkari Result job detail page.
 * Strips all aggregator branding, promos, app links, video guides, and tool links.
 */
export function parseLatestJobDetailHtml(
  html: string,
  baseUrl: string,
  fallbackTitle?: string,
  fallbackPublishedAt?: Date | null,
): ParsedLatestExamDetail {
  const $ = cheerio.load(html);
  let rawTitle = normalizeText($("h1").first().text());
  let shortSummary: string | null = null;

  $("tr").each((_, tr) => {
    const cells = $(tr).children("td, th");
    if (cells.length < 2) return;
    const key = normalizeText(cells.eq(0).text()).toLowerCase();
    const val = normalizeText(cells.eq(1).text());
    if (key.includes("name of post") && val.length > 5 && !rawTitle) {
      rawTitle = val;
    }
    if (key.includes("short information") && val.length > 10 && !shortSummary) {
      shortSummary = stripBranding(val).slice(0, 700);
    }
  });

  if (!rawTitle) {
    rawTitle =
      normalizeText($("title").first().text()) ||
      fallbackTitle ||
      "Latest Exam Notification";
  }

  const title = cleanJobHeadline(rawTitle);
  const publishedAtSource =
    parseSarkariPostDate(html) ?? fallbackPublishedAt ?? null;
  const advertisementNo = extractAdvertisementNo(rawTitle);

  const importantDates: LatestExamDateItem[] = [];
  const applicationFees: LatestExamFeeItem[] = [];
  const ageNotes: string[] = [];
  let ageAsOnDate: string | null = null;
  let minAge: string | null = null;
  let maxAge: string | null = null;

  // Walk two-column Important Dates / Application Fee cell pair & Age Limit row.
  $("td").each((_, td) => {
    const text = normalizeText($(td).text());
    const heading = normalizeText(
      $(td).find("h2, h3, h4, b, strong").first().text(),
    );
    const bullets = $(td)
      .find("li")
      .map((__, li) => stripBranding($(li).text()))
      .get()
      .filter((l) => l.length > 2 && !/sarkari\s*result/i.test(l));

    if (
      /^important\s+dates$/i.test(heading) &&
      importantDates.length === 0 &&
      bullets.length > 0 &&
      bullets.length <= 16
    ) {
      for (const line of bullets) {
        importantDates.push(parseBulletPair(line));
      }
    }

    if (
      /^application\s+fees?$/i.test(heading) &&
      applicationFees.length === 0 &&
      bullets.length > 0 &&
      bullets.length <= 16
    ) {
      for (const line of bullets) {
        applicationFees.push(parseBulletPair(line));
      }
    }

    if (
      /age\s+limit/i.test(heading) &&
      ageNotes.length === 0 &&
      bullets.length > 0 &&
      bullets.length <= 10 &&
      text.length < 1_500
    ) {
      const asOnMatch = /as\s+on\s+(\d{1,2}[/-]\d{1,2}[/-]20\d{2})/i.exec(
        heading,
      );
      if (asOnMatch?.[1]) ageAsOnDate = asOnMatch[1];

      for (const line of bullets) {
        if (/minimum\s+age/i.test(line)) {
          minAge = parseBulletPair(line).value || line;
        } else if (/maximum\s+age/i.test(line)) {
          maxAge = parseBulletPair(line).value || line;
        } else {
          ageNotes.push(line.slice(0, 220));
        }
      }
    }
  });

  // Extract primary Vacancy Details, Category-Wise matrix, AND dynamic extraTables (State/Zone/etc.).
  const vacancyRows: LatestExamVacancyRow[] = [];
  const categoryVacancies: LatestExamCategoryVacancyRow[] = [];
  const extraTables: LatestExamExtraTable[] = [];
  const seenTableSigs = new Set<string>();
  let totalVacancies = extractTotalVacancies(rawTitle);

  $("table").each((_, table) => {
    const tableText = normalizeText($(table).text());
    if (totalVacancies === null && /total\s*\d/i.test(tableText)) {
      totalVacancies = extractTotalVacancies(tableText);
    }

    const allRows = $(table).find("tr");

    // 1. Primary 3-col Vacancy Details table (may be nested below Age Limit in main table).
    if (vacancyRows.length === 0) {
      let headerRowIdx = -1;
      allRows.each((rowIdx, tr) => {
        if (headerRowIdx >= 0) return;
        const cells = $(tr)
          .children("th, td")
          .map((__, c) => normalizeText($(c).text()).toLowerCase())
          .get();
        if (
          cells.length >= 2 &&
          cells.length <= 4 &&
          cells.some((h) => h.includes("post name")) &&
          cells.some((h) => h.includes("total post"))
        ) {
          headerRowIdx = rowIdx;
        }
      });

      if (headerRowIdx >= 0) {
        let activeEligRowspan = 0;
        let activeEligBullets: string[] = [];
        allRows.slice(headerRowIdx + 1).each((__, tr) => {
          const cols = $(tr).children("td");
          if (cols.length < 2 || cols.length > 4) return false;
          const postName = stripBranding(cols.eq(0).text());
          const totalPost = normalizeText(cols.eq(1).text());
          if (!postName || /^total$/i.test(postName)) return;
          if (
            /how\s+to\s+fill|important\s+links|zone\s+wise|state\s+wise|category\s+wise/i.test(
              postName,
            )
          ) {
            return false;
          }

          let finalElig: string[] = [];
          if (cols.length >= 3) {
            const eligCell = cols.eq(2);
            const rawBullets = eligCell
              .find("li")
              .map((___, li) => stripBranding($(li).text()))
              .get()
              .filter(Boolean);
            const parsedElig =
              rawBullets.length > 0
                ? rawBullets
                : stripBranding(eligCell.text())
                  ? [stripBranding(eligCell.text()).slice(0, 400)]
                  : [];
            finalElig = parsedElig.filter(
              (line) =>
                !/^(?:for\s+)?more\s+(?:eligibility|qualification|post)\s+details|^read\s+the\s+(?:full\s+)?notification/i.test(
                  line.trim(),
                ),
            );
            const spanAttr = Number.parseInt(
              eligCell.attr("rowspan") ?? "1",
              10,
            );
            if (Number.isFinite(spanAttr) && spanAttr > 1) {
              activeEligRowspan = spanAttr - 1;
              activeEligBullets = finalElig;
            } else {
              activeEligRowspan = 0;
              activeEligBullets = [];
            }
          } else if (activeEligRowspan > 0) {
            // Propagate merged <td rowspan="N"> eligibility cell onto continuation rows.
            finalElig = activeEligBullets;
            activeEligRowspan--;
          }

          if (totalVacancies === null) {
            const n = Number.parseInt(totalPost.replace(/,/g, ""), 10);
            if (Number.isFinite(n) && n > 0 && n <= 5_000_000) {
              totalVacancies = n;
            }
          }
          vacancyRows.push({
            postName: postName.slice(0, 140),
            totalPost: totalPost.slice(0, 40),
            eligibility: finalElig.slice(0, 10),
          });
        });
      }
    }

    // 2. Scan ALL nested header rows inside this table for State/Zone/Category/Trade breakdowns.
    allRows.each((rowIdx, tr) => {
      if (extraTables.length >= 8) return false;
      const headerEls = $(tr).children("th, td");
      const headers = headerEls
        .map((__, c) => stripBranding($(c).text()))
        .get()
        .filter((h) => h.length > 0);
      if (headers.length < 2 || headers.length > 8) return;
      // Skip multi-line cell headers or spanned section banners.
      if (headers.some((h) => h.length > 48)) return;
      const lowerHeaders = headers.map((h) => h.toLowerCase());

      // Exclude primary eligibility table already extracted into vacancyRows.
      if (
        lowerHeaders.some((h) => h.includes("eligib")) &&
        lowerHeaders.some((h) => h.includes("post name"))
      ) {
        return;
      }

      const isStateOrZone =
        lowerHeaders.some((h) =>
          /\b(?:state\s*name|city\s*name|zone\s*name|district|circle|department|region|trade|discipline|pay\s*level|physical)\b/i.test(
            h,
          ),
        ) &&
        lowerHeaders.some((h) =>
          /vacanc|post|total|male|female|height|chest|run/i.test(h),
        );

      const isCategoryMatrix =
        lowerHeaders.some((h) => h === "general" || h === "ur") &&
        lowerHeaders.some((h) => h === "obc") &&
        lowerHeaders.some((h) => h === "sc") &&
        lowerHeaders.some((h) => h === "st");

      if (!isStateOrZone && !isCategoryMatrix) return;

      // Capture nearby preceding heading inside the same table.
      let heading = isCategoryMatrix
        ? "Category Wise Vacancy Details"
        : isStateOrZone && lowerHeaders.some((h) => h.includes("state"))
          ? "State Wise Vacancy Details"
          : isStateOrZone && lowerHeaders.some((h) => h.includes("zone"))
            ? "Zone Wise Vacancy Details"
            : "Vacancy Breakdown";

      for (
        let prevIdx = rowIdx - 1;
        prevIdx >= Math.max(0, rowIdx - 2);
        prevIdx--
      ) {
        const prevRow = allRows.eq(prevIdx);
        const prevText = normalizeText(prevRow.text());
        if (
          prevRow.children("td, th").length === 1 &&
          prevText.length >= 6 &&
          prevText.length <= 160 &&
          !PROMO_LINK_RE.test(prevText)
        ) {
          heading = cleanSectionHeading(prevText);
          break;
        }
      }

      const rows: string[][] = [];
      allRows.slice(rowIdx + 1).each((__, dataTr) => {
        if (rows.length >= 120) return false;
        const cols = $(dataTr).children("td, th");
        if (cols.length !== headers.length) return false;
        const vals = cols
          .map((___, c) => stripBranding($(c).text()).slice(0, 120))
          .get();
        const joined = vals.join(" ");
        if (!joined.trim() || PROMO_LINK_RE.test(joined)) return false;
        if (/important\s+links|interested\s+candidates/i.test(joined)) {
          return false;
        }
        rows.push(vals);
      });

      if (rows.length === 0) return;
      const sig = `${headers.join("|")}::${rows[0]?.join("|") ?? ""}`;
      if (seenTableSigs.has(sig)) return;
      seenTableSigs.add(sig);

      extraTables.push({
        heading,
        headers,
        rows,
      });

      // Keep legacy categoryVacancies populated for UR/OBC/EWS/SC/ST matrices.
      if (isCategoryMatrix && categoryVacancies.length === 0) {
        const idxOf = (re: RegExp) => lowerHeaders.findIndex((h) => re.test(h));
        const postIdx = idxOf(/post|category|zone/);
        const urIdx = idxOf(/^(?:general|ur)$/);
        const obcIdx = idxOf(/^obc$/);
        const ewsIdx = idxOf(/^ews$/);
        const scIdx = idxOf(/^sc$/);
        const stIdx = idxOf(/^st$/);
        const totIdx = idxOf(/total/);

        for (const r of rows.slice(0, 25)) {
          const postName = r[Math.max(postIdx, 0)] ?? "";
          if (!postName) continue;
          categoryVacancies.push({
            postName,
            ur: urIdx >= 0 ? (r[urIdx] ?? "—") : "—",
            obc: obcIdx >= 0 ? (r[obcIdx] ?? "—") : "—",
            ews: ewsIdx >= 0 ? (r[ewsIdx] ?? "—") : "—",
            sc: scIdx >= 0 ? (r[scIdx] ?? "—") : "—",
            st: stIdx >= 0 ? (r[stIdx] ?? "—") : "—",
            total: totIdx >= 0 ? (r[totIdx] ?? "—") : "—",
          });
        }
      }
    });
  });

  // Extract official action links & inactive "Activates on ..." pills (skip promos!).
  const officialLinks: LatestExamActionLink[] = [];
  const seenKeys = new Set<string>();
  const detectedHosts: string[] = [];

  $("tr").each((_, tr) => {
    const cols = $(tr).children("td, th");
    if (cols.length !== 2) return;
    const rawLabel = normalizeText(cols.eq(0).text());
    const rightCell = cols.eq(1);
    const rightText = normalizeText(rightCell.text());
    if (
      !rawLabel ||
      PROMO_LINK_RE.test(rawLabel) ||
      PROMO_LINK_RE.test(rightText)
    ) {
      return;
    }
    if (
      !/apply\s+online|admit\s*card|hall\s*ticket|call\s*letter|score\s*card|\bresult\b|download\s+notification|official\s+website|syllabus|advertisement|correction|edit\s+form/i.test(
        rawLabel,
      )
    ) {
      return;
    }

    const kind = classifyActionKind(rawLabel);
    const label = stripBranding(rawLabel).slice(0, 60);
    const anchor = rightCell.find("a[href]").first();
    const href = anchor.attr("href")?.trim();

    if (href && !href.startsWith("#") && !href.startsWith("javascript:")) {
      let absUrl: string | null = null;
      let host: string | null = null;
      try {
        const parsed = new URL(href, baseUrl);
        if (parsed.protocol === "https:" || parsed.protocol === "http:") {
          host = parsed.hostname.toLowerCase().replace(/^www\./, "");
          if (
            isOfficialPortalHost(host) ||
            !/sarkariresult|t\.me|whatsapp|youtube|bit\.ly|play\.google|apple\.com/i.test(
              host,
            )
          ) {
            absUrl = parsed.toString();
            detectedHosts.push(host);
          }
        }
      } catch {
        // ignore invalid URL
      }

      if (absUrl && host) {
        const key = `${kind}||${absUrl}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          officialLinks.push({
            label,
            url: absUrl,
            host,
            statusText: null,
            kind,
          });
        }
        return;
      }
    }

    if (/activate|soon|available\s+shortly/i.test(rightText)) {
      const cleanStatus = rightText
        .replace(/link\s+will\s+be\s+activate\s+on\s+/i, "Activates ")
        .replace(/link\s+will\s+be\s+activate\s+soon/i, "Coming soon")
        .slice(0, 60);
      const key = `${kind}||inactive`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        officialLinks.push({
          label,
          url: null,
          host: null,
          statusText: cleanStatus,
          kind,
        });
      }
    }
  });

  // Fallback: pick up official website anchors even if nested inside a wider row.
  $("a[href]").each((_, a) => {
    const href = $(a).attr("href")?.trim();
    if (!href || href.startsWith("#") || href.startsWith("javascript:")) return;
    let parsed: URL;
    try {
      parsed = new URL(href, baseUrl);
    } catch {
      return;
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (!isOfficialPortalHost(host)) return;
    const rowText = normalizeText($(a).closest("tr").text());
    if (
      !/official\s+website|apply\s+online|admit\s*card|hall\s*ticket|call\s*letter|score\s*card|\bresult\b|notification/i.test(
        rowText,
      )
    ) {
      return;
    }
    const kind = classifyActionKind(rowText);
    if (officialLinks.some((l) => l.kind === kind && l.url)) return;
    const label =
      kind === "WEBSITE"
        ? "Official Website"
        : kind === "APPLY"
          ? "Apply Online"
          : kind === "SCORE_CARD"
            ? "Download Score Card"
            : kind === "RESULT"
              ? "Download Result"
              : kind === "ADMIT_CARD"
                ? "Download Admit Card"
                : "Download Notification";
    const key = `${kind}||${parsed.toString()}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    detectedHosts.push(host);
    const placeholderIdx = officialLinks.findIndex(
      (l) => l.kind === kind && !l.url,
    );
    const entry: LatestExamActionLink = {
      label,
      url: parsed.toString(),
      host,
      statusText: null,
      kind,
    };
    if (placeholderIdx >= 0) {
      officialLinks[placeholderIdx] = entry;
    } else {
      officialLinks.push(entry);
    }
  });

  // Derive ISO application dates and exam date from Important Dates list.
  let applicationBeginAt: string | null = null;
  let lastDateApply: string | null = null;
  let examDateIso: string | null = null;
  for (const item of importantDates) {
    const l = item.label.toLowerCase();
    if (!applicationBeginAt && /application\s+begin|start\s+date/i.test(l)) {
      applicationBeginAt = parseIndianDateToIso(item.value);
    }
    if (!lastDateApply && /last\s+date.*apply/i.test(l)) {
      lastDateApply = parseIndianDateToIso(item.value);
    }
    if (
      !examDateIso &&
      /exam\s*date|cbt\s*date|written\s*exam|prelims?\s*exam|preliminary\s*exam/i.test(
        l,
      ) &&
      !/admit\s*card|hall\s*ticket|fee|city|result|score/i.test(l)
    ) {
      examDateIso = parseFlexibleNoticeDateToIso(item.value);
    }
  }

  const examBody = classifyNoticeBoard(title, detectedHosts);
  const slug = slugifyExamTitle(title)
    .slice(0, 75)
    .replace(/^-+|-+$/g, "");
  const trimmedDates = importantDates.slice(0, 14);
  const trimmedFees = applicationFees.slice(0, 14);
  const trimmedAge: LatestExamAge = {
    asOnDate: ageAsOnDate,
    minAge,
    maxAge,
    notes: ageNotes.slice(0, 6),
  };
  const trimmedVacancyRows = vacancyRows.slice(0, 30);
  const trimmedCategory = categoryVacancies.slice(0, 25);
  const trimmedExtraTables = extraTables.slice(0, 8);
  const trimmedLinks = officialLinks.slice(0, 8);

  const faqs = generateFactualExamFaqs({
    title,
    rawTitle,
    shortSummary,
    applicationBeginAt,
    lastDateApply,
    examDateIso,
    totalVacancies,
    importantDates: trimmedDates,
    applicationFees: trimmedFees,
    ageLimit: trimmedAge,
    vacancyRows: trimmedVacancyRows,
    officialLinks: trimmedLinks,
  });

  const basePayload = {
    title,
    rawTitle: stripBranding(rawTitle).slice(0, 240),
    slug: slug || "latest-exam",
    canonicalExamKey: buildCanonicalExamKey(title),
    examBody,
    advertisementNo,
    shortSummary,
    totalVacancies,
    applicationBeginAt,
    lastDateApply,
    examDateIso,
    importantDates: trimmedDates,
    applicationFees: trimmedFees,
    ageLimit: trimmedAge,
    vacancyRows: trimmedVacancyRows,
    categoryVacancies: trimmedCategory,
    extraTables: trimmedExtraTables,
    officialLinks: trimmedLinks,
  };

  return {
    ...basePayload,
    publishedAtSource,
    faqs,
    contentSha256: computeLatestExamContentHash(basePayload),
  };
}
