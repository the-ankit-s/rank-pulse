import {
  normalizeLegacyParserProfile,
  type ParsedQuestion,
  type ParsedResponseSheet,
  type ParsedStudentMetadata,
  type ParserProfileConfig,
  parserProfileConfigSchema,
} from "@repo/shared";
import { load } from "cheerio";
import { ParseFailureError } from "../errors";
import { querySelectorEntry } from "../selectors/query";
import { execSafeRegex } from "../selectors/safe-regex";
import { validateSectionCounts } from "../validate";
import { computeAnswerDigest } from "./options";
import { parseSingleNestedBlockHtml } from "./parse-sheet";

/**
 * Splits a string containing multiple concatenated HTML documents (e.g., when a user
 * pastes all 4 saved Eduquity PART-A..PART-D pages into one upload/sandbox input)
 * while keeping every document completely intact.
 */
export function splitConcatenatedHtmlDocuments(html: string): string[] {
  const matches = [...html.matchAll(/<html\b/gi)];
  if (matches.length <= 1) return [html];

  const docs: string[] = [];
  for (let i = 0; i < matches.length; i++) {
    const start = matches[i]?.index ?? 0;
    const end = matches[i + 1]?.index ?? html.length;
    const slice = html.slice(start, end).trim();
    if (slice.length > 0) {
      docs.push(slice);
    }
  }
  return docs.length > 0 ? docs : [html];
}

/**
 * Extracts unique same-origin sibling part URLs (e.g. Eduquity PART-A..PART-D links)
 * from a response sheet page when `profile.multiPart.enabled` is true.
 * Falls back to declarative `siblingUrlPattern` expansion for ASP.NET WebForms postback
 * sheets whose PART buttons are `<input type="submit">` instead of `<a href>`.
 */
export function extractMultiPartLinks(
  html: string,
  rawProfile: ParserProfileConfig,
  currentUrl: string,
): string[] {
  const profile = parserProfileConfigSchema.parse(rawProfile);
  if (!profile.multiPart?.enabled) return [];

  const maxParts = profile.multiPart.maxParts ?? 4;
  const $ = load(html, { xmlMode: false });
  const result = querySelectorEntry($, profile.multiPart.partLinkSelector);

  let base: URL;
  try {
    base = new URL(currentUrl);
  } catch {
    return [];
  }

  const seen = new Set<string>([base.toString()]);
  const siblings: string[] = [];

  for (const el of result.elements) {
    if (siblings.length + 1 >= maxParts) break;
    const href = $(el).attr("href")?.trim();
    if (!href || href.startsWith("#") || href.startsWith("javascript:")) {
      continue;
    }
    try {
      const resolved = new URL(href, base);
      // Only auto-follow same-origin sibling pages.
      if (resolved.origin !== base.origin) continue;
      const key = resolved.toString();
      if (seen.has(key)) continue;
      seen.add(key);
      siblings.push(key);
    } catch {
      // Ignore malformed hrefs
    }
  }

  if (siblings.length === 0 && profile.multiPart.siblingUrlPattern) {
    const pattern = profile.multiPart.siblingUrlPattern;
    const hasMarker = pattern.markerSelector
      ? querySelectorEntry($, pattern.markerSelector).elements.length > 0
      : true;
    if (hasMarker) {
      const prefix = execSafeRegex(pattern.matchRegex, base.pathname, 1);
      if (prefix !== null) {
        for (const pageName of pattern.pageNames) {
          if (siblings.length + 1 >= maxParts) break;
          try {
            const candidate = new URL(
              `${prefix}${pageName}${base.search}`,
              base.origin,
            );
            if (candidate.origin !== base.origin) continue;
            const key = candidate.toString();
            if (seen.has(key)) continue;
            seen.add(key);
            siblings.push(key);
          } catch {
            // Ignore malformed derived URLs
          }
        }
      }
    }
  }

  return siblings;
}

/**
 * Parses multiple sibling response-sheet pages (e.g. Eduquity PART-A..PART-D),
 * keeps candidate metadata from the primary page, deduplicates questions by ID
 * ordered numerically when possible, and runs cycle-wide section validation.
 */
export function parseMultiPartResponseSheets(
  htmlPages: readonly string[],
  rawProfile: ParserProfileConfig,
  options?: { allowPartialMetadata?: boolean },
): ParsedResponseSheet {
  if (htmlPages.length === 0) {
    throw new ParseFailureError("No HTML pages provided for multi-part parse");
  }

  const expandedPages = htmlPages.flatMap((page) =>
    splitConcatenatedHtmlDocuments(page),
  );
  if (expandedPages.length === 1) {
    return parseSingleNestedBlockHtml(expandedPages[0] ?? "", rawProfile, {
      allowPartialMetadata: options?.allowPartialMetadata,
    });
  }

  const profile = parserProfileConfigSchema.parse(
    normalizeLegacyParserProfile(rawProfile),
  );
  const parsedPages = expandedPages.map((page) =>
    parseSingleNestedBlockHtml(page, profile, { allowPartialMetadata: true }),
  );
  const primary = parsedPages[0];
  if (!primary) {
    throw new ParseFailureError("Primary response sheet page failed to parse");
  }

  // Merge metadata across all parts, picking the first non-empty value per field
  // (e.g., official Eduquity PART-A leaves Roll/Name/Date/Time/Centre blank while PART-B..D fill them).
  const metadataFields: (keyof ParsedStudentMetadata)[] = [
    "candidateName",
    "rollNumber",
    "dob",
    "examDate",
    "examTime",
    "venue",
    "examSubject",
  ];
  const mergedMetadata: Partial<ParsedStudentMetadata> = {};
  const missingMetadata: string[] = [];
  for (const field of metadataFields) {
    const found = parsedPages
      .map((sheet) => sheet.metadata[field])
      .find((val) => typeof val === "string" && val.trim().length > 0);
    if (found) {
      mergedMetadata[field] = found;
    } else if (
      profile.metadata[field].optional ||
      options?.allowPartialMetadata
    ) {
      mergedMetadata[field] = "";
    } else {
      missingMetadata.push(`metadata.${field}`);
    }
  }
  if (missingMetadata.length > 0) {
    throw new ParseFailureError(
      `Failed to extract required fields: ${missingMetadata.join(", ")}`,
      missingMetadata,
    );
  }

  const seenQids = new Set<string>();
  const mergedQuestions: ParsedQuestion[] = [];
  for (const sheet of parsedPages) {
    for (const q of sheet.questions) {
      if (seenQids.has(q.questionId)) continue;
      seenQids.add(q.questionId);
      mergedQuestions.push(q);
    }
  }

  mergedQuestions.sort((a, b) => {
    const na = Number(a.questionId);
    const nb = Number(b.questionId);
    if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
    return a.questionId.localeCompare(b.questionId);
  });

  const warnings = validateSectionCounts(
    mergedQuestions,
    profile.expectedSectionCounts,
  );

  return {
    metadata: mergedMetadata as ParsedStudentMetadata,
    questions: mergedQuestions,
    declaredChecksum: primary.declaredChecksum,
    answerDigestSha256: computeAnswerDigest(mergedQuestions),
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}

export function parseResponseSheetHtml(
  html: string,
  rawProfile: ParserProfileConfig,
): ParsedResponseSheet {
  const docs = splitConcatenatedHtmlDocuments(html);
  if (docs.length > 1) {
    return parseMultiPartResponseSheets(docs, rawProfile);
  }
  return parseSingleNestedBlockHtml(docs[0] ?? html, rawProfile);
}
