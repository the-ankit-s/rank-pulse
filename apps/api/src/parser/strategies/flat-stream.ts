import type {
  ParsedQuestion,
  ParsedResponseSheet,
  ParsedStudentMetadata,
  ParserProfileConfig,
} from "@repo/shared";
import { load } from "cheerio";
import {
  computeAnswerDigest,
  ParseFailureError,
  type TracedParseResult,
} from "../engine";
import { classifyStatusToken, tryNormalizeSection } from "../normalizers";
import { applyHtmlPreTransforms } from "../pre-transforms";
import { execSafeRegex } from "../safe-regex";
import { applyFieldTransforms } from "../transforms";
import { validateSectionCounts } from "../validate";
import {
  buildParsedOptions,
  extractAllMetadata,
  extractChainValue,
  type ParserStrategyHandler,
  queryEntry,
  resolveOptionCanonicalKey,
  roundMs,
  type StrategyContext,
} from "./types";

function extractOwnTextWithChain(
  rawText: string,
  chain: Extract<
    ParserProfileConfig,
    { strategyType: "flat_stream" }
  >["stream"]["sectionStart"],
): string {
  const collapsed = rawText.replace(/\s+/g, " ").trim();
  if (!collapsed) return "";
  let val = collapsed;
  if (chain.regex) {
    const matched = execSafeRegex(chain.regex, val, chain.regexGroup);
    if (matched === null || matched.trim().length === 0) return "";
    val = matched.trim();
  }
  return chain.transforms?.length
    ? applyFieldTransforms(val, chain.transforms)
    : val;
}

type FlatStreamProfile = Extract<
  ParserProfileConfig,
  { strategyType: "flat_stream" }
>;

function matchesAnySelector(
  $: ReturnType<typeof load>,
  el: Parameters<ReturnType<typeof load>>[0],
  selectors: { type: "css" | "xpath"; expr: string }[],
): boolean {
  const $el = $(el);
  for (const sel of selectors) {
    if (sel.type === "css") {
      if ($el.is(sel.expr)) return true;
    } else {
      const parent = $el.parent();
      const matched = queryEntry($, sel, parent).elements;
      if (matched.includes(el as never)) return true;
    }
  }
  return false;
}

function executeFlatStream(
  html: string,
  profile: FlatStreamProfile,
  ctx?: StrategyContext,
): TracedParseResult {
  const start = performance.now();
  const cleaned = applyHtmlPreTransforms(html, profile.preTransforms);
  const $ = load(cleaned, { xmlMode: false });

  const { metadata, failedFields, trace } = extractAllMetadata($, profile);
  const cfg = profile.stream;

  const rootRes = queryEntry($, cfg.rootSelector);
  const rootEl = rootRes.elements[0];
  if (!rootEl) {
    failedFields.push("stream.rootSelector");
    trace.push({
      field: "stream.rootSelector",
      matchedIndex: null,
      selectorCount: 1,
      matchedType: cfg.rootSelector.type,
      matchCount: 0,
      extractedPreview: null,
      status: "FAILED",
      durationMs: roundMs(performance.now() - start),
    });
    return {
      parsed: null,
      trace,
      durationMs: roundMs(performance.now() - start),
      error: `Failed to extract required fields: ${failedFields.join(", ")}`,
      code: "PARSE_FAILED",
      failedFields,
    };
  }

  const childRes = queryEntry($, cfg.childSelector, $(rootEl));
  let currentSection = "";
  let currentQ: {
    questionId: string;
    rawSection: string;
    chosenOption: string;
    officialKey: string;
    rawStatusToken: string;
    optionTexts: string[];
  } | null = null;

  const questions: ParsedQuestion[] = [];

  const flushQuestion = () => {
    if (!currentQ) return;
    const normalizedSubject = tryNormalizeSection(
      currentQ.rawSection,
      profile.sectionMap,
      profile.defaultSubject,
    );
    if (!normalizedSubject) {
      if (profile.skipUnknownSections) {
        currentQ = null;
        return;
      }
      throw new ParseFailureError(
        `Unmapped section header: "${currentQ.rawSection}"`,
        ["stream.sectionStart"],
      );
    }
    const options = buildParsedOptions(
      currentQ.optionTexts,
      profile.optionNormalizer,
    );
    const status = classifyStatusToken(
      currentQ.rawStatusToken,
      currentQ.chosenOption,
      currentQ.officialKey,
      profile.tokenMap,
    );
    questions.push({
      questionId: currentQ.questionId,
      rawSection: currentQ.rawSection,
      normalizedSubject,
      chosenOption: currentQ.chosenOption,
      officialKey: currentQ.officialKey,
      rawStatusToken: currentQ.rawStatusToken,
      status,
      options,
      chosenCanonicalOptionKey: resolveOptionCanonicalKey(
        currentQ.chosenOption,
        options,
        profile.optionNormalizer,
      ),
      officialCanonicalOptionKey: resolveOptionCanonicalKey(
        currentQ.officialKey,
        options,
        profile.optionNormalizer,
      ),
    });
    currentQ = null;
  };

  for (const el of childRes.elements) {
    const $el = $(el);
    if (cfg.stopAt && matchesAnySelector($, el, [cfg.stopAt])) {
      break;
    }

    if (matchesAnySelector($, el, cfg.sectionStart.selectors)) {
      flushQuestion();
      const val = extractOwnTextWithChain($el.text(), cfg.sectionStart);
      if (val) currentSection = val;
      continue;
    }

    if (matchesAnySelector($, el, cfg.questionStart.selectors)) {
      flushQuestion();
      const qid =
        extractChainValue($, cfg.questionId, $el) ??
        (cfg.questionId
          ? extractOwnTextWithChain($el.text(), cfg.questionId)
          : $el.text().replace(/\D/g, "")) ??
        $el.text().replace(/\D/g, "");
      if (qid) {
        currentQ = {
          questionId: qid,
          rawSection: currentSection,
          chosenOption: extractChainValue($, cfg.chosenOption, $el) ?? "",
          officialKey: extractChainValue($, cfg.officialKey, $el) ?? "",
          rawStatusToken: extractChainValue($, cfg.statusToken, $el) ?? "",
          optionTexts: [],
        };
      }
      continue;
    }

    if (!currentQ) continue;

    if (cfg.optionItem && matchesAnySelector($, el, cfg.optionItem.selectors)) {
      const optVal = extractOwnTextWithChain($el.text(), cfg.optionItem);
      if (optVal && !currentQ.optionTexts.includes(optVal)) {
        currentQ.optionTexts.push(optVal);
      }
    }

    if (!currentQ.chosenOption && cfg.chosenOption) {
      const val = extractChainValue($, cfg.chosenOption, $el);
      if (val) currentQ.chosenOption = val;
      else if (matchesAnySelector($, el, cfg.chosenOption.selectors)) {
        currentQ.chosenOption = $el.text().replace(/\s+/g, " ").trim();
      }
    }
    if (!currentQ.officialKey && cfg.officialKey) {
      const val = extractChainValue($, cfg.officialKey, $el);
      if (val) currentQ.officialKey = val;
      else if (matchesAnySelector($, el, cfg.officialKey.selectors)) {
        currentQ.officialKey = $el.text().replace(/\s+/g, " ").trim();
      }
    }
    if (!currentQ.rawStatusToken && cfg.statusToken) {
      const val = extractChainValue($, cfg.statusToken, $el);
      if (val) currentQ.rawStatusToken = val;
      else if (matchesAnySelector($, el, cfg.statusToken.selectors)) {
        currentQ.rawStatusToken = $el.text().replace(/\s+/g, " ").trim();
      }
    }
  }
  flushQuestion();

  trace.push({
    field: "stream.questions",
    matchedIndex: questions.length > 0 ? 0 : null,
    selectorCount: cfg.questionStart.selectors.length,
    matchedType: cfg.questionStart.selectors[0]?.type ?? null,
    matchCount: questions.length,
    extractedPreview: `${questions.length} streamed question(s)`,
    status: questions.length > 0 ? "MATCHED" : "FAILED",
    durationMs: roundMs(performance.now() - start),
  });

  if (failedFields.length > 0 || questions.length === 0) {
    if (questions.length === 0) failedFields.push("stream.questionStart");
    return {
      parsed: null,
      trace,
      durationMs: roundMs(performance.now() - start),
      error: `Flat stream parse failed: ${failedFields.join(", ")}`,
      code: "PARSE_FAILED",
      failedFields,
    };
  }

  const warnings = validateSectionCounts(
    questions,
    profile.expectedSectionCounts,
  );
  const parsed: ParsedResponseSheet = {
    metadata: metadata as ParsedStudentMetadata,
    questions,
    declaredChecksum: null,
    answerDigestSha256: computeAnswerDigest(questions),
    strategyType: "flat_stream",
    ...(ctx?.variantKey ? { variantKey: ctx.variantKey } : {}),
    ...(warnings.length > 0 ? { warnings } : {}),
  };

  return { parsed, trace, durationMs: roundMs(performance.now() - start) };
}

export const flatStreamStrategy: ParserStrategyHandler<FlatStreamProfile> = {
  strategyType: "flat_stream",
  parse(html, profile, ctx) {
    const res = executeFlatStream(html, profile, ctx);
    if (!res.parsed) {
      throw new ParseFailureError(
        res.error ?? "Flat stream parse failed",
        res.failedFields ?? [],
        res.code,
      );
    }
    return res.parsed;
  },
  trace(html, profile, ctx) {
    return executeFlatStream(html, profile, ctx);
  },
};
