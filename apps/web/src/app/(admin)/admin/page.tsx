"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  FileCode2,
  FileKey2,
  ListOrdered,
  MessageSquareWarning,
  Plus,
  RefreshCw,
  ScrollText,
  Search,
  Send,
  ShieldAlert,
  UserCheck,
  UserSearch,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { useAdminContext } from "@/components/admin/admin-shell";
import { IncidentBanner } from "@/components/admin/command-center/incident-banner";
import { SystemHealthPanel } from "@/components/admin/command-center/system-health-panel";
import { VelocityNormStrip } from "@/components/admin/command-center/velocity-norm-strip";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { HelpTooltip } from "@/components/ui/help-tooltip";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  ADMIN_PREF_KEYS,
  usePersistedBoolean,
  usePersistedEnum,
} from "@/lib/admin/prefs";
import { canAccessSection, isSuperAdmin, ROLE_LABELS } from "@/lib/admin/rbac";
import { adminApi } from "@/lib/admin-api";
import { extractApiError } from "@/lib/http";
import { cn } from "@/lib/utils";

const DENSITY_OPTIONS = ["compact", "comfortable"] as const;
type CycleStatusFilter = "ALL" | "ACTIVE" | "DRAFT" | "ARCHIVED";

function formatActionLabel(action: string): string {
  return action
    .split("_")
    .map((part) =>
      part.length > 0 ? part[0] + part.slice(1).toLowerCase() : part,
    )
    .join(" ");
}

function roleBadgeVariant(role: string): "safe" | "info" | "neutral" {
  if (role === "SUPER_ADMIN") return "safe";
  if (role === "KEY_MODERATOR") return "info";
  return "neutral";
}

function parsePctNumber(pct: string): number {
  const num = Number(pct);
  return Number.isFinite(num) ? num : 0;
}

export default function AdminCommandCenterPage() {
  const {
    user,
    examCycles,
    selectedCycle,
    selectedCycleId,
    setSelectedCycleId,
    overview,
    overviewFetching,
    overviewPollMs,
    setOverviewPollMs,
    refetchCycles,
    refetchOverview,
    openQuickJump,
  } = useAdminContext();
  const queryClient = useQueryClient();

  const [density, setDensity] = usePersistedEnum(
    ADMIN_PREF_KEYS.overviewDensity,
    "compact",
    DENSITY_OPTIONS,
  );
  const compact = density === "compact";
  const [readinessCollapsed, setReadinessCollapsed] = usePersistedBoolean(
    ADMIN_PREF_KEYS.overviewReadinessCollapsed,
    false,
  );
  const [cycleSearch, setCycleSearch] = useState("");
  const [cycleStatusFilter, setCycleStatusFilter] =
    useState<CycleStatusFilter>("ALL");

  const cycleSuffix = selectedCycleId
    ? `?cycle=${encodeURIComponent(selectedCycleId)}`
    : "";

  const canRefreshRanks =
    user.role === "SUPER_ADMIN" || user.role === "KEY_MODERATOR";
  const canSeeModeration =
    canAccessSection(user.role, "quarantine") ||
    canAccessSection(user.role, "objections");

  const pollInterval: number | false =
    overviewPollMs > 0 ? overviewPollMs : false;

  const queueQuery = useQuery({
    queryKey: ["admin", "fetch-queue-status"],
    queryFn: () => adminApi.getFetchQueueStatus(),
    enabled: canSeeModeration,
    refetchInterval: pollInterval,
  });

  const settingsQuery = useQuery({
    queryKey: ["admin", "runtime-settings"],
    queryFn: adminApi.getRuntimeSettings,
    enabled: canSeeModeration,
    refetchInterval: pollInterval,
  });

  const alertsQuery = useQuery({
    queryKey: ["admin", "alerts", "status"],
    queryFn: adminApi.getAlertsStatus,
    enabled: canSeeModeration,
    refetchInterval: pollInterval,
  });

  const refreshAll = () => {
    refetchCycles();
    refetchOverview();
    if (canSeeModeration) {
      void queueQuery.refetch();
      void settingsQuery.refetch();
      void alertsQuery.refetch();
    }
  };

  const isRefreshingAny =
    overviewFetching ||
    queueQuery.isFetching ||
    settingsQuery.isFetching ||
    alertsQuery.isFetching;

  const recalcRanksMutation = useMutation({
    mutationFn: () => adminApi.refreshRanks(selectedCycleId),
    onSuccess: () => {
      toast.success("Analytics cache cleared and rank refresh recorded");
      refetchCycles();
      refetchOverview();
      void queryClient.invalidateQueries({
        queryKey: ["admin", "audit-logs"],
      });
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const filteredCycles = useMemo(() => {
    const q = cycleSearch.trim().toLowerCase();
    return examCycles.filter((cycle) => {
      if (cycleStatusFilter !== "ALL" && cycle.status !== cycleStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        cycle.name.toLowerCase().includes(q) ||
        cycle.examBody.toLowerCase().includes(q) ||
        cycle.slug.toLowerCase().includes(q)
      );
    });
  }, [cycleSearch, cycleStatusFilter, examCycles]);

  if (!selectedCycle) {
    return (
      <div className="space-y-6">
        <AdminPageHeader
          title="Command Center"
          description={`Signed in as ${user.email} · ${ROLE_LABELS[user.role]}`}
          primaryAction={
            canAccessSection(user.role, "exam-cycles") ? (
              <Button asChild size="sm">
                <Link href="/admin/exam-cycles">
                  <Plus className="h-3.5 w-3.5" />
                  Create First Exam Cycle
                </Link>
              </Button>
            ) : undefined
          }
        />
        <Card className="p-10 text-center">
          <Activity className="mx-auto h-8 w-8 text-muted-foreground" />
          <h2 className="mt-3 text-base font-semibold">No Exam Cycles Yet</h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
            Create an exam cycle and assign a parser template to unlock live
            submission metrics, normalization readiness, and moderation queues.
          </p>
        </Card>
      </div>
    );
  }

  const parser = overview?.readiness.activeParserProfile ?? null;
  const formula = overview?.readiness.activeNormalizationFormula ?? null;
  const release = overview?.readiness.activeAnswerKeyRelease ?? null;
  const attendanceCount = overview?.readiness.attendanceRowCount ?? 0;
  const vacancyCount = overview?.readiness.vacancyRowCount ?? 0;

  const failureThreshold = parsePctNumber(
    overview?.parseFailureThresholdPct ??
      selectedCycle.parseFailureThresholdPct,
  );
  const failureRate = parsePctNumber(
    overview?.parseWindow.failureRatePct ?? "0",
  );
  const isFailureAlert =
    (overview?.parseWindow.total ?? 0) > 0 && failureRate >= failureThreshold;

  const readinessSteps = [
    {
      step: 1,
      title: "Exam Config",
      ready: selectedCycle.status === "ACTIVE",
      label:
        selectedCycle.status === "ACTIVE"
          ? `Active · ${selectedCycle.regionType === "RRB_ZONES_21" ? "21 RRB Zones" : "36 States/UTs"}`
          : `${selectedCycle.status} · ${selectedCycle.supportedLanguages.length} langs`,
      tooltip: `Cycle ID: ${selectedCycle.id}`,
      href: `/admin/exam-cycles${cycleSuffix}`,
      cta: "Configure",
      allowed: canAccessSection(user.role, "exam-cycles"),
    },
    {
      step: 2,
      title: "Assigned Parser",
      ready: Boolean(parser),
      label: parser
        ? `v${parser.version}${selectedCycle.activeParserSummary?.variantKey ? ` · ${selectedCycle.activeParserSummary.variantKey}` : ""}`
        : "Unset",
      tooltip: parser
        ? `Parser Profile UUID: ${parser.id}`
        : "No parser profile assigned yet",
      href: `/admin/parser${cycleSuffix}`,
      cta: "Assign",
      allowed: canAccessSection(user.role, "parser"),
    },
    {
      step: 3,
      title: "Normalization",
      ready: Boolean(formula),
      label: formula
        ? `v${formula.version}${formula.presetName ? ` · ${formula.presetName}` : ""}`
        : "Unset",
      tooltip: formula
        ? `Formula UUID: ${formula.id}`
        : "No normalization formula published yet",
      href: `/admin/normalization${cycleSuffix}`,
      cta: "Configure",
      allowed: canAccessSection(user.role, "normalization"),
    },
    {
      step: 4,
      title: "Ranks & Cutoffs",
      ready: Boolean(release) || attendanceCount > 0 || vacancyCount > 0,
      label: release
        ? `Key v${release.version} (${release.stage})`
        : vacancyCount > 0 || attendanceCount > 0
          ? `${attendanceCount} att. · ${vacancyCount} posts`
          : "Unset",
      tooltip: release
        ? `Answer Key Release UUID: ${release.id}`
        : "Configure attendance/vacancies or publish a final answer key release.",
      href: canAccessSection(user.role, "data")
        ? `/admin/data${cycleSuffix}`
        : `/admin/final-key${cycleSuffix}`,
      cta: "Configure",
      allowed:
        canAccessSection(user.role, "data") ||
        canAccessSection(user.role, "final-key"),
    },
  ];

  const readyCount = readinessSteps.filter((s) => s.ready).length;
  const readyPct = Math.round((readyCount / readinessSteps.length) * 100);
  const rankRefreshTimestamp =
    overview?.rankRefreshAt ?? selectedCycle.rankRefreshAt;

  return (
    <div className={compact ? "space-y-3.5" : "space-y-5"}>
      <AdminPageHeader
        title="Command Center"
        description={`${selectedCycle.name} · ${selectedCycle.examBody} · ${ROLE_LABELS[user.role]}`}
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge
              variant={
                selectedCycle.status === "ACTIVE"
                  ? "safe"
                  : selectedCycle.status === "ARCHIVED"
                    ? "neutral"
                    : "warning"
              }
            >
              {selectedCycle.status}
            </Badge>
            <Badge
              variant={overviewPollMs > 0 ? "info" : "neutral"}
              className="gap-1.5"
            >
              {overviewPollMs > 0 && (
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
              )}
              {overviewPollMs > 0
                ? `Live · ${overviewPollMs / 1000}s`
                : "Paused"}
            </Badge>
          </div>
        }
        secondaryAction={
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-lg border border-border bg-background p-0.5 text-[11px]">
              {DENSITY_OPTIONS.map((opt) => (
                <ActionTooltip
                  key={opt}
                  content={
                    opt === "compact"
                      ? "Tighter spacing to fit more telemetry above the fold"
                      : "Extra padding and breathing room for relaxed scanning"
                  }
                  side="bottom"
                >
                  <button
                    type="button"
                    onClick={() => setDensity(opt)}
                    className={cn(
                      "rounded-md px-2 py-1 font-medium capitalize transition-colors",
                      density === opt
                        ? "bg-accent text-accent-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {opt}
                  </button>
                </ActionTooltip>
              ))}
            </div>
            <ActionTooltip
              content="Auto-refresh interval for Overview, Queue Status, Settings, and Alerts (saved in browser)"
              side="bottom"
            >
              <div>
                <Select
                  value={String(overviewPollMs)}
                  onValueChange={(v) => setOverviewPollMs(Number(v))}
                >
                  <SelectTrigger
                    className="h-8 w-[108px] text-xs"
                    aria-label="Command Center polling interval"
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
              tooltip="Refresh exam cycles, overview KPIs, queue depth, settings, and uptime alerts together"
              onClick={refreshAll}
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", isRefreshingAny && "animate-spin")}
              />
              Refresh
            </Button>
            {isSuperAdmin(user.role) && (
              <Button asChild variant="outline" size="sm" className="h-8">
                <Link href="/admin/exam-cycles">
                  <Plus className="h-3.5 w-3.5" />
                  New Cycle
                </Link>
              </Button>
            )}
          </div>
        }
        primaryAction={
          <Button
            type="button"
            size="sm"
            className="h-8"
            onClick={openQuickJump}
          >
            <UserSearch className="h-3.5 w-3.5" />
            Lookup Roll No.
          </Button>
        }
      />

      {/* Prioritized Incident Banner */}
      {canSeeModeration && (
        <IncidentBanner
          cycleSuffix={cycleSuffix}
          overview={overview}
          queue={queueQuery.data}
          settings={settingsQuery.data?.settings}
          alerts={alertsQuery.data}
          parseFailureRate={failureRate}
          parseFailureThreshold={failureThreshold}
          compact={compact}
        />
      )}

      {/* Collapsible Launch Readiness */}
      <Card className={cn("overflow-hidden", compact ? "p-3.5" : "p-4 sm:p-5")}>
        <button
          type="button"
          onClick={() => setReadinessCollapsed(!readinessCollapsed)}
          className="flex w-full flex-wrap items-center justify-between gap-2 text-left"
        >
          <div>
            <h2 className="text-sm font-semibold">Launch Readiness</h2>
            <p className="text-[11px] text-muted-foreground">
              Live pointers for {selectedCycle.name}. Hover any tile to see its
              immutable UUID.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="hidden h-2 w-28 overflow-hidden rounded-full bg-surface-muted sm:block">
              <div
                className={cn(
                  "h-full rounded-full transition-all",
                  readyCount === 4 ? "bg-success" : "bg-accent",
                )}
                style={{ width: `${readyPct}%` }}
              />
            </div>
            <Badge
              variant={readyCount === 4 ? "safe" : "warning"}
              className="tabular-nums"
            >
              {readyCount}/4 Ready
            </Badge>
            <span className="inline-flex items-center gap-0.5 text-[11px] text-muted-foreground">
              {readinessCollapsed ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronUp className="h-4 w-4" />
              )}
            </span>
          </div>
        </button>

        {!readinessCollapsed && (
          <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {readinessSteps.map((step) => (
              <Tooltip key={step.step}>
                <TooltipTrigger asChild>
                  <div
                    className={cn(
                      "flex flex-col justify-between rounded-xl border transition-colors",
                      compact ? "p-2.5" : "p-3.5",
                      step.ready
                        ? "border-success-border bg-success-soft/40"
                        : "border-warning-border bg-warning-soft/50",
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums",
                          step.ready
                            ? "bg-success text-on-solid"
                            : "bg-warning text-on-solid",
                        )}
                      >
                        {step.ready ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          step.step
                        )}
                      </span>
                      <span className="text-xs font-semibold text-foreground">
                        {step.title}
                      </span>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          "truncate font-mono text-[11px] font-medium",
                          step.ready
                            ? "text-success-foreground"
                            : "text-warning-foreground",
                        )}
                      >
                        {step.label}
                      </span>
                      {step.allowed && (
                        <Link
                          href={step.href}
                          className={cn(
                            "inline-flex shrink-0 items-center gap-0.5 text-[11px] font-semibold hover:underline",
                            step.ready
                              ? "text-success-foreground"
                              : "text-warning-foreground",
                          )}
                        >
                          {step.ready ? "Open" : step.cta}
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      )}
                    </div>
                  </div>
                </TooltipTrigger>
                <TooltipContent>
                  <p className="font-mono text-[11px]">{step.tooltip}</p>
                </TooltipContent>
              </Tooltip>
            ))}
          </div>
        )}
      </Card>

      {/* 4 Operational KPI Cards */}
      <div
        className={cn(
          "grid sm:grid-cols-2 xl:grid-cols-4",
          compact ? "gap-3" : "gap-4",
        )}
      >
        <Card
          className={cn(
            "flex h-full flex-col justify-between transition-colors hover:border-accent/50",
            compact ? "p-3.5" : "p-4",
          )}
        >
          <Link
            href={
              canAccessSection(user.role, "candidates")
                ? `/admin/candidates${cycleSuffix}`
                : "#"
            }
            className="block"
          >
            <div className="flex items-center justify-between">
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                Total Submissions
                <HelpTooltip content="Completed non-partial submissions in this exam cycle (active + quarantined). Partial in-flight sheets are listed separately." />
              </p>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent-soft text-accent">
                <Users className="h-3.5 w-3.5" />
              </span>
            </div>
            <p className="mt-2 text-2xl font-bold tracking-tight tabular-nums">
              {overview
                ? overview.submissions.totalCount.toLocaleString()
                : "—"}
            </p>
          </Link>
          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[11px] text-muted-foreground tabular-nums">
            {overview ? (
              <>
                <span>
                  {overview.submissions.activeCount.toLocaleString()} active ·{" "}
                  {overview.submissions.quarantinedCount.toLocaleString()}{" "}
                  quarantined
                </span>
                {overview.submissions.partialCount > 0 &&
                  canAccessSection(user.role, "candidates") && (
                    <Link
                      href={`/admin/candidates${cycleSuffix ? `${cycleSuffix}&status=PARTIAL` : "?status=PARTIAL"}`}
                      className="font-semibold text-warning-foreground hover:underline"
                    >
                      + {overview.submissions.partialCount.toLocaleString()}{" "}
                      partial loading
                    </Link>
                  )}
              </>
            ) : (
              "Loading live counts..."
            )}
          </p>
        </Card>

        <Link
          href={
            canAccessSection(user.role, "parser")
              ? `/admin/parser${cycleSuffix ? `${cycleSuffix}&tab=captures` : "?tab=captures"}`
              : "#"
          }
          className="block"
        >
          <Card
            className={cn(
              "h-full transition-colors hover:border-accent/50",
              compact ? "p-3.5" : "p-4",
              isFailureAlert ? "border-danger-border" : "border-border",
            )}
          >
            <div className="flex items-center justify-between">
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                5-Min Parse Failure Rate
                <HelpTooltip content="Rolling 5-minute share of response sheets that failed parsing. Crossing the cycle threshold turns this card red and triggers an Incident Banner warning." />
              </p>
              <span
                className={cn(
                  "flex h-7 w-7 items-center justify-center rounded-lg",
                  isFailureAlert
                    ? "bg-danger-soft text-danger"
                    : "bg-success-soft text-success",
                )}
              >
                <FileCode2 className="h-3.5 w-3.5" />
              </span>
            </div>
            <p
              className={cn(
                "mt-2 text-2xl font-bold tracking-tight tabular-nums",
                isFailureAlert ? "text-danger" : "text-success",
              )}
            >
              {overview ? `${failureRate.toFixed(2)}%` : "—"}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              {overview
                ? `${overview.parseWindow.failed} / ${overview.parseWindow.total} failed (limit ${failureThreshold.toFixed(1)}%)`
                : "Checking rolling 5-min window..."}
            </p>
          </Card>
        </Link>

        <Link
          href={
            canAccessSection(user.role, "quarantine")
              ? `/admin/quarantine${cycleSuffix}`
              : "#"
          }
          className="block"
        >
          <Card
            className={cn(
              "h-full transition-colors hover:border-accent/50",
              compact ? "p-3.5" : "p-4",
            )}
          >
            <div className="flex items-center justify-between">
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                Pending Moderation
                <HelpTooltip content="Combined count of unresolved Quarantine items, Open Objections, and Pending student Profile Change Requests." />
              </p>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-warning-soft text-warning">
                <ShieldAlert className="h-3.5 w-3.5" />
              </span>
            </div>
            <p className="mt-2 text-2xl font-bold tracking-tight tabular-nums">
              {overview
                ? overview.counts.pendingModerationTotal.toLocaleString()
                : "—"}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              {overview
                ? `${overview.counts.quarantinePendingCount} quar. · ${overview.counts.objectionsOpenCount} obj. · ${overview.counts.profileChangePendingCount ?? 0} req.`
                : "Loading queue totals..."}
            </p>
          </Card>
        </Link>

        <Card
          className={cn(
            "flex flex-col justify-between",
            compact ? "p-3.5" : "p-4",
          )}
        >
          <div>
            <div className="flex items-center justify-between">
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                Last Rank Refresh
                <HelpTooltip content="When the rank snapshot cache was last rebuilt. Use Recalculate Ranks below to force a cache flush immediately." />
              </p>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface-muted text-muted-foreground">
                <Clock className="h-3.5 w-3.5" />
              </span>
            </div>
            <Tooltip>
              <TooltipTrigger asChild>
                <p className="mt-2 text-lg font-bold tracking-tight">
                  {rankRefreshTimestamp
                    ? formatDistanceToNow(new Date(rankRefreshTimestamp), {
                        addSuffix: true,
                      })
                    : "Not refreshed yet"}
                </p>
              </TooltipTrigger>
              {rankRefreshTimestamp && (
                <TooltipContent>
                  {format(
                    new Date(rankRefreshTimestamp),
                    "dd MMM yyyy, HH:mm:ss",
                  )}
                </TooltipContent>
              )}
            </Tooltip>
          </div>
          {canRefreshRanks && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-2 h-7 w-fit gap-1.5 text-[11px]"
              disabled={recalcRanksMutation.isPending}
              tooltip="Clears analytics cache and updates rank timestamps without modifying raw scores"
              onClick={() => recalcRanksMutation.mutate()}
            >
              <RefreshCw
                className={cn(
                  "h-3 w-3",
                  recalcRanksMutation.isPending && "animate-spin",
                )}
              />
              {recalcRanksMutation.isPending
                ? "Recalculating…"
                : "Recalculate Ranks"}
            </Button>
          )}
        </Card>
      </div>

      {/* Slim 12h Submission Velocity Sparkline + Normalization Schedule Countdown */}
      <VelocityNormStrip
        cycleSuffix={cycleSuffix}
        overview={overview}
        settings={settingsQuery.data?.settings}
        canOpenNormalization={canAccessSection(user.role, "normalization")}
        canOpenCandidates={canAccessSection(user.role, "candidates")}
        compact={compact}
      />

      {/* Accounts & Claim Security Strip */}
      <Card className={cn(compact ? "p-3.5" : "p-4")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent-soft text-accent-text">
              <UserCheck className="h-3.5 w-3.5" />
            </span>
            <div>
              <h2 className="text-xs font-semibold text-foreground">
                Accounts &amp; Claim Security
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Student ownership coverage and 24-hour fake-claim guard status
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/admin/users"
              className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
            >
              Users &amp; Claims
              <ArrowRight className="h-3 w-3" />
            </Link>
            <Link
              href="/admin/audit?cat=SECURITY"
              className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
            >
              Security logs
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Link
            href={`/admin/candidates${cycleSuffix ? `${cycleSuffix}&claimStatus=CLAIMED` : "?claimStatus=CLAIMED"}`}
            className="rounded-xl border border-border bg-background/60 p-3 transition-colors hover:border-accent-border"
          >
            <p className="text-[11px] font-medium text-muted-foreground">
              Claimed in Cycle
            </p>
            <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
              {overview
                ? (overview.submissions.claimedCount ?? 0).toLocaleString()
                : "—"}
              <span className="ml-1 text-xs font-normal text-muted-foreground">
                / {overview ? overview.submissions.totalCount : "—"}
              </span>
            </p>
            {overview && overview.submissions.totalCount > 0 && (
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-muted">
                <div
                  className="h-full rounded-full bg-success transition-all"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        ((overview.submissions.claimedCount ?? 0) /
                          overview.submissions.totalCount) *
                          100,
                      ),
                    )}%`,
                  }}
                />
              </div>
            )}
          </Link>

          <Link
            href="/admin/users"
            className="rounded-xl border border-border bg-background/60 p-3 transition-colors hover:border-accent-border"
          >
            <p className="text-[11px] font-medium text-muted-foreground">
              Registered Accounts
            </p>
            <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
              {overview
                ? (overview.counts.registeredUsersCount ?? 0).toLocaleString()
                : "—"}
            </p>
            <p className="mt-0.5 text-[10.5px] text-muted-foreground">
              Google &amp; email accounts
            </p>
          </Link>

          <Link
            href="/admin/audit?cat=SECURITY&range=24H"
            className="rounded-xl border border-border bg-background/60 p-3 transition-colors hover:border-accent-border"
          >
            <p className="text-[11px] font-medium text-muted-foreground">
              Claims (24h)
            </p>
            <p className="mt-1 text-xl font-bold tabular-nums text-success-foreground">
              {overview
                ? (overview.counts.claims24hCount ?? 0).toLocaleString()
                : "—"}
            </p>
            <p className="mt-0.5 text-[10.5px] text-muted-foreground">
              Auto-linked &amp; manual claims
            </p>
          </Link>

          <Link
            href="/admin/audit?cat=SECURITY&range=24H"
            className={cn(
              "rounded-xl border p-3 transition-colors",
              (overview?.counts.blockedClaims24hCount ?? 0) > 0
                ? "border-danger-border bg-danger-soft/50 hover:border-danger"
                : "border-border bg-background/60 hover:border-accent-border",
            )}
          >
            <p className="text-[11px] font-medium text-muted-foreground">
              Blocked Fake Claims (24h)
            </p>
            <p
              className={cn(
                "mt-1 text-xl font-bold tabular-nums",
                (overview?.counts.blockedClaims24hCount ?? 0) > 0
                  ? "text-danger-foreground"
                  : "text-foreground",
              )}
            >
              {overview
                ? (overview.counts.blockedClaims24hCount ?? 0).toLocaleString()
                : "—"}
            </p>
            <p className="mt-0.5 text-[10.5px] text-muted-foreground">
              {overview && (overview.counts.blockedClaims24hCount ?? 0) > 0
                ? "Review blocked signals"
                : "No suspicious attempts"}
            </p>
          </Link>
        </div>
      </Card>

      {/* Merged System Health & Peak-Day Controls */}
      {canSeeModeration && (
        <SystemHealthPanel
          role={user.role}
          cycleSuffix={cycleSuffix}
          queue={queueQuery.data}
          queueError={queueQuery.error}
          queueFetching={queueQuery.isFetching}
          settings={settingsQuery.data?.settings}
          settingsError={settingsQuery.error}
          settingsFetching={settingsQuery.isFetching}
          alerts={alertsQuery.data}
          alertsError={alertsQuery.error}
          alertsFetching={alertsQuery.isFetching}
          onRefetchAll={refreshAll}
          compact={compact}
        />
      )}

      {/* Bottom 7/5 Grid */}
      <div
        className={cn(
          "grid items-start lg:grid-cols-12",
          compact ? "gap-3.5" : "gap-5",
        )}
      >
        <div
          className={cn(
            "min-w-0 lg:col-span-7",
            compact ? "space-y-3.5" : "space-y-5",
          )}
        >
          <Card className={compact ? "p-3.5" : "p-4 sm:p-5"}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">All Exam Cycles</h2>
                <p className="text-[11px] text-muted-foreground">
                  Filter cycles or press{" "}
                  <kbd className="rounded border border-border bg-surface-muted px-1 font-mono text-[10px]">
                    Ctrl+K
                  </kbd>{" "}
                  to jump anywhere.
                </p>
              </div>
              {canAccessSection(user.role, "exam-cycles") && (
                <Link
                  href="/admin/exam-cycles"
                  className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                >
                  Manage all
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>

            <div className="mb-2.5 flex flex-wrap items-center gap-2">
              <div className="relative min-w-[180px] flex-1">
                <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={cycleSearch}
                  onChange={(e) => setCycleSearch(e.target.value)}
                  placeholder="Search cycles by name, board, or slug..."
                  className="h-8 pl-8 text-xs"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {(["ALL", "ACTIVE", "DRAFT", "ARCHIVED"] as const).map(
                  (status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setCycleStatusFilter(status)}
                      className={cn(
                        "rounded-full border px-2 py-0.5 text-[10.5px] font-medium capitalize transition-colors",
                        cycleStatusFilter === status
                          ? "border-accent bg-accent text-accent-foreground"
                          : "border-border bg-background text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {status.toLowerCase()}
                    </button>
                  ),
                )}
              </div>
            </div>

            <div className="divide-y divide-border/70 rounded-xl border border-border">
              {filteredCycles.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No exam cycles match your filter.
                </p>
              ) : (
                filteredCycles.slice(0, 6).map((cycle) => {
                  const isCurrent = cycle.id === selectedCycleId;
                  const ps = cycle.activeParserSummary;
                  return (
                    <div
                      key={cycle.id}
                      className={cn(
                        "flex flex-wrap items-center justify-between gap-3 px-3.5 text-xs transition-colors",
                        compact ? "py-2" : "py-2.5",
                        isCurrent
                          ? "bg-accent-soft/50"
                          : "hover:bg-surface-muted/40",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedCycleId(cycle.id)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
                        <span
                          className={cn(
                            "h-2 w-2 shrink-0 rounded-full",
                            cycle.status === "ACTIVE"
                              ? "bg-success"
                              : cycle.status === "ARCHIVED"
                                ? "bg-surface-muted"
                                : "bg-warning",
                          )}
                        />
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">
                            {cycle.name}
                          </p>
                          <p className="truncate text-[11px] text-muted-foreground tabular-nums">
                            {cycle.examBody} ·{" "}
                            {(cycle.submissionCount ?? 0).toLocaleString()}{" "}
                            submissions
                          </p>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-2">
                        <Link
                          href={`/admin/parser?cycle=${encodeURIComponent(cycle.id)}`}
                        >
                          <Badge
                            variant={ps ? "safe" : "warning"}
                            className="font-mono text-[10px]"
                          >
                            {ps
                              ? `v${ps.version} · ${ps.variantKey}`
                              : "No parser"}
                          </Badge>
                        </Link>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </Card>

          <Card className={compact ? "p-3.5" : "p-4 sm:p-5"}>
            <div className="mb-3">
              <h2 className="text-sm font-semibold">Needs Attention</h2>
              <p className="text-[11px] text-muted-foreground">
                Top 5 actionable items across moderation, profile requests, and
                failure capture queues.
              </p>
            </div>

            {!canSeeModeration ? (
              <div className="rounded-xl border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                Moderation queues are restricted to Super Admin and Key
                Moderator roles. Use Candidate Support or Quick Jump to assist
                students.
              </div>
            ) : (
              <Tabs defaultValue="quarantine" className="space-y-3">
                <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4">
                  <TabsTrigger
                    value="quarantine"
                    className="gap-1.5 whitespace-nowrap text-xs"
                  >
                    Quarantine
                    <Badge variant="neutral" className="tabular-nums">
                      {overview?.counts.quarantinePendingCount ?? 0}
                    </Badge>
                  </TabsTrigger>
                  <TabsTrigger
                    value="objections"
                    className="gap-1.5 whitespace-nowrap text-xs"
                  >
                    Objections
                    <Badge variant="neutral" className="tabular-nums">
                      {overview?.counts.objectionsOpenCount ?? 0}
                    </Badge>
                  </TabsTrigger>
                  <TabsTrigger
                    value="captures"
                    className="gap-1.5 whitespace-nowrap text-xs"
                  >
                    <span>
                      Failed<span className="hidden sm:inline"> HTML</span>
                    </span>
                    <Badge variant="neutral" className="tabular-nums">
                      {overview?.counts.failedCapturesCount ?? 0}
                    </Badge>
                  </TabsTrigger>
                  <TabsTrigger
                    value="profile-req"
                    className="gap-1.5 whitespace-nowrap text-xs"
                  >
                    Profile Req.
                    <Badge variant="neutral" className="tabular-nums">
                      {overview?.counts.profileChangePendingCount ?? 0}
                    </Badge>
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="quarantine" className="space-y-2">
                  {(overview?.needsAttention.quarantine ?? []).length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
                      No pending quarantine items. Clean intake!
                    </div>
                  ) : (
                    overview?.needsAttention.quarantine.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
                          <div className="min-w-0">
                            <p className="truncate font-mono font-medium">
                              {item.rollNumber ?? "No Roll Number"}
                            </p>
                            <p className="truncate text-[11px] text-muted-foreground">
                              {item.reason}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 text-[11px] text-muted-foreground">
                          {formatDistanceToNow(new Date(item.createdAt), {
                            addSuffix: true,
                          })}
                        </span>
                      </div>
                    ))
                  )}
                  <div className="flex justify-end pt-1">
                    <Link
                      href={`/admin/quarantine${cycleSuffix}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                    >
                      Open Quarantine Queue
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </TabsContent>

                <TabsContent value="objections" className="space-y-2">
                  {(overview?.needsAttention.objections ?? []).length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
                      No open objection reviews logged for this cycle.
                    </div>
                  ) : (
                    overview?.needsAttention.objections.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <MessageSquareWarning className="h-4 w-4 shrink-0 text-accent" />
                          <div className="min-w-0">
                            <p className="truncate font-mono font-medium">
                              QID {item.questionId} · {item.shiftKey}
                            </p>
                            <p className="truncate text-[11px] text-muted-foreground">
                              {item.pinnedNote || "Awaiting moderator note"}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 text-[11px] text-muted-foreground">
                          {formatDistanceToNow(new Date(item.updatedAt), {
                            addSuffix: true,
                          })}
                        </span>
                      </div>
                    ))
                  )}
                  <div className="flex justify-end pt-1">
                    <Link
                      href={`/admin/objections${cycleSuffix}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                    >
                      Open Objections Queue
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </TabsContent>

                <TabsContent value="captures" className="space-y-2">
                  {(overview?.needsAttention.failedCaptures ?? []).length ===
                  0 ? (
                    <div className="rounded-xl border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
                      No unstripped HTML failure captures pending review.
                    </div>
                  ) : (
                    overview?.needsAttention.failedCaptures.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <FileCode2 className="h-4 w-4 shrink-0 text-danger" />
                          <div className="min-w-0">
                            <p className="truncate font-mono font-medium">
                              {item.rollNumber ?? item.id.slice(0, 8)}
                            </p>
                            <p className="truncate text-[11px] text-muted-foreground">
                              Unstripped HTML capture ready for inspection
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 text-[11px] text-muted-foreground">
                          {formatDistanceToNow(new Date(item.createdAt), {
                            addSuffix: true,
                          })}
                        </span>
                      </div>
                    ))
                  )}
                  <div className="flex justify-end pt-1">
                    <Link
                      href={`/admin/parser${cycleSuffix ? `${cycleSuffix}&tab=captures` : "?tab=captures"}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                    >
                      Inspect Failed Captures
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </TabsContent>

                <TabsContent value="profile-req" className="space-y-2">
                  {(overview?.needsAttention.profileChanges ?? []).length ===
                  0 ? (
                    <div className="rounded-xl border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
                      No pending student profile change requests.
                    </div>
                  ) : (
                    overview?.needsAttention.profileChanges?.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <UserCheck className="h-4 w-4 shrink-0 text-info" />
                          <div className="min-w-0">
                            <p className="truncate font-mono font-medium">
                              {item.rollNumber}
                            </p>
                            <p className="truncate text-[11px] text-muted-foreground">
                              {item.reasonNote || "Requested detail correction"}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 text-[11px] text-muted-foreground">
                          {formatDistanceToNow(new Date(item.createdAt), {
                            addSuffix: true,
                          })}
                        </span>
                      </div>
                    ))
                  )}
                  <div className="flex justify-end pt-1">
                    <Link
                      href={`/admin/candidates${cycleSuffix}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                    >
                      Review in Candidate Support
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </TabsContent>
              </Tabs>
            )}
          </Card>
        </div>

        {/* Right 5: Decluttered Quick Actions + Recent Audit Activity */}
        <div
          className={cn(
            "min-w-0 lg:col-span-5",
            compact ? "space-y-3.5" : "space-y-5",
          )}
        >
          <Card className={compact ? "p-3.5" : "p-4 sm:p-5"}>
            <h2 className="text-sm font-semibold">Quick Actions</h2>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Shortcuts not already pinned in the page header.
            </p>
            <div className="mt-3 grid gap-2">
              {canAccessSection(user.role, "parser") && (
                <Button asChild variant="outline" className="justify-between">
                  <Link href={`/admin/parser${cycleSuffix}`}>
                    <span className="inline-flex items-center gap-2 text-xs">
                      <Code2 className="h-4 w-4 text-success" />
                      Open Parser Sandbox
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                  </Link>
                </Button>
              )}

              {canAccessSection(user.role, "final-key") && (
                <Button asChild variant="outline" className="justify-between">
                  <Link href={`/admin/final-key${cycleSuffix}`}>
                    <span className="inline-flex items-center gap-2 text-xs">
                      <FileKey2 className="h-4 w-4 text-warning" />
                      Upload Final Key
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                  </Link>
                </Button>
              )}

              {canAccessSection(user.role, "broadcasts") && (
                <Button asChild variant="outline" className="justify-between">
                  <Link href={`/admin/broadcasts${cycleSuffix}`}>
                    <span className="inline-flex items-center gap-2 text-xs">
                      <Send className="h-4 w-4 text-info" />
                      Post Broadcast
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                  </Link>
                </Button>
              )}

              {canAccessSection(user.role, "queue") && (
                <Button asChild variant="outline" className="justify-between">
                  <Link href={`/admin/queue${cycleSuffix}`}>
                    <span className="inline-flex items-center gap-2 text-xs">
                      <ListOrdered className="h-4 w-4 text-accent" />
                      Open Queue Monitor
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                  </Link>
                </Button>
              )}
            </div>
          </Card>

          <Card className={compact ? "p-3.5" : "p-4 sm:p-5"}>
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ScrollText className="h-4 w-4 text-muted-foreground" />
                <h2 className="text-sm font-semibold">Recent Audit Activity</h2>
              </div>
              <Link
                href={`/admin/audit${cycleSuffix}`}
                className="text-[11px] font-medium text-accent hover:underline"
              >
                View all
              </Link>
            </div>

            {(overview?.recentAuditLogs ?? []).length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No audit activity recorded yet.
              </p>
            ) : (
              <ol className="space-y-3 border-l border-border pl-4">
                {overview?.recentAuditLogs.map((log) => (
                  <li key={log.id} className="relative text-xs">
                    <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-accent ring-4 ring-surface" />
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-medium text-foreground">
                        {formatActionLabel(log.action)}
                      </span>
                      <Badge
                        variant={roleBadgeVariant(log.actorRole)}
                        className="text-[10px]"
                      >
                        {log.actorRole}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {log.targetType} ·{" "}
                      {formatDistanceToNow(new Date(log.createdAt), {
                        addSuffix: true,
                      })}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
