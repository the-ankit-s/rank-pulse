"use client";

import type { NormalizationFormulaSlot } from "@repo/shared";
import { format, formatDistanceToNow } from "date-fns";
import { GitCompareArrows, History, RotateCcw, Upload } from "lucide-react";
import { useMemo, useState } from "react";
import { DetailDrawer } from "@/components/admin/detail-drawer";
import {
  SLOT_DISPLAY,
  STRATEGY_DISPLAY,
} from "@/components/admin/normalization-studio/normalization-labels";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { NormalizationVersionRow } from "@/lib/admin-api";
import { cn, interactivePressClass } from "@/lib/utils";

export function VersionHistoryDrawer({
  open,
  onOpenChange,
  formulaSlot,
  allVersions,
  activeSlots,
  canPublish,
  onCompare,
  onLoadDraft,
  onSwitchBack,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  formulaSlot: NormalizationFormulaSlot;
  allVersions: NormalizationVersionRow[];
  activeSlots: Record<NormalizationFormulaSlot, string | null>;
  canPublish: boolean;
  onCompare: (target: NormalizationVersionRow) => void;
  onLoadDraft: (target: NormalizationVersionRow) => void;
  onSwitchBack: (target: NormalizationVersionRow) => void;
}) {
  const [scope, setScope] = useState<"slot" | "all">("slot");
  const slotMeta = SLOT_DISPLAY[formulaSlot];

  const hasMultipleSlots = useMemo(() => {
    const distinct = new Set(allVersions.map((v) => v.formulaSlot));
    return distinct.size > 1;
  }, [allVersions]);

  const rows = useMemo(() => {
    const filtered =
      scope === "slot"
        ? allVersions.filter((v) => v.formulaSlot === formulaSlot)
        : allVersions;
    return [...filtered].sort((a, b) => b.version - a.version);
  }, [allVersions, formulaSlot, scope]);

  return (
    <DetailDrawer
      open={open}
      onOpenChange={onOpenChange}
      title="Normalization Version History"
      description="Past versions are never deleted. Compare changes before switching back to any earlier version."
    >
      <div className="space-y-4">
        {hasMultipleSlots && (
          <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-muted/50 p-1 text-xs">
            <button
              type="button"
              onClick={() => setScope("slot")}
              className={cn(
                "flex-1 rounded-md px-2.5 py-1.5 font-medium",
                interactivePressClass,
                scope === "slot"
                  ? "bg-surface text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {slotMeta.name} (
              {allVersions.filter((v) => v.formulaSlot === formulaSlot).length})
            </button>
            <button
              type="button"
              onClick={() => setScope("all")}
              className={cn(
                "flex-1 rounded-md px-2.5 py-1.5 font-medium",
                interactivePressClass,
                scope === "all"
                  ? "bg-surface text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              All Slots ({allVersions.length})
            </button>
          </div>
        )}

        {rows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border py-12 text-center text-xs text-muted-foreground">
            <History className="mx-auto mb-2 h-5 w-5 opacity-60" />
            No saved versions yet for {slotMeta.name}.
          </div>
        ) : (
          <div className="space-y-2.5">
            {rows.map((v) => {
              const isLive = activeSlots[v.formulaSlot] === v.id;
              const label =
                v.displayLabel ??
                v.presetName ??
                STRATEGY_DISPLAY[v.strategyType].name;
              const createdDate = new Date(v.createdAt);
              return (
                <div
                  key={v.id}
                  className={cn(
                    "rounded-xl border p-3.5 text-xs transition-colors",
                    isLive
                      ? "border-success-border bg-success-soft/70 ring-1 ring-success/20"
                      : "border-border bg-surface",
                  )}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-bold text-foreground">
                          v{v.version}
                        </span>
                        <span className="truncate font-semibold text-foreground">
                          {label}
                        </span>
                        {isLive && (
                          <Badge variant="safe" className="text-[10px]">
                            Live Now
                          </Badge>
                        )}
                        {scope === "all" && (
                          <Badge variant="neutral" className="text-[10px]">
                            {SLOT_DISPLAY[v.formulaSlot].name}
                          </Badge>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {STRATEGY_DISPLAY[v.strategyType].name} ·{" "}
                        {format(createdDate, "dd MMM yyyy, HH:mm")} (
                        {formatDistanceToNow(createdDate, { addSuffix: true })})
                      </p>
                      {v.notes && (
                        <p className="mt-1.5 rounded-md border border-border/60 bg-background/70 px-2.5 py-1.5 text-[11px] text-foreground">
                          {v.notes}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    {!isLive && (
                      <Button
                        size="sm"
                        variant="ghost"
                        tooltip="View every field difference between this version and Live Now"
                        onClick={() => onCompare(v)}
                      >
                        <GitCompareArrows className="h-3.5 w-3.5" />
                        Compare vs Live
                      </Button>
                    )}
                    {v.config && (
                      <Button
                        size="sm"
                        variant="ghost"
                        tooltip="Copy this version's settings into your draft editor without going live"
                        onClick={() => onLoadDraft(v)}
                      >
                        <Upload className="h-3.5 w-3.5" />
                        Load as Draft
                      </Button>
                    )}
                    {canPublish && !isLive && (
                      <Button
                        size="sm"
                        variant="outline"
                        tooltip="Open diff confirmation modal before switching Live back to this version"
                        onClick={() => onSwitchBack(v)}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Switch Back
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </DetailDrawer>
  );
}
