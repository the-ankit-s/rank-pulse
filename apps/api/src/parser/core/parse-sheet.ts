import {
  normalizeLegacyParserProfile,
  type ParsedOption,
  type ParsedQuestion,
  type ParsedResponseSheet,
  type ParsedStudentMetadata,
  type ParserProfileConfig,
  parserProfileConfigSchema,
} from "@repo/shared";
import { load } from "cheerio";
import { ParseFailureError } from "../errors";
import {
  extractAll,
  extractFirst,
  queryChainElements,
  querySelectorEntry,
} from "../selectors/query";
import { applyHtmlPreTransforms } from "../transforms/html-pre-transforms";
import {
  buildCanonicalOptionKey,
  classifyStatusToken,
  normalizeOptionText,
  tryNormalizeSection,
} from "../transforms/normalizers";
import { validateSectionCounts } from "../validate";
import { decodeColorStatusRowSet } from "./color-status";
import { computeAnswerDigest, resolveOptionKey } from "./options";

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
