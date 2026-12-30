import {
  normalizeLegacyParserProfile,
  type ParsedResponseSheet,
  type ParserProfileConfig,
  type ParserStrategyType,
  parserProfileConfigSchema,
} from "@repo/shared";
import type { TracedParseResult } from "../core/trace";
import { nestedBlockStrategy } from "./nested-block";
import type { ParserStrategyHandler, StrategyContext } from "./types";

const STRATEGY_REGISTRY = new Map<
  ParserStrategyType,
  ParserStrategyHandler<ParserProfileConfig>
>([["nested_block", nestedBlockStrategy]]);

export function getParserStrategy(
  strategyType: ParserStrategyType,
): ParserStrategyHandler<ParserProfileConfig> {
  const handler = STRATEGY_REGISTRY.get(strategyType);
  if (!handler) {
    throw new Error(`Unsupported parser strategy: ${strategyType}`);
  }
  return handler;
}

export function listRegisteredStrategies(): ParserStrategyType[] {
  return Array.from(STRATEGY_REGISTRY.keys());
}

export function dispatchParseStrategy(
  html: string,
  rawProfile: unknown,
  ctx?: StrategyContext,
): ParsedResponseSheet {
  const profile = parserProfileConfigSchema.parse(
    normalizeLegacyParserProfile(rawProfile),
  );
  return getParserStrategy(profile.strategyType).parse(html, profile, ctx);
}

export function dispatchTraceStrategy(
  html: string,
  rawProfile: unknown,
  ctx?: StrategyContext,
): TracedParseResult {
  const profile = parserProfileConfigSchema.parse(
    normalizeLegacyParserProfile(rawProfile),
  );
  return getParserStrategy(profile.strategyType).trace(html, profile, ctx);
}
