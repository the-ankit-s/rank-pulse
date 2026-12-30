import { basename } from "node:path";
import type {
  ColorStatusConfig,
  ParsedOption,
  ParserProfileConfig,
  QuestionStatus,
} from "@repo/shared";
import type { CheerioAPI } from "cheerio";
import { querySelectorEntry } from "../selectors/query";
import type { DomNode } from "../selectors/xpath";
import {
  buildCanonicalOptionKey,
  normalizeOptionText,
} from "../transforms/normalizers";

export function readCellColor($: CheerioAPI, el: DomNode): string {
  const $el = $(el);
  const bgcolor = $el.attr("bgcolor");
  if (bgcolor?.trim()) return bgcolor.trim().toLowerCase();

  const style = $el.attr("style") ?? "";
  const match = /background(?:-color)?\s*:\s*([a-z0-9#().,\s-]+?)(?:;|$)/i.exec(
    style,
  );
  return match?.[1]?.trim().toLowerCase() ?? "";
}

export function matchesColorList(
  color: string,
  allowed: readonly string[],
): boolean {
  if (!color) return false;
  return allowed.some((c) => color === c.trim().toLowerCase());
}

export function decodeColorStatusRowSet(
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
