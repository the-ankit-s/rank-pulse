"use client";

import {
  ADMIN_ROLES,
  type AdminRole,
  AUDIT_LOG_CATEGORIES,
  type AuditLogCategory,
} from "@repo/shared";
import { useQuery } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import {
  Activity,
  Bot,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  LayoutList,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Table2,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { parseAsInteger, parseAsString, useQueryState } from "nuqs";
import { Suspense, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import {
  RequireAdminSection,
  useAdminContext,
} from "@/components/admin/admin-shell";
import { AuditDetailDrawer } from "@/components/admin/audit/audit-detail-drawer";
import { AuditTimeline } from "@/components/admin/audit/audit-timeline";
import {
  AUDIT_CATEGORY_LABELS,
  extractAuditReason,
  formatActionTitle,
  formatActorDisplay,
  getActionBadgeVariant,
  resolveTargetHref,
  summarizeAuditChange,
} from "@/components/admin/audit/json-diff";
import { VirtualTable } from "@/components/admin/virtual-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { QueryErrorState } from "@/components/ui/query-error-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { isSuperAdmin } from "@/lib/admin/rbac";
import { type AuditLogRow, adminApi } from "@/lib/admin-api";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 50;
const EXPORT_CAP = 2000;

const DATE_PRESETS = [
  { id: "ALL", label: "All Time", hours: 0 },
  { id: "24H", label: "24h", hours: 24 },
  { id: "7D", label: "7d", hours: 24 * 7 },
  { id: "30D", label: "30d", hours: 24 * 30 },
] as const;

function AuditLogsContent() {
  const { user } = useAdminContext();
  const canExport = isSuperAdmin(user.role);

  const [q, setQ] = useQueryState("q", parseAsString.withDefault(""));
  const [searchInput, setSearchInput] = useState(q);
  const [viewMode, setViewMode] = useQueryState(
    "view",
    parseAsString.withDefault("table"),
  );
  const [category, setCategory] = useQueryState(
    "cat",
    parseAsString.withDefault("ALL"),
  );
  const [actorRole, setActorRole] = useQueryState(
    "role",
    parseAsString.withDefault("ALL"),
  );
  const [actorUserId, setActorUserId] = useQueryState(
    "actor",
    parseAsString.withDefault("ALL"),
  );
  const [action, setAction] = useQueryState(
    "action",
    parseAsString.withDefault("ALL"),
  );
  const [targetType, setTargetType] = useQueryState(
    "target",
    parseAsString.withDefault("ALL"),
  );
  const [targetId, setTargetId] = useQueryState(
    "targetId",
    parseAsString.withDefault(""),
  );
  const [requestId, setRequestId] = useQueryState(
    "req",
    parseAsString.withDefault(""),
  );
  const [range, setRange] = useQueryState(
    "range",
    parseAsString.withDefault("ALL"),
  );
  const [fromDate, setFromDate] = useQueryState(
    "fromDate",
    parseAsString.withDefault(""),
  );
  const [toDate, setToDate] = useQueryState(
    "toDate",
    parseAsString.withDefault(""),
  );
  const [offset, setOffset] = useQueryState(
    "offset",
    parseAsInteger.withDefault(0),
  );

  const [pollIntervalMs, setPollIntervalMs] = useState(0);
  const [clockTick, setClockTick] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  // Keep search input synchronized on back/forward navigation or pivot chip clicks.
  useEffect(() => {
    setSearchInput(q);
  }, [q]);

  // Debounce free-text search into URL query.
  useEffect(() => {
    const t = setTimeout(() => {
      if (searchInput !== q) {
        void setQ(searchInput || null);
        void setOffset(0);
      }
    }, 280);
    return () => clearTimeout(t);
  }, [searchInput, q, setQ, setOffset]);

  // Refresh rolling date bounds when live polling is enabled.
  useEffect(() => {
    if (pollIntervalMs <= 0) return;
    const t = setInterval(() => setClockTick((n) => n + 1), pollIntervalMs);
    return () => clearInterval(t);
  }, [pollIntervalMs]);

  const { fromIso, toIso } = useMemo(() => {
    void clockTick;
    if (fromDate || toDate) {
      return {
        fromIso: fromDate
          ? new Date(`${fromDate}T00:00:00`).toISOString()
          : undefined,
        toIso: toDate
          ? new Date(`${toDate}T23:59:59.999`).toISOString()
          : undefined,
      };
    }
    const preset = DATE_PRESETS.find((p) => p.id === range);
    if (!preset || preset.hours <= 0) {
      return { fromIso: undefined, toIso: undefined };
    }
    return {
      fromIso: new Date(
        Date.now() - preset.hours * 60 * 60 * 1000,
      ).toISOString(),
      toIso: undefined,
    };
  }, [range, fromDate, toDate, clockTick]);

  const queryParams = useMemo(
    () => ({
      ...(q.trim() ? { q: q.trim() } : {}),
      ...(category !== "ALL" ? { category: category as AuditLogCategory } : {}),
      ...(actorRole !== "ALL" ? { actorRole: actorRole as AdminRole } : {}),
      ...(actorUserId !== "ALL" ? { actorUserId } : {}),
      ...(action !== "ALL" ? { action } : {}),
      ...(targetType !== "ALL" ? { targetType } : {}),
      ...(targetId.trim() ? { targetId: targetId.trim() } : {}),
      ...(requestId.trim() ? { requestId: requestId.trim() } : {}),
      ...(fromIso ? { from: fromIso } : {}),
      ...(toIso ? { to: toIso } : {}),
      limit: PAGE_SIZE,
      offset,
    }),
    [
      q,
      category,
      actorRole,
      actorUserId,
      action,
      targetType,
      targetId,
      requestId,
      fromIso,
      toIso,
      offset,
    ],
  );

  const {
    data: facets,
    isError: isFacetsError,
    error: facetsError,
    isFetching: isFacetsFetching,
    refetch: refetchFacets,
  } = useQuery({
    queryKey: ["admin", "audit-logs-facets"],
    queryFn: adminApi.getAuditLogFacets,
    staleTime: 20_000,
    refetchInterval: pollIntervalMs > 0 ? pollIntervalMs : false,
  });

  const {
    data,
    isFetching,
    isError: isLogsError,
    error: logsError,
    refetch: refetchLogs,
  } = useQuery({
    queryKey: ["admin", "audit-logs", queryParams],
    queryFn: () => adminApi.listAuditLogs(queryParams),
    refetchInterval: pollIntervalMs > 0 ? pollIntervalMs : false,
  });

  const logs = data?.logs ?? [];
  const total = data?.total ?? 0;

  const selectedIndex = logs.findIndex((l) => l.id === selectedId);
  const selected: AuditLogRow | null =
    selectedIndex >= 0 ? (logs[selectedIndex] ?? null) : null;

  const activeFilters = [
    q.trim()
      ? {
          label: `Search: ${q.trim()}`,
          clear: () => {
            setSearchInput("");
            void setQ("");
          },
        }
      : null,
    category !== "ALL"
      ? {
          label: `Category: ${AUDIT_CATEGORY_LABELS[category as AuditLogCategory] ?? category}`,
          clear: () => void setCategory("ALL"),
        }
      : null,
    actorRole !== "ALL"
      ? { label: `Role: ${actorRole}`, clear: () => void setActorRole("ALL") }
      : null,
    actorUserId !== "ALL"
      ? {
          label: `Actor: ${actorUserId.length > 16 ? `${actorUserId.slice(0, 12)}…` : actorUserId}`,
          clear: () => void setActorUserId("ALL"),
        }
      : null,
    action !== "ALL"
      ? {
          label: `Action: ${formatActionTitle(action)}`,
          clear: () => void setAction("ALL"),
        }
      : null,
    targetType !== "ALL"
      ? {
          label: `Target: ${targetType}`,
          clear: () => void setTargetType("ALL"),
        }
      : null,
    targetId.trim()
      ? {
          label: `Target ID: ${targetId.slice(0, 10)}…`,
          clear: () => void setTargetId(""),
        }
      : null,
    requestId.trim()
      ? {
          label: `Request: ${requestId.slice(0, 10)}…`,
          clear: () => void setRequestId(""),
        }
      : null,
    fromDate || toDate
      ? {
          label: `Dates: ${fromDate || "…"} → ${toDate || "…"}`,
          clear: () => {
            void setFromDate("");
            void setToDate("");
          },
        }
      : range !== "ALL"
        ? { label: `Window: ${range}`, clear: () => void setRange("ALL") }
        : null,
  ].filter(Boolean) as Array<{ label: string; clear: () => void }>;

  const clearAll = () => {
    setSearchInput("");
    void setQ("");
    void setCategory("ALL");
    void setActorRole("ALL");
    void setActorUserId("ALL");
    void setAction("ALL");
    void setTargetType("ALL");
    void setTargetId("");
    void setRequestId("");
    void setRange("ALL");
    void setFromDate("");
    void setToDate("");
    void setOffset(0);
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      await adminApi.exportAuditLogsCsv(queryParams);
      if (total > EXPORT_CAP) {
        toast.warning(
          `Exported latest ${EXPORT_CAP.toLocaleString()} of ${total.toLocaleString()} matching rows (CSV cap). Narrow dates to export older records.`,
        );
      } else {
        toast.success("Exported filtered audit logs CSV");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Export failed");
    } finally {
      setExporting(false);
    }
  };

  const handleCopyJson = () => {
    void navigator.clipboard
      .writeText(JSON.stringify(logs, null, 2))
      .then(() =>
        toast.success(`Copied ${logs.length} visible row(s) as JSON`),
      );
  };

  const isExportCapped = total > EXPORT_CAP;

  return (
    <TooltipProvider delayDuration={150}>
      <div className="space-y-4">
        <AdminPageHeader
          title="Immutable Audit Log Explorer"
          description="Read-only record of every admin & system mutation with plain-English summaries, deep links, pivot filters, and highlighted JSON diffs."
          badge={
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="neutral" className="tabular-nums">
                {total.toLocaleString()} Matched
              </Badge>
              {pollIntervalMs > 0 && (
                <Badge variant="info" className="gap-1.5">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-info" />
                  Live · {pollIntervalMs / 1000}s
                </Badge>
              )}
            </div>
          }
          secondaryAction={
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={String(pollIntervalMs)}
                onValueChange={(v) => setPollIntervalMs(Number(v))}
              >
                <SelectTrigger
                  className="h-8 w-[108px] text-xs"
                  aria-label="Auto-refresh interval"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">Refresh Off</SelectItem>
                  <SelectItem value="10000">Every 10s</SelectItem>
                  <SelectItem value="30000">Every 30s</SelectItem>
                </SelectContent>
              </Select>
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs"
                tooltip="Reload audit logs and live counts"
                onClick={() => {
                  setClockTick((n) => n + 1);
                  void refetchLogs();
                  void refetchFacets();
                }}
              >
                <RefreshCw
                  className={cn("h-3.5 w-3.5", isFetching && "animate-spin")}
                />
                Refresh
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs"
                disabled={logs.length === 0}
                tooltip="Copy the current visible page of entries as JSON"
                onClick={handleCopyJson}
              >
                <Copy className="h-3.5 w-3.5" />
                Copy JSON
              </Button>
            </div>
          }
          primaryAction={
            canExport ? (
              <Button
                size="sm"
                variant={isExportCapped ? "outline" : "default"}
                className="h-8 text-xs"
                disabled={exporting || total === 0}
                tooltip={
                  isExportCapped
                    ? `Matches ${total.toLocaleString()} rows; CSV export caps at the newest 2,000 rows.`
                    : "Export matching audit logs to CSV (self-audited)"
                }
                onClick={handleExport}
              >
                <Download className="h-3.5 w-3.5" />
                {exporting
                  ? "Exporting..."
                  : isExportCapped
                    ? "Export CSV (2k cap)"
                    : "Export CSV"}
              </Button>
            ) : undefined
          }
        />

        {/* Interactive 5-Card KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <button
            type="button"
            onClick={() => {
              void setFromDate("");
              void setToDate("");
              void setRange("24H");
              void setCategory("ALL");
              void setOffset(0);
            }}
            className="rounded-xl border border-border bg-surface p-3.5 text-left transition-colors hover:border-accent-border"
          >
            <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
              <span>Last 24 Hours</span>
              <Clock className="h-3.5 w-3.5 text-accent" />
            </div>
            <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">
              {(facets?.last24hCount ?? 0).toLocaleString()}
            </p>
            <p className="mt-0.5 text-[10.5px] text-muted-foreground">
              Click to filter 24h window
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              void setFromDate("");
              void setToDate("");
              void setRange("24H");
              void setCategory("DESTRUCTIVE");
              void setOffset(0);
            }}
            className="rounded-xl border border-border bg-surface p-3.5 text-left transition-colors hover:border-danger-border"
          >
            <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
              <span>Destructive / Rollbacks</span>
              <ShieldAlert className="h-3.5 w-3.5 text-danger" />
            </div>
            <p className="mt-1 text-2xl font-bold tabular-nums text-danger-foreground">
              {(facets?.destructive24hCount ?? 0).toLocaleString()}
            </p>
            <p className="mt-0.5 text-[10.5px] text-muted-foreground">
              In last 24h · click to inspect
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              void setFromDate("");
              void setToDate("");
              void setRange("24H");
              void setOffset(0);
            }}
            className="rounded-xl border border-border bg-surface p-3.5 text-left transition-colors hover:border-info-border"
          >
            <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
              <span>Active Actors (24h)</span>
              <Users className="h-3.5 w-3.5 text-info" />
            </div>
            <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">
              {(facets?.activeActors24hCount ?? 0).toLocaleString()}
            </p>
            <p className="mt-0.5 text-[10.5px] text-muted-foreground">
              Admins &amp; system jobs
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              void setCategory("EXPORTS");
              void setOffset(0);
            }}
            className="rounded-xl border border-border bg-surface p-3.5 text-left transition-colors hover:border-warning-border"
          >
            <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
              <span>Exports (24h)</span>
              <Activity className="h-3.5 w-3.5 text-warning" />
            </div>
            <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">
              {(facets?.exports24hCount ?? 0).toLocaleString()}
            </p>
            <p className="mt-0.5 text-[10.5px] text-muted-foreground">
              Self-audited data exports
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              void setFromDate("");
              void setToDate("");
              void setRange("24H");
              void setCategory("SECURITY");
              void setOffset(0);
            }}
            className="col-span-2 rounded-xl border border-border bg-surface p-3.5 text-left transition-colors hover:border-danger-border lg:col-span-1"
          >
            <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
              <span>Blocked Claims (24h)</span>
              <ShieldAlert className="h-3.5 w-3.5 text-danger" />
            </div>
            <p className="mt-1 text-2xl font-bold tabular-nums text-danger-foreground">
              {(facets?.blockedClaims24hCount ?? 0).toLocaleString()}
            </p>
            <p className="mt-0.5 text-[10.5px] text-muted-foreground">
              Fake-claim guard · filter Security
            </p>
          </button>
        </div>

        {isFacetsError && (
          <QueryErrorState
            variant="inline"
            error={facetsError}
            isRetrying={isFacetsFetching}
            onRetry={() => void refetchFacets()}
          />
        )}

        {/* Category Tabs + View Switcher + Filter Toolbar */}
        <Card className="space-y-3 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {AUDIT_LOG_CATEGORIES.map((cat) => {
                const active = category === cat;
                const count = facets?.categoryCounts?.[cat];
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      void setCategory(cat);
                      void setOffset(0);
                    }}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                      active
                        ? "border-accent bg-accent text-accent-foreground"
                        : "border-border bg-background text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <span>{AUDIT_CATEGORY_LABELS[cat]}</span>
                    {count !== undefined && (
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                          active
                            ? "bg-on-solid/20 text-accent-foreground"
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
              <button
                type="button"
                onClick={() => void setViewMode("table")}
                className={cn(
                  "inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors",
                  viewMode !== "timeline"
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Table2 className="h-3 w-3" />
                Table
              </button>
              <button
                type="button"
                onClick={() => void setViewMode("timeline")}
                className={cn(
                  "inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors",
                  viewMode === "timeline"
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <LayoutList className="h-3 w-3" />
                Timeline
              </button>
            </div>
          </div>

          <div className="grid gap-2.5 md:grid-cols-12">
            <div className="relative min-w-0 md:col-span-4">
              <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                className="h-8 pl-8 text-xs"
                placeholder="Search email, reason, action, target, request ID..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>

            <div className="md:col-span-3">
              <Select
                value={actorUserId}
                onValueChange={(v) => {
                  void setActorUserId(v);
                  void setOffset(0);
                }}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="All Actors" />
                </SelectTrigger>
                <SelectContent className="max-h-64">
                  <SelectItem value="ALL">All Actors</SelectItem>
                  {(facets?.actors ?? []).map((a) => {
                    const display = formatActorDisplay({
                      actorUserId: a.id,
                      actorEmail: a.email,
                      actorName: a.name,
                    });
                    return (
                      <SelectItem key={a.id} value={a.id}>
                        {display.label} ({a.count})
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>

            <div className="md:col-span-3">
              <Select
                value={action}
                onValueChange={(v) => {
                  void setAction(v);
                  void setOffset(0);
                }}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="All Actions" />
                </SelectTrigger>
                <SelectContent className="max-h-64">
                  <SelectItem value="ALL">All Actions</SelectItem>
                  {(facets?.actions ?? []).map((act) => (
                    <SelectItem key={act} value={act}>
                      {formatActionTitle(act)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="md:col-span-2">
              <Select
                value={targetType}
                onValueChange={(v) => {
                  void setTargetType(v);
                  void setOffset(0);
                }}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="All Targets" />
                </SelectTrigger>
                <SelectContent className="max-h-64">
                  <SelectItem value="ALL">All Targets</SelectItem>
                  {(facets?.targetTypes ?? []).map((tt) => (
                    <SelectItem key={tt} value={tt}>
                      {tt}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(["ALL", ...ADMIN_ROLES] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    void setActorRole(r);
                    void setOffset(0);
                  }}
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors",
                    actorRole === r
                      ? "border-accent bg-accent-soft text-accent-text"
                      : "border-border bg-background text-muted-foreground hover:text-foreground",
                  )}
                >
                  {r === "ALL" ? "All Roles" : r}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1">
                {DATE_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      void setFromDate("");
                      void setToDate("");
                      void setRange(p.id);
                      void setOffset(0);
                    }}
                    className={cn(
                      "rounded-md border px-2 py-1 text-[10px] font-medium transition-colors",
                      !fromDate && !toDate && range === p.id
                        ? "border-accent bg-accent text-accent-foreground"
                        : "border-border bg-background text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1 text-[10.5px] text-muted-foreground">
                <Input
                  type="date"
                  aria-label="From date"
                  className="h-7 w-[124px] px-2 text-[11px]"
                  value={fromDate}
                  onChange={(e) => {
                    void setFromDate(e.target.value);
                    void setOffset(0);
                  }}
                />
                <span>to</span>
                <Input
                  type="date"
                  aria-label="To date"
                  className="h-7 w-[124px] px-2 text-[11px]"
                  value={toDate}
                  onChange={(e) => {
                    void setToDate(e.target.value);
                    void setOffset(0);
                  }}
                />
              </div>
              {activeFilters.length > 0 && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 gap-1 text-[11px]"
                  onClick={clearAll}
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </Button>
              )}
            </div>
          </div>

          {activeFilters.length > 0 && (
            <div className="flex flex-wrap gap-1.5 border-t border-border/70 pt-2">
              {activeFilters.map((f) => (
                <button
                  key={f.label}
                  type="button"
                  onClick={f.clear}
                  className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2 py-0.5 text-[11px] text-foreground hover:bg-surface-hover"
                >
                  {f.label}
                  <X className="h-3 w-3 text-muted-foreground" />
                </button>
              ))}
            </div>
          )}
        </Card>

        {isLogsError && (
          <QueryErrorState
            variant="inline"
            error={logsError}
            isRetrying={isFetching}
            onRetry={() => void refetchLogs()}
          />
        )}

        {viewMode === "timeline" ? (
          <AuditTimeline
            logs={logs}
            isFetching={isFetching}
            onSelect={(id) => setSelectedId(id)}
          />
        ) : (
          <VirtualTable
            rows={logs}
            getRowKey={(l) => l.id}
            ariaLabel="Audit logs table"
            minWidthClassName="min-w-[1040px]"
            estimateSize={56}
            heightClassName="h-[calc(100vh-25rem)] min-h-[24rem]"
            emptyMessage={
              isFetching
                ? "Loading audit logs..."
                : "No audit log entries match the current filters."
            }
            onRowClick={(l) => setSelectedId(l.id)}
            columns={[
              {
                key: "time",
                header: "When",
                width: "126px",
                render: (l) => (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <div className="cursor-default leading-tight">
                        <p className="text-[11px] font-medium text-foreground tabular-nums">
                          {formatDistanceToNow(new Date(l.createdAt), {
                            addSuffix: true,
                          })}
                        </p>
                        <p className="font-mono text-[10px] text-muted-foreground tabular-nums">
                          {format(new Date(l.createdAt), "dd MMM HH:mm")}
                        </p>
                      </div>
                    </TooltipTrigger>
                    <TooltipContent>
                      {format(new Date(l.createdAt), "dd MMM yyyy, HH:mm:ss")}
                    </TooltipContent>
                  </Tooltip>
                ),
              },
              {
                key: "actor",
                header: "Actor",
                width: "196px",
                render: (l) => {
                  const actor = formatActorDisplay(l);
                  return (
                    <div className="min-w-0 leading-tight">
                      <p className="flex items-center gap-1 truncate text-[11px] font-medium text-foreground">
                        {actor.isSystem && (
                          <Bot className="h-3 w-3 shrink-0 text-muted-foreground" />
                        )}
                        <span className="truncate">{actor.label}</span>
                      </p>
                      <div className="mt-0.5 flex items-center gap-1">
                        <Badge
                          variant="neutral"
                          className="px-1.5 py-0 text-[9px]"
                        >
                          {l.actorRole}
                        </Badge>
                        {actor.isSystem && (
                          <Badge
                            variant="info"
                            className="px-1.5 py-0 text-[9px]"
                          >
                            System
                          </Badge>
                        )}
                      </div>
                    </div>
                  );
                },
              },
              {
                key: "action",
                header: "Action",
                width: "215px",
                render: (l) => (
                  <div className="min-w-0 leading-tight">
                    <Badge
                      variant={getActionBadgeVariant(l.action)}
                      className="text-[10px]"
                    >
                      {formatActionTitle(l.action)}
                    </Badge>
                    <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
                      {l.action}
                    </p>
                  </div>
                ),
              },
              {
                key: "summary",
                header: "Summary & Reason",
                width: "minmax(220px, 1.5fr)",
                render: (l) => {
                  const summary = summarizeAuditChange(
                    l.action,
                    l.beforeJson,
                    l.afterJson,
                  );
                  const reason = extractAuditReason(l.afterJson);
                  return (
                    <div className="min-w-0 leading-tight">
                      <p className="truncate font-mono text-[11px] text-foreground">
                        {summary}
                      </p>
                      {reason && (
                        <p className="mt-0.5 truncate text-[10.5px] italic text-muted-foreground">
                          &ldquo;{reason}&rdquo;
                        </p>
                      )}
                    </div>
                  );
                },
              },
              {
                key: "target",
                header: "Target",
                width: "176px",
                render: (l) => {
                  const href = resolveTargetHref(
                    l.targetType,
                    l.targetId,
                    l.action,
                  );
                  return href ? (
                    <Link
                      href={href}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex min-w-0 items-center gap-1 truncate font-mono text-[11px] text-accent-text hover:underline"
                    >
                      <span className="truncate">
                        {l.targetType}:{l.targetId.slice(0, 8)}
                      </span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </Link>
                  ) : (
                    <span className="truncate font-mono text-[11px] text-muted-foreground">
                      {l.targetType}:{l.targetId.slice(0, 8)}
                    </span>
                  );
                },
              },
              {
                key: "diff",
                header: "",
                width: "80px",
                align: "right",
                render: (l) => (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedId(l.id);
                    }}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Diff
                  </Button>
                ),
              },
            ]}
          />
        )}

        <div className="flex items-center justify-between text-xs tabular-nums text-muted-foreground">
          <span>
            Showing {total === 0 ? 0 : offset + 1}–
            {Math.min(offset + logs.length, total)} of {total.toLocaleString()}
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={offset === 0}
              onClick={() => void setOffset(Math.max(0, offset - PAGE_SIZE))}
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={offset + PAGE_SIZE >= total}
              onClick={() => void setOffset(offset + PAGE_SIZE)}
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        <AuditDetailDrawer
          selected={selected}
          selectedIndex={selectedIndex}
          totalVisible={logs.length}
          onClose={() => setSelectedId(null)}
          onPrev={() => {
            const prev = logs[selectedIndex - 1];
            if (prev) setSelectedId(prev.id);
          }}
          onNext={() => {
            const next = logs[selectedIndex + 1];
            if (next) setSelectedId(next.id);
          }}
          onFilterByActor={(id) => {
            void setActorUserId(id);
            void setOffset(0);
            setSelectedId(null);
          }}
          onFilterByTarget={(tt, tid) => {
            void setTargetType(tt);
            void setTargetId(tid);
            void setOffset(0);
            setSelectedId(null);
          }}
          onFilterByRequestId={(rid) => {
            void setRequestId(rid);
            void setOffset(0);
            setSelectedId(null);
          }}
        />
      </div>
    </TooltipProvider>
  );
}

export default function AdminAuditPage() {
  return (
    <RequireAdminSection section="audit">
      <Suspense
        fallback={
          <div className="p-8 text-center text-xs text-muted-foreground">
            Loading audit explorer...
          </div>
        }
      >
        <AuditLogsContent />
      </Suspense>
    </RequireAdminSection>
  );
}
