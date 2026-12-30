export {
  type AstNode,
  AstValidationError,
  type NormalizationFunctionName,
  parseNormalizationAst,
} from "./core/ast";
export {
  buildCohortDryRunCandidates,
  meanBigInt,
  populationSdInternal,
  topCohortMeanBigInt,
} from "./core/cohort-stats";
export { computeConfidenceBand } from "./core/confidence";
export {
  applyRoundingAndBounds,
  evaluateNormalizationFormula,
  type NormalizationEvalResult,
  prorateScoreInternal,
  resolveFallbackScore5,
} from "./core/evaluator";
export { NORMALIZATION_PRESET_CONFIGS } from "./presets/presets";
export {
  GLOBAL_FORMULA_TEMPLATES,
  type GlobalFormulaTemplateDef,
} from "./presets/templates";
export {
  GOLDEN_TOLERANCE_SCALED,
  GOLDEN_TOLERANCE_STRING,
  runGoldenDataset,
} from "./runners/golden-runner";
export {
  type DryRunCandidate,
  runShadowDryRun,
} from "./runners/shadow-dry-run";
export {
  ensureCycleHasPrimaryFormula,
  selectDefaultTemplateForExam,
} from "./runtime/auto-provision";
export {
  type ActiveFormulaContext,
  getActiveFormulaContext,
  hydrateFormulaRowConfig,
  invalidateFormulaCache,
} from "./runtime/formula-cache";
export {
  computeNextScheduledRefreshLabel,
  getIstDateAndTime,
  isDailyRunDue,
  parseDailyTimeMinutes,
} from "./runtime/schedule";
export {
  evaluateSingleStrategyCase,
  evaluateStrategyBatch,
  type StrategyCandidateInput,
  type StrategyCandidateOutput,
  validateNormalizationConfig,
} from "./strategies/dispatch";
export {
  type EquipercentileCandidate,
  type EquipercentileResult,
  runPercentileOnly,
  runSsc2025Equipercentile,
} from "./strategies/equipercentile";
export { evaluateZScoreLinearSingle } from "./strategies/z-score";
