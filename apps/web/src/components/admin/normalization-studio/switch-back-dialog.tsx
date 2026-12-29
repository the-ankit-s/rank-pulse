"use client";

import type { NormalizationFormulaConfig } from "@repo/shared";
import { format } from "date-fns";
import { ArrowRight, CheckCircle2, RotateCcw } from "lucide-react";
import { useMemo, useState } from "react";
import { computeJsonDiff } from "@/components/admin/audit/json-diff";
import { STRATEGY_DISPLAY } from "@/components/admin/normalization-studio/normalization-labels";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { NormalizationVersionRow } from "@/lib/admin-api";
import { cn } from "@/lib/utils";

function humanizeStrategy(cfg: NormalizationFormulaConfig | null): string {
  if (!cfg) return "Not set";
  return cfg.displayLabel ?? STRATEGY_DISPLAY[cfg.strategyType].name;
}

function summarizeChangesForStudents(
  active: NormalizationFormulaConfig | null,
  target: NormalizationFormulaConfig,
): string[] {
  if (!active) {
    return [`Turns on "${humanizeStrategy(target)}" for all verified shifts.`];
  }
  const bullets: string[] = [];
  if (
    active.strategyType !== target.strategyType ||
    (active.displayLabel ?? "") !== (target.displayLabel ?? "")
  ) {
    bullets.push(
      `Scoring method changes from "${humanizeStrategy(active)}" to "${humanizeStrategy(target)}".`,
    );
  }
  if (active.minSampleCount !== target.minSampleCount) {
    bullets.push(
      `Minimum sheets needed per shift before normalizing changes from ${active.minSampleCount} to ${target.minSampleCount}.`,
    );
  }
  if (active.scope !== target.scope) {
    bullets.push(
      `Calculation scope switches from ${active.scope === "overall" ? "Overall Score" : "Section-by-Section Sum"} to ${target.scope === "overall" ? "Overall Score" : "Section-by-Section Sum"}.`,
    );
  }
  if (active.prorateDroppedQuestions !== target.prorateDroppedQuestions) {
    bullets.push(
      `Adjust for cancelled/dropped questions turns ${target.prorateDroppedQuestions ? "ON" : "OFF"}.`,
    );
  }
  if (active.roundingMode !== target.roundingMode) {
    bullets.push(
      `Rounding rule changes from ${active.roundingMode} to ${target.roundingMode}.`,
    );
  }
  if (
    active.scoreFloor !== target.scoreFloor ||
    active.scoreCeiling !== target.scoreCeiling
  ) {
    bullets.push(
      `Score bounds update to ${target.scoreFloor ?? "none"} – ${target.scoreCeiling ?? "none"}.`,
    );
  }
  if (active.confidenceIntervalLevel !== target.confidenceIntervalLevel) {
    bullets.push(
      `Confidence band changes from ${active.confidenceIntervalLevel}% to ${target.confidenceIntervalLevel}%.`,
    );
  }
  if (bullets.length === 0) {
    bullets.push(
      "Both versions use identical settings — only the active version number changes.",
    );
  }
  return bullets;
}

export function SwitchBackDialog({
  open,
  onOpenChange,
  slotLabel,
  activeVersion,
  targetVersion,
  activeConfig,
  targetConfig,
  switching,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  slotLabel: string;
  activeVersion?: NormalizationVersionRow;
  targetVersion: NormalizationVersionRow;
  activeConfig: NormalizationFormulaConfig | null;
  targetConfig: NormalizationFormulaConfig;
  switching: boolean;
  onConfirm: (note: string) => void;
}) {
  const [note, setNote] = useState("");

  const studentChanges = useMemo(
    () => summarizeChangesForStudents(activeConfig, targetConfig),
    [activeConfig, targetConfig],
  );

  const rawDiff = useMemo(
    () =>
      computeJsonDiff(
        activeConfig as unknown as Record<string, unknown> | null,
        targetConfig as unknown as Record<string, unknown>,
      ).filter((r) => r.kind !== "unchanged"),
    [activeConfig, targetConfig],
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setNote("");
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-xl p-6">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
              <RotateCcw className="h-4 w-4" />
            </span>
            <div>
              <DialogTitle className="text-base">
                Switch Back — {slotLabel}
              </DialogTitle>
              <DialogDescription className="text-xs">
                No versions are deleted. You can switch forward again anytime.
              </DialogDescription>
            </div>
          </div>
        </div>

        {/* Plain-English Side-by-Side Cards */}
        <div className="mt-4 grid items-stretch gap-2.5 sm:grid-cols-[1fr_auto_1fr]">
          <div className="rounded-xl border border-border bg-surface-muted/40 p-3.5 text-xs">
            <Badge variant="neutral" className="text-[10px]">
              Currently Live
            </Badge>
            <p className="mt-2 font-mono text-sm font-bold text-foreground">
              {activeVersion ? `v${activeVersion.version}` : "None"}
            </p>
            <p className="mt-0.5 font-semibold text-foreground">
              {activeVersion
                ? (activeVersion.displayLabel ??
                  STRATEGY_DISPLAY[activeVersion.strategyType].name)
                : "Not set"}
            </p>
            {activeVersion && (
              <p className="mt-1 text-[11px] text-muted-foreground">
                Saved{" "}
                {format(new Date(activeVersion.createdAt), "dd MMM, HH:mm")}
              </p>
            )}
          </div>

          <div className="flex items-center justify-center text-muted-foreground">
            <ArrowRight className="h-4 w-4 rotate-90 sm:rotate-0" />
          </div>

          <div className="rounded-xl border border-success-border bg-success-soft/75 p-3.5 text-xs ring-1 ring-success/20">
            <Badge variant="safe" className="text-[10px]">
              Switch Back To
            </Badge>
            <p className="mt-2 font-mono text-sm font-bold text-foreground">
              v{targetVersion.version}
            </p>
            <p className="mt-0.5 font-semibold text-foreground">
              {targetVersion.displayLabel ??
                STRATEGY_DISPLAY[targetVersion.strategyType].name}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Saved {format(new Date(targetVersion.createdAt), "dd MMM, HH:mm")}
            </p>
            {targetVersion.notes && (
              <p className="mt-1.5 rounded bg-background/70 px-2 py-1 text-[10px] text-foreground">
                “{targetVersion.notes}”
              </p>
            )}
          </div>
        </div>

        {/* Plain-English Impact on Students */}
        <div className="mt-4 rounded-xl border border-border bg-background p-3.5">
          <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
            What changes for students
          </p>
          <ul className="mt-2 space-y-1.5 text-xs text-foreground">
            {studentChanges.map((line) => (
              <li key={line} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2.5 text-[11px] text-muted-foreground">
            Cached scorecards and ranks refresh automatically right after
            switching back.
          </p>
        </div>

        {/* Optional Note */}
        <div className="mt-4 space-y-1">
          <Label htmlFor="switch-back-note" className="text-xs">
            Note for your team (optional)
          </Label>
          <Input
            id="switch-back-note"
            className="h-9 text-xs"
            placeholder="e.g., Restored SSC Equipercentile method"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        {/* Collapsible Technical Details (JSON diff) */}
        <details className="mt-3 rounded-lg border border-border bg-surface-muted/35 px-3 py-2 text-xs">
          <summary className="cursor-pointer font-medium text-muted-foreground hover:text-foreground">
            Technical Details ({rawDiff.length} raw field change
            {rawDiff.length === 1 ? "" : "s"})
          </summary>
          {rawDiff.length === 0 ? (
            <p className="mt-2 text-[11px] text-muted-foreground">
              No raw JSON field differences.
            </p>
          ) : (
            <div className="mt-2 max-h-40 space-y-1 overflow-auto font-mono text-[10px]">
              {rawDiff.map((row) => (
                <div
                  key={row.path}
                  className={cn(
                    "rounded px-2 py-1",
                    row.kind === "added"
                      ? "bg-success-soft text-success-foreground"
                      : row.kind === "removed"
                        ? "bg-danger-soft text-danger-foreground"
                        : "bg-warning-soft text-warning-foreground",
                  )}
                >
                  <span className="font-semibold">{row.path}:</span>{" "}
                  <span className="opacity-75">{row.before}</span> →{" "}
                  <span>{row.after}</span>
                </div>
              ))}
            </div>
          )}
        </details>

        <div className="mt-5 flex justify-end gap-2">
          <Button
            variant="outline"
            disabled={switching}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            loading={switching}
            loadingText="Switching..."
            tooltip={`Switch ${slotLabel} back to v${targetVersion.version} and refresh cached ranks`}
            onClick={() => onConfirm(note.trim())}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Confirm Switch Back
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
