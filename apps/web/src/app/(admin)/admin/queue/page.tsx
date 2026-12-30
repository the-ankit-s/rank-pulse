"use client";

import type {
  FetchQueueJobRow,
  FetchQueueSort,
  FetchQueueStatusFilter,
  HostControllerSnapshot,
} from "@repo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  ListOrdered,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Unlock,
  Users,
  XCircle,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { parseAsInteger, parseAsString, useQueryState } from "nuqs";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import {
  RequireAdminSection,
  useAdminContext,
} from "@/components/admin/admin-shell";
import { DetailDrawer } from "@/components/admin/detail-drawer";
import { DeadLetterQueuePanel } from "@/components/admin/queue/dlq-panel";
import {
  formatAgeShort,
  formatAttemptLabel,
  formatBreakerCountdown,
  formatQueueUrlSummary,
  getQueueErrorTip,
  maskSheetUrl,
  QUEUE_STATUS_META,
} from "@/components/admin/queue/queue-labels";
import {
  type VirtualColumn,
  VirtualTable,
} from "@/components/admin/virtual-table";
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
import { Label } from "@/components/ui/label";
import { QueryErrorState } from "@/components/ui/query-error-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ADMIN_POLL_INTERVALS,
  ADMIN_PREF_KEYS,
  usePersistedNumber,
} from "@/lib/admin/prefs";
import { isSuperAdmin } from "@/lib/admin/rbac";
import { adminApi } from "@/lib/admin-api";
import { extractApiError } from "@/lib/http";
import { createOptimisticCachePatch } from "@/lib/optimistic";
import { cn, interactivePressClass } from "@/lib/utils";

const PAGE_SIZE = 50;

const STATUS_TABS: Array<{ key: FetchQueueStatusFilter; label: string }> = [
  { key: "ALL", label: "All" },
  { key: "ACTIVE", label: "Active" },
  { key: "QUEUED", label: "Queued" },
  { key: "FETCHING", label: "Fetching" },
  { key: "REQUEUED", label: "Requeued" },
  { key: "FAILED", label: "Failed" },
  { key: "COMPLETED", label: "Completed" },
];

type PendingAction =
  | {
      kind: "retry";
      jobId: string;
      title: string;
      desc: string;
    }
  | {
      kind: "release-lock";
      jobId: string;
      title: string;
      desc: string;
    }
  | {
      kind: "cancel";
      jobId: string;
      title: string;
      desc: string;
      destructive: true;
    }
  | {
      kind: "bulk-selected";
      jobIds: string[];
      title: string;
      desc: string;
    }
  | {
      kind: "bulk-failed";
      examCycleId: string;
      status: "FAILED" | "REQUEUED";
      targetHost?: string;
      errorCode?: string;
      title: string;
      desc: string;
    }
  | {
      kind: "reset-breaker";
      host: string;
      title: string;
      desc: string;
    };

function breakerVariant(
  state: HostControllerSnapshot["breakerState"],
): "safe" | "warning" | "reach" {
  if (state === "CLOSED") return "safe";
  if (state === "HALF_OPEN") return "warning";
  return "reach";
}

function SubmissionQueueContent() {
  const { user, selectedCycleId, refetchOverview } = useAdminContext();
  const canResetBreaker = isSuperAdmin(user.role);
  const queryClient = useQueryClient();

  const [scope, setScope] = useQueryState(
    "qscope",
    parseAsString.withDefault("all"),
  );
  const [statusFilter, setStatusFilter] = useQueryState(
    "qstatus",
    parseAsString.withDefault("ALL"),
  );
  const [hostFilter, setHostFilter] = useQueryState(
    "qhost",
    parseAsString.withDefault("all"),
  );
  const [errorFilter, setErrorFilter] = useQueryState(
    "qerr",
    parseAsString.withDefault("all"),
  );
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useQueryState(
    "q",
    parseAsString.withDefault(""),
  );
  const [sortBy, setSortBy] = useQueryState(
    "qsort",
    parseAsString.withDefault("newest"),
  );
  const [offset, setOffset] = useQueryState(
    "qoffset",
    parseAsInteger.withDefault(0),
  );

  const [pollIntervalMs, setPollIntervalMs] = usePersistedNumber<number>(
    ADMIN_PREF_KEYS.queuePollMs,
    5_000,
    ADMIN_POLL_INTERVALS,
  );
  const autoRefresh = pollIntervalMs > 0;
  const [queueTab, setQueueTab] = useQueryState(
    "qtab",
    parseAsString.withDefault("jobs"),
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [inspectJobId, setInspectJobId] = useState<string | null>(null);
  const [revealUrl, setRevealUrl] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(
    null,
  );
  const [actionReason, setActionReason] = useState("");
  const [, setClockTick] = useState(0);

  // Sync initial search input from URL query.
  useEffect(() => {
    setSearchInput(searchQuery);
  }, [searchQuery]);

  // Debounce search text into URL query.
  useEffect(() => {
    const t = setTimeout(() => {
      if (searchInput !== searchQuery) {
        void setSearchQuery(searchInput || null);
        void setOffset(0);
      }
    }, 280);
    return () => clearTimeout(t);
  }, [searchInput, searchQuery, setOffset, setSearchQuery]);

  // Tick every 5s when live polling so cooldown countdowns stay fresh.
  useEffect(() => {
    if (!autoRefresh) return;
    const t = setInterval(() => setClockTick((n) => n + 1), 5_000);
    return () => clearInterval(t);
  }, [autoRefresh]);

  const effectiveCycleId = scope === "all" ? "all" : selectedCycleId || "all";

  const statusQuery = useQuery({
    queryKey: ["admin", "fetch-queue-status", effectiveCycleId],
    queryFn: () => adminApi.getFetchQueueStatus(effectiveCycleId),
    refetchInterval: pollIntervalMs > 0 ? pollIntervalMs : false,
  });

  const jobsQuery = useQuery({
    queryKey: [
      "admin",
      "fetch-queue-jobs",
      effectiveCycleId,
      statusFilter,
      hostFilter,
      errorFilter,
      searchQuery,
      sortBy,
      offset,
    ],
    queryFn: () =>
      adminApi.listFetchQueueJobs({
        examCycleId: effectiveCycleId,
        status: statusFilter as FetchQueueStatusFilter,
        targetHost: hostFilter !== "all" ? hostFilter : undefined,
        errorCode: errorFilter !== "all" ? errorFilter : undefined,
        q: searchQuery || undefined,
        sort: sortBy as FetchQueueSort,
        limit: PAGE_SIZE,
        offset,
      }),
    refetchInterval: pollIntervalMs > 0 ? pollIntervalMs : false,
  });

  const detailQuery = useQuery({
    queryKey: ["admin", "fetch-queue-job-detail", inspectJobId],
    queryFn: () => adminApi.getFetchQueueJobDetail(inspectJobId as string),
    enabled: Boolean(inspectJobId),
  });

  // Reset selection & pagination whenever active exam cycle or scope changes.
  const scopeResetKey = `${selectedCycleId}:${scope}`;
  const prevScopeResetKeyRef = useRef(scopeResetKey);
  useEffect(() => {
    if (prevScopeResetKeyRef.current === scopeResetKey) return;
    prevScopeResetKeyRef.current = scopeResetKey;
    setSelectedIds([]);
    void setOffset(0);
  }, [scopeResetKey, setOffset]);

  // Clear stale host/error filters if they are no longer present in the loaded facets.
  useEffect(() => {
    if (!jobsQuery.data) return;
    if (
      hostFilter !== "all" &&
      !jobsQuery.data.facets.hosts.includes(hostFilter)
    ) {
      void setHostFilter("all");
    }
    if (
      errorFilter !== "all" &&
      !jobsQuery.data.facets.errorCodes.includes(errorFilter)
    ) {
      void setErrorFilter("all");
    }
  }, [jobsQuery.data, hostFilter, errorFilter, setHostFilter, setErrorFilter]);

  const statusData = statusQuery.data;
  const jobs = jobsQuery.data?.jobs ?? [];
  const totalJobs = jobsQuery.data?.total ?? 0;
  const hostsFacet = jobsQuery.data?.facets.hosts ?? [];
  const errorCodesFacet = jobsQuery.data?.facets.errorCodes ?? [];
  const maxAttemptsPerWave = statusData?.maxAttemptsPerWave ?? 3;
  const maxRequeueRounds = statusData?.maxRequeueRounds ?? 3;
  const staleLockSec = Math.round((statusData?.staleLockMs ?? 120_000) / 1000);
  const fetchTimeoutSec = Math.round(
    (statusData?.fetchTimeoutMs ?? 30_000) / 1000,
  );
  const displayCounts =
    effectiveCycleId !== "all" && statusData?.cycleCounts
      ? statusData.cycleCounts
      : statusData?.counts;
  const otherCyclesActiveOrFailed = useMemo(() => {
    if (effectiveCycleId === "all" || !statusData?.cycleCounts) return 0;
    const globalTotal =
      statusData.counts.QUEUED +
      statusData.counts.FETCHING +
      statusData.counts.REQUEUED +
      statusData.counts.FAILED;
    const cycleTotal =
      statusData.cycleCounts.QUEUED +
      statusData.cycleCounts.FETCHING +
      statusData.cycleCounts.REQUEUED +
      statusData.cycleCounts.FAILED;
    return Math.max(0, globalTotal - cycleTotal);
  }, [effectiveCycleId, statusData]);
  const hasActiveFilters =
    statusFilter !== "ALL" ||
    hostFilter !== "all" ||
    errorFilter !== "all" ||
    searchQuery.trim().length > 0;

  const invalidateAll = () => {
    void queryClient.invalidateQueries({
      queryKey: ["admin", "fetch-queue-status"],
    });
    void queryClient.invalidateQueries({
      queryKey: ["admin", "fetch-queue-jobs"],
    });
    if (inspectJobId) {
      void queryClient.invalidateQueries({
        queryKey: ["admin", "fetch-queue-job-detail", inspectJobId],
      });
    }
    void queryClient.invalidateQueries({ queryKey: ["admin", "audit-logs"] });
    refetchOverview();
  };

  const actionMutation = useMutation({
    mutationFn: async ({
      action,
      reason,
    }: {
      action: PendingAction;
      reason: string;
    }) => {
      switch (action.kind) {
        case "retry":
          return adminApi.retryFetchJob(action.jobId, reason);
        case "release-lock":
          return adminApi.releaseFetchJobLock(action.jobId, reason);
        case "cancel":
          return adminApi.cancelFetchJob(action.jobId, reason);
        case "bulk-selected":
          return adminApi.bulkRetryFetchJobs({
            jobIds: action.jobIds,
            reason,
          });
        case "bulk-failed":
          return adminApi.bulkRetryFetchJobs({
            scope: {
              examCycleId: action.examCycleId,
              status: action.status,
              ...(action.targetHost && action.targetHost !== "all"
                ? { targetHost: action.targetHost }
                : {}),
              ...(action.errorCode && action.errorCode !== "all"
                ? { errorCode: action.errorCode }
                : {}),
            },
            reason,
          });
        case "reset-breaker":
          return adminApi.resetHostBreaker(action.host, reason);
      }
    },
    onMutate: async ({ action }) => {
      if (action.kind !== "retry" && action.kind !== "cancel") {
        return { previous: undefined };
      }
      const nextStatus = action.kind === "retry" ? "QUEUED" : "FAILED";
      const helper = createOptimisticCachePatch<
        {
          jobs: FetchQueueJobRow[];
          total: number;
          limit: number;
          offset: number;
          facets: { hosts: string[]; errorCodes: string[] };
        },
        { jobId: string }
      >({
        queryClient,
        queryKey: ["admin", "fetch-queue-jobs"],
        patch: (old, { jobId }) => ({
          ...old,
          jobs: old.jobs.map((j) =>
            j.id === jobId ? { ...j, status: nextStatus } : j,
          ),
        }),
      });
      return helper.onMutate({ jobId: action.jobId });
    },
    onSuccess: (res, vars) => {
      if (vars.action.kind === "bulk-selected") {
        const count =
          "retriedCount" in res ? res.retriedCount : vars.action.jobIds.length;
        toast.success(`Re-queued ${count} job(s)`);
        setSelectedIds([]);
      } else if (vars.action.kind === "bulk-failed") {
        const count = "retriedCount" in res ? res.retriedCount : 0;
        const capped = "capped" in res && res.capped;
        toast.success(
          capped
            ? `Re-queued ${count} failed job(s) (batch cap 200 — run again for more)`
            : `Re-queued ${count} failed job(s)`,
        );
      } else if (vars.action.kind === "reset-breaker") {
        toast.success(
          `Circuit breaker reset to CLOSED for ${vars.action.host}`,
        );
      } else if (vars.action.kind === "cancel") {
        toast.success("Job cancelled and audited");
      } else {
        toast.success("Job returned to queue for immediate retry");
      }
      setPendingAction(null);
      setActionReason("");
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

  const retryableVisibleIds = useMemo(
    () =>
      jobs
        .filter((j) => j.status === "FAILED" || j.status === "REQUEUED")
        .map((j) => j.id),
    [jobs],
  );

  const tabBadgeCount = (key: FetchQueueStatusFilter): number | null => {
    if (!displayCounts) return null;
    switch (key) {
      case "ALL":
        return (
          displayCounts.QUEUED +
          displayCounts.FETCHING +
          displayCounts.REQUEUED +
          displayCounts.COMPLETED +
          displayCounts.FAILED
        );
      case "ACTIVE":
        return (
          displayCounts.QUEUED + displayCounts.FETCHING + displayCounts.REQUEUED
        );
      default:
        return displayCounts[key];
    }
  };

  const inspectIndex = inspectJobId
    ? jobs.findIndex((j) => j.id === inspectJobId)
    : -1;

  const openJob = (jobId: string) => {
    setRevealUrl(false);
    setInspectJobId(jobId);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const columns: VirtualColumn<FetchQueueJobRow>[] = [
    {
      key: "select",
      header: "",
      width: "34px",
      render: (row) => {
        const selectable =
          row.status === "FAILED" ||
          row.status === "REQUEUED" ||
          row.status === "QUEUED";
        if (!selectable) return null;
        return (
          <input
            type="checkbox"
            aria-label={`Select job ${row.id}`}
            checked={selectedIds.includes(row.id)}
            onChange={() => toggleSelect(row.id)}
            className="h-3.5 w-3.5 cursor-pointer accent-accent"
          />
        );
      },
    },
    {
      key: "status",
      header: "Status",
      width: "184px",
      render: (row) => {
        const meta = QUEUE_STATUS_META[row.status];
        const hasParts = row.totalParts !== null && row.totalParts > 1;
        const partSlots = hasParts
          ? Array.from({ length: row.totalParts ?? 4 }, (_, idx) => idx)
          : [];
        return (
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-1">
              <Badge variant={meta.badge} className="gap-1 px-2 text-[10px]">
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    row.status === "COMPLETED"
                      ? "bg-success"
                      : row.status === "FAILED"
                        ? "bg-danger"
                        : row.status === "FETCHING"
                          ? "animate-pulse bg-info"
                          : row.status === "REQUEUED"
                            ? "bg-warning"
                            : "bg-accent",
                  )}
                />
                {meta.label}
              </Badge>
              {row.isStaleLock && (
                <Badge variant="warning" className="text-[10px]">
                  STALE
                </Badge>
              )}
              {row.awaitingMetadata && (
                <ActionTooltip content="First section loaded without candidate Roll No. / Name yet. Scorecard opens once metadata arrives.">
                  <Badge variant="warning" className="px-1.5 text-[9.5px]">
                    Awaiting Name/Roll
                  </Badge>
                </ActionTooltip>
              )}
              {row.primarySubmissionId && row.status !== "COMPLETED" && (
                <Link
                  href={`/scorecard/${row.primarySubmissionId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  title="Open partial scorecard live preview"
                >
                  <Badge
                    variant="info"
                    className="px-1.5 text-[9.5px] hover:underline"
                  >
                    Partial live
                  </Badge>
                </Link>
              )}
            </div>
            {hasParts ? (
              <div
                className="flex items-center gap-1.5"
                title={`Loaded ${row.loadedParts} of ${row.totalParts} parts`}
              >
                <div className="flex gap-0.5">
                  {partSlots.map((idx) => (
                    <span
                      key={idx}
                      className={cn(
                        "h-1 w-3.5 rounded-full",
                        idx < row.loadedParts
                          ? "bg-success"
                          : "bg-surface-muted",
                      )}
                    />
                  ))}
                </div>
                <span className="font-mono text-[9.5px] text-muted-foreground tabular-nums">
                  {row.loadedParts}/{row.totalParts}
                </span>
              </div>
            ) : (
              (row.status === "REQUEUED" ||
                row.status === "FETCHING" ||
                row.status === "QUEUED") &&
              row.totalParts === null && (
                <p
                  className="font-mono text-[9.5px] text-muted-foreground tabular-nums"
                  title="Total section count is discovered once the first page (PART-A) loads."
                >
                  {row.loadedParts}/? parts
                </p>
              )
            )}
          </div>
        );
      },
    },
    {
      key: "hostUrl",
      header: "Sheet & Job",
      width: "minmax(220px, 2.2fr)",
      render: (row) => {
        const summary = formatQueueUrlSummary(row.canonicalUrl);
        return (
          <ActionTooltip content={summary.fullMasked}>
            <div className="min-w-0 leading-tight">
              <div className="flex items-center gap-1.5">
                <span className="truncate font-mono text-[11px] font-semibold text-foreground">
                  {row.targetHost}
                </span>
                <span className="rounded bg-surface-muted px-1 font-mono text-[10px] text-muted-foreground">
                  #{row.id.slice(0, 8)}
                </span>
                <button
                  type="button"
                  aria-label={`Copy job ID ${row.id}`}
                  className="text-muted-foreground opacity-60 hover:text-foreground hover:opacity-100"
                  onClick={() => {
                    void navigator.clipboard.writeText(row.id);
                    toast.success("Job ID copied");
                  }}
                >
                  <Copy className="h-2.5 w-2.5" />
                </button>
                {scope === "all" && row.examCycleName && (
                  <span className="hidden truncate rounded bg-accent-soft px-1.5 py-0.5 text-[10px] font-medium text-accent-text xl:inline">
                    {row.examCycleName}
                  </span>
                )}
              </div>
              <p className="mt-0.5 truncate font-mono text-[10.5px] text-muted-foreground">
                {summary.endpoint}
                {summary.maskedKey ? ` · key ${summary.maskedKey}` : ""}
              </p>
            </div>
          </ActionTooltip>
        );
      },
    },
    {
      key: "attempts",
      header: "Attempts",
      width: "120px",
      render: (row) => {
        const label = formatAttemptLabel(
          row.attemptCount,
          row.requeueRound,
          maxAttemptsPerWave,
        );
        return (
          <div
            className="flex items-center gap-1 text-[11px] tabular-nums"
            title={`Attempt ${row.attemptCount}/${maxAttemptsPerWave} · Requeue round ${row.requeueRound}/${maxRequeueRounds}`}
          >
            <span className="font-medium text-foreground">{label.primary}</span>
            {label.round && (
              <span className="rounded bg-warning-soft px-1 font-mono text-[9.5px] font-semibold text-warning-foreground">
                {label.round}
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: "waiters",
      header: "Waiters",
      width: "88px",
      align: "right",
      render: (row) =>
        row.waiterCount > 1 ? (
          <Badge
            variant="info"
            className="gap-1 font-mono text-[10px] tabular-nums"
          >
            <Users className="h-2.5 w-2.5" />
            {row.waiterCount} merged
          </Badge>
        ) : (
          <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-muted-foreground">
            <Users className="h-3 w-3" />
            {row.waiterCount}
          </span>
        ),
    },
    {
      key: "error",
      header: "Last Error",
      width: "minmax(150px, 1.4fr)",
      render: (row) =>
        row.lastErrorCode || row.lastError ? (
          <button
            type="button"
            onClick={() => openJob(row.id)}
            title={
              getQueueErrorTip(row.lastErrorCode) ?? row.lastError ?? undefined
            }
            className="min-w-0 text-left leading-tight"
          >
            {row.lastErrorCode && (
              <span className="inline-block max-w-full truncate rounded bg-danger-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-danger-foreground">
                {row.lastErrorCode}
              </span>
            )}
            {row.lastError && (
              <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
                {row.lastError}
              </p>
            )}
          </button>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      key: "timing",
      header: "Schedule / Created",
      width: "152px",
      render: (row) => {
        const isWaiting = row.status === "QUEUED" || row.status === "REQUEUED";
        const refDate = isWaiting ? row.nextRunAt : row.updatedAt;
        const prefix =
          row.status === "REQUEUED"
            ? "Next retry"
            : row.status === "QUEUED"
              ? "Due"
              : row.status === "COMPLETED"
                ? "Done"
                : "Updated";
        return (
          <div className="leading-tight text-[10.5px] text-muted-foreground tabular-nums">
            <p className="truncate text-foreground">
              <span className="text-muted-foreground">{prefix}: </span>
              {formatDistanceToNow(new Date(refDate), { addSuffix: true })}
            </p>
            <p className="truncate">
              Created {format(new Date(row.createdAt), "HH:mm:ss")}
            </p>
          </div>
        );
      },
    },
    {
      key: "actions",
      header: "Actions",
      width: "124px",
      align: "right",
      render: (row) => (
        <div className="flex items-center justify-end gap-1">
          {row.status === "FETCHING" && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2 text-[11px]"
              tooltip="Release worker lock and return this job to QUEUED"
              onClick={() => {
                setActionReason("");
                setPendingAction({
                  kind: "release-lock",
                  jobId: row.id,
                  title: "Release Worker Lock",
                  desc: `Force-release lock held by ${row.workerId ?? "worker"} and return this job to QUEUED immediately.`,
                });
              }}
            >
              <Unlock className="h-3 w-3" />
            </Button>
          )}
          {(row.status === "FAILED" || row.status === "REQUEUED") && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2 text-[11px]"
              tooltip="Reset attempts and retry this job immediately"
              onClick={() => {
                setActionReason("");
                setPendingAction({
                  kind: "retry",
                  jobId: row.id,
                  title: "Retry Fetch Job Now",
                  desc: "Resets attempt count and requeue round to 0 and wakes the fetch worker immediately.",
                });
              }}
            >
              <RotateCcw className="h-3 w-3" />
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 px-2 text-[11px]"
            tooltip="Open job details, loaded sections, waiters, and audit trail"
            onClick={() => openJob(row.id)}
          >
            Inspect
          </Button>
        </div>
      ),
    },
  ];

  const detail = detailQuery.data;
  const queuedOnlyAge = statusData?.queuedOldestAgeSec ?? null;
  const oldestAge =
    (displayCounts?.QUEUED ?? 0) > 0
      ? (queuedOnlyAge ?? statusData?.oldestPendingAgeSec ?? null)
      : (statusData?.oldestPendingAgeSec ?? null);
  const isOnlyWaitingBackoff =
    (displayCounts?.QUEUED ?? 0) === 0 &&
    (displayCounts?.FETCHING ?? 0) === 0 &&
    (displayCounts?.REQUEUED ?? 0) > 0;
  const failedCount = displayCounts?.FAILED ?? 0;

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Submission Queue"
        description="Monitor durable Postgres fetch jobs, host circuit breakers, merged duplicate waiters, and execute audited recovery actions."
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            {statusData && (
              <Badge
                variant={statusData.workerEnabled ? "safe" : "warning"}
                className="gap-1.5"
              >
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    statusData.workerEnabled
                      ? "animate-pulse bg-success"
                      : "bg-warning",
                  )}
                />
                {statusData.workerEnabled ? "Worker Live" : "Worker Paused"}
              </Badge>
            )}
            {statusData?.submissionsPaused && (
              <Badge variant="reach">Submissions Paused</Badge>
            )}
            <Badge
              variant={autoRefresh ? "info" : "neutral"}
              className="gap-1.5"
            >
              {autoRefresh && (
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
              )}
              {autoRefresh ? `Live · ${pollIntervalMs / 1000}s` : "Polling Off"}
            </Badge>
          </div>
        }
        secondaryAction={
          <div className="flex flex-wrap items-center gap-2">
            <ActionTooltip
              content="Auto-refresh interval for Submission Queue (remembered in this browser across reloads)"
              side="bottom"
            >
              <div>
                <Select
                  value={String(pollIntervalMs)}
                  onValueChange={(v) => setPollIntervalMs(Number(v))}
                >
                  <SelectTrigger
                    className="h-8 w-[112px] text-xs"
                    aria-label="Auto-refresh interval"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="3000">Every 3s</SelectItem>
                    <SelectItem value="5000">Every 5s</SelectItem>
                    <SelectItem value="15000">Every 15s</SelectItem>
                    <SelectItem value="0">Paused</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </ActionTooltip>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              tooltip="Immediately re-fetch queue counts, host breakers, and visible jobs"
              onClick={() => {
                void statusQuery.refetch();
                void jobsQuery.refetch();
              }}
            >
              <RefreshCw
                className={cn(
                  "h-3.5 w-3.5",
                  (statusQuery.isFetching || jobsQuery.isFetching) &&
                    "animate-spin",
                )}
              />
              Refresh
            </Button>
          </div>
        }
        primaryAction={
          <Button
            type="button"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            disabled={failedCount === 0 || actionMutation.isPending}
            tooltip="Re-queue up to 200 matching FAILED jobs right now with an audit reason"
            onClick={() => {
              setActionReason("");
              setPendingAction({
                kind: "bulk-failed",
                examCycleId: effectiveCycleId,
                status: "FAILED",
                targetHost: hostFilter !== "all" ? hostFilter : undefined,
                errorCode: errorFilter !== "all" ? errorFilter : undefined,
                title: `Bulk Retry Failed Jobs (${failedCount})`,
                desc: "Re-queues up to 200 matching FAILED jobs immediately and wakes the fetch worker.",
              });
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Retry Failed ({failedCount})
          </Button>
        }
      />

      {/* Top View Switcher: Live Jobs | Dead-Letter Queue */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-surface p-1 text-xs w-fit">
        <button
          type="button"
          onClick={() => void setQueueTab("jobs")}
          className={cn(
            "rounded-lg px-3 py-1.5 font-medium",
            interactivePressClass,
            queueTab !== "dlq"
              ? "bg-accent text-accent-foreground shadow-2xs"
              : "text-muted-foreground hover:bg-surface-muted hover:text-foreground",
          )}
        >
          Live Queue Jobs
        </button>
        <button
          type="button"
          onClick={() => void setQueueTab("dlq")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium",
            interactivePressClass,
            queueTab === "dlq"
              ? "bg-accent text-accent-foreground shadow-2xs"
              : "text-muted-foreground hover:bg-surface-muted hover:text-foreground",
          )}
        >
          Dead-Letter Queue
          {(statusData?.dlqOpenCount ?? 0) > 0 && (
            <Badge
              variant={queueTab === "dlq" ? "neutral" : "reach"}
              className="px-1.5 py-0 text-[10px] tabular-nums"
            >
              {statusData?.dlqOpenCount}
            </Badge>
          )}
        </button>
      </div>

      {queueTab === "dlq" ? (
        <DeadLetterQueuePanel
          examCycleId={effectiveCycleId}
          canDiscard={canResetBreaker}
          onMutated={invalidateAll}
        />
      ) : (
        <>
          {(statusQuery.isError || jobsQuery.isError) && (
            <QueryErrorState
              variant="inline"
              error={statusQuery.isError ? statusQuery.error : jobsQuery.error}
              isRetrying={statusQuery.isFetching || jobsQuery.isFetching}
              onRetry={() => {
                if (statusQuery.isError) void statusQuery.refetch();
                if (jobsQuery.isError) void jobsQuery.refetch();
              }}
            />
          )}

          {/* Degraded / paused banners */}
          {statusData && !statusData.workerEnabled && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-warning-border bg-warning-soft px-4 py-2.5 text-xs text-warning-foreground">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  {statusData.workerPausedByAdmin ? (
                    <>
                      Background fetch worker is{" "}
                      <strong>paused in Live Settings</strong>. New submissions
                      stay safely queued in Postgres until resumed.
                    </>
                  ) : (
                    <>
                      Background fetch worker is disabled via environment (
                      <code className="font-mono">
                        FETCH_WORKER_ENABLED=false
                      </code>
                      ). Jobs stay safely persisted in Postgres until
                      re-enabled.
                    </>
                  )}
                </span>
              </div>
              {statusData.workerPausedByAdmin && canResetBreaker && (
                <Link
                  href="/admin/settings?tab=fetch"
                  className="shrink-0 font-semibold underline underline-offset-2"
                >
                  Resume in Settings →
                </Link>
              )}
            </div>
          )}

          {otherCyclesActiveOrFailed > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-info-border bg-info-soft px-4 py-2.5 text-xs text-info-foreground">
              <div className="flex items-center gap-2">
                <ListOrdered className="h-4 w-4 shrink-0" />
                <span>
                  <strong>{otherCyclesActiveOrFailed}</strong> active or failed
                  job{otherCyclesActiveOrFailed === 1 ? "" : "s"} exist in
                  another exam cycle (hidden by Active Cycle filter).
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-[11px]"
                onClick={() => {
                  void setScope("all");
                  void setOffset(0);
                }}
              >
                View All Cycles
              </Button>
            </div>
          )}

          {/* KPI Strip */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Card className="border-t-2 border-t-accent p-3.5 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  Queued / Waiting
                  <HelpTooltip content="Jobs waiting in Postgres to be picked up (QUEUED) plus jobs paused in exponential retry backoff (REQUEUED)." />
                </span>
                <ListOrdered className="h-3.5 w-3.5 text-accent" />
              </div>
              <p className="mt-1 text-2xl font-bold text-accent-text tabular-nums">
                {displayCounts
                  ? (
                      displayCounts.QUEUED + displayCounts.REQUEUED
                    ).toLocaleString()
                  : "—"}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                {statusData
                  ? `${statusData.totalWaiters} merged waiter(s)`
                  : "Loading..."}
              </p>
            </Card>

            <Card className="border-t-2 border-t-info p-3.5 shadow-2xs">
              <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-muted-foreground">
                <span className="flex items-center gap-1">
                  Fetching Now
                  <HelpTooltip content="Jobs currently locked by a worker. Locks older than the stale-lock threshold are automatically recovered." />
                  {(displayCounts?.FETCHING ?? 0) > 0 && (
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-info" />
                  )}
                </span>
                {(statusData?.staleLocksCount ?? 0) > 0 ? (
                  <Badge variant="warning" className="text-[10px]">
                    {statusData?.staleLocksCount} stale
                  </Badge>
                ) : (
                  <Zap className="h-3.5 w-3.5 text-info" />
                )}
              </div>
              <p className="mt-1 text-2xl font-bold text-info tabular-nums">
                {displayCounts ? displayCounts.FETCHING.toLocaleString() : "—"}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                Stale lock recovery: {staleLockSec}s
              </p>
            </Card>

            <button
              type="button"
              onClick={() => {
                void setStatusFilter("FAILED");
                void setOffset(0);
              }}
              className={cn(
                "rounded-xl border border-t-2 bg-surface p-3.5 text-left shadow-2xs transition hover:border-danger-border",
                failedCount > 0 ? "border-t-danger" : "border-t-success",
                statusFilter === "FAILED"
                  ? "border-danger-border ring-1 ring-danger/20"
                  : "border-border",
              )}
            >
              <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                <span>Failed Jobs</span>
                {failedCount > 0 ? (
                  <XCircle className="h-3.5 w-3.5 text-danger" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                )}
              </div>
              <p
                className={cn(
                  "mt-1 text-2xl font-bold tabular-nums",
                  failedCount > 0 ? "text-danger" : "text-foreground",
                )}
              >
                {displayCounts ? failedCount.toLocaleString() : "—"}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                {displayCounts
                  ? `${displayCounts.COMPLETED.toLocaleString()} completed total`
                  : "Loading..."}
              </p>
            </button>

            <Card className="border-t-2 border-t-success p-3.5 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  5-Min Throughput
                  <HelpTooltip content="Jobs completed in the last 5 minutes. Compare against incoming traffic to spot backlog growth." />
                </span>
                <Activity className="h-3.5 w-3.5 text-success" />
              </div>
              <p className="mt-1 text-2xl font-bold text-success tabular-nums">
                {statusData ? statusData.completedLast5m.toLocaleString() : "—"}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                {statusData
                  ? `${(statusData.completedLast5m / 5).toFixed(1)}/min · ${statusData.failedLast5m} failed`
                  : "Loading..."}
              </p>
            </Card>

            <Card
              className={cn(
                "border-t-2 p-3.5 shadow-2xs",
                oldestAge === null || isOnlyWaitingBackoff || oldestAge < 60
                  ? "border-t-success"
                  : oldestAge < 300
                    ? "border-t-warning"
                    : "border-t-danger",
              )}
            >
              <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  {isOnlyWaitingBackoff
                    ? "Backoff Job Age"
                    : "Oldest Pending Age"}
                  <HelpTooltip content="Age of the oldest QUEUED job waiting for a worker slot (falls back to REQUEUED age if no QUEUED jobs exist)." />
                </span>
                <Clock className="h-3.5 w-3.5 text-muted-foreground" />
              </div>
              <p
                className={cn(
                  "mt-1 text-2xl font-bold tabular-nums",
                  oldestAge === null
                    ? "text-muted-foreground"
                    : isOnlyWaitingBackoff
                      ? "text-warning"
                      : oldestAge >= 300
                        ? "text-danger"
                        : oldestAge >= 60
                          ? "text-warning"
                          : "text-success",
                )}
              >
                {formatAgeShort(oldestAge)}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {oldestAge === null
                  ? "No lag · queue empty"
                  : isOnlyWaitingBackoff
                    ? "Waiting retry backoff (no queued backlog)"
                    : "Target lag under 60s"}
              </p>
            </Card>
          </div>

          {/* Per-Host Circuit Breakers + Worker Health Summary (Balanced 2/1 Split) */}
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="p-4 lg:col-span-2">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-accent" />
                  <h2 className="text-sm font-semibold">
                    Host Adaptive Concurrency &amp; Circuit Breakers
                  </h2>
                </div>
                {!canResetBreaker && (
                  <Badge variant="neutral" className="text-[10px]">
                    Super Admin required to reset breakers
                  </Badge>
                )}
              </div>

              {!statusData || statusData.hosts.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
                  No exam hosts contacted by this worker yet. Hosts appear here
                  automatically once URL fetches begin.
                </div>
              ) : (
                <div
                  className={cn(
                    "grid gap-3",
                    statusData.hosts.length > 1
                      ? "sm:grid-cols-2"
                      : "grid-cols-1",
                  )}
                >
                  {statusData.hosts.map((host) => {
                    const countdown = formatBreakerCountdown(host.pausedUntil);
                    const utilPct = Math.min(
                      100,
                      Math.round(
                        (host.inFlight / Math.max(1, host.currentConcurrency)) *
                          100,
                      ),
                    );
                    return (
                      <div
                        key={host.host}
                        className={cn(
                          "space-y-2.5 rounded-xl border p-3.5",
                          host.breakerState === "OPEN"
                            ? "border-danger-border bg-danger-soft/40"
                            : host.breakerState === "HALF_OPEN"
                              ? "border-warning-border bg-warning-soft/40"
                              : "border-border bg-background",
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-mono text-xs font-semibold text-foreground">
                              {host.host}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              <Badge
                                variant={breakerVariant(host.breakerState)}
                                className="text-[10px]"
                              >
                                {host.breakerState}
                              </Badge>
                              {host.idleSinceRestart && (
                                <Badge
                                  variant="neutral"
                                  className="text-[10px]"
                                >
                                  Idle since restart
                                </Badge>
                              )}
                              {countdown && (
                                <span className="text-[10.5px] font-medium text-danger tabular-nums">
                                  {countdown}
                                </span>
                              )}
                            </div>
                          </div>
                          {canResetBreaker &&
                            host.breakerState !== "CLOSED" && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 shrink-0 text-[11px]"
                                onClick={() => {
                                  setActionReason("");
                                  setPendingAction({
                                    kind: "reset-breaker",
                                    host: host.host,
                                    title: `Reset Circuit Breaker: ${host.host}`,
                                    desc: "Closes the breaker immediately, clears rolling failure outcomes, restores initial concurrency, and wakes queued jobs.",
                                  });
                                }}
                              >
                                Reset Breaker
                              </Button>
                            )}
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] tabular-nums">
                            <span className="text-muted-foreground">
                              Parallelism
                            </span>
                            <span className="font-mono font-semibold text-foreground">
                              {host.inFlight} / {host.currentConcurrency}
                            </span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-surface-muted">
                            <div
                              className="h-full rounded-full bg-accent transition-all"
                              style={{ width: `${utilPct}%` }}
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-[11px] tabular-nums text-muted-foreground">
                          <span>
                            Fail rate:{" "}
                            <strong
                              className={cn(
                                host.failureRatePct >= 50
                                  ? "text-danger"
                                  : host.failureRatePct >= 20
                                    ? "text-warning"
                                    : "text-success",
                              )}
                            >
                              {host.failureRatePct.toFixed(1)}%
                            </strong>{" "}
                            ({host.windowFailures}/{host.windowTotal})
                          </span>
                          <span>Streak: {host.consecutiveSuccesses} ok</span>
                        </div>
                        <div className="flex items-center justify-between rounded-md bg-surface-muted/60 px-2 py-1 text-[10.5px] text-muted-foreground tabular-nums">
                          <span>
                            {host.breakerState === "CLOSED"
                              ? `Up to ${statusData?.siblingConcurrencyCap ?? 2}× sibling req/job`
                              : "1× sequential while degraded"}
                          </span>
                          <span className="font-mono text-foreground">
                            {host.breakerState === "CLOSED"
                              ? `≤${host.currentConcurrency * (statusData?.siblingConcurrencyCap ?? 2)} HTTP reqs`
                              : `≤${host.currentConcurrency} HTTP reqs`}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            <Card className="flex flex-col justify-between gap-3 p-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-success" />
                  <h2 className="text-sm font-semibold">
                    Worker Health &amp; Recovery
                  </h2>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-lg border border-border bg-surface-muted/40 p-2.5">
                    <p className="text-muted-foreground">Tracked Hosts</p>
                    <p className="mt-0.5 font-mono text-base font-bold tabular-nums">
                      {statusData?.hosts.length ?? 0}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-surface-muted/40 p-2.5">
                    <p className="text-muted-foreground">Stale Locks</p>
                    <p
                      className={cn(
                        "mt-0.5 font-mono text-base font-bold tabular-nums",
                        (statusData?.staleLocksCount ?? 0) > 0
                          ? "text-warning"
                          : "text-success",
                      )}
                    >
                      {statusData?.staleLocksCount ?? 0}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-surface-muted/40 p-2.5">
                    <p className="text-muted-foreground">Merged Waiters</p>
                    <p className="mt-0.5 font-mono text-base font-bold tabular-nums">
                      {statusData?.totalWaiters ?? 0}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-surface-muted/40 p-2.5">
                    <p className="text-muted-foreground">
                      {effectiveCycleId === "all"
                        ? "Global Completed"
                        : "Cycle Completed"}
                    </p>
                    <p className="mt-0.5 font-mono text-base font-bold tabular-nums">
                      {displayCounts?.COMPLETED.toLocaleString() ?? "—"}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[10px]">
                  <Badge variant="neutral" className="tabular-nums">
                    Timeout: {fetchTimeoutSec}s
                  </Badge>
                  <Badge variant="neutral" className="tabular-nums">
                    Max attempts: {maxAttemptsPerWave}/wave · R
                    {maxRequeueRounds}
                  </Badge>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 border-t border-border/70 pt-3">
                {canResetBreaker && (
                  <Link
                    href="/admin/settings?tab=fetch"
                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] font-medium hover:bg-surface-muted"
                  >
                    Queue Settings
                    <ExternalLink className="h-3 w-3 opacity-60" />
                  </Link>
                )}
                <Link
                  href={`/admin/quarantine${selectedCycleId ? `?cycle=${selectedCycleId}` : ""}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] font-medium hover:bg-surface-muted"
                >
                  Quarantine Queue
                  <ExternalLink className="h-3 w-3 opacity-60" />
                </Link>
                <Link
                  href={`/admin${selectedCycleId ? `?cycle=${selectedCycleId}` : ""}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] font-medium hover:bg-surface-muted"
                >
                  Command Center
                  <ExternalLink className="h-3 w-3 opacity-60" />
                </Link>
              </div>
            </Card>
          </div>

          {/* Filter Toolbar + Table */}
          <Card className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {STATUS_TABS.map((tab) => {
                  const active = statusFilter === tab.key;
                  const count = tabBadgeCount(tab.key);
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => {
                        void setStatusFilter(tab.key);
                        void setOffset(0);
                        setSelectedIds([]);
                      }}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                        active
                          ? "border-accent bg-accent text-on-solid"
                          : "border-border bg-background text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <span>{tab.label}</span>
                      {count !== null && (
                        <span
                          className={cn(
                            "rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                            active
                              ? "bg-surface/20 text-on-solid"
                              : "bg-surface-muted",
                          )}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="inline-flex rounded-lg border border-border bg-background p-0.5 text-[11px]">
                {(
                  [
                    ["cycle", "Active Cycle"],
                    ["all", "All Cycles"],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      void setScope(val);
                      void setOffset(0);
                      setSelectedIds([]);
                    }}
                    className={cn(
                      "rounded-md px-2.5 py-1 font-medium transition-colors",
                      scope === val
                        ? "bg-accent text-on-solid"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[210px] flex-1">
                <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search job ID, URL, error code, or worker ID..."
                  className="h-8 pl-8 text-xs"
                />
              </div>

              <Select
                value={hostFilter}
                onValueChange={(v) => {
                  void setHostFilter(v);
                  void setOffset(0);
                }}
              >
                <SelectTrigger className="h-8 w-[170px] text-xs">
                  <SelectValue placeholder="All hosts" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Hosts</SelectItem>
                  {hostsFacet.map((h) => (
                    <SelectItem key={h} value={h}>
                      {h}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={errorFilter}
                onValueChange={(v) => {
                  void setErrorFilter(v);
                  void setOffset(0);
                }}
              >
                <SelectTrigger className="h-8 w-[170px] text-xs">
                  <SelectValue placeholder="All errors" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Error Codes</SelectItem>
                  {errorCodesFacet.map((code) => (
                    <SelectItem key={code} value={code}>
                      {code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={sortBy}
                onValueChange={(v) => {
                  void setSortBy(v);
                  void setOffset(0);
                }}
              >
                <SelectTrigger className="h-8 w-[145px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="newest">Newest First</SelectItem>
                  <SelectItem value="oldest">Oldest First</SelectItem>
                  <SelectItem value="next_run">Next Run Soonest</SelectItem>
                  <SelectItem value="attempts_desc">Most Attempts</SelectItem>
                </SelectContent>
              </Select>

              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => {
                    void setStatusFilter("ALL");
                    void setHostFilter("all");
                    void setErrorFilter("all");
                    setSearchInput("");
                    void setSearchQuery(null);
                    void setOffset(0);
                  }}
                >
                  Reset Filters
                </Button>
              )}

              {retryableVisibleIds.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => {
                    setSelectedIds((prev) =>
                      prev.length === retryableVisibleIds.length
                        ? []
                        : retryableVisibleIds,
                    );
                  }}
                >
                  {selectedIds.length === retryableVisibleIds.length
                    ? "Unselect Retryable"
                    : `Select Retryable (${retryableVisibleIds.length})`}
                </Button>
              )}
            </div>

            {/* Bulk Action Bar */}
            {selectedIds.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-accent-border bg-accent-soft px-3 py-2 text-xs">
                <span className="font-semibold text-accent-text">
                  {selectedIds.length} job(s) selected
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 gap-1 text-[11px]"
                    onClick={() => {
                      setActionReason("");
                      setPendingAction({
                        kind: "bulk-selected",
                        jobIds: selectedIds,
                        title: `Retry ${selectedIds.length} Selected Job(s)`,
                        desc: "Resets attempt/requeue counters and wakes the fetch worker immediately.",
                      });
                    }}
                  >
                    <RotateCcw className="h-3 w-3" />
                    Retry Selected
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-[11px]"
                    onClick={() => setSelectedIds([])}
                  >
                    Clear
                  </Button>
                </div>
              </div>
            )}

            {jobsQuery.isLoading && jobs.length === 0 ? (
              <div className="space-y-2 py-2">
                {["qsk-1", "qsk-2", "qsk-3", "qsk-4", "qsk-5"].map((k) => (
                  <div
                    key={k}
                    className="flex h-12 animate-pulse items-center gap-4 rounded-lg bg-surface-muted/60 px-3"
                  >
                    <div className="h-4 w-20 rounded-full bg-surface-muted" />
                    <div className="h-3 w-52 rounded bg-surface-muted" />
                    <div className="ml-auto h-3 w-20 rounded bg-surface-muted" />
                  </div>
                ))}
              </div>
            ) : (
              <VirtualTable
                rows={jobs}
                columns={columns}
                getRowKey={(row) => row.id}
                ariaLabel="Submission fetch queue jobs"
                estimateSize={56}
                minWidthClassName="min-w-[1060px]"
                heightClassName="h-[calc(100vh-25rem)] min-h-[26rem]"
                emptyMessage="No fetch queue jobs match the current filters."
                onRowClick={(row) => openJob(row.id)}
              />
            )}

            {/* Pagination */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
              <span>
                Showing {totalJobs === 0 ? 0 : offset + 1}–
                {Math.min(offset + PAGE_SIZE, totalJobs)} of{" "}
                {totalJobs.toLocaleString()} job(s)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 text-[11px]"
                  disabled={offset === 0}
                  onClick={() =>
                    void setOffset(Math.max(0, offset - PAGE_SIZE))
                  }
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 text-[11px]"
                  disabled={offset + PAGE_SIZE >= totalJobs}
                  onClick={() => void setOffset(offset + PAGE_SIZE)}
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </Card>
        </>
      )}

      {/* Job Inspection Drawer */}
      <DetailDrawer
        open={Boolean(inspectJobId)}
        onOpenChange={(open) => {
          if (!open) {
            setInspectJobId(null);
            setRevealUrl(false);
          }
        }}
        title={
          detail
            ? `Fetch Job · ${detail.job.targetHost}`
            : "Loading Fetch Job..."
        }
        description={
          detail ? `Job ID: ${detail.job.id}` : "Fetching details and waiters"
        }
        badge={
          detail && (
            <div className="flex items-center gap-1.5">
              <Badge variant={QUEUE_STATUS_META[detail.job.status].badge}>
                {QUEUE_STATUS_META[detail.job.status].label}
              </Badge>
              {detail.job.isStaleLock && (
                <Badge variant="warning">STALE LOCK</Badge>
              )}
            </div>
          )
        }
        widthClassName="max-w-2xl"
        footer={
          detail && (
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs"
                  disabled={inspectIndex <= 0}
                  onClick={() => {
                    const prev = jobs[inspectIndex - 1];
                    if (prev) openJob(prev.id);
                  }}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs"
                  disabled={inspectIndex < 0 || inspectIndex >= jobs.length - 1}
                  onClick={() => {
                    const next = jobs[inspectIndex + 1];
                    if (next) openJob(next.id);
                  }}
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(detail.job.status === "QUEUED" ||
                  detail.job.status === "REQUEUED") && (
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    className="h-8 gap-1 text-xs"
                    onClick={() => {
                      setActionReason("");
                      setPendingAction({
                        kind: "cancel",
                        jobId: detail.job.id,
                        title: "Cancel Queued Fetch Job",
                        desc: "Marks this job FAILED with ADMIN_CANCELLED so workers skip it. Can be retried later.",
                        destructive: true,
                      });
                    }}
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Cancel Job
                  </Button>
                )}
                {detail.job.status === "FETCHING" && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1 text-xs"
                    onClick={() => {
                      setActionReason("");
                      setPendingAction({
                        kind: "release-lock",
                        jobId: detail.job.id,
                        title: "Release Worker Lock",
                        desc: `Releases lock held by ${detail.job.workerId ?? "worker"} and immediately requeues this job.`,
                      });
                    }}
                  >
                    <Unlock className="h-3.5 w-3.5" />
                    Release Lock
                  </Button>
                )}
                {detail.job.status !== "FETCHING" && (
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 gap-1 text-xs"
                    onClick={() => {
                      setActionReason("");
                      setPendingAction({
                        kind: "retry",
                        jobId: detail.job.id,
                        title: "Retry Fetch Job Now",
                        desc: "Resets attempt count and requeue round and wakes the worker immediately.",
                      });
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Retry Now
                  </Button>
                )}
              </div>
            </div>
          )
        }
      >
        {detailQuery.isLoading || !detail ? (
          <div className="py-12 text-center text-xs text-muted-foreground">
            Loading job diagnostics...
          </div>
        ) : (
          <div className="space-y-4 text-xs">
            {/* Canonical URL (masked by default) */}
            <div className="rounded-lg border border-border bg-background p-3">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="font-semibold text-foreground">
                  Response Sheet URL
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-6 gap-1 px-2 text-[10.5px]"
                    onClick={() => setRevealUrl((v) => !v)}
                  >
                    {revealUrl ? (
                      <>
                        <EyeOff className="h-3 w-3" />
                        Hide Token
                      </>
                    ) : (
                      <>
                        <Eye className="h-3 w-3" />
                        Reveal Token
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-6 gap-1 px-2 text-[10.5px]"
                    onClick={() => {
                      void navigator.clipboard.writeText(
                        detail.job.canonicalUrl,
                      );
                      toast.success("Copied full canonical URL");
                    }}
                  >
                    <Copy className="h-3 w-3" />
                    Copy
                  </Button>
                </div>
              </div>
              <p className="break-all font-mono text-[11px] text-muted-foreground">
                {revealUrl
                  ? detail.job.canonicalUrl
                  : maskSheetUrl(detail.job.canonicalUrl)}
              </p>
            </div>

            {/* Error Diagnostics */}
            {(detail.job.lastErrorCode || detail.job.lastError) && (
              <div className="rounded-lg border border-danger-border bg-danger-soft/60 p-3">
                <div className="flex items-start gap-2">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
                  <div className="space-y-1">
                    <p className="font-mono font-semibold text-danger-foreground">
                      {detail.job.lastErrorCode ?? "ERROR"}
                    </p>
                    {detail.job.lastError && (
                      <p className="text-danger-foreground">
                        {detail.job.lastError}
                      </p>
                    )}
                    {getQueueErrorTip(detail.job.lastErrorCode) && (
                      <p className="text-[11px] text-danger-foreground/90">
                        <strong>Tip:</strong>{" "}
                        {getQueueErrorTip(detail.job.lastErrorCode)}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Primary Submission Link */}
            {detail.job.primarySubmissionId && (
              <div
                className={cn(
                  "flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2.5",
                  detail.job.status === "COMPLETED"
                    ? "border-success-border bg-success-soft/50"
                    : "border-warning-border bg-warning-soft/50",
                )}
              >
                <div
                  className={cn(
                    "flex items-center gap-2",
                    detail.job.status === "COMPLETED"
                      ? "text-success-foreground"
                      : "text-warning-foreground",
                  )}
                >
                  {detail.job.status === "COMPLETED" ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <Clock className="h-4 w-4 shrink-0" />
                  )}
                  <span>
                    {detail.job.status === "COMPLETED"
                      ? "Saved scorecard: "
                      : "Partial scorecard live (excluded from ranks): "}
                    <code className="font-mono">
                      {detail.job.primarySubmissionId.slice(0, 12)}…
                    </code>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="h-7 text-[11px]"
                  >
                    <Link
                      href={`/admin/candidates?cycle=${encodeURIComponent(detail.job.examCycleId)}&q=${encodeURIComponent(detail.job.primarySubmissionId)}`}
                    >
                      Candidate Support
                    </Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 text-[11px]"
                  >
                    <Link
                      href={`/scorecard/${detail.job.primarySubmissionId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Scorecard
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </Button>
                </div>
              </div>
            )}

            {/* Loaded Sections Checklist */}
            {detail.job.partSummary && detail.job.partSummary.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold">
                    <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                    Loaded Sections ({detail.job.loadedParts}/
                    {detail.job.totalParts ?? "?"})
                  </h3>
                  {detail.job.awaitingMetadata && (
                    <Badge variant="warning" className="text-[10px]">
                      Awaiting Name/Roll
                    </Badge>
                  )}
                </div>
                <div className="divide-y divide-border/70 rounded-lg border border-border bg-background">
                  {detail.job.partSummary.map((part) => (
                    <div
                      key={part.index}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11px]"
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <Badge variant="safe" className="font-mono text-[10px]">
                          PART-{part.index + 1}
                        </Badge>
                        <span className="truncate font-medium text-foreground">
                          {part.sections.length > 0
                            ? part.sections.join(", ")
                            : "Section parsed"}
                        </span>
                        <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                          {part.questionCount} Q
                        </span>
                        {part.hasMetadata && (
                          <Badge variant="info" className="text-[9.5px]">
                            Name/Roll
                          </Badge>
                        )}
                      </div>
                      <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                        {format(new Date(part.fetchedAt), "HH:mm:ss")}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Timing & Worker Grid */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {[
                [
                  "Exam Cycle",
                  detail.job.examCycleName ??
                    detail.job.examCycleId.slice(0, 8),
                ],
                [
                  "Attempts / Round",
                  `${detail.job.attemptCount}/${maxAttemptsPerWave} · Round ${detail.job.requeueRound}/${maxRequeueRounds}`,
                ],
                ["Host Breaker", detail.hostState.breakerState],
                ["Worker ID", detail.job.workerId ?? "—"],
                [
                  "Created At",
                  format(new Date(detail.job.createdAt), "dd MMM HH:mm:ss"),
                ],
                [
                  "Next Run At",
                  format(new Date(detail.job.nextRunAt), "dd MMM HH:mm:ss"),
                ],
                [
                  "Locked At",
                  detail.job.lockedAt
                    ? format(new Date(detail.job.lockedAt), "dd MMM HH:mm:ss")
                    : "—",
                ],
                [
                  "Completed At",
                  detail.job.completedAt
                    ? format(
                        new Date(detail.job.completedAt),
                        "dd MMM HH:mm:ss",
                      )
                    : "—",
                ],
                [
                  "HTML SHA-256",
                  detail.job.rawHtmlSha256
                    ? `${detail.job.rawHtmlSha256.slice(0, 12)}…`
                    : "—",
                ],
              ].map(([label, val]) => (
                <div
                  key={label}
                  className="rounded-lg border border-border bg-background px-2.5 py-2"
                >
                  <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                    {label}
                  </p>
                  <p className="mt-0.5 truncate font-mono text-[11px] font-medium text-foreground">
                    {val}
                  </p>
                </div>
              ))}
            </div>

            {/* Merged Waiters */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold">
                  <ListOrdered className="h-3.5 w-3.5 text-muted-foreground" />
                  Merged Waiters ({detail.waiters.length})
                </h3>
                <span className="text-[10.5px] text-muted-foreground">
                  Passcode hashes excluded
                </span>
              </div>
              {detail.waiters.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-3 text-center text-muted-foreground">
                  No waiter rows attached to this job.
                </p>
              ) : (
                <div className="divide-y divide-border/70 rounded-lg border border-border bg-background">
                  {detail.waiters.map((w) => (
                    <div
                      key={w.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11px]"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="neutral">{w.verticalCategory}</Badge>
                        {w.horizontalCategory !== "NONE" && (
                          <Badge variant="neutral">
                            {w.horizontalCategory}
                          </Badge>
                        )}
                        <Badge variant="neutral">{w.gender}</Badge>
                        {w.regionCode && (
                          <Badge variant="neutral">{w.regionCode}</Badge>
                        )}
                        <Badge variant="neutral">{w.paperLanguage}</Badge>
                      </div>
                      <span className="font-mono text-[10.5px] text-muted-foreground tabular-nums">
                        {format(new Date(w.createdAt), "HH:mm:ss")}
                        {w.submissionId ? " · saved" : ""}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Scoped Audit History */}
            <div className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold">
                <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                Job Audit Trail ({detail.auditLogs.length})
              </h3>
              {detail.auditLogs.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-3 text-center text-muted-foreground">
                  No manual admin actions recorded on this job yet.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {detail.auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="rounded-lg border border-border bg-background px-3 py-2 text-[11px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <Badge variant="info" className="text-[10px]">
                            {log.action}
                          </Badge>
                          <span className="text-muted-foreground">
                            {log.actorRole}
                          </span>
                        </div>
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {formatDistanceToNow(new Date(log.createdAt), {
                            addSuffix: true,
                          })}
                        </span>
                      </div>
                      {typeof log.afterJson?.reason === "string" && (
                        <p className="mt-1 text-foreground">
                          {log.afterJson.reason}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </DetailDrawer>

      {/* Audit Reason Modal */}
      <Dialog
        open={Boolean(pendingAction)}
        onOpenChange={(open) => {
          if (!open) {
            setPendingAction(null);
            setActionReason("");
          }
        }}
      >
        <DialogContent>
          <DialogTitle>{pendingAction?.title}</DialogTitle>
          <DialogDescription>{pendingAction?.desc}</DialogDescription>
          <div className="mt-4 space-y-2">
            <Label htmlFor="queue-action-reason" className="text-xs">
              Audit Reason *
            </Label>
            <Input
              id="queue-action-reason"
              placeholder="e.g. SSC portal recovered after outage"
              value={actionReason}
              onChange={(e) => setActionReason(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && pendingAction && actionReason.trim()) {
                  actionMutation.mutate({
                    action: pendingAction,
                    reason: actionReason.trim(),
                  });
                }
              }}
            />
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPendingAction(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              variant={
                pendingAction?.kind === "cancel" && pendingAction.destructive
                  ? "danger"
                  : "default"
              }
              disabled={!actionReason.trim() || actionMutation.isPending}
              onClick={() => {
                if (!pendingAction) return;
                actionMutation.mutate({
                  action: pendingAction,
                  reason: actionReason.trim(),
                });
              }}
            >
              {actionMutation.isPending ? "Applying..." : "Confirm & Audit"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function AdminSubmissionQueuePage() {
  return (
    <RequireAdminSection section="queue">
      <SubmissionQueueContent />
    </RequireAdminSection>
  );
}
