import {
  normalizeLegacyParserProfile,
  type ParsedResponseSheet,
  type ParserProfileConfig,
  type ParserStrategyType,
  parserProfileConfigSchema,
} from "@repo/shared";
import type { TracedParseResult } from "../engine";
import { embeddedJsonStrategy } from "./embedded-json";
import { flatStreamStrategy } from "./flat-stream";
import { nestedBlockStrategy } from "./nested-block";
import { responsePlusMasterKeyStrategy } from "./response-plus-master-key";
import { tableMatrixStrategy } from "./table-matrix";
import type { ParserStrategyHandler, StrategyContext } from "./types";

const STRATEGY_REGISTRY = new Map<
  ParserStrategyType,
  ParserStrategyHandler<never>
>([
  ["nested_block", nestedBlockStrategy as ParserStrategyHandler<never>],
  ["flat_stream", flatStreamStrategy as ParserStrategyHandler<never>],
  ["table_matrix", tableMatrixStrategy as ParserStrategyHandler<never>],
  ["embedded_json", embeddedJsonStrategy as ParserStrategyHandler<never>],
  [
    "response_plus_master_key",
    responsePlusMasterKeyStrategy as ParserStrategyHandler<never>,
  ],
]);

export function getParserStrategy(
  strategyType: ParserStrategyType,
): ParserStrategyHandler<ParserProfileConfig> {
  const handler = STRATEGY_REGISTRY.get(strategyType);
  if (!handler) {
    throw new Error(`Unsupported parser strategy: ${strategyType}`);
  }
  return handler as ParserStrategyHandler<ParserProfileConfig>;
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
