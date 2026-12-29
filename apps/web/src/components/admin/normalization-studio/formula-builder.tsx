"use client";

import {
  BASE_SHIFT_RULES,
  type BaseNormalizationStrategyConfig,
  type BaseShiftRule,
  CONFIDENCE_INTERVAL_LEVELS,
  CONFIDENCE_Z_BY_LEVEL,
  type ConfidenceIntervalLevel,
  EQUIPERCENTILE_TIE_RULES,
  type EquipercentileTieRule,
  NORMALIZATION_FUNCTIONS,
  NORMALIZATION_ROUNDING_MODES,
  NORMALIZATION_SCOPES,
  NORMALIZATION_STRATEGY_TYPES,
  NORMALIZATION_VARIABLES,
  NORMALIZED_SUBJECTS,
  type NormalizationFormulaConfig,
  type NormalizationRoundingMode,
  type NormalizationScope,
  type NormalizationStrategyType,
  normalizationFormulaConfigSchema,
  ZERO_DIVISION_FALLBACKS,
  type ZeroDivisionFallback,
} from "@repo/shared";
import { AlertCircle, ChevronDown, ChevronRight, Info } from "lucide-react";
import { useMemo, useState } from "react";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  FALLBACK_DISPLAY,
  FORMULA_SNIPPETS,
  ROUNDING_DISPLAY,
  STRATEGY_DISPLAY,
} from "./normalization-labels";

const STRATEGY_LABELS: Record<NormalizationStrategyType, string> = {
  algebraic_ast: `${STRATEGY_DISPLAY.algebraic_ast.name} (AST)`,
  equipercentile: `${STRATEGY_DISPLAY.equipercentile.name} (SSC June 2025)`,
  percentile_only: STRATEGY_DISPLAY.percentile_only.name,
  z_score_linear: `${STRATEGY_DISPLAY.z_score_linear.name} (Z-Score)`,
  sectional_composite: `${STRATEGY_DISPLAY.sectional_composite.name} (S1–S4)`,
};

const VARIABLE_TOOLTIPS: Record<string, string> = {
  M_ij: "Candidate raw score in shift i",
  M_ti: "Top cohort mean of shift i",
  M_tg: "Global top cohort mean across all shifts",
  M_g: "Global mean raw score across all shifts",
  M_q: "Mean raw score of shift i",
  M_iq: "Mean of shift i excluding low outliers / top-cohort anchor",
  sd_shift: "Population SD of shift i",
  sd_global: "Global population SD",
  pct_shift: "Candidate within-shift percentile (0–100)",
  base_shift_mean: "Mean of selected base reference shift",
  max_marks: "Exam cycle maximum marks",
};

const BASE_SHIFT_LABELS: Record<BaseShiftRule, string> = {
  all_shifts_mean: "All Shifts Average (SSC 2025)",
  highest_mean: "Highest Mean Shift",
  median_mean: "Median Mean Shift",
  largest_sample: "Largest Sample Shift (RRB Group-D)",
  custom: "Custom Shift Key",
};

export function createStarterConfig(
  strategyType: NormalizationStrategyType,
  prev?: NormalizationFormulaConfig,
): NormalizationFormulaConfig {
  const base = {
    displayLabel: prev?.displayLabel ?? STRATEGY_LABELS[strategyType],
    scope: prev?.scope ?? ("overall" as const),
    prorateDroppedQuestions: prev?.prorateDroppedQuestions ?? false,
    roundingMode: prev?.roundingMode ?? ("ROUND_HALF_UP" as const),
    decimalPlaces: prev?.decimalPlaces ?? 5,
    scoreFloor: prev?.scoreFloor ?? "0.00000",
    scoreCeiling: prev?.scoreCeiling ?? "200.00000",
    minSampleCount: prev?.minSampleCount ?? 30,
    zeroDivisionFallback:
      prev?.zeroDivisionFallback ?? ("raw_passthrough" as const),
    confidenceIntervalLevel: prev?.confidenceIntervalLevel ?? ("95" as const),
    confidenceZ: prev?.confidenceZ ?? "1.96000",
    notes: prev?.notes,
  };

  if (strategyType === "equipercentile") {
    return {
      ...base,
      strategyType: "equipercentile",
      expression: "clamp((pct_shift / 100) * max_marks, 0, max_marks)",
      tieRule: "inclusive",
      percentileDecimals: 7,
      baseShiftRule: "all_shifts_mean",
      interpolationMode: "linear",
      boundaryClamp: true,
    };
  }
  if (strategyType === "percentile_only") {
    return {
      ...base,
      strategyType: "percentile_only",
      expression: "clamp(pct_shift, 0, 100)",
      tieRule: "inclusive",
      percentileDecimals: 7,
    };
  }
  if (strategyType === "z_score_linear") {
    return {
      ...base,
      strategyType: "z_score_linear",
      expression: "targetMean + ((M_ij - M_q) / sd_shift) * targetSd",
      targetMean: "50.00000",
      targetSd: "10.00000",
    };
  }
  if (strategyType === "sectional_composite") {
    const mkSub = (): BaseNormalizationStrategyConfig => ({
      ...base,
      strategyType: "z_score_linear",
      expression: "targetMean + ((M_ij - M_q) / sd_shift) * targetSd",
      targetMean: "25.00000",
      targetSd: "5.00000",
    });
    return {
      ...base,
      scope: "sectional_sum",
      strategyType: "sectional_composite",
      expression: "sectional_composite",
      aggregation: "weighted_sum",
      subjects: {
        "Subject-1": { weight: "0.25000", strategy: mkSub() },
        "Subject-2": { weight: "0.25000", strategy: mkSub() },
        "Subject-3": { weight: "0.25000", strategy: mkSub() },
        "Subject-4": { weight: "0.25000", strategy: mkSub() },
      },
    };
  }
  return {
    ...base,
    strategyType: "algebraic_ast",
    expression:
      "clamp(((M_tg - M_q) / (M_ti - M_iq)) * (M_ij - M_iq) + M_g, 0, max_marks)",
    topCohortPct: "0.10000",
    baseShiftRule: "all_shifts_mean",
  };
}

export function FormulaBuilder({
  config,
  onChange,
}: {
  config: NormalizationFormulaConfig;
  onChange: (next: NormalizationFormulaConfig) => void;
}) {
  const [preOpen, setPreOpen] = useState(true);
  const [guardsOpen, setGuardsOpen] = useState(true);
  const [hoveredVar, setHoveredVar] = useState<string | null>(null);

  const zodIssues = useMemo(() => {
    const parsed = normalizationFormulaConfigSchema.safeParse(config);
    if (parsed.success) return [];
    return parsed.error.issues.slice(0, 4).map((iss) => ({
      path: iss.path.join(".") || "config",
      message: iss.message,
    }));
  }, [config]);

  const appendToken = (token: string) => {
    if (config.strategyType !== "algebraic_ast") return;
    const prev = config.expression;
    const next = `${prev}${prev.endsWith(" ") || !prev ? "" : " "}${token}`;
    onChange({ ...config, expression: next });
  };

  return (
    <div className="space-y-3">
      {/* Live Active Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-muted/40 px-3 py-2 text-[11px]">
        <div className="min-w-0">
          <span className="font-semibold text-foreground">
            {STRATEGY_LABELS[config.strategyType]}
          </span>
          <span className="mx-1.5 text-muted-foreground">·</span>
          <span className="font-mono text-muted-foreground">
            {config.roundingMode} ({config.decimalPlaces}dp)
          </span>
        </div>
        <Badge variant="info" className="text-[10px]">
          {config.strategyType === "sectional_composite"
            ? "Each Subject (S1–S4)"
            : "Total Score"}
        </Badge>
      </div>

      {/* Live Inline Zod Validation Banner */}
      {zodIssues.length > 0 && (
        <div className="space-y-1 rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-[11px] text-danger-foreground">
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            Fix configuration before verifying:
          </div>
          {zodIssues.map((iss) => (
            <p
              key={`${iss.path}:${iss.message}`}
              className="font-mono text-[10px]"
            >
              {iss.path}: {iss.message}
            </p>
          ))}
        </div>
      )}

      {/* Core Strategy & Identity Card */}
      <Card className="space-y-3.5 p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="norm-strategy-select" className="text-xs">
              Normalization Strategy
            </Label>
            <Select
              value={config.strategyType}
              onValueChange={(v) =>
                onChange(
                  createStarterConfig(v as NormalizationStrategyType, config),
                )
              }
            >
              <SelectTrigger id="norm-strategy-select" className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {NORMALIZATION_STRATEGY_TYPES.map((st) => (
                  <SelectItem key={st} value={st}>
                    {STRATEGY_LABELS[st]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="norm-display-label" className="text-xs">
              Display Label
            </Label>
            <Input
              id="norm-display-label"
              className="h-8 text-xs"
              placeholder="e.g. New (Equipercentile)"
              value={config.displayLabel ?? ""}
              onChange={(e) =>
                onChange({
                  ...config,
                  displayLabel: e.target.value || undefined,
                })
              }
            />
          </div>
        </div>

        {/* ALGEBRAIC AST */}
        {config.strategyType === "algebraic_ast" && (
          <div className="space-y-3 border-t border-border pt-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="norm-top-pct" className="text-xs">
                  Top Cohort % (e.g. 0.1 or 1.0)
                </Label>
                <Input
                  id="norm-top-pct"
                  className="h-8 font-mono text-xs tabular-nums"
                  value={config.topCohortPct}
                  onChange={(e) =>
                    onChange({ ...config, topCohortPct: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="norm-base-rule-ast" className="text-xs">
                  Base Shift Rule
                </Label>
                <Select
                  value={config.baseShiftRule}
                  onValueChange={(v) =>
                    onChange({ ...config, baseShiftRule: v as BaseShiftRule })
                  }
                >
                  <SelectTrigger
                    id="norm-base-rule-ast"
                    className="h-8 text-xs"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {BASE_SHIFT_RULES.map((r) => (
                      <SelectItem key={r} value={r}>
                        {BASE_SHIFT_LABELS[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {config.baseShiftRule === "custom" && (
              <div className="space-y-1">
                <Label htmlFor="norm-custom-shift-ast" className="text-xs">
                  Custom Base Shift Key
                </Label>
                <Input
                  id="norm-custom-shift-ast"
                  className="h-8 font-mono text-xs"
                  placeholder="e.g. 25 Nov 2026|01:30 PM (Shift-2)"
                  value={config.customBaseShiftKey ?? ""}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      customBaseShiftKey: e.target.value || undefined,
                    })
                  }
                />
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <Label htmlFor="norm-expr" className="text-xs font-semibold">
                  Math Expression (Safe AST)
                </Label>
                <div className="flex flex-wrap gap-1">
                  {FORMULA_SNIPPETS.map((snip) => (
                    <ActionTooltip key={snip.id} content={snip.hint}>
                      <button
                        type="button"
                        onClick={() =>
                          onChange({ ...config, expression: snip.expression })
                        }
                        className="rounded border border-border bg-surface-muted/60 px-1.5 py-0.5 text-[10px] font-medium text-foreground hover:border-accent hover:text-accent"
                      >
                        {snip.label}
                      </button>
                    </ActionTooltip>
                  ))}
                </div>
              </div>
              <Textarea
                id="norm-expr"
                className="min-h-24 font-mono text-xs leading-relaxed"
                value={config.expression}
                onChange={(e) =>
                  onChange({ ...config, expression: e.target.value })
                }
              />
              <div className="flex flex-wrap gap-1 pt-0.5">
                {NORMALIZATION_VARIABLES.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onMouseEnter={() => setHoveredVar(v)}
                    onMouseLeave={() => setHoveredVar(null)}
                    onClick={() => appendToken(v)}
                    className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px] hover:border-accent hover:bg-accent-soft"
                  >
                    {v}
                  </button>
                ))}
                {NORMALIZATION_FUNCTIONS.map((fn) => (
                  <button
                    key={fn}
                    type="button"
                    onClick={() => appendToken(`${fn}(`)}
                    className="rounded border border-accent-border bg-accent-soft px-1.5 py-0.5 font-mono text-[10px] text-accent-text hover:bg-accent-border/40"
                  >
                    {fn}()
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5 rounded-md border border-border bg-surface-muted/40 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                <Info className="h-3.5 w-3.5 shrink-0 text-accent" />
                <span>
                  {hoveredVar
                    ? `${hoveredVar}: ${VARIABLE_TOOLTIPS[hoveredVar] ?? ""}`
                    : "Operators: + - * / ^ · Zero eval · Hover a variable for meaning · Click to insert"}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* EQUIPERCENTILE */}
        {config.strategyType === "equipercentile" && (
          <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label className="text-xs">Tie Rule</Label>
              <Select
                value={config.tieRule}
                onValueChange={(v) =>
                  onChange({ ...config, tieRule: v as EquipercentileTieRule })
                }
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EQUIPERCENTILE_TIE_RULES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Percentile Precision</Label>
              <Select
                value={String(config.percentileDecimals)}
                onValueChange={(v) =>
                  onChange({
                    ...config,
                    percentileDecimals: Number(v) === 5 ? 5 : 7,
                  })
                }
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="7">7 decimal places (SSC 2025)</SelectItem>
                  <SelectItem value="5">5 decimal places</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Base Shift Rule</Label>
              <Select
                value={config.baseShiftRule}
                onValueChange={(v) =>
                  onChange({ ...config, baseShiftRule: v as BaseShiftRule })
                }
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BASE_SHIFT_RULES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {BASE_SHIFT_LABELS[r]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end pb-1">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={config.boundaryClamp}
                  onChange={(e) =>
                    onChange({ ...config, boundaryClamp: e.target.checked })
                  }
                  className="accent-accent"
                />
                Boundary Clamp (linear interpolation)
              </label>
            </div>
            {config.baseShiftRule === "custom" && (
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">Custom Base Shift Key</Label>
                <Input
                  className="h-8 font-mono text-xs"
                  placeholder="Exact shift_key from submissions"
                  value={config.customBaseShiftKey ?? ""}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      customBaseShiftKey: e.target.value || undefined,
                    })
                  }
                />
              </div>
            )}
          </div>
        )}

        {/* PERCENTILE ONLY */}
        {config.strategyType === "percentile_only" && (
          <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label className="text-xs">Tie Rule</Label>
              <Select
                value={config.tieRule}
                onValueChange={(v) =>
                  onChange({ ...config, tieRule: v as EquipercentileTieRule })
                }
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EQUIPERCENTILE_TIE_RULES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Percentile Precision</Label>
              <Select
                value={String(config.percentileDecimals)}
                onValueChange={(v) =>
                  onChange({
                    ...config,
                    percentileDecimals: Number(v) === 5 ? 5 : 7,
                  })
                }
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="7">7 decimal places</SelectItem>
                  <SelectItem value="5">5 decimal places</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        )}

        {/* Z-SCORE LINEAR */}
        {config.strategyType === "z_score_linear" && (
          <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="norm-target-mean" className="text-xs">
                Target Mean
              </Label>
              <Input
                id="norm-target-mean"
                className="h-8 font-mono text-xs tabular-nums"
                value={config.targetMean}
                onChange={(e) =>
                  onChange({ ...config, targetMean: e.target.value })
                }
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="norm-target-sd" className="text-xs">
                Target SD
              </Label>
              <Input
                id="norm-target-sd"
                className="h-8 font-mono text-xs tabular-nums"
                value={config.targetSd}
                onChange={(e) =>
                  onChange({ ...config, targetSd: e.target.value })
                }
              />
            </div>
          </div>
        )}

        {/* SECTIONAL COMPOSITE */}
        {config.strategyType === "sectional_composite" && (
          <div className="space-y-2.5 border-t border-border pt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">
                Subject-1..4 Sub-Strategies &amp; Weights
              </span>
              <Select
                value={config.aggregation}
                onValueChange={(v) =>
                  onChange({
                    ...config,
                    aggregation: v as "weighted_sum" | "sum",
                  })
                }
              >
                <SelectTrigger className="h-7 w-36 text-[11px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="weighted_sum">Weighted Sum</SelectItem>
                  <SelectItem value="sum">Direct Sum</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              {NORMALIZED_SUBJECTS.map((subj) => {
                const entry = config.subjects[subj];
                return (
                  <div
                    key={subj}
                    className="grid gap-2 rounded-lg border border-border bg-surface-muted/20 p-2.5 sm:grid-cols-[90px_1fr_92px]"
                  >
                    <div className="flex items-center">
                      <Badge variant="neutral" className="text-[10px]">
                        {subj}
                      </Badge>
                    </div>
                    <Select
                      value={entry.strategy.strategyType}
                      onValueChange={(v) => {
                        const starter = createStarterConfig(
                          v as NormalizationStrategyType,
                        ) as BaseNormalizationStrategyConfig;
                        onChange({
                          ...config,
                          subjects: {
                            ...config.subjects,
                            [subj]: { ...entry, strategy: starter },
                          },
                        });
                      }}
                    >
                      <SelectTrigger className="h-7 text-[11px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="z_score_linear">
                          z_score_linear
                        </SelectItem>
                        <SelectItem value="equipercentile">
                          equipercentile
                        </SelectItem>
                        <SelectItem value="percentile_only">
                          percentile_only
                        </SelectItem>
                        <SelectItem value="algebraic_ast">
                          algebraic_ast
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    <Input
                      aria-label={`${subj} weight`}
                      className="h-7 font-mono text-[11px] tabular-nums"
                      value={entry.weight}
                      disabled={config.aggregation === "sum"}
                      onChange={(e) =>
                        onChange({
                          ...config,
                          subjects: {
                            ...config.subjects,
                            [subj]: { ...entry, weight: e.target.value },
                          },
                        })
                      }
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Card>

      {/* Before Balancing Card */}
      <Card className="overflow-hidden">
        <button
          type="button"
          onClick={() => setPreOpen((p) => !p)}
          className="flex w-full items-center justify-between bg-surface-muted/40 px-4 py-2.5 text-left text-xs font-semibold"
        >
          <span>Before Balancing</span>
          {preOpen ? (
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
          )}
        </button>
        {preOpen && (
          <div className="grid gap-3 border-t border-border p-4 sm:grid-cols-2">
            <div className="space-y-1">
              <Label className="text-xs">What gets balanced</Label>
              <Select
                disabled={config.strategyType !== "sectional_composite"}
                value={
                  config.strategyType === "sectional_composite"
                    ? "sectional_sum"
                    : "overall"
                }
                onValueChange={(v) =>
                  onChange({ ...config, scope: v as NormalizationScope })
                }
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {NORMALIZATION_SCOPES.map((sc) => (
                    <SelectItem key={sc} value={sc}>
                      {sc === "overall"
                        ? "Total Score (all subjects combined)"
                        : "Each Subject Separately (S1–S4)"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[10px] text-muted-foreground">
                {config.strategyType === "sectional_composite"
                  ? "Normalizes Subject-1..4 separately, then combines them."
                  : "Derived from strategy — pick Section-by-Section to balance subjects separately."}
              </p>
            </div>
            <div className="flex items-end pb-1">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={config.prorateDroppedQuestions}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      prorateDroppedQuestions: e.target.checked,
                    })
                  }
                  className="accent-accent"
                />
                Prorate Dropped Questions
              </label>
            </div>
          </div>
        )}
      </Card>

      {/* Rounding & Guards Card */}
      <Card className="overflow-hidden">
        <button
          type="button"
          onClick={() => setGuardsOpen((p) => !p)}
          className="flex w-full items-center justify-between bg-surface-muted/40 px-4 py-2.5 text-left text-xs font-semibold"
        >
          <span>Rounding, Bounds &amp; Guards</span>
          {guardsOpen ? (
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
          )}
        </button>
        {guardsOpen && (
          <div className="grid gap-3 border-t border-border p-4 sm:grid-cols-2">
            <div className="space-y-1">
              <Label className="text-xs">Rounding Mode</Label>
              <Select
                value={config.roundingMode}
                onValueChange={(v) =>
                  onChange({
                    ...config,
                    roundingMode: v as NormalizationRoundingMode,
                  })
                }
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {NORMALIZATION_ROUNDING_MODES.map((m) => (
                    <SelectItem key={m} value={m}>
                      {ROUNDING_DISPLAY[m]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="norm-dp" className="text-xs">
                Decimal Places (0–5)
              </Label>
              <Input
                id="norm-dp"
                type="number"
                min={0}
                max={5}
                className="h-8 font-mono text-xs tabular-nums"
                value={config.decimalPlaces}
                onChange={(e) =>
                  onChange({
                    ...config,
                    decimalPlaces: Math.max(
                      0,
                      Math.min(5, Number(e.target.value) || 5),
                    ),
                  })
                }
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="norm-floor" className="text-xs">
                Score Floor
              </Label>
              <Input
                id="norm-floor"
                className="h-8 font-mono text-xs tabular-nums"
                placeholder="(none)"
                value={config.scoreFloor ?? ""}
                onChange={(e) =>
                  onChange({
                    ...config,
                    scoreFloor: e.target.value.trim() || null,
                  })
                }
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="norm-ceil" className="text-xs">
                Score Ceiling
              </Label>
              <Input
                id="norm-ceil"
                className="h-8 font-mono text-xs tabular-nums"
                placeholder="(none)"
                value={config.scoreCeiling ?? ""}
                onChange={(e) =>
                  onChange({
                    ...config,
                    scoreCeiling: e.target.value.trim() || null,
                  })
                }
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="norm-min-sample" className="text-xs">
                Min Sample Count
              </Label>
              <Input
                id="norm-min-sample"
                type="number"
                min={1}
                className="h-8 font-mono text-xs tabular-nums"
                value={config.minSampleCount}
                onChange={(e) =>
                  onChange({
                    ...config,
                    minSampleCount: Math.max(1, Number(e.target.value) || 30),
                  })
                }
              />
              <p className="text-[10px] text-muted-foreground">
                Peak-day recommendation: 500+ verified candidates per shift.
              </p>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">When shift has too few sheets</Label>
              <Select
                value={config.zeroDivisionFallback}
                onValueChange={(v) =>
                  onChange({
                    ...config,
                    zeroDivisionFallback: v as ZeroDivisionFallback,
                  })
                }
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ZERO_DIVISION_FALLBACKS.map((fb) => (
                    <SelectItem key={fb} value={fb}>
                      {FALLBACK_DISPLAY[fb]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label className="text-xs">
                Confidence Interval (Low–Mid–High)
              </Label>
              <Select
                value={config.confidenceIntervalLevel}
                onValueChange={(v) => {
                  const lvl = v as ConfidenceIntervalLevel;
                  onChange({
                    ...config,
                    confidenceIntervalLevel: lvl,
                    confidenceZ: CONFIDENCE_Z_BY_LEVEL[lvl],
                  });
                }}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CONFIDENCE_INTERVAL_LEVELS.map((lvl) => (
                    <SelectItem key={lvl} value={lvl}>
                      {lvl}% CI (z = {CONFIDENCE_Z_BY_LEVEL[lvl]})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
