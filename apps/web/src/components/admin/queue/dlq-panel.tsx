"use client";

import type {
  DeadLetterJobRow,
  DeadLetterListResponse,
  DlqFailureCategory,
  DlqStatusFilter,
} from "@repo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import {
  CheckCheck,
  Eye,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DetailDrawer } from "@/components/admin/detail-drawer";
import { maskSheetUrl } from "@/components/admin/queue/queue-labels";
import {
  type VirtualColumn,
  VirtualTable,
} from "@/components/admin/virtual-table";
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
import { QueryErrorState } from "@/components/ui/query-error-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { adminApi } from "@/lib/admin-api";
import { extractApiError } from "@/lib/http";
import { createOptimisticCachePatch } from "@/lib/optimistic";
import { cn, interactivePressClass } from "@/lib/utils";

const CATEGORY_LABELS: Record<DlqFailureCategory, string> = {
  MAX_RETRIES_EXHAUSTED: "Retries Exhausted",
  NON_TRANSIENT_SSRF: "Blocked URL / SSRF",
  ADMIN_CANCELLED: "Cancelled by Admin",
  PARSE_INVARIANT: "Incomplete / Parse",
  UNEXPECTED_WORKER_ERROR: "Worker Error",
};

const DLQ_STATUS_TABS: Array<{ key: DlqStatusFilter; label: string }> = [
  { key: "OPEN", label: "Open" },
  { key: "REPLAYED", label: "Replayed" },
  { key: "ACKNOWLEDGED", label: "Acknowledged" },
  { key: "DISCARDED", label: "Discarded" },
  { key: "ALL", label: "All" },
];

export function DeadLetterQueuePanel({
  examCycleId,
  canDiscard,
  onMutated,
}: {
  examCycleId: string;
  canDiscard: boolean;
  onMutated?: () => void;
}) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<DlqStatusFilter>("OPEN");
  const [category, setCategory] = useState<"ALL" | DlqFailureCategory>("ALL");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [detailRow, setDetailRow] = useState<DeadLetterJobRow | null>(null);
  const [discardTarget, setDiscardTarget] = useState<DeadLetterJobRow | null>(
    null,
  );
  const [discardReason, setDiscardReason] = useState("");

  const queryKey = [
    "admin",
    "fetch-queue",
    "dlq",
    examCycleId,
    status,
    category,
    search,
  ] as const;

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey,
    queryFn: () =>
      adminApi.listDlqJobs({
        examCycleId: examCycleId || "all",
        status,
        failureCategory: category,
        q: search.trim() || undefined,
        limit: 100,
      }),
    refetchInterval: 15_000,
  });

  const rows = data?.jobs ?? [];
  const counts = data?.counts ?? {
    OPEN: 0,
    REPLAYED: 0,
    ACKNOWLEDGED: 0,
    DISCARDED: 0,
  };

  const replayMutation = useMutation({
    mutationFn: (dlqId: string) => adminApi.replayDlqJob(dlqId),
    ...createOptimisticCachePatch<DeadLetterListResponse, string>({
      queryClient,
      queryKey: ["admin", "fetch-queue", "dlq"],
      errorPrefix: "Replay failed",
      invalidateKeys: [
        ["admin", "fetch-queue"],
        ["admin", "overview"],
      ],
      patch: (old, dlqId) => ({
        ...old,
        jobs: old.jobs.map((j) =>
          j.id === dlqId ? { ...j, status: "REPLAYED" } : j,
        ),
        counts: {
          ...old.counts,
          OPEN: Math.max(0, old.counts.OPEN - 1),
          REPLAYED: old.counts.REPLAYED + 1,
        },
      }),
    }),
    onSuccess: () => {
      toast.success("Job re-queued (cached sections preserved)");
      onMutated?.();
    },
  });

  const acknowledgeMutation = useMutation({
    mutationFn: (dlqId: string) => adminApi.acknowledgeDlqJob(dlqId),
    ...createOptimisticCachePatch<DeadLetterListResponse, string>({
      queryClient,
      queryKey: ["admin", "fetch-queue", "dlq"],
      errorPrefix: "Acknowledge failed",
      invalidateKeys: [
        ["admin", "fetch-queue"],
        ["admin", "overview"],
      ],
      patch: (old, dlqId) => ({
        ...old,
        jobs: old.jobs.map((j) =>
          j.id === dlqId ? { ...j, status: "ACKNOWLEDGED" } : j,
        ),
        counts: {
          ...old.counts,
          OPEN: Math.max(0, old.counts.OPEN - 1),
          ACKNOWLEDGED: old.counts.ACKNOWLEDGED + 1,
        },
      }),
    }),
    onSuccess: () => {
      toast.success("Marked acknowledged (auto-purged after 30 days)");
      onMutated?.();
    },
  });

  const discardMutation = useMutation({
    mutationFn: (vars: { dlqId: string; reason: string }) =>
      adminApi.discardDlqJob(vars.dlqId, vars.reason),
    ...createOptimisticCachePatch<
      DeadLetterListResponse,
      { dlqId: string; reason: string }
    >({
      queryClient,
      queryKey: ["admin", "fetch-queue", "dlq"],
      errorPrefix: "Discard failed",
      invalidateKeys: [
        ["admin", "fetch-queue"],
        ["admin", "overview"],
      ],
      patch: (old, { dlqId }) => ({
        ...old,
        jobs: old.jobs.map((j) =>
          j.id === dlqId ? { ...j, status: "DISCARDED" } : j,
        ),
        counts: {
          ...old.counts,
          OPEN: Math.max(0, old.counts.OPEN - 1),
          DISCARDED: old.counts.DISCARDED + 1,
        },
      }),
    }),
    onSuccess: () => {
      toast.success("DLQ entry discarded (auto-purged after 30 days)");
      setDiscardTarget(null);
      setDiscardReason("");
      onMutated?.();
    },
  });

  const bulkReplayMutation = useMutation({
    mutationFn: (dlqIds: string[]) => adminApi.bulkReplayDlqJobs({ dlqIds }),
    onSuccess: (res) => {
      setSelectedIds(new Set());
      toast.success(`Replayed ${res.replayedCount} job(s) back into queue`);
      void queryClient.invalidateQueries({
        queryKey: ["admin", "fetch-queue"],
      });
      void queryClient.invalidateQueries({ queryKey: ["admin", "overview"] });
      onMutated?.();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const columns: VirtualColumn<DeadLetterJobRow>[] = useMemo(
    () => [
      {
        key: "select",
        header: "",
        width: "40px",
        render: (row) => (
          <input
            type="checkbox"
            aria-label={`Select DLQ ${row.id.slice(0, 8)}`}
            disabled={row.status !== "OPEN" && row.status !== "ACKNOWLEDGED"}
            checked={selectedIds.has(row.id)}
            onChange={(e) => {
              setSelectedIds((prev) => {
                const next = new Set(prev);
                if (e.target.checked) next.add(row.id);
                else next.delete(row.id);
                return next;
              });
            }}
            className="accent-accent"
          />
        ),
      },
      {
        key: "job",
        header: "Failed Sheet & Host",
        width: "1.4fr",
        render: (row) => (
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-xs font-semibold text-foreground">
                {row.targetHost}
              </span>
              <Badge variant="reach" className="text-[10px]">
                {CATEGORY_LABELS[row.failureCategory]}
              </Badge>
              {row.loadedParts > 0 && (
                <Badge variant="info" className="text-[10px]">
                  {row.loadedParts}/{row.totalParts ?? "?"} cached
                </Badge>
              )}
            </div>
            <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
              {maskSheetUrl(row.canonicalUrl)}
            </p>
          </div>
        ),
      },
      {
        key: "error",
        header: "Error Detail",
        width: "1.2fr",
        render: (row) => (
          <div className="min-w-0">
            <p className="truncate text-[11px] font-medium text-foreground">
              {row.lastErrorCode ?? "UNKNOWN"}
            </p>
            <p className="truncate text-[10px] text-muted-foreground">
              {row.lastError ?? "No message recorded"}
            </p>
          </div>
        ),
      },
      {
        key: "meta",
        header: "Waiters / Age",
        width: "130px",
        render: (row) => (
          <div className="text-[11px] tabular-nums">
            <p className="font-medium text-foreground">
              {row.waiterCount} waiter{row.waiterCount === 1 ? "" : "s"}
            </p>
            <p className="text-[10px] text-muted-foreground">
              {formatDistanceToNow(new Date(row.createdAt), {
                addSuffix: true,
              })}
            </p>
          </div>
        ),
      },
      {
        key: "actions",
        header: "Actions",
        width: "240px",
        align: "right",
        render: (row) => (
          <div className="flex items-center justify-end gap-1">
            <Button
              size="sm"
              variant="ghost"
              tooltip="Inspect frozen checkpoint & waiters"
              onClick={() => setDetailRow(row)}
            >
              <Eye className="h-3.5 w-3.5" />
            </Button>
            {(row.status === "OPEN" || row.status === "ACKNOWLEDGED") && (
              <Button
                size="sm"
                variant="outline"
                loading={
                  replayMutation.isPending &&
                  replayMutation.variables === row.id
                }
                tooltip="Re-queue this sheet while preserving cached HTML sections"
                onClick={() => replayMutation.mutate(row.id)}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Replay
              </Button>
            )}
            {row.status === "OPEN" && (
              <Button
                size="sm"
                variant="ghost"
                tooltip="Mark reviewed (auto-purged after 30 days)"
                onClick={() => acknowledgeMutation.mutate(row.id)}
              >
                <CheckCheck className="h-3.5 w-3.5" />
              </Button>
            )}
            {canDiscard && row.status === "OPEN" && (
              <Button
                size="sm"
                variant="ghost"
                className="text-danger hover:bg-danger-soft"
                tooltip="Discard with required reason (auto-purged after 30 days)"
                onClick={() => {
                  setDiscardTarget(row);
                  setDiscardReason("");
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        ),
      },
    ],
    [acknowledgeMutation, canDiscard, replayMutation, selectedIds],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-xs">
        <div className="flex items-center gap-2 text-muted-foreground">
          <ShieldAlert className="h-4 w-4 shrink-0 text-warning" />
          <span>
            Terminal failed jobs are archived here with frozen section
            checkpoints. <strong>Open</strong> rows never expire;{" "}
            <strong>Acknowledged</strong> &amp; <strong>Discarded</strong> rows
            auto-purge after 30 days.
          </span>
        </div>
        {selectedIds.size > 0 && (
          <Button
            size="sm"
            loading={bulkReplayMutation.isPending}
            loadingText="Replaying..."
            tooltip="Replay up to 200 selected DLQ entries back into the fetch queue"
            onClick={() => bulkReplayMutation.mutate([...selectedIds])}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Replay Selected ({selectedIds.size})
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1 rounded-lg border border-border bg-surface p-1">
          {DLQ_STATUS_TABS.map((t) => {
            const count =
              t.key === "ALL"
                ? counts.OPEN +
                  counts.REPLAYED +
                  counts.ACKNOWLEDGED +
                  counts.DISCARDED
                : counts[t.key];
            const active = status === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setStatus(t.key);
                  setSelectedIds(new Set());
                }}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium",
                  interactivePressClass,
                  active
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:bg-surface-muted hover:text-foreground",
                )}
              >
                {t.label} ({count})
              </button>
            );
          })}
        </div>

        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search host, error code, or DLQ ID..."
            className="h-8 pl-8 text-xs"
          />
        </div>

        <Select
          value={category}
          onValueChange={(v) => setCategory(v as "ALL" | DlqFailureCategory)}
        >
          <SelectTrigger className="h-8 w-48 text-xs">
            <SelectValue placeholder="All failure types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All failure types</SelectItem>
            {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
              <SelectItem key={k} value={k}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isError && (
        <QueryErrorState
          variant="card"
          title="Could not load Dead-Letter Queue"
          error={error}
          isRetrying={isFetching}
          onRetry={() => void refetch()}
        />
      )}

      {!isError && (
        <VirtualTable
          rows={rows}
          columns={columns}
          getRowKey={(r) => r.id}
          ariaLabel="Dead-letter queue jobs"
          heightClassName="h-[28rem]"
          emptyMessage={
            isLoading
              ? "Loading Dead-Letter Queue..."
              : "No dead-letter jobs match this filter."
          }
        />
      )}

      <DetailDrawer
        open={Boolean(detailRow)}
        onOpenChange={(open) => !open && setDetailRow(null)}
        title="Dead-Letter Job Snapshot"
        description={
          detailRow ? CATEGORY_LABELS[detailRow.failureCategory] : undefined
        }
      >
        {detailRow && (
          <div className="space-y-4 text-xs">
            <div className="grid gap-2 rounded-xl border border-border bg-surface-muted/40 p-3 sm:grid-cols-2">
              <div>
                <p className="text-[10px] text-muted-foreground">Status</p>
                <p className="font-semibold">{detailRow.status}</p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground">Host</p>
                <p className="font-mono font-semibold">
                  {detailRow.targetHost}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground">
                  Attempts / Rounds
                </p>
                <p className="tabular-nums">
                  {detailRow.attemptCount} attempts · {detailRow.requeueRound}{" "}
                  requeue rounds
                </p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground">
                  Cached Checkpoint
                </p>
                <p className="tabular-nums">
                  {detailRow.loadedParts}/{detailRow.totalParts ?? "?"} parts
                  {detailRow.hasRawHtmlCheckpoint ? " · HTML saved" : ""}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-[10px] text-muted-foreground">Archived At</p>
                <p>
                  {format(
                    new Date(detailRow.createdAt),
                    "dd MMM yyyy, HH:mm:ss",
                  )}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-danger-border bg-danger-soft p-3 text-danger-foreground">
              <p className="font-mono text-[11px] font-semibold">
                {detailRow.lastErrorCode ?? "UNKNOWN"}
              </p>
              <p className="mt-1 break-words text-[11px]">
                {detailRow.lastError ?? "No error text recorded."}
              </p>
            </div>

            {detailRow.resolutionNote && (
              <div className="rounded-xl border border-border bg-surface p-3">
                <p className="text-[10px] text-muted-foreground">
                  Resolution Note
                </p>
                <p className="mt-1">{detailRow.resolutionNote}</p>
              </div>
            )}
          </div>
        )}
      </DetailDrawer>

      <Dialog
        open={Boolean(discardTarget)}
        onOpenChange={(open) => !open && setDiscardTarget(null)}
      >
        <DialogContent className="max-w-md">
          <DialogTitle>Discard Dead-Letter Entry</DialogTitle>
          <DialogDescription>
            Provide a reason for discarding this failed job. Discarded rows are
            logged in audit history and auto-purged after 30 days.
          </DialogDescription>
          <div className="mt-3 space-y-2">
            <Label htmlFor="dlq-discard-reason" className="text-xs">
              Reason (required)
            </Label>
            <Input
              id="dlq-discard-reason"
              value={discardReason}
              onChange={(e) => setDiscardReason(e.target.value)}
              placeholder="e.g., Invalid expired SSC challenge link"
              className="text-xs"
            />
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDiscardTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={discardReason.trim().length < 3}
              loading={discardMutation.isPending}
              loadingText="Discarding..."
              onClick={() =>
                discardTarget &&
                discardMutation.mutate({
                  dlqId: discardTarget.id,
                  reason: discardReason.trim(),
                })
              }
            >
              Confirm Discard
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
