"use client";

import type {
  GoldenRunResult,
  NormalizationFormulaConfig,
  ShadowDryRunResult,
} from "@repo/shared";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  History,
  Play,
  Rocket,
  RotateCcw,
  Sparkles,
  XCircle,
} from "lucide-react";
import { escapeCsvCell } from "@/components/admin/data/data-csv-utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type {
  GlobalFormulaTemplateRow,
  NormalizationVersionRow,
} from "@/lib/admin-api";
import { downloadTextFile } from "@/lib/download";
import { cn, interactivePressClass } from "@/lib/utils";
import {
  getPresetCopy,
  isPresetRecommended,
  MIN_SAMPLE_PRESETS,
  STRATEGY_DISPLAY,
} from "./normalization-labels";

export function SimpleNormalizationFlow({
  examBody,
  templates,
  draftConfig,
  onSelectTemplate,
  onUpdateConfig,
  goldenResult,
  dryRunResult,
  checking,
  onVerifyAndPreview,
  activeVersion,
  previousVersion,
  versionCount,
  isDirty,
  nextVersionNum,
  canPublish,
  publishNotes,
  onPublishNotesChange,
  onOpenGoLive,
  onSwitchBack,
  onOpenHistory,
  onOpenExpert,
}: {
  examBody?: string;
  templates: GlobalFormulaTemplateRow[];
  draftConfig: NormalizationFormulaConfig;
  onSelectTemplate: (tpl: GlobalFormulaTemplateRow) => void;
  onUpdateConfig: (next: NormalizationFormulaConfig) => void;
  goldenResult: GoldenRunResult | null;
  dryRunResult: ShadowDryRunResult | null;
  checking: boolean;
  onVerifyAndPreview: () => void;
  activeVersion?: NormalizationVersionRow;
  previousVersion?: NormalizationVersionRow;
  versionCount: number;
  isDirty: boolean;
  nextVersionNum: number;
  canPublish: boolean;
  publishNotes: string;
  onPublishNotesChange: (next: string) => void;
  onOpenGoLive: () => void;
  onSwitchBack: (target: NormalizationVersionRow) => void;
  onOpenHistory: () => void;
  onOpenExpert: () => void;
}) {
  const mathPassed = Boolean(goldenResult?.passed);
  const mathFailed = Boolean(goldenResult && !goldenResult.passed);
  const previewReady = Boolean(dryRunResult?.snapshotDigest);
  const readyToGoLive = canPublish && mathPassed && previewReady;
  const hasEarlyData = Boolean(
    dryRunResult?.shiftDiffs.some((s) => s.lowSample),
  );

  const liveLabel = activeVersion
    ? (activeVersion.displayLabel ??
      STRATEGY_DISPLAY[activeVersion.strategyType].name)
    : "None yet";
  const draftLabel =
    draftConfig.displayLabel ?? STRATEGY_DISPLAY[draftConfig.strategyType].name;

  const exportPreviewCsv = () => {
    if (!dryRunResult) return;
    const header = "shiftKey,students,currentAvg,newAvg,change,status";
    const lines = dryRunResult.shiftDiffs.map((s) =>
      [
        s.shiftKey,
        s.candidateCount,
        s.activeMean,
        s.draftMean,
        s.meanDelta,
        s.lowSample ? "Needs More Sheets" : "Ready",
      ]
        .map(escapeCsvCell)
        .join(","),
    );
    downloadTextFile(
      "score-normalization-preview.csv",
      [header, ...lines].join("\r\n"),
    );
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Currently Live Anchor Strip (always visible above Step 1) */}
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs transition-colors",
          isDirty && activeVersion
            ? "border-warning-border bg-warning-soft/75"
            : activeVersion
              ? "border-success-border bg-success-soft/60"
              : "border-border bg-surface-muted/40",
        )}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span
            className={cn(
              "inline-flex h-2 w-2 shrink-0 rounded-full",
              isDirty && activeVersion
                ? "bg-warning"
                : activeVersion
                  ? "bg-success"
                  : "bg-muted-foreground",
            )}
          />
          {activeVersion ? (
            <span className="text-foreground">
              Currently Live:{" "}
              <strong className="font-mono">v{activeVersion.version}</strong>{" "}
              <strong>{liveLabel}</strong>
              {isDirty && (
                <span className="ml-1.5 text-warning-foreground">
                  · Draft <strong>{draftLabel}</strong> will replace this when
                  you Go Live
                </span>
              )}
            </span>
          ) : (
            <span className="text-muted-foreground">
              No normalization method is live yet for this exam cycle.
            </span>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {canPublish && previousVersion && (
            <Button
              size="sm"
              variant="outline"
              tooltip={`Preview diff and switch back to v${previousVersion.version} (${previousVersion.displayLabel ?? STRATEGY_DISPLAY[previousVersion.strategyType].name})`}
              onClick={() => onSwitchBack(previousVersion)}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Switch Back to v{previousVersion.version}
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            tooltip="Open slide-over timeline of all saved versions"
            onClick={onOpenHistory}
          >
            <History className="h-3.5 w-3.5" />
            History ({versionCount})
          </Button>
        </div>
      </div>

      {/* Step 1: Setup */}
      <Card className="space-y-4 p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-foreground">
            1
          </span>
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Setup — Pick the exam method
            </h2>
            <p className="text-xs text-muted-foreground">
              Choose the rule matching your exam board. Official verification
              examples load automatically.
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {templates.map((tpl) => {
            const copy = getPresetCopy(
              tpl.slugKey,
              tpl.displayLabel,
              tpl.description,
            );
            const recommended = isPresetRecommended(tpl.slugKey, examBody);
            const selected =
              draftConfig.strategyType === tpl.config.strategyType &&
              (draftConfig.displayLabel === tpl.displayLabel ||
                draftConfig.displayLabel === copy.title);
            return (
              <button
                key={tpl.slugKey}
                type="button"
                onClick={() => onSelectTemplate(tpl)}
                className={cn(
                  "flex flex-col rounded-xl border p-3.5 text-left",
                  interactivePressClass,
                  selected
                    ? "border-accent bg-accent-soft ring-1 ring-accent/40"
                    : "border-border bg-background hover:border-accent/50",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="neutral" className="text-[10px]">
                    {tpl.board}
                  </Badge>
                  {recommended && (
                    <Badge variant="safe" className="gap-1 text-[10px]">
                      <Sparkles className="h-2.5 w-2.5" />
                      Recommended
                    </Badge>
                  )}
                </div>
                <p className="mt-2.5 text-xs font-semibold text-foreground">
                  {copy.title}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                  {copy.summary}
                </p>
              </button>
            );
          })}
        </div>

        {/* Just 2 everyday options */}
        <div className="grid gap-4 rounded-xl border border-border bg-surface-muted/30 p-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label className="text-xs font-semibold">
              Minimum sheets per shift before balancing
            </Label>
            <div className="flex flex-wrap gap-1.5">
              {MIN_SAMPLE_PRESETS.map((preset) => {
                const active = draftConfig.minSampleCount === preset.value;
                return (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() =>
                      onUpdateConfig({
                        ...draftConfig,
                        minSampleCount: preset.value,
                      })
                    }
                    className={cn(
                      "rounded-lg border px-2.5 py-1.5 text-xs font-medium",
                      interactivePressClass,
                      active
                        ? "border-accent bg-accent text-accent-foreground"
                        : "border-border bg-surface text-foreground hover:border-accent/50",
                    )}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-muted-foreground">
              Shifts below this count show raw marks with a small-sample notice.
            </p>
          </div>

          <div className="flex flex-col justify-center gap-2">
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-surface p-3 text-xs">
              <input
                type="checkbox"
                checked={draftConfig.prorateDroppedQuestions}
                onChange={(e) =>
                  onUpdateConfig({
                    ...draftConfig,
                    prorateDroppedQuestions: e.target.checked,
                  })
                }
                className="mt-0.5 accent-accent"
              />
              <span>
                <span className="block font-semibold text-foreground">
                  Adjust for cancelled questions
                </span>
                <span className="text-[11px] text-muted-foreground">
                  Scale remaining questions up to full marks if any question is
                  dropped.
                </span>
              </span>
            </label>
          </div>
        </div>
      </Card>

      {/* Steps 2 & 3: Verify Math + Preview Impact */}
      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span
              className={cn(
                "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                mathPassed && previewReady
                  ? "bg-success text-on-solid"
                  : "bg-surface-muted text-foreground",
              )}
            >
              {mathPassed && previewReady ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : (
                "2"
              )}
            </span>
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Verify Math &amp; Preview Impact
              </h2>
              <p className="text-xs text-muted-foreground">
                Checks official math accuracy first, then safely simulates the
                effect on real student submissions. Nothing is saved yet.
              </p>
            </div>
          </div>

          <Button
            size="sm"
            loading={checking}
            loadingText="Checking..."
            tooltip="Check official worked examples and run a read-only simulation"
            shortcut="Ctrl+Enter"
            onClick={onVerifyAndPreview}
            className="gap-1.5"
          >
            <Play className="h-3.5 w-3.5" />
            Verify &amp; Preview Impact
          </Button>
        </div>

        {mathFailed && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger-border bg-danger-soft px-4 py-3 text-xs text-danger-foreground">
            <div className="flex items-start gap-2">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
              <div>
                <p className="font-semibold">
                  Math verification did not match the expected example
                </p>
                <p className="mt-0.5 text-[11px] opacity-90">
                  Switch to Expert Mode to inspect the exact numbers or pick a
                  fresh Exam Preset above.
                </p>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              tooltip="Open full technical formula editor and accuracy tests"
              onClick={onOpenExpert}
            >
              Open Expert Mode
            </Button>
          </div>
        )}

        {mathPassed && previewReady && dryRunResult && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-success-border bg-success-soft px-4 py-3 text-xs text-success-foreground">
              <div className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                <span>
                  Math Verified · Previewed on{" "}
                  <strong>
                    {dryRunResult.totalCandidates.toLocaleString()}
                  </strong>{" "}
                  real student sheet(s)
                </span>
              </div>
              {dryRunResult.shiftDiffs.length > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 text-[11px]"
                  tooltip="Download shift-by-shift before/after preview as CSV"
                  onClick={exportPreviewCsv}
                >
                  <Download className="h-3 w-3" />
                  Download CSV
                </Button>
              )}
            </div>

            {hasEarlyData && (
              <div className="flex items-start gap-2 rounded-xl border border-warning-border bg-warning-soft px-4 py-2.5 text-xs text-warning-foreground">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                <span>
                  <strong>Early data:</strong> Some shifts currently have fewer
                  than {draftConfig.minSampleCount} submissions, so averages may
                  look identical or shift later as more students submit.
                </span>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-border bg-background p-3">
                <p className="text-[11px] text-muted-foreground">
                  Sheets Checked
                </p>
                <p className="mt-1 text-lg font-bold tabular-nums">
                  {dryRunResult.totalCandidates.toLocaleString()}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-background p-3">
                <p className="text-[11px] text-muted-foreground">
                  Top-100 Ranks Changed
                </p>
                <p className="mt-1 text-lg font-bold tabular-nums">
                  {dryRunResult.top100RankChurn}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-background p-3">
                <p className="text-[11px] text-muted-foreground">
                  Largest Rank Move
                </p>
                <p className="mt-1 text-lg font-bold tabular-nums">
                  {dryRunResult.maxRankDelta}
                </p>
              </div>
            </div>

            {dryRunResult.shiftDiffs.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-surface-muted/50 text-[11px] text-muted-foreground">
                    <tr>
                      <th className="px-3.5 py-2 font-semibold">Shift</th>
                      <th className="px-3 py-2 text-right font-semibold">
                        Students
                      </th>
                      <th className="px-3 py-2 text-right font-semibold">
                        Current Avg
                      </th>
                      <th className="px-3 py-2 text-right font-semibold">
                        New Avg
                      </th>
                      <th className="px-3 py-2 text-right font-semibold">
                        Change
                      </th>
                      <th className="px-3.5 py-2 text-right font-semibold">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {dryRunResult.shiftDiffs.map((s) => {
                      const delta = Number(s.meanDelta) || 0;
                      return (
                        <tr key={s.shiftKey} className="bg-surface">
                          <td className="px-3.5 py-2.5 font-mono text-[11px]">
                            {s.shiftKey}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {s.candidateCount}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            {Number(s.activeMean).toFixed(2)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            {Number(s.draftMean).toFixed(2)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums">
                            {delta === 0 ? (
                              <span className="text-muted-foreground">
                                No change
                              </span>
                            ) : (
                              <span
                                className={
                                  delta > 0
                                    ? "text-success-foreground"
                                    : "text-danger-foreground"
                                }
                              >
                                {delta > 0
                                  ? `+${delta.toFixed(2)}`
                                  : delta.toFixed(2)}
                              </span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-right">
                            <Badge variant={s.lowSample ? "warning" : "safe"}>
                              {s.lowSample ? "Needs More Sheets" : "Ready"}
                            </Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Step 4: Go Live with clear Before -> After replacement card */}
      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span
              className={cn(
                "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                readyToGoLive
                  ? "bg-accent text-accent-foreground"
                  : "bg-surface-muted text-muted-foreground",
              )}
            >
              4
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-foreground">
                Go Live &amp; Switch Back Anytime
              </h2>
              <p className="text-xs text-muted-foreground">
                Review the exact replacement below before confirming. Every past
                version stays preserved inside History.
              </p>
            </div>
          </div>

          <Button
            size="sm"
            variant="ghost"
            tooltip="Open full version history drawer"
            onClick={onOpenHistory}
          >
            <History className="h-3.5 w-3.5" />
            Browse all {versionCount} version{versionCount === 1 ? "" : "s"}
          </Button>
        </div>

        {/* Before -> After Replacement Guardrail */}
        <div className="grid items-center gap-2 rounded-xl border border-border bg-surface-muted/35 p-3.5 text-xs sm:grid-cols-[1fr_auto_1fr]">
          <div className="rounded-lg border border-border bg-surface px-3 py-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              Currently Live
            </p>
            <p className="mt-1 truncate font-semibold text-foreground">
              {activeVersion
                ? `v${activeVersion.version} · ${liveLabel}`
                : "Not configured yet"}
            </p>
          </div>

          <div className="flex justify-center text-muted-foreground">
            <ArrowRight className="h-4 w-4 rotate-90 sm:rotate-0" />
          </div>

          <div
            className={cn(
              "rounded-lg border px-3 py-2.5",
              readyToGoLive
                ? "border-accent-border bg-accent-soft"
                : "border-border bg-surface",
            )}
          >
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              Will Replace With
            </p>
            <p className="mt-1 truncate font-semibold text-foreground">
              v{nextVersionNum} · {draftLabel}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] flex-1 space-y-1">
            <Label htmlFor="simple-norm-note" className="text-xs">
              Note for your team (optional)
            </Label>
            <Input
              id="simple-norm-note"
              className="h-9 text-xs"
              placeholder="e.g., Switched to SSC June 2025 method"
              value={publishNotes}
              onChange={(e) => onPublishNotesChange(e.target.value)}
            />
          </div>
          {canPublish ? (
            <Button
              disabled={!readyToGoLive}
              tooltip={
                !readyToGoLive
                  ? "Complete Step 2 (Verify Math & Preview Impact) first"
                  : `Open final diff confirmation to publish v${nextVersionNum}`
              }
              shortcut={readyToGoLive ? "Ctrl+S" : undefined}
              onClick={onOpenGoLive}
              className="h-9 gap-1.5"
            >
              <Rocket className="h-3.5 w-3.5" />
              Go Live (v{nextVersionNum})
            </Button>
          ) : (
            <Badge variant="neutral">Super Admin required to Go Live</Badge>
          )}
        </div>
      </Card>
    </div>
  );
}
