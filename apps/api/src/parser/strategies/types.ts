import type {
  ParsedOption,
  ParsedResponseSheet,
  ParsedStudentMetadata,
  ParserProfileConfig,
  ParserSelectorChain,
  ParserStrategyType,
  SelectorEntry,
  SelectorTraceEntry,
} from "@repo/shared";
import type { Cheerio, CheerioAPI } from "cheerio";
import type { TracedParseResult } from "../engine";
import { buildCanonicalOptionKey, normalizeOptionText } from "../normalizers";
import { execSafeRegex } from "../safe-regex";
import { applyFieldTransforms } from "../transforms";
import { type DomNode, evaluateXPath } from "../xpath";

export interface MasterKeyEntry {
  questionId: string;
  officialKey: string;
  transition: "RIGHT" | "BONUS" | "DROPPED";
}

export interface StrategyContext {
  sourceUrl?: string;
  variantKey?: string;
  /** Optional shift-keyed master key map used by `response_plus_master_key`. */
  masterKeyByShift?: Map<string, Map<string, MasterKeyEntry>>;
  /** Optional flat master key map keyed by questionId. */
  masterKeyFlat?: Map<string, MasterKeyEntry>;
}

export interface ParserStrategyHandler<
  T extends ParserProfileConfig = ParserProfileConfig,
> {
  readonly strategyType: T["strategyType"] & ParserStrategyType;
  parse(html: string, profile: T, ctx?: StrategyContext): ParsedResponseSheet;
  trace(html: string, profile: T, ctx?: StrategyContext): TracedParseResult;
}

export function roundMs(ms: number): number {
  return Math.round(ms * 100) / 100;
}

export function queryEntry(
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
      if ($el.prop("tagName")?.toLowerCase() === "input") {
        return $el.attr("value") ?? "";
      }
      return text;
    }),
  };
}

export function extractChainValue(
  $: CheerioAPI,
  chain: ParserSelectorChain | undefined,
  scope?: Cheerio<DomNode>,
): string | null {
  if (!chain) return null;
  for (const entry of chain.selectors) {
    const result = queryEntry($, entry, scope);
    if (result.elements.length === 0 && result.values.length === 0) continue;

    let els = result.elements;
    if (chain.filter && els.length > 0) {
      const f = chain.filter;
      if (f.excludeDescendantTag) {
        const tag = f.excludeDescendantTag.toLowerCase();
        els = els.filter((el) => $(el).find(tag).length === 0);
      }
      if (f.mustContainTag) {
        const tag = f.mustContainTag.toLowerCase();
        els = els.filter((el) => $(el).find(tag).length > 0);
      }
      if (f.mustContainText) {
        const needle = f.mustContainText.toLowerCase();
        els = els.filter((el) =>
          $(el).text().replace(/\s+/g, " ").toLowerCase().includes(needle),
        );
      }
      if (f.excludeTextContaining) {
        const forbid = f.excludeTextContaining.toLowerCase();
        els = els.filter(
          (el) =>
            !$(el).text().replace(/\s+/g, " ").toLowerCase().includes(forbid),
        );
      }
      if (els.length === 0) continue;
    }

    const candidates = els.length > 0 ? els : result.elements;
    for (let i = 0; i < Math.max(candidates.length, 1); i++) {
      const el = candidates[i];
      let raw = "";
      if (chain.attribute && el) {
        raw = $(el).attr(chain.attribute) ?? "";
      } else if (el) {
        const $el = $(el);
        const text = $el.text();
        raw =
          text.trim().length > 0
            ? text
            : $el.prop("tagName")?.toLowerCase() === "input"
              ? ($el.attr("value") ?? "")
              : text;
      } else {
        raw = result.values[i] ?? "";
      }
      const cleaned = raw.replace(/\s+/g, " ").trim();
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

export function extractAllMetadata(
  $: CheerioAPI,
  profile: ParserProfileConfig,
): {
  metadata: Partial<ParsedStudentMetadata>;
  failedFields: string[];
  trace: SelectorTraceEntry[];
} {
  const fields: (keyof ParsedStudentMetadata)[] = [
    "candidateName",
    "rollNumber",
    "dob",
    "examDate",
    "examTime",
    "venue",
    "examSubject",
  ];
  const metadata: Partial<ParsedStudentMetadata> = {};
  const failedFields: string[] = [];
  const trace: SelectorTraceEntry[] = [];

  for (const field of fields) {
    const t0 = performance.now();
    const chain = profile.metadata[field];
    const value = extractChainValue($, chain);
    const dt = roundMs(performance.now() - t0);
    if (value === null) {
      if (chain.optional) {
        metadata[field] = "";
        trace.push({
          field: `metadata.${field}`,
          matchedIndex: null,
          selectorCount: chain.selectors.length,
          matchedType: null,
          matchCount: 0,
          extractedPreview: null,
          status: "OPTIONAL_EMPTY",
          durationMs: dt,
        });
      } else {
        failedFields.push(`metadata.${field}`);
        trace.push({
          field: `metadata.${field}`,
          matchedIndex: null,
          selectorCount: chain.selectors.length,
          matchedType: null,
          matchCount: 0,
          extractedPreview: null,
          status: "FAILED",
          durationMs: dt,
        });
      }
    } else {
      metadata[field] = value;
      trace.push({
        field: `metadata.${field}`,
        matchedIndex: 0,
        selectorCount: chain.selectors.length,
        matchedType: chain.selectors[0]?.type ?? null,
        matchCount: 1,
        extractedPreview: value.slice(0, 120),
        status: "MATCHED",
        durationMs: dt,
      });
    }
  }
  return { metadata, failedFields, trace };
}

export function buildParsedOptions(
  rawOptionTexts: string[],
  normalizer: ParserProfileConfig["optionNormalizer"],
): ParsedOption[] {
  return rawOptionTexts.map((rawText, idx) => {
    const normalizedText = normalizeOptionText(rawText, normalizer);
    return {
      index: idx + 1,
      rawText,
      normalizedText,
      canonicalOptionKey: buildCanonicalOptionKey(normalizedText),
    };
  });
}

export function resolveOptionCanonicalKey(
  value: string,
  options: ParsedOption[],
  normalizer: ParserProfileConfig["optionNormalizer"],
): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^[1-9]\d*$/.test(trimmed)) {
    const byIdx = options.find((o) => o.index === Number(trimmed));
    if (byIdx) return byIdx.canonicalOptionKey;
  }
  if (/^[a-d]$/i.test(trimmed)) {
    const idx = trimmed.toUpperCase().charCodeAt(0) - 64;
    const byLetter = options.find((o) => o.index === idx);
    if (byLetter) return byLetter.canonicalOptionKey;
  }
  const normalized = normalizeOptionText(trimmed, normalizer);
  return (
    options.find((o) => o.normalizedText === normalized)?.canonicalOptionKey ??
    null
  );
}
