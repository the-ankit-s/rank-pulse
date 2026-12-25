import { createHash } from "node:crypto";
import {
  type ParsedOption,
  type ParsedQuestion,
  type ParsedResponseSheet,
  type ParsedStudentMetadata,
  type ParserProfileConfig,
  type ParserSelectorChain,
  parserProfileConfigSchema,
  type SelectorEntry,
} from "@repo/shared";
import { type Cheerio, type CheerioAPI, load } from "cheerio";
import {
  buildCanonicalOptionKey,
  classifyStatusToken,
  normalizeOptionText,
  normalizeSection,
} from "./normalizers";
import { execSafeRegex } from "./safe-regex";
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
  return {
    elements: matched.toArray(),
    values: matched.toArray().map((el) => $(el).text()),
  };
}

function extractFirst(
  $: CheerioAPI,
  chain: ParserSelectorChain,
  scope?: Cheerio<DomNode>,
): string | null {
  for (const entry of chain.selectors) {
    const result = querySelectorEntry($, entry, scope);
    if (result.elements.length === 0 && result.values.length === 0) continue;

    let rawValue = "";
    if (chain.attribute && result.elements[0]) {
      rawValue = $(result.elements[0]).attr(chain.attribute) ?? "";
    } else {
      rawValue = result.values[0] ?? "";
    }

    const cleaned = rawValue.replace(/\r/g, "").trim();
    if (!cleaned) continue;

    if (chain.regex) {
      const matched = execSafeRegex(chain.regex, cleaned, chain.regexGroup);
      if (matched !== null && matched.trim().length > 0) {
        return matched.trim();
      }
      continue;
    }

    return cleaned;
  }

  return null;
}

function extractAll(
  $: CheerioAPI,
  chain: ParserSelectorChain,
  scope?: Cheerio<DomNode>,
): string[] {
  for (const entry of chain.selectors) {
    const result = querySelectorEntry($, entry, scope);
    if (result.elements.length === 0 && result.values.length === 0) continue;

    const rawValues = chain.attribute
      ? result.elements.map((el) => $(el).attr(chain.attribute ?? "") ?? "")
      : result.values;

    const extracted = rawValues
      .map((raw) => {
        const cleaned = raw.replace(/\r/g, "").trim();
        if (!cleaned) return "";
        if (chain.regex) {
          return (
            execSafeRegex(chain.regex, cleaned, chain.regexGroup)?.trim() ?? ""
          );
        }
        return cleaned;
      })
      .filter((v) => v.length > 0);

    if (extracted.length > 0) return extracted;
  }

  return [];
}

function resolveOptionKey(
  value: string,
  options: ParsedOption[],
  normalizer: ParserProfileConfig["optionNormalizer"],
): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  // Match explicit option index (e.g. "1", "2", "3", "4" or "A", "B", "C", "D")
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

export function parseResponseSheetHtml(
  html: string,
  rawProfile: ParserProfileConfig,
): ParsedResponseSheet {
  const profile = parserProfileConfigSchema.parse(rawProfile);
  // Cheerio uses htmlparser2 and never executes scripts or loads external assets.
  const $ = load(html, { xmlMode: false });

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

  // Preserve all 7 student metadata fields intact — never strip, redact, or mask.
  const metadata: Partial<ParsedStudentMetadata> = {};
  for (const field of metadataFields) {
    const value = extractFirst($, profile.metadata[field]);
    if (value === null) {
      failedFields.push(`metadata.${field}`);
    } else {
      metadata[field] = value;
    }
  }

  let containerElements: DomNode[] = [];
  for (const entry of profile.questionBlock.container.selectors) {
    const matched = querySelectorEntry($, entry);
    if (matched.elements.length > 0) {
      containerElements = matched.elements;
      break;
    }
  }

  if (containerElements.length === 0) {
    failedFields.push("questionBlock.container");
  }

  if (failedFields.length > 0) {
    throw new ParseFailureError(
      `Failed to extract required fields: ${failedFields.join(", ")}`,
      failedFields,
    );
  }

  const questions: ParsedQuestion[] = [];
  for (let i = 0; i < containerElements.length; i++) {
    const node = containerElements[i];
    if (!node) continue;
    const scope = $(node);

    const questionId = extractFirst($, profile.questionBlock.questionId, scope);
    const rawSection =
      extractFirst($, profile.questionBlock.section, scope) ?? "";
    const chosenOption =
      extractFirst($, profile.questionBlock.chosenOption, scope) ?? "";
    const officialKey =
      extractFirst($, profile.questionBlock.officialKey, scope) ?? "";
    const rawStatusToken = profile.questionBlock.statusToken
      ? (extractFirst($, profile.questionBlock.statusToken, scope) ?? "")
      : "";

    if (!questionId) {
      throw new ParseFailureError(`Missing questionId at block index ${i}`, [
        `questions[${i}].questionId`,
      ]);
    }

    const normalizedSubject = normalizeSection(
      rawSection,
      profile.sectionMap,
      profile.defaultSubject,
    );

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

  return {
    metadata: metadata as ParsedStudentMetadata,
    questions,
    declaredChecksum,
    answerDigestSha256: computeAnswerDigest(questions),
  };
}
