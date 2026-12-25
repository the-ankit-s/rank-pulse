"use client";

import type { CutoffLabel } from "@repo/shared";
import { ArrowDown, ArrowUp, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  evaluateCutoffLabel,
  SAMPLE_PREFERENCE_CATALOG,
} from "@/lib/sample-scorecard";
import { useDiagnosticsStore } from "@/stores/diagnostics-store";

const LABEL_BADGE_VARIANT: Record<CutoffLabel, BadgeVariant> = {
  SAFE: "safe",
  BORDERLINE: "borderline",
  REACH: "reach",
};

export function CutoffSimulator({
  candidateNormalizedMid,
}: {
  candidateNormalizedMid: string;
}) {
  const preferences = useDiagnosticsStore((s) => s.preferences);
  const movePreference = useDiagnosticsStore((s) => s.movePreference);
  const removePreference = useDiagnosticsStore((s) => s.removePreference);
  const addPreference = useDiagnosticsStore((s) => s.addPreference);
  const resetPreferences = useDiagnosticsStore((s) => s.resetPreferences);

  const available = SAMPLE_PREFERENCE_CATALOG.filter(
    (item) => !preferences.some((p) => p.id === item.id),
  );

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">
            Post-Preference / Zone Cutoff Simulator
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Compare projected normalized score{" "}
            <code className="font-mono text-foreground">
              {candidateNormalizedMid}
            </code>{" "}
            against historical cutoff bands (ephemeral{" "}
            <code className="text-foreground">immer</code> state).
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={resetPreferences}>
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </Button>
      </div>

      <ol className="mt-4 space-y-2">
        {preferences.map((pref, idx) => {
          const status = evaluateCutoffLabel(candidateNormalizedMid, pref);
          return (
            <li
              key={pref.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface-muted/30 p-3"
            >
              <div className="flex items-center gap-3">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-surface font-mono text-xs font-semibold">
                  {idx + 1}
                </span>
                <div>
                  <p className="text-sm font-medium">{pref.label}</p>
                  <p className="font-mono text-xs text-muted-foreground">
                    Band: {pref.cutoffLow} – {pref.cutoffHigh} &bull; Vacancies:{" "}
                    {pref.vacancies}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Badge variant={LABEL_BADGE_VARIANT[status]}>{status}</Badge>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0"
                  aria-label="Move preference up"
                  disabled={idx === 0}
                  onClick={() => movePreference(idx, "up")}
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0"
                  aria-label="Move preference down"
                  disabled={idx === preferences.length - 1}
                  onClick={() => movePreference(idx, "down")}
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0"
                  aria-label="Remove preference"
                  onClick={() => removePreference(pref.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </li>
          );
        })}
      </ol>

      {available.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Add post:</span>
          {available.map((item) => (
            <Button
              key={item.id}
              variant="outline"
              size="sm"
              onClick={() => addPreference(item)}
            >
              <Plus className="h-3.5 w-3.5" />
              {item.label}
            </Button>
          ))}
        </div>
      )}
    </Card>
  );
}
