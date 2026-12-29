"use client";

import {
  type GoldenRunResult,
  type GoldenTestCase,
  NORMALIZATION_VARIABLES,
  type NormalizationFormulaConfig,
} from "@repo/shared";
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Plus,
  Trash2,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export const DEFAULT_GOLDEN_VARS = {
  M_ij: "120.00000",
  M_ti: "150.00000",
  M_tg: "160.00000",
  M_g: "110.00000",
  M_q: "105.00000",
  M_iq: "95.00000",
  sd_shift: "20.00000",
  sd_global: "22.00000",
  pct_shift: "75.00000",
  base_shift_mean: "105.00000",
  max_marks: "200.00000",
};

export function GoldenTestsPanel({
  config,
  goldenCases,
  goldenResult,
  onChangeCases,
  onLoadOfficialExample,
}: {
  config: NormalizationFormulaConfig;
  goldenCases: GoldenTestCase[];
  goldenResult: GoldenRunResult | null;
  onChangeCases: (next: GoldenTestCase[]) => void;
  onLoadOfficialExample: () => void;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(
    goldenCases[0]?.id ?? null,
  );

  const isShiftBased =
    config.strategyType === "equipercentile" ||
    config.strategyType === "percentile_only";

  const updateCase = (id: string, patch: Partial<GoldenTestCase>) => {
    onChangeCases(
      goldenCases.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    );
  };

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">
            2. Verify Math — Test Examples (Tolerance 0.00001)
          </h2>
          <p className="text-[11px] text-muted-foreground">
            Go Live stays blocked until every example matches within 0.00001.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onLoadOfficialExample}
          >
            <BookOpen className="h-3.5 w-3.5" />
            Load Official Example
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              const id = `G${goldenCases.length + 1}`;
              onChangeCases([
                ...goldenCases,
                {
                  id,
                  description: "Custom golden case",
                  shiftSampleCount: 100,
                  variables: { ...DEFAULT_GOLDEN_VARS },
                  ...(isShiftBased
                    ? {
                        shiftDistributions: [
                          {
                            shiftKey: "S1",
                            scores: ["80.00000", "100.00000", "120.00000"],
                          },
                          {
                            shiftKey: "S2",
                            scores: ["100.00000", "120.00000", "140.00000"],
                          },
                        ],
                        targetShiftKey: "S1",
                        targetRawScore: "100.00000",
                        expectedScore: "110.00000",
                      }
                    : { expectedScore: "120.00000" }),
                },
              ]);
              setExpandedId(id);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            Add Case
          </Button>
        </div>
      </div>

      {goldenResult && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-muted/40 px-3 py-2 text-xs">
          <span className="font-semibold tabular-nums">
            {goldenResult.totalCases - goldenResult.failedCases}/
            {goldenResult.totalCases} Matched (tol {goldenResult.tolerance})
          </span>
          <Badge variant={goldenResult.passed ? "safe" : "reach"}>
            {goldenResult.passed ? "MATH VERIFIED" : "MATH FAILED"}
          </Badge>
        </div>
      )}

      <div className="space-y-2">
        {goldenCases.map((g) => {
          const isOpen = expandedId === g.id;
          const resRow = goldenResult?.results.find((r) => r.id === g.id);
          return (
            <div
              key={g.id}
              className="overflow-hidden rounded-lg border border-border bg-background"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : g.id)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs"
                >
                  {isOpen ? (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  )}
                  <span className="font-mono font-semibold">{g.id}</span>
                  <span className="truncate text-muted-foreground">
                    {g.description}
                  </span>
                </button>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <Badge variant="neutral" className="font-mono tabular-nums">
                    Exp {g.expectedScore}
                  </Badge>
                  {resRow ? (
                    <Badge
                      variant={resRow.passed ? "safe" : "reach"}
                      className="gap-1 font-mono tabular-nums"
                    >
                      {resRow.passed ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : (
                        <XCircle className="h-3 w-3" />
                      )}
                      {resRow.actualScore} · Δ {resRow.absDiff}
                    </Badge>
                  ) : (
                    <Badge variant="neutral">Pending</Badge>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-6 w-6 p-0"
                    disabled={goldenCases.length <= 1}
                    aria-label={`Remove case ${g.id}`}
                    onClick={() =>
                      onChangeCases(goldenCases.filter((r) => r.id !== g.id))
                    }
                  >
                    <Trash2 className="h-3.5 w-3.5 text-danger" />
                  </Button>
                </div>
              </div>

              {isOpen && (
                <div className="space-y-3 border-t border-border/70 bg-surface-muted/15 p-3">
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    <div className="space-y-1 sm:col-span-2">
                      <Label className="text-[10px]">Description</Label>
                      <Input
                        className="h-7 text-xs"
                        value={g.description}
                        onChange={(e) =>
                          updateCase(g.id, { description: e.target.value })
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px]">
                        Expected Score (5dp)
                      </Label>
                      <Input
                        className="h-7 font-mono text-xs tabular-nums"
                        value={g.expectedScore}
                        onChange={(e) =>
                          updateCase(g.id, { expectedScore: e.target.value })
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px]">Shift Sample (n)</Label>
                      <Input
                        type="number"
                        min={1}
                        className="h-7 font-mono text-xs tabular-nums"
                        value={g.shiftSampleCount}
                        onChange={(e) =>
                          updateCase(g.id, {
                            shiftSampleCount: Math.max(
                              1,
                              Number(e.target.value) || 100,
                            ),
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px]">
                        Total Qs (Proration opt.)
                      </Label>
                      <Input
                        type="number"
                        min={1}
                        placeholder="optional"
                        className="h-7 font-mono text-xs tabular-nums"
                        value={g.totalQuestions ?? ""}
                        onChange={(e) =>
                          updateCase(g.id, {
                            totalQuestions: e.target.value
                              ? Number(e.target.value)
                              : undefined,
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px]">
                        Dropped Qs (Proration opt.)
                      </Label>
                      <Input
                        type="number"
                        min={0}
                        placeholder="optional"
                        className="h-7 font-mono text-xs tabular-nums"
                        value={g.droppedQuestions ?? ""}
                        onChange={(e) =>
                          updateCase(g.id, {
                            droppedQuestions: e.target.value
                              ? Number(e.target.value)
                              : undefined,
                          })
                        }
                      />
                    </div>
                  </div>

                  {isShiftBased ? (
                    <div className="space-y-2 border-t border-border/60 pt-2.5">
                      <div className="grid gap-2 sm:grid-cols-3">
                        <div className="space-y-1">
                          <Label className="text-[10px]">
                            Target Shift Key
                          </Label>
                          <Input
                            className="h-7 font-mono text-xs"
                            value={g.targetShiftKey ?? "S1"}
                            onChange={(e) =>
                              updateCase(g.id, {
                                targetShiftKey: e.target.value,
                              })
                            }
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[10px]">
                            Target Raw Score
                          </Label>
                          <Input
                            className="h-7 font-mono text-xs tabular-nums"
                            value={g.targetRawScore ?? g.variables.M_ij}
                            onChange={(e) =>
                              updateCase(g.id, {
                                targetRawScore: e.target.value,
                                variables: {
                                  ...g.variables,
                                  M_ij: e.target.value,
                                },
                              })
                            }
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[10px]">
                            Expected Percentile
                          </Label>
                          <Input
                            className="h-7 font-mono text-xs tabular-nums"
                            placeholder="optional (5 or 7dp)"
                            value={g.expectedPercentile ?? ""}
                            onChange={(e) =>
                              updateCase(g.id, {
                                expectedPercentile:
                                  e.target.value.trim() || undefined,
                              })
                            }
                          />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px]">
                          Shift Distributions JSON
                        </Label>
                        <Textarea
                          className="min-h-24 font-mono text-[11px]"
                          value={JSON.stringify(
                            g.shiftDistributions ?? [],
                            null,
                            2,
                          )}
                          onChange={(e) => {
                            try {
                              const parsed = JSON.parse(
                                e.target.value,
                              ) as GoldenTestCase["shiftDistributions"];
                              if (Array.isArray(parsed)) {
                                updateCase(g.id, {
                                  shiftDistributions: parsed,
                                });
                              }
                            } catch {
                              // Keep previous valid array while typing.
                            }
                          }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5 border-t border-border/60 pt-2.5">
                      <Label className="text-[10px] font-semibold uppercase">
                        All 11 Formula Variables
                      </Label>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {NORMALIZATION_VARIABLES.map((vKey) => (
                          <div key={vKey} className="space-y-0.5">
                            <label
                              htmlFor={`${g.id}-${vKey}`}
                              className="block font-mono text-[10px] text-muted-foreground"
                            >
                              {vKey}
                            </label>
                            <Input
                              id={`${g.id}-${vKey}`}
                              className="h-7 font-mono text-[11px] tabular-nums"
                              value={g.variables[vKey]}
                              onChange={(e) =>
                                updateCase(g.id, {
                                  variables: {
                                    ...g.variables,
                                    [vKey]: e.target.value,
                                  },
                                })
                              }
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {resRow &&
                    (resRow.flags.length > 0 || resRow.actualPercentile) && (
                      <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2 text-[10px]">
                        {resRow.actualPercentile && (
                          <Badge variant="info" className="font-mono">
                            P = {resRow.actualPercentile}
                          </Badge>
                        )}
                        {resRow.flags.map((flag) => (
                          <Badge key={flag} variant="warning">
                            {flag}
                          </Badge>
                        ))}
                      </div>
                    )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
