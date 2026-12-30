import type {
  ParsedResponseSheet,
  ParserProfileConfig,
  ParserStrategyType,
} from "@repo/shared";
import type { TracedParseResult } from "../core/trace";

export interface StrategyContext {
  sourceUrl?: string;
  variantKey?: string;
}

export interface ParserStrategyHandler<
  T extends ParserProfileConfig = ParserProfileConfig,
> {
  readonly strategyType: T["strategyType"] & ParserStrategyType;
  parse(html: string, profile: T, ctx?: StrategyContext): ParsedResponseSheet;
  trace(html: string, profile: T, ctx?: StrategyContext): TracedParseResult;
}
