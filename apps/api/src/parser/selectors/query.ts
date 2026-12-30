import type {
  ParserSelectorChain,
  SelectorEntry,
  SelectorFilter,
} from "@repo/shared";
import type { Cheerio, CheerioAPI } from "cheerio";
import { applyFieldTransforms } from "../transforms/field-transforms";
import { execSafeRegex } from "./safe-regex";
import { type DomNode, evaluateXPath } from "./xpath";

export function roundMs(ms: number): number {
  return Math.round(ms * 100) / 100;
}

export function querySelectorEntry(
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

export function applySelectorFilter(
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

export function queryChainElements(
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

export function extractFirst(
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

export function extractAll(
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
