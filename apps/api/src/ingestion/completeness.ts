import type { ParsedResponseSheet, ParserProfileConfig } from "@repo/shared";

const SERVER_BUSY_PATTERNS = [
  "server is busy",
  "server busy",
  "service unavailable",
  "temporarily unavailable",
  "too many requests",
  "under maintenance",
  "please try again later",
  "high traffic",
  "runtime error",
  "server error in '/' application",
  "connection timed out",
  "502 bad gateway",
  "503 service",
  "504 gateway",
] as const;

export type CompletenessFailureCode =
  | "SERVER_BUSY_PAGE"
  | "TRUNCATED_HTML"
  | "MISSING_ROLL_NUMBER"
  | "MISSING_SECTIONS"
  | "INCOMPLETE_QUESTION_COUNT";

export type CompletenessResult =
  | { complete: true }
  | {
      complete: false;
      code: CompletenessFailureCode;
      reason: string;
    };

/**
 * Checks a raw HTTP 200 response page for disguised "server busy" error pages
 * or truncated/cut-off HTML before accepting it as usable input.
 */
export function inspectRawHtmlIntegrity(html: string): CompletenessResult {
  const trimmed = html.trim();
  if (trimmed.length < 120) {
    return {
      complete: false,
      code: "TRUNCATED_HTML",
      reason: "Response HTML is unexpectedly short or empty.",
    };
  }

  const lower = trimmed.toLowerCase();
  const hasClosingHtml = lower.includes("</html>");
  const hasClosingBody = lower.includes("</body>");
  if (lower.includes("<html") && !hasClosingHtml && !hasClosingBody) {
    return {
      complete: false,
      code: "TRUNCATED_HTML",
      reason: "Response HTML was cut off before closing </body> or </html>.",
    };
  }

  // Only flag busy/error pages when the page lacks a real response-sheet payload size
  // OR explicitly carries a maintenance/busy title/banner.
  const titleMatch = /<title[^>]*>([\s\S]{0,180}?)<\/title>/i.exec(trimmed);
  const titleLower = (titleMatch?.[1] ?? "").toLowerCase();
  for (const marker of SERVER_BUSY_PATTERNS) {
    if (titleLower.includes(marker)) {
      return {
        complete: false,
        code: "SERVER_BUSY_PAGE",
        reason: `Portal returned a busy/error page ("${marker}").`,
      };
    }
  }

  if (trimmed.length < 15_000) {
    for (const marker of SERVER_BUSY_PATTERNS) {
      if (lower.includes(marker)) {
        return {
          complete: false,
          code: "SERVER_BUSY_PAGE",
          reason: `Portal returned a busy/error page ("${marker}").`,
        };
      }
    }
  }

  return { complete: true };
}

/**
 * Validates a single part page (e.g., PART-A of an Eduquity 4-part sheet) during
 * progressive fetching. Rejects busy/truncated HTTP 200 responses and empty pages
 * while allowing partial section counts and blank metadata (e.g., Eduquity PART-A).
 */
export function validateSinglePartCompleteness(params: {
  html: string;
  parsedPart: ParsedResponseSheet;
}): CompletenessResult {
  const rawCheck = inspectRawHtmlIntegrity(params.html);
  if (!rawCheck.complete) return rawCheck;

  if (params.parsedPart.questions.length === 0) {
    return {
      complete: false,
      code: "INCOMPLETE_QUESTION_COUNT",
      reason: "No questions were found on this response-sheet part.",
    };
  }

  return { complete: true };
}

/**
 * Strict completeness gate run before saving ANY fetched HTTP 200 answer sheet.
 * Rejects server-busy pages, cut-off HTML, missing roll numbers, missing sections,
 * and incomplete question counts so zero partial records pollute the database.
 */
export function validateFetchedSheetCompleteness(params: {
  htmlPages: readonly string[];
  parsed: ParsedResponseSheet;
  profile: ParserProfileConfig;
}): CompletenessResult {
  for (const page of params.htmlPages) {
    const rawCheck = inspectRawHtmlIntegrity(page);
    if (!rawCheck.complete) return rawCheck;
  }

  if (!params.parsed.metadata.rollNumber.trim()) {
    return {
      complete: false,
      code: "MISSING_ROLL_NUMBER",
      reason: "Roll number is blank or missing from the fetched sheet.",
    };
  }

  if (params.parsed.questions.length === 0) {
    return {
      complete: false,
      code: "INCOMPLETE_QUESTION_COUNT",
      reason: "No questions were found on the fetched sheet.",
    };
  }

  if (
    params.profile.expectedQuestionCount !== undefined &&
    params.parsed.questions.length !== params.profile.expectedQuestionCount
  ) {
    return {
      complete: false,
      code: "INCOMPLETE_QUESTION_COUNT",
      reason: `Expected ${params.profile.expectedQuestionCount} questions, but fetched page only had ${params.parsed.questions.length}.`,
    };
  }

  if (params.profile.expectedSectionCounts) {
    const actualBySection = new Map<string, number>();
    for (const q of params.parsed.questions) {
      actualBySection.set(
        q.normalizedSubject,
        (actualBySection.get(q.normalizedSubject) ?? 0) + 1,
      );
    }
    const missingOrShort: string[] = [];
    for (const [section, expected] of Object.entries(
      params.profile.expectedSectionCounts,
    )) {
      if (expected === undefined) continue;
      const got = actualBySection.get(section) ?? 0;
      if (got < expected) {
        missingOrShort.push(`${section} (${got}/${expected})`);
      }
    }
    if (missingOrShort.length > 0) {
      return {
        complete: false,
        code: "MISSING_SECTIONS",
        reason: `Incomplete sections on fetched sheet: ${missingOrShort.join(", ")}.`,
      };
    }
  }

  return { complete: true };
}
