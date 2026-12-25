import type {
  ParsedQuestion,
  ParsedResponseSheet,
  ParsedStudentMetadata,
  ParserProfileConfig,
  QuestionStatus,
} from "@repo/shared";
import { load } from "cheerio";
import {
  computeAnswerDigest,
  ParseFailureError,
  type TracedParseResult,
} from "../engine";
import { classifyStatusToken, tryNormalizeSection } from "../normalizers";
import { applyHtmlPreTransforms } from "../pre-transforms";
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

type JoinProfile = Extract<
  ParserProfileConfig,
  { strategyType: "response_plus_master_key" }
>;

function executeJoin(
  html: string,
  profile: JoinProfile,
  ctx?: StrategyContext,
): TracedParseResult {
  const start = performance.now();
  const cleaned = applyHtmlPreTransforms(html, profile.preTransforms);
  const $ = load(cleaned, { xmlMode: false });

  const { metadata, failedFields, trace } = extractAllMetadata($, profile);
  const cfg = profile.responseKeyJoin;

  const rowEntry = cfg.rowSelector.selectors[0];
  const rowEls = rowEntry ? queryEntry($, rowEntry).elements : [];

  const shiftKey =
    `${metadata.examDate ?? ""} ${metadata.examTime ?? ""}`.trim();
  const shiftMap =
    (shiftKey && ctx?.masterKeyByShift?.get(shiftKey)) ||
    ctx?.masterKeyFlat ||
    new Map();

  const questions: ParsedQuestion[] = [];
  for (const rowEl of rowEls) {
    const scope = $(rowEl);
    const questionId = extractChainValue($, cfg.questionId, scope);
    if (!questionId) continue;

    const chosenOption = extractChainValue($, cfg.chosenOption, scope) ?? "";
    const rawSection = extractChainValue($, cfg.section, scope) ?? "";
    const rawOptStr = extractChainValue($, cfg.optionTexts, scope);
    const options = rawOptStr
      ? buildParsedOptions(
          rawOptStr
            .split("|")
            .map((s) => s.trim())
            .filter(Boolean),
          profile.optionNormalizer,
        )
      : [];

    const keyEntry = shiftMap.get(questionId);
    const officialKey = keyEntry?.officialKey ?? "";
    let status: QuestionStatus;
    if (keyEntry?.transition === "BONUS") {
      status = "BONUS";
    } else if (keyEntry?.transition === "DROPPED") {
      status = "DROPPED";
    } else {
      status = classifyStatusToken(
        "",
        chosenOption,
        officialKey,
        profile.tokenMap,
      );
    }

    const normalizedSubject = tryNormalizeSection(
      rawSection,
      profile.sectionMap,
      profile.defaultSubject,
    );
    if (!normalizedSubject) {
      if (profile.skipUnknownSections) continue;
      throw new ParseFailureError(`Unmapped section header: "${rawSection}"`, [
        "responseKeyJoin.section",
      ]);
    }

    questions.push({
      questionId,
      rawSection,
      normalizedSubject,
      chosenOption,
      officialKey,
      rawStatusToken: keyEntry ? `master:${keyEntry.transition}` : "",
      status,
      options,
      chosenCanonicalOptionKey: resolveOptionCanonicalKey(
        chosenOption,
        options,
        profile.optionNormalizer,
      ),
      officialCanonicalOptionKey: resolveOptionCanonicalKey(
        officialKey,
        options,
        profile.optionNormalizer,
      ),
    });
  }

  trace.push({
    field: "responseKeyJoin.rows",
    matchedIndex: questions.length > 0 ? 0 : null,
    selectorCount: cfg.rowSelector.selectors.length,
    matchedType: rowEntry?.type ?? null,
    matchCount: questions.length,
    extractedPreview: `${questions.length} joined row(s) (${shiftMap.size} keys available)`,
    status: questions.length > 0 ? "MATCHED" : "FAILED",
    durationMs: roundMs(performance.now() - start),
  });

  if (failedFields.length > 0 || questions.length === 0) {
    if (questions.length === 0) failedFields.push("responseKeyJoin.rows");
    return {
      parsed: null,
      trace,
      durationMs: roundMs(performance.now() - start),
      error: `Response+MasterKey join failed: ${failedFields.join(", ")}`,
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
    strategyType: "response_plus_master_key",
    ...(ctx?.variantKey ? { variantKey: ctx.variantKey } : {}),
    ...(warnings.length > 0 ? { warnings } : {}),
  };

  return { parsed, trace, durationMs: roundMs(performance.now() - start) };
}

export const responsePlusMasterKeyStrategy: ParserStrategyHandler<JoinProfile> =
  {
    strategyType: "response_plus_master_key",
    parse(html, profile, ctx) {
      const res = executeJoin(html, profile, ctx);
      if (!res.parsed) {
        throw new ParseFailureError(
          res.error ?? "Response+MasterKey parse failed",
          res.failedFields ?? [],
          res.code,
        );
      }
      return res.parsed;
    },
    trace(html, profile, ctx) {
      return executeJoin(html, profile, ctx);
    },
  };
