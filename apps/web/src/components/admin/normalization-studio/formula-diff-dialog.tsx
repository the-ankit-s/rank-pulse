"use client";

import type { NormalizationFormulaConfig } from "@repo/shared";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { computeJsonDiff } from "@/components/admin/audit/json-diff";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn, interactivePressClass } from "@/lib/utils";

export function FormulaDiffDialog({
  open,
  onOpenChange,
  mode,
  slotLabel,
  activeLabel,
  targetLabel,
  activeConfig,
  draftConfig,
  publishNotes,
  onPublishNotesChange,
  onConfirmPublish,
  publishing,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "diff" | "publish" | "rollback";
  slotLabel: string;
  activeLabel: string;
  targetLabel?: string;
  activeConfig: NormalizationFormulaConfig | null;
  draftConfig: NormalizationFormulaConfig;
  publishNotes: string;
  onPublishNotesChange: (next: string) => void;
  onConfirmPublish: () => void;
  publishing: boolean;
}) {
  const [changedOnly, setChangedOnly] = useState(true);

  const diffRows = useMemo(
    () =>
      computeJsonDiff(
        activeConfig as unknown as Record<string, unknown> | null,
        draftConfig as unknown as Record<string, unknown>,
      ),
    [activeConfig, draftConfig],
  );
  const changedCount = diffRows.filter((d) => d.kind !== "unchanged").length;
  const visibleRows = changedOnly
    ? diffRows.filter((d) => d.kind !== "unchanged")
    : diffRows;

  const copyJson = (label: string, obj: unknown) => {
    void navigator.clipboard
      .writeText(JSON.stringify(obj, null, 2))
      .then(() => toast.success(`Copied ${label}`));
  };

  const rhsLabel =
    targetLabel ??
    (mode === "rollback"
      ? "Target"
      : (draftConfig.displayLabel ?? draftConfig.strategyType));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[88vh] max-w-4xl flex-col overflow-hidden p-0">
        <div className="shrink-0 border-b border-border px-6 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle>
              {mode === "publish"
                ? `Go Live — ${slotLabel}`
                : mode === "rollback"
                  ? `Confirm Switch Back — ${slotLabel}`
                  : `Compare vs Live — ${slotLabel}`}
            </DialogTitle>
            <Badge variant={changedCount > 0 ? "info" : "neutral"}>
              {changedCount} of {diffRows.length} field(s) changing
            </Badge>
          </div>
          <DialogDescription>
            {mode === "publish"
              ? `Replacing ${activeLabel} with "${rhsLabel}". Previous versions remain saved so you can switch back anytime.`
              : mode === "rollback"
                ? `Switching ${activeLabel} back to ${rhsLabel} immediately and refreshing cached scores. No versions are deleted.`
                : `Side-by-side changes between live ${activeLabel} and ${rhsLabel}.`}
          </DialogDescription>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          <Tabs defaultValue="visual" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <TabsList className="h-8">
                <TabsTrigger value="visual" className="text-xs">
                  Field Changes ({changedCount})
                </TabsTrigger>
                <TabsTrigger value="raw" className="text-xs">
                  Raw JSON
                </TabsTrigger>
              </TabsList>

              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground">
                <input
                  type="checkbox"
                  checked={changedOnly}
                  onChange={(e) => setChangedOnly(e.target.checked)}
                  className="accent-accent"
                />
                Changed fields only
              </label>
            </div>

            <TabsContent value="visual" className="mt-0 space-y-1.5">
              {visibleRows.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border py-10 text-center text-xs text-muted-foreground">
                  No differences between live {activeLabel} and {rhsLabel}.
                </div>
              ) : (
                <div className="divide-y divide-border/70 overflow-hidden rounded-lg border border-border">
                  {visibleRows.map((d) => (
                    <div
                      key={d.path}
                      className={cn(
                        "grid gap-1.5 px-3.5 py-2.5 text-[11px]",
                        d.kind === "added" && "bg-success-soft/75",
                        d.kind === "removed" && "bg-danger-soft/75",
                        d.kind === "changed" && "bg-warning-soft/70",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="break-all font-mono font-semibold text-foreground">
                          {d.path}
                        </span>
                        <Badge
                          variant={
                            d.kind === "added"
                              ? "safe"
                              : d.kind === "removed"
                                ? "reach"
                                : d.kind === "changed"
                                  ? "warning"
                                  : "neutral"
                          }
                          className="px-1.5 py-0 text-[9px] uppercase"
                        >
                          {d.kind}
                        </Badge>
                      </div>
                      <div className="grid gap-1.5 sm:grid-cols-2">
                        <div className="break-all rounded bg-background/80 px-2 py-1 font-mono text-[10px] text-muted-foreground">
                          <span className="mr-1 text-[9px] uppercase">
                            Live:
                          </span>
                          {d.before}
                        </div>
                        <div className="break-all rounded bg-background/80 px-2 py-1 font-mono text-[10px] text-foreground">
                          <span className="mr-1 text-[9px] text-muted-foreground uppercase">
                            {mode === "rollback" ? "Target:" : "New:"}
                          </span>
                          {d.after}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </TabsContent>

            <TabsContent value="raw" className="mt-0">
              <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-muted-foreground">
                      Live ({activeLabel})
                    </p>
                    {activeConfig && (
                      <button
                        type="button"
                        onClick={() => copyJson("Live JSON", activeConfig)}
                        className={cn(
                          "rounded px-1 text-[11px] text-accent hover:underline",
                          interactivePressClass,
                        )}
                      >
                        Copy
                      </button>
                    )}
                  </div>
                  <pre className="max-h-80 overflow-auto rounded-lg border border-border bg-surface-muted/40 p-3 font-mono text-[10px] leading-relaxed">
                    {activeConfig
                      ? JSON.stringify(activeConfig, null, 2)
                      : "(No active method set for this slot)"}
                  </pre>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-foreground">
                      {mode === "rollback" ? "Target" : "Draft"} ({rhsLabel})
                    </p>
                    <button
                      type="button"
                      onClick={() => copyJson("Target JSON", draftConfig)}
                      className={cn(
                        "rounded px-1 text-[11px] text-accent hover:underline",
                        interactivePressClass,
                      )}
                    >
                      Copy
                    </button>
                  </div>
                  <pre className="max-h-80 overflow-auto rounded-lg border border-accent-border bg-accent-soft/60 p-3 font-mono text-[10px] leading-relaxed">
                    {JSON.stringify(draftConfig, null, 2)}
                  </pre>
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </div>

        <div className="shrink-0 space-y-3 border-t border-border px-6 py-4">
          {mode === "publish" && (
            <div className="space-y-1">
              <Label htmlFor="norm-publish-notes" className="text-xs">
                Note for your team (optional)
              </Label>
              <Input
                id="norm-publish-notes"
                className="h-8 text-xs"
                placeholder="e.g. SSC June 2025 official notification update"
                value={publishNotes}
                onChange={(e) => onPublishNotesChange(e.target.value)}
              />
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {mode === "diff" ? "Close" : "Cancel"}
            </Button>
            {(mode === "publish" || mode === "rollback") && (
              <Button
                loading={publishing}
                loadingText={
                  mode === "rollback" ? "Switching..." : "Going Live..."
                }
                onClick={onConfirmPublish}
              >
                {mode === "rollback"
                  ? "Confirm Switch Back"
                  : "Confirm & Go Live"}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
