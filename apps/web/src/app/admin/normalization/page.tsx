"use client";

import {
  type GoldenRunResult,
  type GoldenTestCase,
  NORMALIZATION_FUNCTIONS,
  NORMALIZATION_VARIABLES,
  type NormalizationFormulaConfig,
  type ShadowDryRunResult,
} from "@repo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  CheckCircle2,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  RequireAdminSection,
  useAdminContext,
} from "@/components/admin/admin-shell";
import { VirtualTable } from "@/components/admin/virtual-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { adminApi, type NormalizationVersionRow } from "@/lib/admin-api";
import { isSuperAdmin } from "@/lib/admin-rbac";
import { extractApiError } from "@/lib/http";

const DEFAULT_VARS = {
  M_ij: "142.50000",
  M_ti: "160.00000",
  M_tg: "165.00000",
  M_g: "120.00000",
  M_q: "115.00000",
  M_iq: "110.00000",
  sd_shift: "18.00000",
  sd_global: "20.00000",
  pct_shift: "85.00000",
  base_shift_mean: "120.00000",
  max_marks: "200.00000",
};

const DEFAULT_DRY_RUN_CANDIDATES = JSON.stringify(
  [
    {
      id: "cand-1",
      shiftKey: "S1",
      shiftSampleCount: 120,
      variables: { ...DEFAULT_VARS, M_ij: "150.00000" },
    },
    {
      id: "cand-2",
      shiftKey: "S2",
      shiftSampleCount: 95,
      variables: { ...DEFAULT_VARS, M_ij: "136.00000", M_iq: "105.00000" },
    },
  ],
  null,
  2,
);

function NormalizationStudioContent() {
  const { user, selectedCycleId, selectedCycle, refetchCycles } =
    useAdminContext();
  const canPublish = isSuperAdmin(user.role);
  const queryClient = useQueryClient();

  const [presetKey, setPresetKey] = useState("New");
  const [expression, setExpression] = useState("M_ij + 0.00000");
  const [scoreFloor, setScoreFloor] = useState("0.00000");
  const [scoreCeiling, setScoreCeiling] = useState("200.00000");
  const [minSampleCount, setMinSampleCount] = useState(30);
  const [notes, setNotes] = useState("");
  const [goldenCases, setGoldenCases] = useState<GoldenTestCase[]>([
    {
      id: "G1",
      description: "Baseline exact score",
      shiftSampleCount: 100,
      variables: { ...DEFAULT_VARS },
      expectedScore: "142.50000",
    },
  ]);
  const [goldenResult, setGoldenResult] = useState<GoldenRunResult | null>(
    null,
  );
  const [dryRunJson, setDryRunJson] = useState(DEFAULT_DRY_RUN_CANDIDATES);
  const [dryRunResult, setDryRunResult] = useState<ShadowDryRunResult | null>(
    null,
  );
  const [rollbackTarget, setRollbackTarget] =
    useState<NormalizationVersionRow | null>(null);

  const { data: presetsData } = useQuery({
    queryKey: ["analytics", "presets"],
    queryFn: adminApi.getPresets,
  });

  const { data: versionsData } = useQuery({
    queryKey: ["admin", "normalization", "versions", selectedCycleId],
    queryFn: () => adminApi.listNormalizationVersions(selectedCycleId),
    enabled: Boolean(selectedCycleId),
  });

  const buildDraftConfig = (): NormalizationFormulaConfig => ({
    presetName: presetKey as NormalizationFormulaConfig["presetName"],
    expression,
    scoreFloor: scoreFloor.trim() || null,
    scoreCeiling: scoreCeiling.trim() || null,
    minSampleCount,
    confidenceZ: "1.96000",
    notes: notes || undefined,
  });

  const clonePreset = (name: string) => {
    setPresetKey(name);
    const preset = presetsData?.presets[name];
    if (!preset) return;
    setExpression(preset.expression);
    setScoreFloor(preset.scoreFloor ?? "");
    setScoreCeiling(preset.scoreCeiling ?? "");
    setMinSampleCount(preset.minSampleCount);
    setGoldenResult(null);
    setDryRunResult(null);
    toast.success(`Cloned "${name}" preset`);
  };

  const validateMutation = useMutation({
    mutationFn: () =>
      adminApi.validateNormalization(buildDraftConfig(), goldenCases),
    onSuccess: (res) => {
      setGoldenResult(res);
      toast.success(
        `Golden suite passed: ${res.totalCases}/${res.totalCases} (tol ${res.tolerance})`,
      );
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const dryRunMutation = useMutation({
    mutationFn: () => {
      const candidates = JSON.parse(dryRunJson) as {
        id: string;
        shiftKey: string;
        shiftSampleCount: number;
        variables: Record<string, string>;
      }[];
      const activeVersion = versionsData?.versions.find(
        (v) => v.id === selectedCycle?.activeNormalizationFormulaId,
      );
      const activeConfig: NormalizationFormulaConfig = activeVersion
        ? {
            expression: activeVersion.expression,
            scoreFloor: activeVersion.scoreFloor,
            scoreCeiling: activeVersion.scoreCeiling,
            minSampleCount: activeVersion.minSampleCount,
            confidenceZ: "1.96000",
          }
        : buildDraftConfig();

      return adminApi.dryRunNormalization({
        draftConfig: buildDraftConfig(),
        activeConfig,
        candidates,
      });
    },
    onSuccess: (res) => {
      setDryRunResult(res);
      toast.success(
        `Shadow dry-run complete (${res.totalCandidates} candidates)`,
      );
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const publishMutation = useMutation({
    mutationFn: () =>
      adminApi.publishNormalization({
        examCycleId: selectedCycleId,
        config: buildDraftConfig(),
        goldenCases,
        shadowDryRunPassed: Boolean(dryRunResult),
      }),
    onSuccess: (res) => {
      toast.success(`Published normalization formula v${res.formula.version}`);
      void queryClient.invalidateQueries({
        queryKey: ["admin", "normalization", "versions", selectedCycleId],
      });
      refetchCycles();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const rollbackMutation = useMutation({
    mutationFn: (targetVersion: number) =>
      adminApi.rollbackNormalization(selectedCycleId, targetVersion),
    onSuccess: (res) => {
      toast.success(`Rolled back formula to v${res.formula.version}`);
      setRollbackTarget(null);
      void queryClient.invalidateQueries({
        queryKey: ["admin", "normalization", "versions", selectedCycleId],
      });
      refetchCycles();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const appendToken = (token: string) =>
    setExpression(
      (prev) => `${prev}${prev.endsWith(" ") || !prev ? "" : " "}${token}`,
    );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">
          Normalization Formula Studio
        </h1>
        <p className="text-xs text-muted-foreground">
          Clone built-in presets, edit the whitelisted AST, verify 5-decimal
          golden cases (&lt; 0.00001 tolerance), and inspect shadow dry-run
          diffs.
        </p>
      </div>

      <Tabs defaultValue="editor">
        <TabsList>
          <TabsTrigger value="editor">AST Editor & Golden Suite</TabsTrigger>
          <TabsTrigger value="dry-run">Shadow Dry-Run</TabsTrigger>
          <TabsTrigger value="versions">
            Versions ({versionsData?.versions.length ?? 0})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="editor" className="space-y-4">
          <Card className="space-y-4 p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1">
                <Label>Clone Preset</Label>
                <Select value={presetKey} onValueChange={clonePreset}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.keys(presetsData?.presets ?? { New: null }).map(
                      (name) => (
                        <SelectItem key={name} value={name}>
                          {name}
                        </SelectItem>
                      ),
                    )}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="norm-floor">Score Floor</Label>
                <Input
                  id="norm-floor"
                  value={scoreFloor}
                  onChange={(e) => setScoreFloor(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="norm-ceil">Score Ceiling</Label>
                <Input
                  id="norm-ceil"
                  value={scoreCeiling}
                  onChange={(e) => setScoreCeiling(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="norm-min">Min Sample Count</Label>
                <Input
                  id="norm-min"
                  type="number"
                  value={minSampleCount}
                  onChange={(e) =>
                    setMinSampleCount(Number(e.target.value) || 30)
                  }
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="norm-expr">Whitelisted Math AST Expression</Label>
              <Textarea
                id="norm-expr"
                className="min-h-20 font-mono text-xs"
                value={expression}
                onChange={(e) => {
                  setExpression(e.target.value);
                  setGoldenResult(null);
                  setDryRunResult(null);
                }}
              />
              <div className="flex flex-wrap gap-1 pt-1">
                {NORMALIZATION_VARIABLES.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => appendToken(v)}
                    className="rounded border border-border bg-background px-2 py-0.5 font-mono text-[11px] hover:bg-surface-muted"
                  >
                    {v}
                  </button>
                ))}
                {NORMALIZATION_FUNCTIONS.map((fn) => (
                  <button
                    key={fn}
                    type="button"
                    onClick={() => appendToken(`${fn}(`)}
                    className="rounded border border-accent/30 bg-accent/10 px-2 py-0.5 font-mono text-[11px] hover:bg-accent/20"
                  >
                    {fn}()
                  </button>
                ))}
              </div>
            </div>
          </Card>

          <Card className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">
                5-Decimal Golden-Dataset Tests (Tolerance 0.00001)
              </h2>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setGoldenCases((prev) => [
                      ...prev,
                      {
                        id: `G${prev.length + 1}`,
                        description: "Custom golden case",
                        shiftSampleCount: 100,
                        variables: { ...DEFAULT_VARS },
                        expectedScore: "142.50000",
                      },
                    ])
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Case
                </Button>
                <Button
                  size="sm"
                  onClick={() => validateMutation.mutate()}
                  disabled={validateMutation.isPending}
                >
                  <Play className="h-3.5 w-3.5" />
                  Run Golden Suite
                </Button>
              </div>
            </div>

            <VirtualTable
              rows={goldenCases}
              getRowKey={(g) => g.id}
              ariaLabel="Golden dataset test cases"
              heightClassName="h-56"
              columns={[
                {
                  key: "id",
                  header: "ID",
                  width: "64px",
                  render: (g) => <span className="font-mono">{g.id}</span>,
                },
                {
                  key: "mij",
                  header: "M_ij",
                  width: "110px",
                  render: (g, idx) => (
                    <Input
                      className="h-7 font-mono text-xs"
                      value={g.variables.M_ij}
                      onChange={(e) => {
                        const value = e.target.value;
                        setGoldenCases((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? {
                                  ...row,
                                  variables: { ...row.variables, M_ij: value },
                                }
                              : row,
                          ),
                        );
                      }}
                    />
                  ),
                },
                {
                  key: "expected",
                  header: "Expected",
                  width: "115px",
                  render: (g, idx) => (
                    <Input
                      className="h-7 font-mono text-xs"
                      value={g.expectedScore}
                      onChange={(e) => {
                        const value = e.target.value;
                        setGoldenCases((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, expectedScore: value } : row,
                          ),
                        );
                      }}
                    />
                  ),
                },
                {
                  key: "actual",
                  header: "Actual / Diff",
                  width: "1fr",
                  render: (g) => {
                    const row = goldenResult?.results.find(
                      (r) => r.id === g.id,
                    );
                    if (!row)
                      return (
                        <span className="text-muted-foreground">Pending</span>
                      );
                    return (
                      <span className="inline-flex items-center gap-1.5 font-mono">
                        {row.passed ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 text-rose-600" />
                        )}
                        {row.actualScore} (Δ {row.absDiff})
                      </span>
                    );
                  },
                },
                {
                  key: "del",
                  header: "",
                  width: "52px",
                  align: "right",
                  render: (g) => (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={goldenCases.length <= 1}
                      onClick={() =>
                        setGoldenCases((prev) =>
                          prev.filter((r) => r.id !== g.id),
                        )
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  ),
                },
              ]}
            />
          </Card>
        </TabsContent>

        <TabsContent value="dry-run" className="space-y-4">
          <Card className="space-y-3 p-4">
            <Label htmlFor="dry-run-json">Sample Candidates JSON</Label>
            <Textarea
              id="dry-run-json"
              className="min-h-44 font-mono text-xs"
              value={dryRunJson}
              onChange={(e) => setDryRunJson(e.target.value)}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                onClick={() => dryRunMutation.mutate()}
                disabled={dryRunMutation.isPending}
              >
                <Play className="h-4 w-4" />
                Run Shadow Dry-Run
              </Button>
              {canPublish && selectedCycleId && (
                <>
                  <Input
                    className="w-64"
                    placeholder="Release notes (optional)"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                  <Button
                    disabled={
                      !goldenResult?.passed ||
                      !dryRunResult ||
                      publishMutation.isPending
                    }
                    onClick={() => publishMutation.mutate()}
                  >
                    {publishMutation.isPending
                      ? "Publishing..."
                      : "Publish Formula (Server-Verified)"}
                  </Button>
                </>
              )}
            </div>
          </Card>

          {dryRunResult && (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-4">
                <Card className="p-3">
                  <div className="text-[11px] text-muted-foreground">
                    Top 10 Churn
                  </div>
                  <div className="mt-1 font-mono text-base font-semibold">
                    {dryRunResult.top10RankChurn}
                  </div>
                </Card>
                <Card className="p-3">
                  <div className="text-[11px] text-muted-foreground">
                    Top 100 Churn
                  </div>
                  <div className="mt-1 font-mono text-base font-semibold">
                    {dryRunResult.top100RankChurn}
                  </div>
                </Card>
                <Card className="p-3">
                  <div className="text-[11px] text-muted-foreground">
                    Max Rank Delta
                  </div>
                  <div className="mt-1 font-mono text-base font-semibold">
                    {dryRunResult.maxRankDelta}
                  </div>
                </Card>
                <Card className="p-3">
                  <div className="text-[11px] text-muted-foreground">
                    Percentile Flips
                  </div>
                  <div className="mt-1 font-mono text-base font-semibold">
                    {dryRunResult.percentileFlips}
                  </div>
                </Card>
              </div>

              <VirtualTable
                rows={dryRunResult.shiftDiffs}
                getRowKey={(s) => s.shiftKey}
                ariaLabel="Shadow dry-run shift diffs"
                heightClassName="h-52"
                columns={[
                  {
                    key: "shift",
                    header: "Shift",
                    width: "120px",
                    render: (s) => s.shiftKey,
                  },
                  {
                    key: "count",
                    header: "Count",
                    width: "80px",
                    render: (s) => s.candidateCount,
                  },
                  {
                    key: "mean",
                    header: "Mean Δ",
                    width: "110px",
                    render: (s) => (
                      <span className="font-mono">{s.meanDelta}</span>
                    ),
                  },
                  {
                    key: "min",
                    header: "Min Δ",
                    width: "110px",
                    render: (s) => (
                      <span className="font-mono">{s.minNormalizedDelta}</span>
                    ),
                  },
                  {
                    key: "max",
                    header: "Max Δ",
                    width: "110px",
                    render: (s) => (
                      <span className="font-mono">{s.maxNormalizedDelta}</span>
                    ),
                  },
                  {
                    key: "sample",
                    header: "Sample",
                    width: "100px",
                    render: (s) => (
                      <Badge variant={s.lowSample ? "warning" : "safe"}>
                        {s.lowSample ? "LOW_SAMPLE" : "OK"}
                      </Badge>
                    ),
                  },
                ]}
              />
            </div>
          )}
        </TabsContent>

        <TabsContent value="versions">
          <VirtualTable
            rows={versionsData?.versions ?? []}
            getRowKey={(v) => v.id}
            ariaLabel="Normalization formula versions"
            heightClassName="h-72"
            emptyMessage="No normalization formulas published for this cycle yet."
            columns={[
              {
                key: "version",
                header: "Version",
                width: "120px",
                render: (v) => (
                  <span className="font-mono font-semibold">
                    v{v.version}
                    {selectedCycle?.activeNormalizationFormulaId === v.id && (
                      <Badge variant="safe" className="ml-2">
                        Active
                      </Badge>
                    )}
                  </span>
                ),
              },
              {
                key: "preset",
                header: "Preset",
                width: "110px",
                render: (v) => v.presetName ?? "Custom",
              },
              {
                key: "expr",
                header: "Expression",
                width: "1fr",
                render: (v) => (
                  <span className="font-mono text-[11px]">{v.expression}</span>
                ),
              },
              {
                key: "created",
                header: "Created",
                width: "140px",
                render: (v) =>
                  format(new Date(v.createdAt), "dd MMM yyyy, HH:mm"),
              },
              {
                key: "rollback",
                header: "",
                width: "110px",
                align: "right",
                render: (v) =>
                  canPublish &&
                  selectedCycle?.activeNormalizationFormulaId !== v.id ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setRollbackTarget(v)}
                    >
                      <RotateCcw className="h-3 w-3" />
                      Rollback
                    </Button>
                  ) : null,
              },
            ]}
          />
        </TabsContent>
      </Tabs>

      <Dialog
        open={Boolean(rollbackTarget)}
        onOpenChange={(open) => !open && setRollbackTarget(null)}
      >
        <DialogContent>
          <DialogTitle>Rollback Normalization Formula</DialogTitle>
          <DialogDescription>
            Atomically point this exam cycle back to formula v
            {rollbackTarget?.version} and invalidate analytics caches.
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRollbackTarget(null)}>
              Cancel
            </Button>
            <Button
              disabled={rollbackMutation.isPending}
              onClick={() =>
                rollbackTarget &&
                rollbackMutation.mutate(rollbackTarget.version)
              }
            >
              Confirm Rollback
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function AdminNormalizationPage() {
  return (
    <RequireAdminSection section="normalization">
      <NormalizationStudioContent />
    </RequireAdminSection>
  );
}
