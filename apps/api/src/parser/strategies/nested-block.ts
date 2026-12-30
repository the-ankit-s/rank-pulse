import type { ParserProfileConfig } from "@repo/shared";
import { parseResponseSheetHtml } from "../core/multi-part";
import { parseResponseSheetHtmlWithTrace } from "../core/trace";
import type { ParserStrategyHandler } from "./types";

type NestedBlockProfile = Extract<
  ParserProfileConfig,
  { strategyType: "nested_block" }
>;

export const nestedBlockStrategy: ParserStrategyHandler<NestedBlockProfile> = {
  strategyType: "nested_block",
  parse(html, profile, ctx) {
    const parsed = parseResponseSheetHtml(html, profile);
    return {
      ...parsed,
      strategyType: "nested_block",
      ...(ctx?.variantKey ? { variantKey: ctx.variantKey } : {}),
    };
  },
  trace(html, profile, ctx) {
    const res = parseResponseSheetHtmlWithTrace(html, profile);
    if (!res.parsed) return res;
    return {
      ...res,
      parsed: {
        ...res.parsed,
        strategyType: "nested_block",
        ...(ctx?.variantKey ? { variantKey: ctx.variantKey } : {}),
      },
    };
  },
};
