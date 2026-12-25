"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  CopyPlus,
  Layers,
  Pencil,
  RotateCcw,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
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
  adminApi,
  type GlobalParserTemplateRow,
  type ParserVariantRow,
} from "@/lib/admin-api";
import { extractApiError } from "@/lib/http";
import { cn } from "@/lib/utils";
import { useParserSandboxStore } from "@/stores/parser-sandbox-store";

interface VariantManagerStripProps {
  examCycleId: string;
  canManage: boolean;
  onRefreshCycle: () => void;
}

export function VariantManagerStrip({
  examCycleId,
  canManage,
  onRefreshCycle,
}: VariantManagerStripProps) {
  const queryClient = useQueryClient();
  const loadProfile = useParserSandboxStore((s) => s.loadProfile);

  const [cloneOpen, setCloneOpen] = useState(false);
  const [selectedTpl, setSelectedTpl] =
    useState<GlobalParserTemplateRow | null>(null);
  const [variantKey, setVariantKey] = useState("");
  const [variantLabel, setVariantLabel] = useState("");

  const { data: variantsData } = useQuery({
    queryKey: ["admin", "parser", "variants", examCycleId],
    queryFn: () => adminApi.listParserVariants(examCycleId),
    enabled: Boolean(examCycleId),
  });

  const { data: templatesData } = useQuery({
    queryKey: ["admin", "parser", "global-templates"],
    queryFn: adminApi.listGlobalParserTemplates,
    enabled: cloneOpen,
  });

  const variants = variantsData?.variants ?? [];

  const invalidate = () => {
    void queryClient.invalidateQueries({
      queryKey: ["admin", "parser", "variants", examCycleId],
    });
    void queryClient.invalidateQueries({
      queryKey: ["admin", "parser", "versions", examCycleId],
    });
    onRefreshCycle();
  };

  const toggleMutation = useMutation({
    mutationFn: (v: ParserVariantRow) =>
      adminApi.updateParserVariant(v.id, { enabled: !v.enabled }),
    onSuccess: () => {
      toast.success("Variant routing state updated");
      invalidate();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const reorderMutation = useMutation({
    mutationFn: (orderedIds: string[]) =>
      adminApi.reorderParserVariants(examCycleId, orderedIds),
    onSuccess: () => {
      toast.success("Variant priority order updated");
      invalidate();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const rollbackMutation = useMutation({
    mutationFn: (v: ParserVariantRow) =>
      adminApi.rollbackParserVariant(
        examCycleId,
        v.variantKey,
        Math.max(1, v.version - 1),
      ),
    onSuccess: (res) => {
      toast.success(`Rolled back variant to v${res.profile.version}`);
      invalidate();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const cloneMutation = useMutation({
    mutationFn: () => {
      if (!selectedTpl) throw new Error("Choose a global template");
      return adminApi.cloneGlobalParserTemplate(selectedTpl.id, {
        examCycleId,
        variantKey: variantKey.trim().toLowerCase(),
        label: variantLabel.trim() || undefined,
        priority: (variants.length + 1) * 10,
      });
    },
    onSuccess: (res) => {
      toast.success(`Cloned variant "${res.variant.variantKey}"`);
      setCloneOpen(false);
      setSelectedTpl(null);
      setVariantKey("");
      setVariantLabel("");
      invalidate();
      loadProfile(res.profile.profileJson);
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const moveVariant = (index: number, dir: "up" | "down") => {
    const swapIdx = dir === "up" ? index - 1 : index + 1;
    if (swapIdx < 0 || swapIdx >= variants.length) return;
    const ids = variants.map((v) => v.id);
    const curr = ids[index];
    const other = ids[swapIdx];
    if (!curr || !other) return;
    ids[index] = other;
    ids[swapIdx] = curr;
    reorderMutation.mutate(ids);
  };

  if (!examCycleId) return null;

  return (
    <Card className="p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-accent" />
          <span className="text-xs font-semibold">
            Cycle Parser Variants ({variants.length})
          </span>
          <span className="text-[11px] text-muted-foreground">
            Scored by fingerprint, tie-broken by priority order with automatic
            fallback.
          </span>
        </div>

        {canManage && (
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 text-[11px]"
            onClick={() => setCloneOpen(true)}
          >
            <CopyPlus className="h-3.5 w-3.5" />
            Clone Global Template
          </Button>
        )}
      </div>

      {variants.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-3 py-2 text-[11px] text-muted-foreground">
          No routed variants registered yet. Clone a global template or publish
          a profile below.
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {variants.map((v, idx) => (
            <div
              key={v.id}
              className={cn(
                "flex flex-wrap items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors",
                v.enabled
                  ? "border-border bg-background"
                  : "border-dashed border-border bg-surface-muted/40 opacity-65",
              )}
            >
              <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                P{v.priority}
              </span>
              <span className="font-medium">{v.variantKey}</span>
              <Badge variant="info" className="font-mono text-[10px]">
                {v.strategyType}
              </Badge>
              <Badge variant="safe" className="text-[10px] tabular-nums">
                v{v.version}
              </Badge>

              <div className="flex items-center gap-0.5 pl-1">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 px-1.5 text-[10px]"
                  title="Edit variant in Visual Builder"
                  onClick={() => {
                    loadProfile(v.profileJson);
                    toast.success(
                      `Loaded variant "${v.variantKey}" into draft`,
                    );
                  }}
                >
                  <Pencil className="h-3 w-3" />
                </Button>

                {canManage && (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-1.5 text-[10px]"
                      onClick={() => toggleMutation.mutate(v)}
                    >
                      {v.enabled ? "Disable" : "Enable"}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 w-6 p-0"
                      disabled={idx === 0 || reorderMutation.isPending}
                      aria-label={`Move ${v.variantKey} up`}
                      onClick={() => moveVariant(idx, "up")}
                    >
                      <ArrowUp className="h-3 w-3" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 w-6 p-0"
                      disabled={
                        idx === variants.length - 1 || reorderMutation.isPending
                      }
                      aria-label={`Move ${v.variantKey} down`}
                      onClick={() => moveVariant(idx, "down")}
                    >
                      <ArrowDown className="h-3 w-3" />
                    </Button>
                    {v.version > 1 && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 w-6 p-0"
                        title={`Rollback ${v.variantKey} to v${v.version - 1}`}
                        onClick={() => rollbackMutation.mutate(v)}
                      >
                        <RotateCcw className="h-3 w-3" />
                      </Button>
                    )}
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={cloneOpen} onOpenChange={setCloneOpen}>
        <DialogContent className="max-w-lg">
          <DialogTitle>Clone Global Strategy Template</DialogTitle>
          <DialogDescription>
            Choose a starter blueprint across any of our 5 declarative parsing
            strategies to add as a routed variant for this exam cycle.
          </DialogDescription>

          <div className="mt-4 max-h-56 space-y-1.5 overflow-y-auto">
            {(templatesData?.templates ?? []).map((tpl) => {
              const active = selectedTpl?.id === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    setSelectedTpl(tpl);
                    if (!variantKey) {
                      setVariantKey(
                        tpl.variantKey
                          .replace(/[^a-z0-9_-]/gi, "_")
                          .toLowerCase()
                          .slice(0, 48),
                      );
                    }
                  }}
                  className={cn(
                    "flex w-full items-start justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors",
                    active
                      ? "border-blue-500 bg-blue-50/70 dark:bg-blue-950/40"
                      : "border-border hover:bg-surface-muted",
                  )}
                >
                  <div className="min-w-0">
                    <p className="font-mono font-semibold">{tpl.variantKey}</p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {tpl.notes ?? ""}
                    </p>
                  </div>
                  <Badge
                    variant="info"
                    className="shrink-0 font-mono text-[10px]"
                  >
                    {tpl.strategyType}
                  </Badge>
                </button>
              );
            })}
          </div>

          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="clone-var-key" className="text-xs">
                Variant Key (slug)
              </Label>
              <Input
                id="clone-var-key"
                className="h-8 font-mono text-xs"
                placeholder="e.g., eduquity_part_d"
                value={variantKey}
                onChange={(e) => setVariantKey(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="clone-var-label" className="text-xs">
                Display Label (optional)
              </Label>
              <Input
                id="clone-var-label"
                className="h-8 text-xs"
                placeholder="e.g., Eduquity Multi-Part"
                value={variantLabel}
                onChange={(e) => setVariantLabel(e.target.value)}
              />
            </div>
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCloneOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={
                !selectedTpl || !variantKey.trim() || cloneMutation.isPending
              }
              onClick={() => cloneMutation.mutate()}
            >
              {cloneMutation.isPending ? "Cloning..." : "Clone Variant"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
