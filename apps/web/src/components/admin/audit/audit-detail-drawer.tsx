"use client";

import { format, formatDistanceToNow } from "date-fns";
import {
  Bot,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Filter,
  Quote,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { DetailDrawer } from "@/components/admin/detail-drawer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { AuditLogRow } from "@/lib/admin-api";
import { cn } from "@/lib/utils";
import {
  computeJsonDiff,
  computeLineDiff,
  extractAuditReason,
  formatActionTitle,
  formatActorDisplay,
  getActionBadgeVariant,
  resolveTargetHref,
} from "./json-diff";

function copyText(label: string, value: string | null | undefined) {
  if (!value) return;
  void navigator.clipboard.writeText(value).then(() => {
    toast.success(`Copied ${label}`);
  });
}

export function AuditDetailDrawer({
  selected,
  selectedIndex,
  totalVisible,
  onClose,
  onPrev,
  onNext,
  onFilterByActor,
  onFilterByTarget,
  onFilterByRequestId,
}: {
  selected: AuditLogRow | null;
  selectedIndex: number;
  totalVisible: number;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onFilterByActor: (actorUserId: string) => void;
  onFilterByTarget: (targetType: string, targetId: string) => void;
  onFilterByRequestId: (requestId: string) => void;
}) {
  const [changedOnly, setChangedOnly] = useState(true);
  const [hideNoisy, setHideNoisy] = useState(true);

  // Keyboard navigation while drawer is open (j/k, ArrowDown/ArrowUp, Esc).
  useEffect(() => {
    if (!selected) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "ArrowDown" || e.key === "j") {
        if (selectedIndex < totalVisible - 1) {
          e.preventDefault();
          onNext();
        }
      } else if (e.key === "ArrowUp" || e.key === "k") {
        if (selectedIndex > 0) {
          e.preventDefault();
          onPrev();
        }
      } else if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selected, selectedIndex, totalVisible, onNext, onPrev, onClose]);

  const diffRows = useMemo(
    () =>
      selected ? computeJsonDiff(selected.beforeJson, selected.afterJson) : [],
    [selected],
  );
  const visibleDiffRows = useMemo(
    () =>
      diffRows.filter((d) => {
        if (changedOnly && d.kind === "unchanged") return false;
        if (hideNoisy && d.isNoisy) return false;
        return true;
      }),
    [diffRows, changedOnly, hideNoisy],
  );
  const meaningfulChangeCount = useMemo(
    () => diffRows.filter((d) => d.kind !== "unchanged" && !d.isNoisy).length,
    [diffRows],
  );
  const lineDiff = useMemo(
    () =>
      selected
        ? computeLineDiff(selected.beforeJson, selected.afterJson, hideNoisy)
        : [],
    [selected, hideNoisy],
  );

  const actor = selected ? formatActorDisplay(selected) : null;
  const reason = selected ? extractAuditReason(selected.afterJson) : null;
  const targetHref = selected
    ? resolveTargetHref(selected.targetType, selected.targetId, selected.action)
    : null;

  return (
    <DetailDrawer
      open={Boolean(selected)}
      onOpenChange={(open) => !open && onClose()}
      title={selected ? formatActionTitle(selected.action) : "Audit Entry"}
      description={
        selected && actor
          ? `${actor.label} · ${selected.targetType}:${selected.targetId}`
          : undefined
      }
      badge={
        selected ? (
          <Badge variant={getActionBadgeVariant(selected.action)}>
            {selected.actorRole}
          </Badge>
        ) : undefined
      }
      widthClassName="max-w-2xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="outline"
              disabled={selectedIndex <= 0}
              tooltip="Previous entry (k or ↑)"
              onClick={onPrev}
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={selectedIndex < 0 || selectedIndex >= totalVisible - 1}
              tooltip="Next entry (j or ↓)"
              onClick={onNext}
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </Button>
            <span className="ml-1 hidden text-[10.5px] text-muted-foreground sm:inline">
              Use <kbd className="rounded border border-border px-1">j</kbd>/
              <kbd className="rounded border border-border px-1">k</kbd> to step
            </span>
          </div>
          {selected && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                copyText("audit entry JSON", JSON.stringify(selected, null, 2))
              }
            >
              <Copy className="h-3.5 w-3.5" /> Copy Entry
            </Button>
          )}
        </div>
      }
    >
      {selected && actor && (
        <div className="space-y-4 text-xs">
          {/* Plain-English Summary Banner */}
          <div className="space-y-2.5 rounded-xl border border-border bg-surface-muted/40 p-3.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-0.5">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  {actor.isSystem && (
                    <Bot className="h-3.5 w-3.5 text-muted-foreground" />
                  )}
                  <span>{actor.label}</span>
                  <span className="font-normal text-muted-foreground">
                    performed
                  </span>
                  <span>{formatActionTitle(selected.action)}</span>
                </p>
                <p className="text-[11px] tabular-nums text-muted-foreground">
                  {format(
                    new Date(selected.createdAt),
                    "dd MMM yyyy, HH:mm:ss",
                  )}{" "}
                  ·{" "}
                  {formatDistanceToNow(new Date(selected.createdAt), {
                    addSuffix: true,
                  })}
                </p>
              </div>
              <Badge variant="info" className="tabular-nums">
                {meaningfulChangeCount} field
                {meaningfulChangeCount === 1 ? "" : "s"} changed
              </Badge>
            </div>

            {reason && (
              <div className="flex items-start gap-2 rounded-lg border border-border bg-background px-3 py-2 text-[11px] text-foreground">
                <Quote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
                <span>{reason}</span>
              </div>
            )}

            {/* 1-Click Pivot Chips */}
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                <Filter className="h-3 w-3" /> Pivot:
              </span>
              <button
                type="button"
                onClick={() => onFilterByActor(selected.actorUserId)}
                className="rounded-full border border-border bg-background px-2.5 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:border-accent-border hover:bg-accent-soft hover:text-accent-text"
              >
                All by this Actor
              </button>
              <button
                type="button"
                onClick={() =>
                  onFilterByTarget(selected.targetType, selected.targetId)
                }
                className="rounded-full border border-border bg-background px-2.5 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:border-accent-border hover:bg-accent-soft hover:text-accent-text"
              >
                All on this Target
              </button>
              {selected.requestId && (
                <button
                  type="button"
                  onClick={() =>
                    onFilterByRequestId(selected.requestId as string)
                  }
                  className="rounded-full border border-border bg-background px-2.5 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:border-accent-border hover:bg-accent-soft hover:text-accent-text"
                >
                  Same Request ID
                </button>
              )}
              {targetHref && (
                <Link
                  href={targetHref}
                  className="inline-flex items-center gap-1 rounded-full border border-accent-border bg-accent-soft px-2.5 py-0.5 text-[11px] font-medium text-accent-text hover:underline"
                >
                  Open Target
                  <ExternalLink className="h-2.5 w-2.5" />
                </Link>
              )}
            </div>
          </div>

          {/* Identifier Metadata */}
          <div className="grid gap-3 rounded-lg border border-border bg-background p-3 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between">
                <p className="text-[10px] uppercase text-muted-foreground">
                  Actor ID
                </p>
                <button
                  type="button"
                  onClick={() => copyText("Actor ID", selected.actorUserId)}
                  className="text-[10px] text-accent-text hover:underline"
                >
                  Copy
                </button>
              </div>
              <p className="mt-0.5 break-all font-mono text-[11px]">
                {selected.actorUserId}
              </p>
            </div>
            <div>
              <div className="flex items-center justify-between">
                <p className="text-[10px] uppercase text-muted-foreground">
                  Target ({selected.targetType})
                </p>
                <button
                  type="button"
                  onClick={() => copyText("Target ID", selected.targetId)}
                  className="text-[10px] text-accent-text hover:underline"
                >
                  Copy
                </button>
              </div>
              <p className="mt-0.5 break-all font-mono text-[11px]">
                {selected.targetId}
              </p>
            </div>
            <div className="sm:col-span-2">
              <div className="flex items-center justify-between">
                <p className="text-[10px] uppercase text-muted-foreground">
                  Request ID / IP
                </p>
                {selected.requestId && (
                  <button
                    type="button"
                    onClick={() => copyText("Request ID", selected.requestId)}
                    className="text-[10px] text-accent-text hover:underline"
                  >
                    Copy
                  </button>
                )}
              </div>
              <p className="mt-0.5 break-all font-mono text-[11px]">
                {selected.requestId ?? "—"}
                {selected.ipAddress ? ` · ${selected.ipAddress}` : ""}
              </p>
            </div>
          </div>

          {/* Diff Tabs */}
          <Tabs defaultValue="diff" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <TabsList className="h-8">
                <TabsTrigger value="diff" className="text-xs">
                  Field Diff ({visibleDiffRows.length})
                </TabsTrigger>
                <TabsTrigger value="line" className="text-xs">
                  JSON Diff
                </TabsTrigger>
                <TabsTrigger value="raw" className="text-xs">
                  Raw JSON
                </TabsTrigger>
              </TabsList>

              <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={changedOnly}
                    onChange={(e) => setChangedOnly(e.target.checked)}
                    className="accent-accent"
                  />
                  Changed only
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={hideNoisy}
                    onChange={(e) => setHideNoisy(e.target.checked)}
                    className="accent-accent"
                  />
                  Hide noisy metadata
                </label>
              </div>
            </div>

            <TabsContent value="diff" className="mt-0 space-y-1.5">
              {visibleDiffRows.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
                  No field differences visible with current toggles.
                </div>
              ) : (
                <div className="divide-y divide-border/70 overflow-hidden rounded-lg border border-border">
                  {visibleDiffRows.map((d) => (
                    <div
                      key={d.path}
                      className={cn(
                        "grid gap-1.5 px-3 py-2 text-[11px]",
                        d.kind === "added" && "bg-success-soft",
                        d.kind === "removed" && "bg-danger-soft",
                        d.kind === "changed" && "bg-warning-soft",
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
                        <div className="break-all rounded bg-background/85 px-2 py-1 font-mono text-[10px] text-muted-foreground">
                          <span className="mr-1 text-[9px] uppercase">
                            Before:
                          </span>
                          {d.before}
                        </div>
                        <div className="break-all rounded bg-background/85 px-2 py-1 font-mono text-[10px] text-foreground">
                          <span className="mr-1 text-[9px] uppercase text-muted-foreground">
                            After:
                          </span>
                          {d.after}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </TabsContent>

            <TabsContent value="line" className="mt-0">
              <div className="max-h-96 overflow-auto rounded-lg border border-border bg-background font-mono text-[11px]">
                {lineDiff.map((line, idx) => (
                  <div
                    // biome-ignore lint/suspicious/noArrayIndexKey: deterministic ordered diff output
                    key={idx}
                    className={cn(
                      "flex whitespace-pre-wrap break-all px-3 py-0.5",
                      line.kind === "added" &&
                        "bg-success-soft text-success-foreground",
                      line.kind === "removed" &&
                        "bg-danger-soft text-danger-foreground",
                      line.kind === "unchanged" && "text-muted-foreground",
                    )}
                  >
                    <span className="w-5 shrink-0 select-none font-bold">
                      {line.kind === "added"
                        ? "+"
                        : line.kind === "removed"
                          ? "-"
                          : " "}
                    </span>
                    <span className="min-w-0 flex-1">{line.text}</span>
                  </div>
                ))}
              </div>
            </TabsContent>

            <TabsContent value="raw" className="mt-0">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase text-muted-foreground">
                      Before
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          "Before JSON",
                          JSON.stringify(selected.beforeJson ?? null, null, 2),
                        )
                      }
                      className="text-[10px] text-accent-text hover:underline"
                    >
                      Copy
                    </button>
                  </div>
                  <pre className="max-h-96 overflow-auto rounded-lg border border-border bg-background p-3 font-mono text-[11px]">
                    {JSON.stringify(selected.beforeJson ?? null, null, 2)}
                  </pre>
                </div>
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase text-muted-foreground">
                      After
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          "After JSON",
                          JSON.stringify(selected.afterJson ?? null, null, 2),
                        )
                      }
                      className="text-[10px] text-accent-text hover:underline"
                    >
                      Copy
                    </button>
                  </div>
                  <pre className="max-h-96 overflow-auto rounded-lg border border-border bg-background p-3 font-mono text-[11px]">
                    {JSON.stringify(selected.afterJson ?? null, null, 2)}
                  </pre>
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </div>
      )}
    </DetailDrawer>
  );
}
