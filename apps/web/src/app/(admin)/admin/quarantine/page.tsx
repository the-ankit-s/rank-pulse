"use client";

import type {
  QuarantineDecisionReasonCode,
  QuarantineDuplicateResolution,
} from "@repo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import {
  CheckCircle2,
  Eye,
  FileCode2,
  Link2,
  Loader2,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import {
  RequireAdminSection,
  useAdminContext,
} from "@/components/admin/admin-shell";
import {
  DISMISS_REASON_PRESETS,
  extractQuarantineDisplay,
  isQuarantineUnresolved,
  QUARANTINE_REASON_META,
  QUARANTINE_STATUS_META,
  type QuarantineReasonTab,
  type QuarantineStatusFilter,
} from "@/components/admin/quarantine/quarantine-labels";
import { QuarantineReviewDrawer } from "@/components/admin/quarantine/quarantine-review-drawer";
import { VirtualTable } from "@/components/admin/virtual-table";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { HelpTooltip } from "@/components/ui/help-tooltip";
import { Input } from "@/components/ui/input";
import { QueryErrorState } from "@/components/ui/query-error-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { adminApi, type QuarantineRow } from "@/lib/admin-api";
import { extractApiError } from "@/lib/http";
import { createOptimisticCachePatch } from "@/lib/optimistic";
import { cn } from "@/lib/utils";

const REASON_TABS: readonly QuarantineReasonTab[] = [
  "ALL",
  "PARSE",
  "DUPLICATE",
  "SUSPICIOUS",
] as const;

const STATUS_FILTERS: readonly QuarantineStatusFilter[] = [
  "PENDING",
  "RESOLVED",
  "ALL",
] as const;

const REASON_TAB_LABELS: Record<QuarantineReasonTab, string> = {
  ALL: "All",
  PARSE: "Could Not Read File",
  DUPLICATE: "Duplicate Roll No.",
  SUSPICIOUS: "Suspicious / Edited",
};

function QuarantineContent() {
  const { selectedCycleId, refetchOverview } = useAdminContext();
  const queryClient = useQueryClient();

  const [filters, setFilters] = useQueryStates({
    reason: parseAsStringLiteral(REASON_TABS).withDefault("ALL"),
    status: parseAsStringLiteral(STATUS_FILTERS).withDefault("PENDING"),
    q: parseAsString.withDefault(""),
  });

  const [inspectId, setInspectId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [dismissDialog, setDismissDialog] = useState<{
    mode: "single" | "bulk";
    row?: QuarantineRow;
    ids?: string[];
  } | null>(null);
  const [dismissCode, setDismissCode] = useState<QuarantineDecisionReasonCode>(
    "WRONG_FILE_UPLOADED",
  );
  const [dismissNote, setDismissNote] = useState("");

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin", "quarantine", selectedCycleId],
    queryFn: () => adminApi.listQuarantine(selectedCycleId),
    enabled: Boolean(selectedCycleId),
  });

  const allItems = data?.items ?? [];

  const prevCycleIdRef = useRef<string>(selectedCycleId);

  // Reset row selection and open drawer when switching exam cycles.
  useEffect(() => {
    if (prevCycleIdRef.current !== selectedCycleId) {
      prevCycleIdRef.current = selectedCycleId;
      setSelectedIds(new Set());
      setInspectId(null);
    }
  }, [selectedCycleId]);

  const statusFilteredItems = useMemo(() => {
    return allItems.filter((item) => {
      if (filters.status === "PENDING")
        return isQuarantineUnresolved(item.status);
      if (filters.status === "RESOLVED")
        return !isQuarantineUnresolved(item.status);
      return true;
    });
  }, [allItems, filters.status]);

  const reasonTabCounts = useMemo(() => {
    const counts: Record<QuarantineReasonTab, number> = {
      ALL: statusFilteredItems.length,
      PARSE: 0,
      DUPLICATE: 0,
      SUSPICIOUS: 0,
    };
    for (const item of statusFilteredItems) {
      const bucket = QUARANTINE_REASON_META[item.reason].bucket;
      counts[bucket] += 1;
    }
    return counts;
  }, [statusFilteredItems]);

  const enrichedRows = useMemo(() => {
    const query = filters.q.trim().toLowerCase();
    return statusFilteredItems
      .filter((item) => {
        if (filters.reason === "ALL") return true;
        return QUARANTINE_REASON_META[item.reason].bucket === filters.reason;
      })
      .map((row) => ({ row, info: extractQuarantineDisplay(row) }))
      .filter(({ row, info }) => {
        if (!query) return true;
        const haystack = [
          row.rollNumber ?? "",
          row.id,
          info.primaryTitle,
          info.secondaryMeta,
          info.fileName ?? "",
          info.issueSummary,
          ...info.profilePills,
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(query);
      });
  }, [statusFilteredItems, filters.reason, filters.q]);

  const inspectIndex = inspectId
    ? enrichedRows.findIndex((entry) => entry.row.id === inspectId)
    : -1;
  const activeInspectRow =
    inspectIndex >= 0
      ? (enrichedRows[inspectIndex]?.row ?? null)
      : (allItems.find((item) => item.id === inspectId) ?? null);

  const pendingTotal =
    (data?.counts.pending ?? 0) + (data?.counts.escalated ?? 0);
  const resolvedTotal = data?.counts.resolved ?? 0;

  const invalidateAll = () => {
    refetchOverview();
    void queryClient.invalidateQueries({
      queryKey: ["admin", "quarantine", selectedCycleId],
    });
  };

  const reviewMutation = useMutation({
    mutationFn: (payload: {
      id: string;
      action: "APPROVE" | "REJECT" | "DISMISS" | "ESCALATE";
      decisionReasonCode?: QuarantineDecisionReasonCode;
      duplicateResolution?: QuarantineDuplicateResolution;
      note?: string;
    }) =>
      adminApi.reviewQuarantine(payload.id, {
        action: payload.action,
        ...(payload.decisionReasonCode
          ? {
              decisionReason: {
                code: payload.decisionReasonCode,
                ...(payload.note ? { note: payload.note } : {}),
              },
            }
          : {}),
        ...(payload.duplicateResolution
          ? { duplicateResolution: payload.duplicateResolution }
          : {}),
        ...(payload.note ? { resolutionNote: payload.note } : {}),
      }),
    onMutate: async (vars) => {
      // Strictly never optimistic on APPROVE or duplicate replacement (invariant).
      if (vars.action === "APPROVE" || vars.duplicateResolution) {
        return { previous: undefined };
      }
      const key = ["admin", "quarantine", selectedCycleId] as const;
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<{
        examCycleId: string;
        items: QuarantineRow[];
        counts: Record<string, number>;
      }>(key);
      if (previous) {
        const nextStatus =
          vars.action === "DISMISS"
            ? "DISMISSED"
            : vars.action === "REJECT"
              ? "REJECTED"
              : "ESCALATED";
        queryClient.setQueryData(key, {
          ...previous,
          items: previous.items.map((item) =>
            item.id === vars.id ? { ...item, status: nextStatus } : item,
          ),
        });
      }
      return { previous };
    },
    onSuccess: (_res, vars) => {
      const label =
        vars.action === "ESCALATE"
          ? "Item escalated to engineering"
          : vars.action === "DISMISS"
            ? "Item dismissed"
            : vars.duplicateResolution === "KEEP_ORIGINAL"
              ? "Kept original scorecard"
              : vars.duplicateResolution === "REPLACE_WITH_NEW"
                ? "Replaced with new upload"
                : vars.action === "APPROVE"
                  ? "Scorecard approved & moved live"
                  : "Record rejected";
      toast.success(label);
      setDismissDialog(null);
      setDismissNote("");
      invalidateAll();
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(
          ["admin", "quarantine", selectedCycleId],
          ctx.previous,
        );
      }
      toast.error(extractApiError(err).message);
    },
  });

  const retryParseMutation = useMutation({
    mutationFn: (id: string) => adminApi.retryParseQuarantine(id),
    onSuccess: (res) => {
      if (res.isQuarantined) {
        toast.warning(
          `File read (${res.questionCount} Qs), but flagged again: ${res.quarantineReasons.join(", ")}`,
        );
      } else {
        toast.success(
          `Recovered ${res.candidateName} (${res.questionCount} Qs, score ${res.rawScore})`,
        );
      }
      invalidateAll();
    },
    onError: (err) => {
      toast.error(extractApiError(err).message);
      // Refetch so updated lastRetryError appears in the drawer diagnosis banner.
      void queryClient.invalidateQueries({
        queryKey: ["admin", "quarantine", selectedCycleId],
      });
    },
  });

  const bulkMutation = useMutation({
    mutationFn: (payload: {
      ids: string[];
      action: "DISMISS" | "RETRY_PARSE";
      decisionReasonCode?: QuarantineDecisionReasonCode;
      note?: string;
    }) =>
      adminApi.bulkQuarantineAction({
        ids: payload.ids,
        action: payload.action,
        ...(payload.decisionReasonCode
          ? {
              decisionReason: {
                code: payload.decisionReasonCode,
                ...(payload.note ? { note: payload.note } : {}),
              },
            }
          : {}),
        ...(payload.note ? { resolutionNote: payload.note } : {}),
      }),
    onMutate: async (vars) => {
      if (vars.action !== "DISMISS") return { previous: undefined };
      const helper = createOptimisticCachePatch<
        { examCycleId: string; items: QuarantineRow[]; counts: unknown },
        { ids: string[] }
      >({
        queryClient,
        queryKey: ["admin", "quarantine", selectedCycleId],
        patch: (old, { ids }) => {
          const set = new Set(ids);
          return {
            ...old,
            items: old.items.map((item) =>
              set.has(item.id) ? { ...item, status: "DISMISSED" } : item,
            ),
          };
        },
      });
      return helper.onMutate({ ids: vars.ids });
    },
    onSuccess: (res) => {
      const verb = res.action === "RETRY_PARSE" ? "retried" : "dismissed";
      if (res.failed.length === 0) {
        toast.success(
          `${res.succeeded.length} item${res.succeeded.length === 1 ? "" : "s"} ${verb} successfully`,
        );
      } else {
        toast.warning(
          `${res.succeeded.length} ${verb}, ${res.failed.length} could not be processed`,
        );
      }
      setSelectedIds(new Set());
      setDismissDialog(null);
      setDismissNote("");
      invalidateAll();
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous) {
        for (const [k, d] of ctx.previous) {
          queryClient.setQueryData(k, d);
        }
      }
      toast.error(extractApiError(err).message);
    },
  });

  const visibleIds = enrichedRows.map((e) => e.row.id);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
  const selectedRows = allItems.filter((r) => selectedIds.has(r.id));
  const retryableSelectedIds = selectedRows
    .filter((r) => Boolean(r.rawHtmlStorageKey) && !r.submissionId)
    .map((r) => r.id);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const id of visibleIds) next.delete(id);
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const id of visibleIds) next.add(id);
        return next;
      });
    }
  };

  return (
    <div className="space-y-4 pb-16">
      <AdminPageHeader
        title="Quarantine Review Queue"
        description="Review unreadable answer sheets, duplicate roll numbers, and suspicious uploads in plain English. Flagged records never affect live rankings until approved."
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={pendingTotal > 0 ? "warning" : "safe"}>
              {pendingTotal} Pending
            </Badge>
            {(data?.counts.escalated ?? 0) > 0 && (
              <Badge variant="borderline">
                {data?.counts.escalated} Escalated
              </Badge>
            )}
            <HelpTooltip content="Quarantined sheets stay strictly excluded from histograms, shift averages, normalization curves, and public leaderboards until explicitly approved." />
          </div>
        }
      />

      {/* Quick-Filter Reason Tabs + Status & Search Toolbar */}
      <Card className="sticky top-[3.5rem] z-10 space-y-3 p-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="tablist"
            aria-label="Filter quarantine items by reason"
          >
            {REASON_TABS.map((tab) => {
              const active = filters.reason === tab;
              const tabHint =
                tab === "ALL"
                  ? "Show every quarantined reason"
                  : tab === "PARSE"
                    ? "Unreadable or truncated response-sheet HTML captures"
                    : tab === "DUPLICATE"
                      ? "Conflicting payloads for an already-submitted roll number"
                      : "Edited HTML checksums or impossible score spikes";
              return (
                <ActionTooltip key={tab} content={tabHint}>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => void setFilters({ reason: tab })}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors",
                      active
                        ? "border-primary bg-primary text-primary-foreground shadow-xs"
                        : "border-border bg-surface text-foreground hover:bg-surface-muted",
                    )}
                  >
                    <span>{REASON_TAB_LABELS[tab]}</span>
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.2 text-[10px] font-semibold tabular-nums",
                        active
                          ? "bg-primary-foreground/20 text-primary-foreground"
                          : "bg-surface-muted text-muted-foreground",
                      )}
                    >
                      {reasonTabCounts[tab]}
                    </span>
                  </button>
                </ActionTooltip>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={filters.q}
                onChange={(e) => void setFilters({ q: e.target.value })}
                placeholder="Search roll no., name, or file..."
                className="h-8 w-56 pl-8 pr-7 text-xs"
                aria-label="Search quarantine records"
              />
              {filters.q && (
                <button
                  type="button"
                  onClick={() => void setFilters({ q: "" })}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <Select
              value={filters.status}
              onValueChange={(v) =>
                void setFilters({ status: v as QuarantineStatusFilter })
              }
            >
              <SelectTrigger
                className="h-8 w-36 text-xs"
                aria-label="Filter by status"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="PENDING">
                  Pending ({pendingTotal})
                </SelectItem>
                <SelectItem value="RESOLVED">
                  Resolved ({resolvedTotal})
                </SelectItem>
                <SelectItem value="ALL">
                  All ({data?.counts.total ?? 0})
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
          <label className="inline-flex cursor-pointer items-center gap-2 select-none">
            <input
              type="checkbox"
              checked={allVisibleSelected}
              disabled={visibleIds.length === 0}
              onChange={toggleSelectAll}
              className="h-3.5 w-3.5 rounded border-border accent-primary"
            />
            <span>
              {allVisibleSelected && visibleIds.length > 0
                ? `All ${visibleIds.length} visible selected`
                : "Select all visible"}
            </span>
          </label>
          <span className="tabular-nums">
            Showing {enrichedRows.length} item
            {enrichedRows.length === 1 ? "" : "s"}
          </span>
        </div>
      </Card>

      {/* Main Queue Table */}
      {isLoading ? (
        <Card className="flex h-64 items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          Loading quarantine queue...
        </Card>
      ) : enrichedRows.length === 0 &&
        filters.status === "PENDING" &&
        resolvedTotal > 0 ? (
        <Card className="flex h-56 flex-col items-center justify-center gap-2 text-center">
          <CheckCircle2 className="h-8 w-8 text-success" />
          <p className="text-sm font-semibold">
            All caught up — no pending items
          </p>
          <p className="text-xs text-muted-foreground">
            {resolvedTotal} resolved item{resolvedTotal === 1 ? "" : "s"} exist
            for this exam cycle.
          </p>
          <Button
            size="sm"
            variant="outline"
            className="mt-1"
            onClick={() => void setFilters({ status: "ALL", reason: "ALL" })}
          >
            View all resolved items
          </Button>
        </Card>
      ) : isError ? (
        <QueryErrorState
          variant="card"
          title="Could not load quarantine items"
          error={error}
          isRetrying={isFetching}
          onRetry={() => void refetch()}
        />
      ) : (
        <VirtualTable
          rows={enrichedRows}
          getRowKey={(entry) => entry.row.id}
          ariaLabel="Quarantine review queue"
          estimateSize={66}
          heightClassName="h-[calc(100vh-22rem)] min-h-[24rem]"
          emptyMessage="No quarantine records match your current filters."
          onRowClick={(entry) => setInspectId(entry.row.id)}
          rowClassName={(entry) =>
            selectedIds.has(entry.row.id)
              ? "bg-primary/5 dark:bg-primary/10"
              : undefined
          }
          columns={[
            {
              key: "select",
              header: "",
              width: "36px",
              render: ({ row }) => (
                <input
                  type="checkbox"
                  checked={selectedIds.has(row.id)}
                  onChange={() => toggleSelect(row.id)}
                  aria-label={`Select record ${row.rollNumber ?? row.id}`}
                  className="h-3.5 w-3.5 rounded border-border accent-primary"
                />
              ),
            },
            {
              key: "student",
              header: "Student / File",
              width: "minmax(200px, 1.35fr)",
              render: ({ info }) => (
                <div className="min-w-0 space-y-0.5 py-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate font-medium text-foreground">
                      {info.primaryTitle}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                      {info.sourceType === "URL" ? (
                        <Link2 className="h-2.5 w-2.5" />
                      ) : (
                        <FileCode2 className="h-2.5 w-2.5" />
                      )}
                      {info.sourceLabel}
                    </span>
                  </div>
                  <p className="truncate font-mono text-[11px] text-muted-foreground">
                    {info.secondaryMeta}
                  </p>
                </div>
              ),
            },
            {
              key: "profile",
              header: "Profile",
              width: "minmax(145px, 1fr)",
              render: ({ info }) =>
                info.profilePills.length > 0 ? (
                  <div className="flex flex-wrap gap-1 overflow-hidden">
                    {info.profilePills.slice(0, 4).map((pill) => (
                      <span
                        key={pill}
                        className="rounded-md bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium text-foreground"
                      >
                        {pill}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="text-muted-foreground">—</span>
                ),
            },
            {
              key: "issue",
              header: "Issue Summary",
              width: "minmax(215px, 1.5fr)",
              render: ({ row, info }) => {
                const reasonMeta = QUARANTINE_REASON_META[row.reason];
                return (
                  <div className="min-w-0 space-y-1 py-1">
                    <Badge
                      variant={reasonMeta.badgeVariant}
                      className="text-[10px]"
                    >
                      {reasonMeta.label}
                    </Badge>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {info.issueSummary}
                    </p>
                  </div>
                );
              },
            },
            {
              key: "status",
              header: "Status",
              width: "100px",
              render: ({ row }) => {
                const st = QUARANTINE_STATUS_META[row.status];
                return <Badge variant={st.badgeVariant}>{st.label}</Badge>;
              },
            },
            {
              key: "created",
              header: "Flagged",
              width: "115px",
              render: ({ row }) => (
                <div
                  className="space-y-0.5 tabular-nums"
                  title={format(
                    new Date(row.createdAt),
                    "dd MMM yyyy, HH:mm:ss",
                  )}
                >
                  <p className="text-[11px] font-medium text-foreground">
                    {formatDistanceToNow(new Date(row.createdAt), {
                      addSuffix: true,
                    })}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    {format(new Date(row.createdAt), "dd MMM, HH:mm")}
                  </p>
                </div>
              ),
            },
            {
              key: "actions",
              header: "Actions",
              width: "205px",
              align: "right",
              render: ({ row, info }) => (
                <div className="flex justify-end gap-1">
                  <Button
                    size="sm"
                    variant="default"
                    onClick={() => setInspectId(row.id)}
                  >
                    <Eye className="h-3 w-3" />
                    Review
                  </Button>
                  {row.rawHtmlStorageKey && !row.submissionId && (
                    <Button
                      size="sm"
                      variant="outline"
                      title="Retry reading file with current active parser"
                      aria-label="Retry reading file"
                      disabled={retryParseMutation.isPending}
                      onClick={() => retryParseMutation.mutate(row.id)}
                    >
                      <RefreshCw className="h-3 w-3" />
                      Retry
                    </Button>
                  )}
                  {info.isUnresolved && (
                    <Button
                      size="sm"
                      variant="ghost"
                      title="Dismiss item"
                      aria-label="Dismiss item"
                      onClick={() => {
                        setDismissCode("WRONG_FILE_UPLOADED");
                        setDismissNote("");
                        setDismissDialog({ mode: "single", row });
                      }}
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}

      {/* Floating Bulk Action Bar */}
      {selectedIds.size > 0 && (
        <div className="fixed right-6 bottom-5 z-40 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface px-4 py-2.5 shadow-xl">
          <span className="text-xs font-semibold tabular-nums">
            {selectedIds.size} selected
          </span>
          <div className="h-4 w-px bg-border" />
          <Button
            size="sm"
            variant="outline"
            disabled={
              retryableSelectedIds.length === 0 || bulkMutation.isPending
            }
            onClick={() =>
              bulkMutation.mutate({
                ids: retryableSelectedIds,
                action: "RETRY_PARSE",
              })
            }
          >
            {bulkMutation.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            Retry Selected ({retryableSelectedIds.length})
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={bulkMutation.isPending}
            onClick={() => {
              setDismissCode("WRONG_FILE_UPLOADED");
              setDismissNote("");
              setDismissDialog({
                mode: "bulk",
                ids: [...selectedIds],
              });
            }}
          >
            <X className="h-3.5 w-3.5" />
            Dismiss Selected
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setSelectedIds(new Set())}
          >
            Clear
          </Button>
        </div>
      )}

      {/* Guided Non-Technical Review Drawer */}
      <QuarantineReviewDrawer
        row={activeInspectRow}
        open={Boolean(activeInspectRow)}
        onOpenChange={(open) => {
          if (!open) setInspectId(null);
        }}
        hasPrev={inspectIndex > 0}
        hasNext={inspectIndex >= 0 && inspectIndex < enrichedRows.length - 1}
        onPrev={() => {
          if (inspectIndex > 0) {
            setInspectId(enrichedRows[inspectIndex - 1]?.row.id ?? null);
          }
        }}
        onNext={() => {
          if (inspectIndex >= 0 && inspectIndex < enrichedRows.length - 1) {
            setInspectId(enrichedRows[inspectIndex + 1]?.row.id ?? null);
          }
        }}
        positionLabel={
          inspectIndex >= 0
            ? `${inspectIndex + 1} of ${enrichedRows.length}`
            : null
        }
        retrying={retryParseMutation.isPending}
        submitting={reviewMutation.isPending}
        onRetryParse={(row) => retryParseMutation.mutate(row.id)}
        onDecision={({
          row,
          action,
          decisionReasonCode,
          duplicateResolution,
          note,
        }) =>
          reviewMutation.mutate({
            id: row.id,
            action,
            decisionReasonCode,
            duplicateResolution,
            note,
          })
        }
      />

      {/* Quick Dismiss Reason Dialog (Single & Bulk) */}
      <Dialog
        open={Boolean(dismissDialog)}
        onOpenChange={(open) => !open && setDismissDialog(null)}
      >
        <DialogContent>
          <DialogTitle>
            {dismissDialog?.mode === "bulk"
              ? `Dismiss ${dismissDialog.ids?.length ?? 0} selected items?`
              : "Dismiss Quarantine Item"}
          </DialogTitle>
          <DialogDescription>
            Choose a quick reason for the audit log. Dismissed records stay
            excluded from live rankings.
          </DialogDescription>
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap gap-2">
              {DISMISS_REASON_PRESETS.map((preset) => (
                <button
                  key={preset.code}
                  type="button"
                  onClick={() => setDismissCode(preset.code)}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                    dismissCode === preset.code
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-surface text-foreground hover:bg-surface-muted",
                  )}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <Textarea
              placeholder="Optional note for the audit log..."
              value={dismissNote}
              onChange={(e) => setDismissNote(e.target.value)}
            />
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDismissDialog(null)}>
              Cancel
            </Button>
            <Button
              disabled={reviewMutation.isPending || bulkMutation.isPending}
              onClick={() => {
                if (!dismissDialog) return;
                if (dismissDialog.mode === "bulk" && dismissDialog.ids) {
                  bulkMutation.mutate({
                    ids: dismissDialog.ids,
                    action: "DISMISS",
                    decisionReasonCode: dismissCode,
                    note: dismissNote.trim() || undefined,
                  });
                } else if (dismissDialog.row) {
                  reviewMutation.mutate({
                    id: dismissDialog.row.id,
                    action: "DISMISS",
                    decisionReasonCode: dismissCode,
                    note: dismissNote.trim() || undefined,
                  });
                }
              }}
            >
              Confirm Dismiss
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function AdminQuarantinePage() {
  return (
    <RequireAdminSection section="quarantine">
      <Suspense
        fallback={
          <Card className="flex h-64 items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            Loading quarantine queue...
          </Card>
        }
      >
        <QuarantineContent />
      </Suspense>
    </RequireAdminSection>
  );
}
