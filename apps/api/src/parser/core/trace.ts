import {
  normalizeLegacyParserProfile,
  type ParsedQuestion,
  type ParsedResponseSheet,
  type ParsedStudentMetadata,
  type ParserProfileConfig,
  type ParserSelectorChain,
  parserProfileConfigSchema,
  type SelectorTraceEntry,
} from "@repo/shared";
import { type Cheerio, type CheerioAPI, load } from "cheerio";
import { ParseFailureError } from "../errors";
import {
  applySelectorFilter,
  queryChainElements,
  querySelectorEntry,
  roundMs,
} from "../selectors/query";
import { execSafeRegex } from "../selectors/safe-regex";
import type { DomNode } from "../selectors/xpath";
import { applyFieldTransforms } from "../transforms/field-transforms";
import { applyHtmlPreTransforms } from "../transforms/html-pre-transforms";
import {
  parseMultiPartResponseSheets,
  parseResponseSheetHtml,
  splitConcatenatedHtmlDocuments,
} from "./multi-part";
import { parseSingleNestedBlockHtml } from "./parse-sheet";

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
