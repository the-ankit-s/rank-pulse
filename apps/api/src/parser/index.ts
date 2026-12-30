export {
  extractMultiPartLinks,
  parseMultiPartResponseSheets,
  parseResponseSheetHtml,
  splitConcatenatedHtmlDocuments,
} from "./core/multi-part";
export { computeAnswerDigest, resolveOptionKey } from "./core/options";
export { parseSingleNestedBlockHtml } from "./core/parse-sheet";
export {
  parseResponseSheetHtmlWithTrace,
  type TracedParseResult,
} from "./core/trace";
export { ParseFailureError } from "./errors";
export {
  BUILTIN_PARSER_PRESETS,
  type ParserPresetDefinition,
  TCS_ION_RRB_PRESET,
  TCS_ION_SSC_PRESET,
} from "./presets";
export { SSC_EDUQUITY_PROFILE_V1 } from "./presets/ssc-eduquity";
export {
  type ActiveExamCycleContext,
  clearCycleContextOverrides,
  getActiveExamCycleContext,
  invalidateParserProfileCache,
  registerCycleContextForTesting,
} from "./profile-cache";
export {
  type FingerprintScoreResult,
  type RoutableParserVariant,
  type RouterExecutionResult,
  routeAndParseWithVariants,
  scoreVariantFingerprint,
} from "./router";
export {
  assertSafeRegexPattern,
  compileSafeRegex,
  execSafeRegex,
  replaceSafeRegex,
  UnsafeRegexError,
} from "./selectors/safe-regex";
export { generateDomSkeleton, type SkeletonOptions } from "./skeleton";
export {
  dispatchParseStrategy,
  dispatchTraceStrategy,
  getParserStrategy,
  listRegisteredStrategies,
} from "./strategies/registry";
export type {
  ParserStrategyHandler,
  StrategyContext,
} from "./strategies/types";
export { applyFieldTransforms } from "./transforms/field-transforms";
export { applyHtmlPreTransforms } from "./transforms/html-pre-transforms";
export {
  buildCanonicalOptionKey,
  classifyStatusToken,
  normalizeOptionText,
  normalizeSection,
  tryNormalizeSection,
} from "./transforms/normalizers";
export { validateSectionCounts } from "./validate";
