import { createHash } from "node:crypto";
import { basename } from "node:path";
import {
  type ColorStatusConfig,
  normalizeLegacyParserProfile,
  type ParsedOption,
  type ParsedQuestion,
  type ParsedResponseSheet,
  type ParsedStudentMetadata,
  type ParserProfileConfig,
  type ParserSelectorChain,
  parserProfileConfigSchema,
  type QuestionStatus,
  type SelectorEntry,
  type SelectorFilter,
  type SelectorTraceEntry,
} from "@repo/shared";
import { type Cheerio, type CheerioAPI, load } from "cheerio";
import {
  buildCanonicalOptionKey,
  classifyStatusToken,
  normalizeOptionText,
  tryNormalizeSection,
} from "./normalizers";
import { applyHtmlPreTransforms } from "./pre-transforms";
import { execSafeRegex } from "./safe-regex";
import { applyFieldTransforms } from "./transforms";
import { validateSectionCounts } from "./validate";
import { type DomNode, evaluateXPath } from "./xpath";

export class ParseFailureError extends Error {
  readonly code: string;
  readonly failedFields: string[];

  constructor(
    message: string,
    failedFields: string[] = [],
    code = "PARSE_FAILED",
  ) {
    super(message);
    this.name = "ParseFailureError";
    this.code = code;
    this.failedFields = failedFields;
  }
}

function querySelectorEntry(
  $: CheerioAPI,
  entry: SelectorEntry,
  scope?: Cheerio<DomNode>,
): { elements: DomNode[]; values: string[] } {
  if (entry.type === "xpath") {
    return evaluateXPath($, entry.expr, scope);
  }
  const matched = scope ? scope.find(entry.expr) : $(entry.expr);
  const elements = matched.toArray();
  return {
    elements,
    values: elements.map((el) => {
      const $el = $(el);
      const text = $el.text();
      if (text.trim().length > 0) return text;
      const tag = $el.prop("tagName")?.toLowerCase();
      if (tag === "input") return $el.attr("value") ?? "";
      return text;
    }),
  };
}

function applySelectorFilter(
  $: CheerioAPI,
  elements: DomNode[],
  filter?: SelectorFilter,
): DomNode[] {
  if (!filter || elements.length === 0) return elements;

  let current = elements;

  if (filter.afterRowContaining) {
    const marker = filter.afterRowContaining.toLowerCase();
    const startIdx = current.findIndex((el) =>
      $(el).text().toLowerCase().includes(marker),
    );
    current = startIdx >= 0 ? current.slice(startIdx + 1) : [];
  }

  if (filter.excludeDescendantTag) {
    const tag = filter.excludeDescendantTag.toLowerCase();
    current = current.filter((el) => $(el).find(tag).length === 0);
  }

  if (filter.mustContainTag) {
    const tag = filter.mustContainTag.toLowerCase();
    current = current.filter((el) => $(el).find(tag).length > 0);
  }

  if (filter.mustContainText) {
    const needle = filter.mustContainText.toLowerCase();
    current = current.filter((el) =>
      $(el).text().replace(/\s+/g, " ").toLowerCase().includes(needle),
    );
  }

  if (filter.excludeTextContaining) {
    const forbidden = filter.excludeTextContaining.toLowerCase();
    current = current.filter(
      (el) =>
        !$(el).text().replace(/\s+/g, " ").toLowerCase().includes(forbidden),
    );
  }

  return current;
}

function queryChainElements(
  $: CheerioAPI,
  chain: ParserSelectorChain,
  scope?: Cheerio<DomNode>,
): { elements: DomNode[]; values: string[] } {
  for (const entry of chain.selectors) {
    const result = querySelectorEntry($, entry, scope);
    if (result.elements.length === 0 && result.values.length === 0) continue;

    if (chain.filter) {
      const filtered = applySelectorFilter($, result.elements, chain.filter);
      if (filtered.length === 0) continue;
      return {
        elements: filtered,
        values: filtered.map((el) => {
          const $el = $(el);
          const text = $el.text();
          if (text.trim().length > 0) return text;
          const tag = $el.prop("tagName")?.toLowerCase();
          if (tag === "input") return $el.attr("value") ?? "";
          return text;
        }),
      };
    }

    return result;
  }

  return { elements: [], values: [] };
}

function extractFirst(
  $: CheerioAPI,
  chain: ParserSelectorChain,
  scope?: Cheerio<DomNode>,
): string | null {
  for (const entry of chain.selectors) {
    const result = querySelectorEntry($, entry, scope);
    if (result.elements.length === 0 && result.values.length === 0) continue;

    const candidateEls = chain.filter
      ? applySelectorFilter($, result.elements, chain.filter)
      : result.elements;
    if (candidateEls.length === 0 && chain.filter) continue;

    const candidateList =
      candidateEls.length > 0 ? candidateEls : result.elements;

    for (let i = 0; i < Math.max(candidateList.length, 1); i++) {
      const el = candidateList[i];
      let rawValue = "";
      if (chain.attribute && el) {
        rawValue = $(el).attr(chain.attribute) ?? "";
      } else if (el) {
        const $el = $(el);
        const text = $el.text();
        rawValue =
          text.trim().length > 0
            ? text
            : $el.prop("tagName")?.toLowerCase() === "input"
              ? ($el.attr("value") ?? "")
              : text;
      } else {
        rawValue = result.values[i] ?? "";
      }

      const cleaned = rawValue.replace(/\s+/g, " ").trim();
      if (!cleaned) continue;

      if (chain.regex) {
        const matched = execSafeRegex(chain.regex, cleaned, chain.regexGroup);
        if (matched !== null && matched.trim().length > 0) {
          return applyFieldTransforms(matched.trim(), chain.transforms);
        }
        continue;
      }

      return applyFieldTransforms(cleaned, chain.transforms);
    }
  }

  return null;
}

function extractAll(
  $: CheerioAPI,
  chain: ParserSelectorChain,
  scope?: Cheerio<DomNode>,
): string[] {
  const result = queryChainElements($, chain, scope);
  if (result.elements.length === 0 && result.values.length === 0) return [];

  const rawValues = chain.attribute
    ? result.elements.map((el) => $(el).attr(chain.attribute ?? "") ?? "")
    : result.values;

  return rawValues
    .map((raw) => {
      const cleaned = raw.replace(/\s+/g, " ").trim();
      if (!cleaned) return "";
      if (chain.regex) {
        const matched = execSafeRegex(
          chain.regex,
          cleaned,
          chain.regexGroup,
        )?.trim();
        return matched ? applyFieldTransforms(matched, chain.transforms) : "";
      }
      return applyFieldTransforms(cleaned, chain.transforms);
    })
    .filter((v) => v.length > 0);
}

function readCellColor($: CheerioAPI, el: DomNode): string {
  const $el = $(el);
  const bgcolor = $el.attr("bgcolor");
  if (bgcolor?.trim()) return bgcolor.trim().toLowerCase();

  const style = $el.attr("style") ?? "";
  const match = /background(?:-color)?\s*:\s*([a-z0-9#().,\s-]+?)(?:;|$)/i.exec(
    style,
  );
  return match?.[1]?.trim().toLowerCase() ?? "";
}

function matchesColorList(color: string, allowed: readonly string[]): boolean {
  if (!color) return false;
  return allowed.some((c) => color === c.trim().toLowerCase());
}

function decodeColorStatusRowSet(
  $: CheerioAPI,
  optionRowEls: DomNode[],
  colorStatus: ColorStatusConfig,
  optionImageAttr: string | undefined,
  normalizer: ParserProfileConfig["optionNormalizer"],
): {
  options: ParsedOption[];
  chosenOption: string;
  officialKey: string;
  rawStatusToken: string;
  status: QuestionStatus;
} {
  let rightIdx: number | null = null;
  let wrongIdx: number | null = null;
  let keyIdx: number | null = null;
  let sawUnattempted = false;

  const options: ParsedOption[] = optionRowEls.map((rowEl, idx) => {
    const $row = $(rowEl);
    const indicatorResult = querySelectorEntry(
      $,
      colorStatus.indicatorSelector,
      $row,
    );
    const indicatorNode = indicatorResult.elements[0];
    const color = indicatorNode ? readCellColor($, indicatorNode) : "";

    const optionNumber = idx + 1;
    if (matchesColorList(color, colorStatus.rightColors)) {
      rightIdx = optionNumber;
    } else if (matchesColorList(color, colorStatus.wrongColors)) {
      wrongIdx = optionNumber;
    } else if (matchesColorList(color, colorStatus.correctKeyColors)) {
      keyIdx = optionNumber;
    } else if (matchesColorList(color, colorStatus.unattemptedColors)) {
      sawUnattempted = true;
    }

    let rawText = $row.text().replace(/\s+/g, " ").trim();
    if (!rawText && optionImageAttr) {
      const src = $row.find("img").first().attr(optionImageAttr) ?? "";
      if (src) {
        const withoutQuery = src.split("?")[0] ?? src;
        rawText = basename(withoutQuery);
      }
    }

    const normalizedText = normalizeOptionText(rawText, normalizer);
    return {
      index: optionNumber,
      rawText,
      normalizedText,
      canonicalOptionKey: buildCanonicalOptionKey(normalizedText),
    };
  });

  if (rightIdx !== null) {
    return {
      options,
      chosenOption: String(rightIdx),
      officialKey: String(rightIdx),
      rawStatusToken: "bgcolor:green",
      status: "RIGHT",
    };
  }
  if (wrongIdx !== null) {
    return {
      options,
      chosenOption: String(wrongIdx),
      officialKey: keyIdx !== null ? String(keyIdx) : "",
      rawStatusToken: "bgcolor:red",
      status: "WRONG",
    };
  }
  if (keyIdx !== null || sawUnattempted) {
    return {
      options,
      chosenOption: "",
      officialKey: keyIdx !== null ? String(keyIdx) : "",
      rawStatusToken: sawUnattempted ? "bgcolor:gray" : "bgcolor:yellow",
      status: "UNATTEMPTED",
    };
  }

  return {
    options,
    chosenOption: "",
    officialKey: "",
    rawStatusToken: "",
    status: "UNATTEMPTED",
  };
}

function resolveOptionKey(
  value: string,
  options: ParsedOption[],
  normalizer: ParserProfileConfig["optionNormalizer"],
): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  if (/^[1-9]\d*$/.test(trimmed)) {
    const byIndex = options.find((opt) => opt.index === Number(trimmed));
    if (byIndex) return byIndex.canonicalOptionKey;
  }
  if (/^[a-d]$/i.test(trimmed)) {
    const idx = trimmed.toUpperCase().charCodeAt(0) - 64;
    const byLetter = options.find((opt) => opt.index === idx);
    if (byLetter) return byLetter.canonicalOptionKey;
  }

  const normalized = normalizeOptionText(trimmed, normalizer);
  const byText = options.find((opt) => opt.normalizedText === normalized);
  return byText?.canonicalOptionKey ?? null;
}

export function computeAnswerDigest(questions: ParsedQuestion[]): string {
  const canonical = [...questions]
    .sort((a, b) => a.questionId.localeCompare(b.questionId))
    .map(
      (q) =>
        `${q.questionId}:${q.chosenCanonicalOptionKey ?? q.chosenOption}:${q.status}`,
    )
    .join("|");
  return createHash("sha256").update(canonical).digest("hex");
}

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

export function parseSingleNestedBlockHtml(
  html: string,
  rawProfile: ParserProfileConfig,
  options?: { allowPartialMetadata?: boolean },
): ParsedResponseSheet {
  const profile = parserProfileConfigSchema.parse(
    normalizeLegacyParserProfile(rawProfile),
  );
  if (profile.strategyType !== "nested_block") {
    throw new ParseFailureError(
      `nested_block engine cannot execute strategy "${profile.strategyType}"`,
      ["strategyType"],
      "UNSUPPORTED_STRATEGY",
    );
  }
  // Apply optional cleanup strictly to an in-memory copy; never mutate stored raw HTML.
  const cleanedHtml = applyHtmlPreTransforms(html, profile.preTransforms);
  // Cheerio uses htmlparser2 and never executes scripts or loads external assets.
  const $ = load(cleanedHtml, { xmlMode: false });

  const failedFields: string[] = [];
  const metadataFields: (keyof ParsedStudentMetadata)[] = [
    "candidateName",
    "rollNumber",
    "dob",
    "examDate",
    "examTime",
    "venue",
    "examSubject",
  ];

  // Preserve every metadata field present in the sheet intact — never strip, redact, or mask.
  const metadata: Partial<ParsedStudentMetadata> = {};
  for (const field of metadataFields) {
    const chain = profile.metadata[field];
    const value = extractFirst($, chain);
    if (value === null) {
      if (chain.optional || options?.allowPartialMetadata) {
        metadata[field] = "";
      } else {
        failedFields.push(`metadata.${field}`);
      }
    } else {
      metadata[field] = value;
    }
  }

  const containerResult = queryChainElements(
    $,
    profile.questionBlock.container,
  );
  const containerElements = containerResult.elements;

  if (containerElements.length === 0) {
    failedFields.push("questionBlock.container");
  }

  if (failedFields.length > 0) {
    throw new ParseFailureError(
      `Failed to extract required fields: ${failedFields.join(", ")}`,
      failedFields,
    );
  }

  const pageSectionFallback = profile.questionBlock.sectionFallback
    ? extractFirst($, profile.questionBlock.sectionFallback)
    : null;

  const questions: ParsedQuestion[] = [];
  for (let i = 0; i < containerElements.length; i++) {
    const node = containerElements[i];
    if (!node) continue;
    const scope = $(node);

    const questionId = extractFirst($, profile.questionBlock.questionId, scope);
    const scopedSection = extractFirst($, profile.questionBlock.section, scope);
    const rawSection = scopedSection ?? pageSectionFallback ?? "";

    if (!questionId) {
      throw new ParseFailureError(`Missing questionId at block index ${i}`, [
        `questions[${i}].questionId`,
      ]);
    }

    const normalizedSubject = tryNormalizeSection(
      rawSection,
      profile.sectionMap,
      profile.defaultSubject,
    );
    if (!normalizedSubject) {
      if (profile.skipUnknownSections) continue;
      throw new ParseFailureError(`Unmapped section header: "${rawSection}"`, [
        `questions[${i}].section`,
      ]);
    }

    if (profile.questionBlock.colorStatus && profile.questionBlock.optionRows) {
      const optRowsResult = queryChainElements(
        $,
        profile.questionBlock.optionRows,
        scope,
      );
      const decoded = decodeColorStatusRowSet(
        $,
        optRowsResult.elements,
        profile.questionBlock.colorStatus,
        profile.questionBlock.optionImageAttr,
        profile.optionNormalizer,
      );

      questions.push({
        questionId,
        rawSection,
        normalizedSubject,
        chosenOption: decoded.chosenOption,
        officialKey: decoded.officialKey,
        rawStatusToken: decoded.rawStatusToken,
        status: decoded.status,
        options: decoded.options,
        chosenCanonicalOptionKey: resolveOptionKey(
          decoded.chosenOption,
          decoded.options,
          profile.optionNormalizer,
        ),
        officialCanonicalOptionKey: resolveOptionKey(
          decoded.officialKey,
          decoded.options,
          profile.optionNormalizer,
        ),
      });
      continue;
    }

    const chosenOption =
      extractFirst($, profile.questionBlock.chosenOption, scope) ?? "";
    const officialKey =
      extractFirst($, profile.questionBlock.officialKey, scope) ?? "";
    const rawStatusToken = profile.questionBlock.statusToken
      ? (extractFirst($, profile.questionBlock.statusToken, scope) ?? "")
      : "";

    const optionTexts = extractAll($, profile.questionBlock.optionTexts, scope);
    const options: ParsedOption[] = optionTexts.map((rawText, idx) => {
      const normalizedText = normalizeOptionText(
        rawText,
        profile.optionNormalizer,
      );
      return {
        index: idx + 1,
        rawText,
        normalizedText,
        canonicalOptionKey: buildCanonicalOptionKey(normalizedText),
      };
    });

    const status = classifyStatusToken(
      rawStatusToken,
      chosenOption,
      officialKey,
      profile.tokenMap,
    );

    questions.push({
      questionId,
      rawSection,
      normalizedSubject,
      chosenOption,
      officialKey,
      rawStatusToken,
      status,
      options,
      chosenCanonicalOptionKey: resolveOptionKey(
        chosenOption,
        options,
        profile.optionNormalizer,
      ),
      officialCanonicalOptionKey: resolveOptionKey(
        officialKey,
        options,
        profile.optionNormalizer,
      ),
    });
  }

  const declaredChecksum = profile.integrity.checksumSelector
    ? (querySelectorEntry(
        $,
        profile.integrity.checksumSelector,
      ).values[0]?.trim() ?? null)
    : null;

  const warnings = validateSectionCounts(
    questions,
    profile.expectedSectionCounts,
  );

  return {
    metadata: metadata as ParsedStudentMetadata,
    questions,
    declaredChecksum,
    answerDigestSha256: computeAnswerDigest(questions),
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

function roundMs(ms: number): number {
  return Math.round(ms * 100) / 100;
}

function traceFirst(
  $: CheerioAPI,
  field: string,
  chain: ParserSelectorChain,
  scope?: Cheerio<DomNode>,
): { value: string | null; entry: SelectorTraceEntry } {
  const start = performance.now();
  let lastMatchCount = 0;

  for (let sIdx = 0; sIdx < chain.selectors.length; sIdx++) {
    const selector = chain.selectors[sIdx];
    if (!selector) continue;
    const result = querySelectorEntry($, selector, scope);
    if (result.elements.length === 0 && result.values.length === 0) continue;

    const candidateEls = chain.filter
      ? applySelectorFilter($, result.elements, chain.filter)
      : result.elements;
    lastMatchCount = candidateEls.length;
    if (candidateEls.length === 0 && chain.filter) continue;

    const candidateList =
      candidateEls.length > 0 ? candidateEls : result.elements;

    for (let i = 0; i < Math.max(candidateList.length, 1); i++) {
      const el = candidateList[i];
      let rawValue = "";
      if (chain.attribute && el) {
        rawValue = $(el).attr(chain.attribute) ?? "";
      } else if (el) {
        const $el = $(el);
        const text = $el.text();
        rawValue =
          text.trim().length > 0
            ? text
            : $el.prop("tagName")?.toLowerCase() === "input"
              ? ($el.attr("value") ?? "")
              : text;
      } else {
        rawValue = result.values[i] ?? "";
      }

      const cleaned = rawValue.replace(/\s+/g, " ").trim();
      if (!cleaned) continue;

      let extracted: string | null = null;
      if (chain.regex) {
        const matched = execSafeRegex(chain.regex, cleaned, chain.regexGroup);
        if (matched !== null && matched.trim().length > 0) {
          extracted = applyFieldTransforms(matched.trim(), chain.transforms);
        }
      } else {
        extracted = applyFieldTransforms(cleaned, chain.transforms);
      }

      if (extracted !== null && extracted.length > 0) {
        return {
          value: extracted,
          entry: {
            field,
            matchedIndex: sIdx,
            selectorCount: chain.selectors.length,
            matchedType: selector.type,
            matchCount: Math.max(candidateEls.length, result.values.length),
            extractedPreview: extracted.slice(0, 120),
            status: "MATCHED",
            durationMs: roundMs(performance.now() - start),
          },
        };
      }
    }
  }

  return {
    value: null,
    entry: {
      field,
      matchedIndex: null,
      selectorCount: chain.selectors.length,
      matchedType: null,
      matchCount: lastMatchCount,
      extractedPreview: null,
      status: chain.optional ? "OPTIONAL_EMPTY" : "FAILED",
      durationMs: roundMs(performance.now() - start),
    },
  };
}

function traceContainer(
  $: CheerioAPI,
  field: string,
  chain: ParserSelectorChain,
): { elements: DomNode[]; entry: SelectorTraceEntry } {
  const start = performance.now();
  for (let sIdx = 0; sIdx < chain.selectors.length; sIdx++) {
    const selector = chain.selectors[sIdx];
    if (!selector) continue;
    const result = querySelectorEntry($, selector);
    if (result.elements.length === 0) continue;
    const filtered = chain.filter
      ? applySelectorFilter($, result.elements, chain.filter)
      : result.elements;
    if (filtered.length > 0) {
      return {
        elements: filtered,
        entry: {
          field,
          matchedIndex: sIdx,
          selectorCount: chain.selectors.length,
          matchedType: selector.type,
          matchCount: filtered.length,
          extractedPreview: `${filtered.length} node(s)`,
          status: "MATCHED",
          durationMs: roundMs(performance.now() - start),
        },
      };
    }
  }
  return {
    elements: [],
    entry: {
      field,
      matchedIndex: null,
      selectorCount: chain.selectors.length,
      matchedType: null,
      matchCount: 0,
      extractedPreview: null,
      status: "FAILED",
      durationMs: roundMs(performance.now() - start),
    },
  };
}

export interface TracedParseResult {
  parsed: ParsedResponseSheet | null;
  trace: SelectorTraceEntry[];
  durationMs: number;
  error?: string;
  code?: string;
  failedFields?: string[];
  partialMetadata?: ParsedStudentMetadata;
  partialQuestions?: ParsedQuestion[];
  watermarkRollHint?: string | null;
}

/**
 * Executes the declarative parser while collecting a per-field fallback waterfall trace
 * and wall-clock timing (ms). Never throws ParseFailureError — returns partial trace on miss.
 */
export function parseResponseSheetHtmlWithTrace(
  html: string,
  rawProfile: ParserProfileConfig,
): TracedParseResult {
  const totalStart = performance.now();
  const profile = parserProfileConfigSchema.parse(
    normalizeLegacyParserProfile(rawProfile),
  );
  if (profile.strategyType !== "nested_block") {
    return {
      parsed: null,
      trace: [],
      durationMs: roundMs(performance.now() - totalStart),
      error: `nested_block engine cannot execute strategy "${profile.strategyType}"`,
      code: "UNSUPPORTED_STRATEGY",
      failedFields: ["strategyType"],
    };
  }

  const docs = splitConcatenatedHtmlDocuments(html);
  if (docs.length > 1) {
    try {
      const parsed = parseMultiPartResponseSheets(docs, profile);
      const trace: SelectorTraceEntry[] = (
        [
          "candidateName",
          "rollNumber",
          "dob",
          "examDate",
          "examTime",
          "venue",
          "examSubject",
        ] as (keyof ParsedStudentMetadata)[]
      ).map((field) => {
        const val = parsed.metadata[field];
        const optional = Boolean(profile.metadata[field].optional);
        return {
          field: `metadata.${field}`,
          matchedIndex: val ? 0 : null,
          selectorCount: profile.metadata[field].selectors.length,
          matchedType: profile.metadata[field].selectors[0]?.type ?? null,
          matchCount: val ? 1 : 0,
          extractedPreview: val ? val.slice(0, 80) : null,
          status: val ? "MATCHED" : optional ? "OPTIONAL_EMPTY" : "FAILED",
          durationMs: 0,
        };
      });
      trace.push({
        field: "multiPart.documents",
        matchedIndex: 0,
        selectorCount: docs.length,
        matchedType: "css",
        matchCount: parsed.questions.length,
        extractedPreview: `${docs.length} document(s), ${parsed.questions.length} question(s)`,
        status: parsed.questions.length > 0 ? "MATCHED" : "FAILED",
        durationMs: roundMs(performance.now() - totalStart),
      });
      return {
        parsed,
        trace,
        durationMs: roundMs(performance.now() - totalStart),
      };
    } catch (err) {
      return {
        parsed: null,
        trace: [],
        durationMs: roundMs(performance.now() - totalStart),
        error: err instanceof Error ? err.message : "Parse error",
        code: err instanceof ParseFailureError ? err.code : "PARSE_FAILED",
        failedFields: err instanceof ParseFailureError ? err.failedFields : [],
      };
    }
  }

  const cleanedHtml = applyHtmlPreTransforms(html, profile.preTransforms);
  const $ = load(cleanedHtml, { xmlMode: false });

  const trace: SelectorTraceEntry[] = [];
  const failedFields: string[] = [];
  const metadataFields: (keyof ParsedStudentMetadata)[] = [
    "candidateName",
    "rollNumber",
    "dob",
    "examDate",
    "examTime",
    "venue",
    "examSubject",
  ];

  const metadata: Partial<ParsedStudentMetadata> = {};
  for (const field of metadataFields) {
    const chain = profile.metadata[field];
    const { value, entry } = traceFirst($, `metadata.${field}`, chain);
    trace.push(entry);
    if (value === null) {
      if (chain.optional) {
        metadata[field] = "";
      } else {
        failedFields.push(`metadata.${field}`);
      }
    } else {
      metadata[field] = value;
    }
  }

  const containerTrace = traceContainer(
    $,
    "questionBlock.container",
    profile.questionBlock.container,
  );
  trace.push(containerTrace.entry);
  if (containerTrace.elements.length === 0) {
    failedFields.push("questionBlock.container");
  }

  if (profile.questionBlock.sectionFallback) {
    const sfTrace = traceFirst(
      $,
      "questionBlock.sectionFallback",
      profile.questionBlock.sectionFallback,
    );
    trace.push(sfTrace.entry);
  }

  // Trace sample question block selectors on the first matched container for waterfall visibility.
  const firstNode = containerTrace.elements[0];
  if (firstNode) {
    const firstScope = $(firstNode);
    trace.push(
      traceFirst(
        $,
        "questionBlock.questionId",
        profile.questionBlock.questionId,
        firstScope,
      ).entry,
    );
    trace.push(
      traceFirst(
        $,
        "questionBlock.section",
        profile.questionBlock.section,
        firstScope,
      ).entry,
    );
    if (profile.questionBlock.optionRows) {
      const optRowsStart = performance.now();
      const optRows = queryChainElements(
        $,
        profile.questionBlock.optionRows,
        firstScope,
      );
      trace.push({
        field: "questionBlock.optionRows",
        matchedIndex: optRows.elements.length > 0 ? 0 : null,
        selectorCount: profile.questionBlock.optionRows.selectors.length,
        matchedType:
          profile.questionBlock.optionRows.selectors[0]?.type ?? null,
        matchCount: optRows.elements.length,
        extractedPreview: `${optRows.elements.length} option row(s)`,
        status: optRows.elements.length > 0 ? "MATCHED" : "FAILED",
        durationMs: roundMs(performance.now() - optRowsStart),
      });
    } else {
      trace.push(
        traceFirst(
          $,
          "questionBlock.chosenOption",
          profile.questionBlock.chosenOption,
          firstScope,
        ).entry,
      );
      trace.push(
        traceFirst(
          $,
          "questionBlock.officialKey",
          profile.questionBlock.officialKey,
          firstScope,
        ).entry,
      );
      if (profile.questionBlock.statusToken) {
        trace.push(
          traceFirst(
            $,
            "questionBlock.statusToken",
            profile.questionBlock.statusToken,
            firstScope,
          ).entry,
        );
      }
    }
  }

  if (failedFields.length > 0) {
    const onlyMetadataMissing =
      containerTrace.elements.length > 0 &&
      failedFields.every((field) => field.startsWith("metadata."));

    if (onlyMetadataMissing) {
      try {
        const partial = parseSingleNestedBlockHtml(html, profile, {
          allowPartialMetadata: true,
        });
        const wmMatch =
          /class=['"]watermark-text['"][^>]*>\s*([A-Za-z0-9]+)\s*</i.exec(html);
        const watermarkRollHint = wmMatch?.[1]?.trim() || null;
        const missingNames = failedFields
          .map((f) => f.replace("metadata.", ""))
          .join(", ");
        return {
          parsed: null,
          trace,
          durationMs: roundMs(performance.now() - totalStart),
          error: `Parsed ${partial.questions.length} question(s), but required metadata is blank on this page (${missingNames}). On official SSC Eduquity sheets, PART-A leaves candidate details blank — select PART-A..PART-D together (or paste the live URL) to complete all 100 questions and candidate details.`,
          code: "INCOMPLETE_PART_METADATA",
          failedFields,
          partialMetadata: partial.metadata,
          partialQuestions: partial.questions,
          watermarkRollHint,
        };
      } catch {
        // Fall through to standard PARSE_FAILED when question extraction also fails.
      }
    }

    return {
      parsed: null,
      trace,
      durationMs: roundMs(performance.now() - totalStart),
      error: `Failed to extract required fields: ${failedFields.join(", ")}`,
      code: "PARSE_FAILED",
      failedFields,
    };
  }

  try {
    const parsed = parseResponseSheetHtml(html, profile);
    return {
      parsed,
      trace,
      durationMs: roundMs(performance.now() - totalStart),
    };
  } catch (err) {
    return {
      parsed: null,
      trace,
      durationMs: roundMs(performance.now() - totalStart),
      error: err instanceof Error ? err.message : "Parse error",
      code: err instanceof ParseFailureError ? err.code : "PARSE_FAILED",
      failedFields: err instanceof ParseFailureError ? err.failedFields : [],
    };
  }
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
