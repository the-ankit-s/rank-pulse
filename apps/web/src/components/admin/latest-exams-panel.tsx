"use client";

import {
  formatBoardDisplayLabel,
  formatReadableNoticeDate,
  type LatestExamDetailDto,
  type LatestExamLifecycle,
  type LatestExamScanMode,
  type LatestExamStatus,
} from "@repo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  ArrowUpToLine,
  Briefcase,
  ChevronDown,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  RefreshCw,
  RotateCcw,
  Rss,
  Search,
  Settings2,
  Sparkles,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { DetailDrawer } from "@/components/admin/detail-drawer";
import {
  buildLatestExamsSummaryText,
  LatestExamsSettingsForm,
} from "@/components/admin/latest-exams-settings-form";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { type AdminExamCycle, adminApi } from "@/lib/admin-api";
import { extractApiError } from "@/lib/http";
import { cn } from "@/lib/utils";

type QuickChipKey =
  "ALL" | "PUBLISHED" | "DRAFT" | "HIDDEN" | "LAZY" | "UNLINKED";

type SortKey =
  | "PUBLISHED_DESC"
  | "CLOSING_ASC"
  | "VACANCIES_DESC"
  | "EXPIRY_ASC"
  | "UPDATED_DESC";

type KpiFilterKey =
  | "ALL"
  | "OPEN"
  | "UPCOMING"
  | "CLOSING_SOON"
  | "UPDATED_RECENT"
  | "EXPIRING_SOON";

function expiryBadgeMeta(expiresAt: string | null): {
  label: string;
  variant: "safe" | "warning" | "neutral" | "reach";
} {
  if (!expiresAt) return { label: "No expiry", variant: "neutral" };
  const diffDays = Math.ceil((Date.parse(expiresAt) - Date.now()) / 86_400_000);
  if (diffDays <= 0) return { label: "Expired", variant: "reach" };
  if (diffDays === 1) return { label: "1d left", variant: "warning" };
  if (diffDays <= 7) return { label: `${diffDays}d left`, variant: "warning" };
  return { label: `${diffDays}d`, variant: "neutral" };
}

function isoDateFromTimestamp(ts: string | null): string {
  if (!ts) return "";
  return ts.slice(0, 10);
}

export function LatestExamsPanel({
  canWrite,
  examCycles,
  settingsOpen,
  onSettingsOpenChange,
  importOpen,
  onImportOpenChange,
}: {
  canWrite: boolean;
  examCycles: AdminExamCycle[];
  settingsOpen: boolean;
  onSettingsOpenChange: (open: boolean) => void;
  importOpen: boolean;
  onImportOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const prefersReducedMotion = useReducedMotion();

  const [kpiFilter, setKpiFilter] = useState<KpiFilterKey>("ALL");
  const [chipFilter, setChipFilter] = useState<QuickChipKey>("ALL");
  const [boardFilter, setBoardFilter] = useState("ALL");
  const [sortBy, setSortBy] = useState<SortKey>("PUBLISHED_DESC");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  const [importUrl, setImportUrl] = useState("");
  const [importTitle, setImportTitle] = useState("");

  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: "single"; item: LatestExamDetailDto }
    | { kind: "bulk"; ids: string[] }
    | null
  >(null);
  const [purgeConfirmOpen, setPurgeConfirmOpen] = useState(false);
  const [dismissedScanKey, setDismissedScanKey] = useState<string | null>(null);

  const [editingItem, setEditingItem] = useState<LatestExamDetailDto | null>(
    null,
  );
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const [editAdvt, setEditAdvt] = useState("");
  const [editVacancies, setEditVacancies] = useState("");
  const [editBegin, setEditBegin] = useState("");
  const [editLast, setEditLast] = useState("");
  const [editExamDate, setEditExamDate] = useState("");
  const [editExpiresDate, setEditExpiresDate] = useState("");
  const [editLinkedCycleId, setEditLinkedCycleId] = useState("NONE");
  const [editStatus, setEditStatus] = useState<LatestExamStatus>("PUBLISHED");

  const lifecycleParam: LatestExamLifecycle | "ALL" =
    kpiFilter === "OPEN" ||
    kpiFilter === "UPCOMING" ||
    kpiFilter === "CLOSING_SOON"
      ? kpiFilter
      : "ALL";

  const statusParam: LatestExamStatus | "ALL" =
    chipFilter === "PUBLISHED" ||
    chipFilter === "DRAFT" ||
    chipFilter === "HIDDEN"
      ? chipFilter
      : "ALL";

  const query = useQuery({
    queryKey: [
      "admin",
      "latest-exams",
      statusParam,
      lifecycleParam,
      boardFilter,
      search,
    ],
    queryFn: () =>
      adminApi.listAdminLatestExams({
        status: statusParam,
        lifecycle: lifecycleParam,
        board: boardFilter,
        q: search,
      }),
  });

  const scanStatusQuery = useQuery({
    queryKey: ["admin", "latest-exams", "scan-status"],
    queryFn: adminApi.getLatestExamsScanStatus,
    refetchInterval: (q) => {
      const s = q.state.data?.scanStatus.state;
      return s === "RUNNING" || s === "STOPPING" ? 1_500 : false;
    },
  });

  const scanStatus =
    scanStatusQuery.data?.scanStatus ?? query.data?.scanStatus ?? null;
  const isScanning =
    scanStatus?.state === "RUNNING" || scanStatus?.state === "STOPPING";

  useEffect(() => {
    if (scanStatus?.state === "DONE" || scanStatus?.state === "BLOCKED") {
      void queryClient.invalidateQueries({
        queryKey: ["admin", "latest-exams"],
      });
    }
  }, [scanStatus?.state, queryClient]);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "latest-exams"] });
  };

  const scanMutation = useMutation({
    mutationFn: (mode: LatestExamScanMode) => adminApi.scanLatestExamsNow(mode),
    onSuccess: (res) => {
      setDismissedScanKey(null);
      toast.success(
        res.started
          ? "Background sync started — progress updates live below."
          : "A sync is already running.",
      );
      void queryClient.invalidateQueries({
        queryKey: ["admin", "latest-exams", "scan-status"],
      });
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const stopScanMutation = useMutation({
    mutationFn: adminApi.stopLatestExamsScan,
    onSuccess: () => {
      toast.info("Stopping sync politely...");
      void queryClient.invalidateQueries({
        queryKey: ["admin", "latest-exams", "scan-status"],
      });
    },
  });

  const purgeMutation = useMutation({
    mutationFn: adminApi.purgeExpiredLatestExams,
    onSuccess: (res) => {
      setPurgeConfirmOpen(false);
      toast.success(
        res.purgedCount > 0
          ? `Purged ${res.purgedCount} expired exam notice${res.purgedCount === 1 ? "" : "s"}.`
          : "No expired notices to purge right now.",
      );
      invalidate();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const resyncMutation = useMutation({
    mutationFn: (id: string) => adminApi.resyncLatestExam(id),
    onSuccess: (res) => {
      toast.success(
        res.changed
          ? `Updated: ${res.updateNote ?? "Fresh details saved"}`
          : "Already up to date.",
      );
      invalidate();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const bumpMutation = useMutation({
    mutationFn: (id: string) => adminApi.bumpLatestExam(id),
    onSuccess: (res) => {
      toast.success(`Bumped "${res.item.title}" to top of New Releases`);
      invalidate();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const importMutation = useMutation({
    mutationFn: () =>
      adminApi.importLatestExamUrl({
        url: importUrl.trim(),
        ...(importTitle.trim() ? { titleOverride: importTitle.trim() } : {}),
      }),
    onSuccess: (res) => {
      toast.success(
        res.inserted
          ? `Imported "${res.item.title}"`
          : res.updated
            ? `Refreshed "${res.item.title}" (${res.updateNote ?? "updated"})`
            : `Already up to date ("${res.item.title}")`,
      );
      onImportOpenChange(false);
      setImportUrl("");
      setImportTitle("");
      invalidate();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const patchItemMutation = useMutation({
    mutationFn: ({
      id,
      patch,
    }: {
      id: string;
      patch: {
        title?: string;
        examBody?: string;
        advertisementNo?: string | null;
        totalVacancies?: number | null;
        applicationBeginAt?: string | null;
        lastDateApply?: string | null;
        examDateIso?: string | null;
        expiresAt?: string | null;
        status?: LatestExamStatus;
        linkedExamCycleId?: string | null;
      };
    }) => adminApi.updateLatestExam(id, patch),
    onSuccess: () => {
      toast.success("Updated exam listing");
      setEditingItem(null);
      invalidate();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminApi.deleteLatestExam(id),
    onSuccess: (_res, id) => {
      setDeleteTarget(null);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      toast.success("Deleted exam listing");
      invalidate();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const bulkMutation = useMutation({
    mutationFn: (payload: {
      ids: string[];
      action: "PUBLISH" | "HIDE" | "DELETE";
    }) => adminApi.bulkActionLatestExams(payload),
    onSuccess: (res) => {
      setDeleteTarget(null);
      setSelectedIds(new Set());
      const verb =
        res.action === "DELETE"
          ? "Deleted"
          : res.action === "PUBLISH"
            ? "Published"
            : "Hidden";
      toast.success(
        `${verb} ${res.affectedCount} notice${res.affectedCount === 1 ? "" : "s"}`,
      );
      invalidate();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const openEdit = (item: LatestExamDetailDto) => {
    setEditingItem(item);
    setEditTitle(item.title);
    setEditBody(item.examBody);
    setEditAdvt(item.advertisementNo ?? "");
    setEditVacancies(
      item.totalVacancies !== null ? String(item.totalVacancies) : "",
    );
    setEditBegin(item.applicationBeginAt ?? "");
    setEditLast(item.lastDateApply ?? "");
    setEditExamDate(item.examDateIso ?? "");
    setEditExpiresDate(isoDateFromTimestamp(item.expiresAt));
    setEditLinkedCycleId(item.linkedExamCycleId ?? "NONE");
    setEditStatus(item.status);
  };

  const kpis = query.data?.kpis;
  const settings = query.data?.settings;
  const rawItems = query.data?.items ?? [];

  const visibleItems = useMemo(() => {
    const filtered = rawItems.filter((item) => {
      if (kpiFilter === "UPDATED_RECENT" && !item.isRecentlyUpdated) {
        return false;
      }
      if (kpiFilter === "EXPIRING_SOON" && !item.isExpiringSoon) {
        return false;
      }
      if (chipFilter === "LAZY" && item.detailLoaded) return false;
      if (chipFilter === "UNLINKED" && item.linkedExamCycleId) return false;
      return true;
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (sortBy === "CLOSING_ASC") {
        const av = a.lastDateApply ?? "9999-12-31";
        const bv = b.lastDateApply ?? "9999-12-31";
        return av.localeCompare(bv);
      }
      if (sortBy === "VACANCIES_DESC") {
        return (b.totalVacancies ?? -1) - (a.totalVacancies ?? -1);
      }
      if (sortBy === "EXPIRY_ASC") {
        const av = a.expiresAt ? Date.parse(a.expiresAt) : Infinity;
        const bv = b.expiresAt ? Date.parse(b.expiresAt) : Infinity;
        return av - bv;
      }
      if (sortBy === "UPDATED_DESC") {
        const av = a.lastSourceUpdateAt ? Date.parse(a.lastSourceUpdateAt) : 0;
        const bv = b.lastSourceUpdateAt ? Date.parse(b.lastSourceUpdateAt) : 0;
        return bv - av;
      }
      const av = a.publishedAtSource ? Date.parse(a.publishedAtSource) : 0;
      const bv = b.publishedAtSource ? Date.parse(b.publishedAtSource) : 0;
      return bv - av;
    });
    return sorted;
  }, [rawItems, kpiFilter, chipFilter, sortBy]);

  const hasActiveFilters =
    kpiFilter !== "ALL" ||
    chipFilter !== "ALL" ||
    boardFilter !== "ALL" ||
    search.trim().length > 0 ||
    sortBy !== "PUBLISHED_DESC";

  const resetAllFilters = () => {
    setKpiFilter("ALL");
    setChipFilter("ALL");
    setBoardFilter("ALL");
    setSortBy("PUBLISHED_DESC");
    setSearch("");
  };

  const allVisibleSelected =
    visibleItems.length > 0 &&
    visibleItems.every((item) => selectedIds.has(item.id));

  const toggleAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visibleItems.map((i) => i.id)));
    }
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const pct =
    scanStatus && scanStatus.total > 0
      ? Math.min(
          100,
          Math.round((scanStatus.processed / scanStatus.total) * 100),
        )
      : 0;

  const kpiCards: Array<{
    key: KpiFilterKey;
    label: string;
    val: number;
    tone: "default" | "safe" | "info" | "warning";
    hint: string;
  }> = [
    {
      key: "ALL",
      label: "Total Stored",
      val: kpis?.total ?? 0,
      tone: "default",
      hint: "Show all stored exam notices",
    },
    {
      key: "OPEN",
      label: "Open Now",
      val: kpis?.open ?? 0,
      tone: "safe",
      hint: "Filter notices currently accepting applications",
    },
    {
      key: "UPCOMING",
      label: "Upcoming",
      val: kpis?.upcoming ?? 0,
      tone: "info",
      hint: "Filter notices opening soon",
    },
    {
      key: "CLOSING_SOON",
      label: "Closing ≤5d",
      val: kpis?.closingSoon ?? 0,
      tone: "warning",
      hint: "Filter notices closing within 5 days",
    },
    {
      key: "UPDATED_RECENT",
      label: "Updated (72h)",
      val: kpis?.updatedRecently ?? 0,
      tone: "info",
      hint: "Filter notices updated in the last 72 hours",
    },
    {
      key: "EXPIRING_SOON",
      label: "Expiring ≤7d",
      val: kpis?.expiringSoon ?? 0,
      tone: "warning",
      hint: "Filter notices scheduled to auto-purge within 7 days",
    },
  ];

  const chips: Array<{ key: QuickChipKey; label: string }> = [
    { key: "ALL", label: "All" },
    { key: "PUBLISHED", label: "Published" },
    { key: "DRAFT", label: "Draft" },
    { key: "HIDDEN", label: "Hidden" },
    { key: "LAZY", label: "Lazy Card" },
    { key: "UNLINKED", label: "Unlinked" },
  ];

  const selectedArray = [...selectedIds];

  return (
    <div className="space-y-4">
      {/* Interactive KPI Filter Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {kpiCards.map((tile) => {
          const active = kpiFilter === tile.key;
          return (
            <ActionTooltip key={tile.key} content={tile.hint}>
              <button
                type="button"
                aria-pressed={active}
                onClick={() =>
                  setKpiFilter((prev) =>
                    prev === tile.key && tile.key !== "ALL" ? "ALL" : tile.key,
                  )
                }
                className={cn(
                  "rounded-2xl border p-3 text-left transition-all duration-150",
                  active
                    ? "border-accent bg-accent-soft/55 shadow-xs ring-1 ring-accent-border"
                    : "border-border bg-surface hover:border-accent-border/70 hover:bg-surface-muted/35",
                )}
              >
                <p className="text-[11px] font-medium text-muted-foreground">
                  {tile.label}
                </p>
                <p
                  className={cn(
                    "mt-0.5 text-xl font-extrabold tabular-nums",
                    tile.tone === "safe" && "text-success-foreground",
                    tile.tone === "info" && "text-info-foreground",
                    tile.tone === "warning" && "text-warning-foreground",
                    tile.tone === "default" && "text-foreground",
                  )}
                >
                  {tile.val}
                </p>
              </button>
            </ActionTooltip>
          );
        })}
      </div>

      {/* Compact Sync Status & Quick Controls Bar (replaces 340px settings wall) */}
      <Card className="space-y-3 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={
                  settings && (settings.enabled || settings.topListSyncEnabled)
                    ? "safe"
                    : "neutral"
                }
                className="text-[10.5px]"
              >
                {settings
                  ? settings.enabled || settings.topListSyncEnabled
                    ? `Auto-Sync ON · ${settings.topListIntervalHours}h`
                    : "Manual Sync"
                  : "Loading..."}
              </Badge>
              {settings?.lastListSyncAt && (
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  Last sync{" "}
                  {format(new Date(settings.lastListSyncAt), "dd MMM, h:mm a")}
                </span>
              )}
              {settings?.lastPurgeAt && (
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  · Last purge: {settings.lastPurgeCount}
                </span>
              )}
            </div>
            {settings && (
              <p className="truncate text-[11px] text-muted-foreground">
                {buildLatestExamsSummaryText(settings)}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canWrite && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs"
                  tooltip="Delete notices whose automatic retention window has ended"
                  disabled={purgeMutation.isPending}
                  onClick={() => setPurgeConfirmOpen(true)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Purge Expired
                </Button>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      size="sm"
                      className="h-8 text-xs"
                      disabled={isScanning || scanMutation.isPending}
                    >
                      {isScanning ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      {isScanning ? "Syncing..." : "Sync Now"}
                      <ChevronDown className="h-3.5 w-3.5 opacity-80" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-72">
                    <DropdownMenuLabel className="text-[10.5px] text-muted-foreground uppercase">
                      Choose Sync Mode
                    </DropdownMenuLabel>
                    <DropdownMenuItem
                      onClick={() => scanMutation.mutate("FULL_ACTIVE")}
                      className="flex flex-col items-start gap-0.5 py-2"
                    >
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <RefreshCw className="h-3.5 w-3.5 text-accent-text" />
                        Full Active Sync (Recommended)
                      </span>
                      <span className="text-[10.5px] text-muted-foreground">
                        Checks all ~100 active jobs and saves compact cards
                      </span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => scanMutation.mutate("RSS")}
                      className="flex flex-col items-start gap-0.5 py-2"
                    >
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <Rss className="h-3.5 w-3.5 text-info-foreground" />
                        Quick RSS Check
                      </span>
                      <span className="text-[10.5px] text-muted-foreground">
                        Fast ~13 KB check for the newest published posts
                      </span>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => scanMutation.mutate("REFRESH_PENDING")}
                      className="flex flex-col items-start gap-0.5 py-2"
                    >
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <Sparkles className="h-3.5 w-3.5 text-warning-foreground" />
                        Re-check Pending Dates
                      </span>
                      <span className="text-[10.5px] text-muted-foreground">
                        Re-fetches notices still showing &ldquo;TBA&rdquo; or
                        placeholder dates
                      </span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            )}
          </div>
        </div>

        <AnimatePresence initial={false}>
          {scanStatus &&
            scanStatus.state !== "IDLE" &&
            (isScanning ||
              dismissedScanKey !==
                (scanStatus.finishedAt ?? scanStatus.startedAt ?? "done")) && (
              <motion.div
                initial={
                  prefersReducedMotion ? false : { opacity: 0, height: 0 }
                }
                animate={{ opacity: 1, height: "auto" }}
                exit={
                  prefersReducedMotion ? undefined : { opacity: 0, height: 0 }
                }
                transition={{ duration: 0.2 }}
                className="overflow-hidden"
              >
                <div className="space-y-2 rounded-xl border border-border bg-surface-muted/45 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={
                          scanStatus.state === "DONE"
                            ? "safe"
                            : scanStatus.state === "RUNNING" ||
                                scanStatus.state === "STOPPING"
                              ? "info"
                              : "warning"
                        }
                      >
                        {scanStatus.state}
                      </Badge>
                      <span className="font-medium text-foreground">
                        {scanStatus.lastMessage ?? "Running sync..."}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 tabular-nums">
                      <span className="text-[11px] text-muted-foreground">
                        {scanStatus.processed}/{scanStatus.total} · +
                        {scanStatus.inserted} added · ~{scanStatus.updated}{" "}
                        updated · {scanStatus.skipped} skipped
                      </span>
                      {isScanning && canWrite ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 gap-1 px-2 text-[11px]"
                          onClick={() => stopScanMutation.mutate()}
                        >
                          <Square className="h-2.5 w-2.5" />
                          Stop
                        </Button>
                      ) : (
                        <button
                          type="button"
                          aria-label="Dismiss sync summary"
                          onClick={() =>
                            setDismissedScanKey(
                              scanStatus.finishedAt ??
                                scanStatus.startedAt ??
                                "done",
                            )
                          }
                          className="rounded p-0.5 text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  {scanStatus.total > 0 && (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all duration-300",
                          scanStatus.state === "DONE"
                            ? "bg-success"
                            : scanStatus.state === "BLOCKED" ||
                                scanStatus.state === "ERROR"
                              ? "bg-warning"
                              : "bg-accent",
                        )}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  )}
                  {scanStatus.errors.length > 0 && (
                    <p className="text-[11px] text-warning-foreground">
                      {scanStatus.errors[0]}
                    </p>
                  )}
                </div>
              </motion.div>
            )}
        </AnimatePresence>
      </Card>

      {/* Search, Quick Chips & Sort Toolbar */}
      <Card className="space-y-2.5 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search latest exams"
              placeholder="Search title, board, advt no., or update note..."
              className="h-8 pr-8 pl-8 text-xs"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearch("")}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-surface-muted hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <Select value={boardFilter} onValueChange={setBoardFilter}>
            <SelectTrigger className="h-8 w-[145px] text-xs">
              <SelectValue placeholder="All Boards" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Boards</SelectItem>
              <SelectItem value="SSC">SSC</SelectItem>
              <SelectItem value="RRB">Railway RRB</SelectItem>
              <SelectItem value="BANKING">Banking &amp; LIC</SelectItem>
              <SelectItem value="PSC">UPSC / PSC</SelectItem>
              <SelectItem value="DEFENCE">Defence</SelectItem>
              <SelectItem value="OTHER">Other / State</SelectItem>
            </SelectContent>
          </Select>

          <Select value={sortBy} onValueChange={(v) => setSortBy(v as SortKey)}>
            <SelectTrigger className="h-8 w-[160px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="PUBLISHED_DESC">Newest Published</SelectItem>
              <SelectItem value="CLOSING_ASC">Closing Soonest</SelectItem>
              <SelectItem value="VACANCIES_DESC">Most Vacancies</SelectItem>
              <SelectItem value="EXPIRY_ASC">Expiring Soonest</SelectItem>
              <SelectItem value="UPDATED_DESC">Recently Updated</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {chips.map((c) => {
              const active = chipFilter === c.key;
              return (
                <button
                  key={c.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setChipFilter(c.key)}
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors",
                    active
                      ? "border-accent bg-accent text-accent-foreground"
                      : "border-border bg-background text-muted-foreground hover:border-accent-border hover:text-foreground",
                  )}
                >
                  {c.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
            <span>
              Showing{" "}
              <strong className="text-foreground">{visibleItems.length}</strong>{" "}
              of {kpis?.total ?? rawItems.length}
            </span>
            {hasActiveFilters && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-[11px]"
                onClick={resetAllFilters}
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Contextual Bulk Action Bar */}
      <AnimatePresence initial={false}>
        {canWrite && selectedArray.length > 0 && (
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            className="sticky top-28 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent-border bg-accent-soft px-4 py-2.5 text-xs shadow-sm"
          >
            <span className="font-semibold text-accent-text tabular-nums">
              {selectedArray.length} selected
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-[11px]"
                disabled={bulkMutation.isPending}
                onClick={() =>
                  bulkMutation.mutate({
                    ids: selectedArray,
                    action: "PUBLISH",
                  })
                }
              >
                <Eye className="h-3 w-3" />
                Publish
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-[11px]"
                disabled={bulkMutation.isPending}
                onClick={() =>
                  bulkMutation.mutate({ ids: selectedArray, action: "HIDE" })
                }
              >
                <EyeOff className="h-3 w-3" />
                Hide
              </Button>
              <Button
                size="sm"
                variant="danger"
                className="h-7 text-[11px]"
                disabled={bulkMutation.isPending}
                onClick={() =>
                  setDeleteTarget({ kind: "bulk", ids: selectedArray })
                }
              >
                <Trash2 className="h-3 w-3" />
                Delete
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-[11px]"
                onClick={() => setSelectedIds(new Set())}
              >
                Clear
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Data Table */}
      {query.isError ? (
        <QueryErrorState
          error={query.error}
          onRetry={() => query.refetch()}
          isRetrying={query.isFetching}
          title="Could not load latest exams"
        />
      ) : query.isLoading ? (
        <Card className="divide-y divide-border/70 overflow-hidden p-2">
          {["s1", "s2", "s3", "s4", "s5", "s6"].map((sk) => (
            <div key={sk} className="flex items-center gap-3 px-3 py-3.5">
              <div className="h-4 w-4 animate-pulse rounded bg-surface-muted" />
              <div className="h-4 flex-1 animate-pulse rounded bg-surface-muted" />
              <div className="h-4 w-28 animate-pulse rounded bg-surface-muted" />
              <div className="h-6 w-20 animate-pulse rounded-full bg-surface-muted" />
            </div>
          ))}
        </Card>
      ) : visibleItems.length === 0 ? (
        <Card className="p-10 text-center">
          <Briefcase className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-2 text-sm font-semibold">No matching exam notices</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {hasActiveFilters
              ? "Try clearing your filters or search query."
              : "Click Sync Now → Full Active Sync to pull active jobs."}
          </p>
          {hasActiveFilters && (
            <Button
              size="sm"
              variant="outline"
              className="mt-4"
              onClick={resetAllFilters}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Filters
            </Button>
          )}
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-left text-xs">
              <thead className="border-b border-border bg-surface-muted/50 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                <tr>
                  {canWrite && (
                    <th className="w-10 px-4 py-2.5">
                      <input
                        type="checkbox"
                        aria-label="Select all visible notices"
                        checked={allVisibleSelected}
                        onChange={toggleAllVisible}
                        className="h-3.5 w-3.5 cursor-pointer accent-accent"
                      />
                    </th>
                  )}
                  <th className="px-4 py-2.5">Exam / Recruitment</th>
                  <th className="px-4 py-2.5">Schedule &amp; Posts</th>
                  <th className="px-4 py-2.5">Auto-Expiry</th>
                  <th className="px-4 py-2.5">Calculator Link</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {visibleItems.map((item) => {
                  const boardDisplay = formatBoardDisplayLabel(
                    item.examBody,
                    item.stateTags,
                    item.title,
                  );
                  const exp = expiryBadgeMeta(item.expiresAt);
                  const checked = selectedIds.has(item.id);
                  return (
                    <tr
                      key={item.id}
                      className={cn(
                        "transition-colors hover:bg-surface-muted/30",
                        checked && "bg-accent-soft/35",
                      )}
                    >
                      {canWrite && (
                        <td className="px-4 py-3 align-top">
                          <input
                            type="checkbox"
                            aria-label={`Select ${item.title}`}
                            checked={checked}
                            onChange={() => toggleOne(item.id)}
                            className="mt-1 h-3.5 w-3.5 cursor-pointer accent-accent"
                          />
                        </td>
                      )}
                      <td className="px-4 py-3 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <ActionTooltip
                            content={`Board code: ${item.examBody}`}
                          >
                            <Badge variant="neutral" className="text-[10px]">
                              {boardDisplay}
                            </Badge>
                          </ActionTooltip>
                          {!item.detailLoaded && (
                            <Badge variant="warning" className="text-[10px]">
                              Lazy Card
                            </Badge>
                          )}
                          {item.isRecentlyUpdated && (
                            <Badge variant="info" className="text-[10px]">
                              Updated
                            </Badge>
                          )}
                          {item.advertisementNo && (
                            <span className="font-mono text-[10px] text-muted-foreground">
                              {item.advertisementNo}
                            </span>
                          )}
                        </div>
                        <Link
                          href={`/exams/${encodeURIComponent(item.slug)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1 inline-flex items-center gap-1 font-semibold text-foreground hover:text-accent-text"
                        >
                          <span className="line-clamp-2">{item.title}</span>
                          <ExternalLink className="h-3 w-3 shrink-0 opacity-65" />
                        </Link>
                        {item.updateNote && (
                          <p className="mt-0.5 text-[10.5px] font-medium text-info-foreground">
                            {item.updateNote}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top text-[11px] whitespace-nowrap tabular-nums">
                        <p className="font-bold text-foreground">
                          {item.totalVacancies
                            ? `${item.totalVacancies.toLocaleString("en-IN")} Posts`
                            : "—"}
                        </p>
                        <p className="text-muted-foreground">
                          {formatReadableNoticeDate(item.applicationBeginAt)} →{" "}
                          {formatReadableNoticeDate(item.lastDateApply)}
                        </p>
                        {item.examDateIso && (
                          <p className="text-accent-text">
                            Exam: {formatReadableNoticeDate(item.examDateIso)}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top whitespace-nowrap tabular-nums">
                        <ActionTooltip
                          content={
                            item.expiresAt
                              ? `Auto-purges on ${format(new Date(item.expiresAt), "dd MMM yyyy")}`
                              : "No automatic expiry date set"
                          }
                        >
                          <Badge variant={exp.variant} className="text-[10px]">
                            {exp.label}
                          </Badge>
                        </ActionTooltip>
                      </td>

                      <td className="px-4 py-3 align-top">
                        <Select
                          value={item.linkedExamCycleId ?? "NONE"}
                          disabled={!canWrite}
                          onValueChange={(v) =>
                            patchItemMutation.mutate({
                              id: item.id,
                              patch: {
                                linkedExamCycleId: v === "NONE" ? null : v,
                              },
                            })
                          }
                        >
                          <SelectTrigger className="h-7 w-[170px] text-[11px]">
                            <SelectValue placeholder="Unlinked" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="NONE">Unlinked</SelectItem>
                            {examCycles.map((c) => (
                              <SelectItem key={c.id} value={c.id}>
                                {c.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </td>

                      <td className="px-4 py-3 align-top whitespace-nowrap">
                        <Badge
                          variant={
                            item.status === "PUBLISHED"
                              ? "safe"
                              : item.status === "DRAFT"
                                ? "warning"
                                : "neutral"
                          }
                          className="text-[10px]"
                        >
                          {item.status === "PUBLISHED"
                            ? "Published"
                            : item.status === "DRAFT"
                              ? "Draft"
                              : "Hidden"}
                        </Badge>
                      </td>

                      <td className="px-4 py-3 align-top text-right">
                        {canWrite && (
                          <div className="flex justify-end gap-0.5">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 w-7 p-0"
                              tooltip="Bump major update to top of New Releases (audited)"
                              aria-label={`Bump ${item.title} to top`}
                              disabled={bumpMutation.isPending}
                              onClick={() => bumpMutation.mutate(item.id)}
                            >
                              <ArrowUpToLine className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 w-7 p-0"
                              tooltip="Re-sync latest dates & details from source"
                              aria-label={`Re-sync ${item.title}`}
                              disabled={resyncMutation.isPending}
                              onClick={() => resyncMutation.mutate(item.id)}
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 w-7 p-0"
                              tooltip="Edit title, dates, vacancies, expiry, or link"
                              aria-label={`Edit ${item.title}`}
                              onClick={() => openEdit(item)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 w-7 p-0"
                              tooltip={
                                item.status === "PUBLISHED"
                                  ? "Hide from public directory"
                                  : "Publish to public directory"
                              }
                              aria-label={
                                item.status === "PUBLISHED"
                                  ? `Hide ${item.title}`
                                  : `Publish ${item.title}`
                              }
                              onClick={() =>
                                patchItemMutation.mutate({
                                  id: item.id,
                                  patch: {
                                    status:
                                      item.status === "PUBLISHED"
                                        ? "HIDDEN"
                                        : "PUBLISHED",
                                  },
                                })
                              }
                            >
                              {item.status === "PUBLISHED" ? (
                                <EyeOff className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 w-7 p-0 text-danger hover:bg-danger-soft"
                              tooltip="Delete notice permanently"
                              aria-label={`Delete ${item.title}`}
                              onClick={() =>
                                setDeleteTarget({ kind: "single", item })
                              }
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Slide-Over Settings Drawer */}
      <DetailDrawer
        open={settingsOpen}
        onOpenChange={onSettingsOpenChange}
        title="Latest Exams Settings"
        description="Choose a quick preset or fine-tune sync timing, publishing mode, and auto-cleanup rules. Applies globally."
        badge={
          <Badge variant="info" className="text-[10px]">
            <Settings2 className="mr-1 h-3 w-3" />
            Global
          </Badge>
        }
        widthClassName="max-w-2xl"
      >
        <LatestExamsSettingsForm
          canWrite={canWrite}
          initialSettings={settings}
          compact
        />
      </DetailDrawer>

      {/* Import Dialog */}
      <Dialog open={importOpen} onOpenChange={onImportOpenChange}>
        <DialogContent className="max-w-md">
          <DialogTitle>Import / Refresh Job URL</DialogTitle>
          <DialogDescription>
            Paste any recruitment detail URL to import or refresh factual dates,
            fees, vacancies, breakdown tables, and official links.
          </DialogDescription>
          <div className="mt-4 space-y-3">
            <div className="space-y-1">
              <Label htmlFor="le-import-url">Job Detail URL</Label>
              <Input
                id="le-import-url"
                className="font-mono text-xs"
                placeholder="https://www.sarkariresult.com/2027/..."
                value={importUrl}
                onChange={(e) => setImportUrl(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="le-import-title">Title Override (Optional)</Label>
              <Input
                id="le-import-title"
                value={importTitle}
                onChange={(e) => setImportTitle(e.target.value)}
              />
            </div>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => onImportOpenChange(false)}>
              Cancel
            </Button>
            <Button
              loading={importMutation.isPending}
              loadingText="Importing..."
              disabled={!importUrl.trim()}
              onClick={() => importMutation.mutate()}
            >
              Import / Refresh
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Purge Confirmation Dialog */}
      <Dialog open={purgeConfirmOpen} onOpenChange={setPurgeConfirmOpen}>
        <DialogContent className="max-w-sm">
          <DialogTitle>Purge Expired Notices?</DialogTitle>
          <DialogDescription>
            This permanently deletes notices past their auto-expiry date.
            {settings?.keepLinkedCycles
              ? " Notices linked to active RankPulse calculators are protected."
              : ""}
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setPurgeConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={purgeMutation.isPending}
              loadingText="Purging..."
              onClick={() => purgeMutation.mutate()}
            >
              Purge Expired
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog (Single & Bulk) */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogTitle>
            {deleteTarget?.kind === "bulk"
              ? `Delete ${deleteTarget.ids.length} Notices?`
              : "Delete Exam Notice?"}
          </DialogTitle>
          <DialogDescription>
            {deleteTarget?.kind === "bulk"
              ? `This permanently removes ${deleteTarget.ids.length} selected exam notices from RankPulse. This action is audited and cannot be undone.`
              : `Permanently delete "${deleteTarget?.item.title ?? ""}"? This action is audited and cannot be undone.`}
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={deleteMutation.isPending || bulkMutation.isPending}
              loadingText="Deleting..."
              onClick={() => {
                if (!deleteTarget) return;
                if (deleteTarget.kind === "single") {
                  deleteMutation.mutate(deleteTarget.item.id);
                } else {
                  bulkMutation.mutate({
                    ids: deleteTarget.ids,
                    action: "DELETE",
                  });
                }
              }}
            >
              Confirm Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Full Edit Notice Dialog */}
      <Dialog
        open={Boolean(editingItem)}
        onOpenChange={(open) => !open && setEditingItem(null)}
      >
        <DialogContent className="max-w-lg">
          <DialogTitle>Edit Exam Notice</DialogTitle>
          <DialogDescription>
            Update metadata, schedule dates, vacancies, expiry override, or link
            a live RankPulse calculator.
          </DialogDescription>
          <div className="mt-4 space-y-3">
            <div className="space-y-1">
              <Label htmlFor="edit-title">Title</Label>
              <Input
                id="edit-title"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="edit-body" className="text-[11px]">
                  Board
                </Label>
                <Input
                  id="edit-body"
                  className="h-8 text-xs"
                  value={editBody}
                  onChange={(e) => setEditBody(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-advt" className="text-[11px]">
                  Advt No.
                </Label>
                <Input
                  id="edit-advt"
                  className="h-8 font-mono text-xs"
                  placeholder="Optional"
                  value={editAdvt}
                  onChange={(e) => setEditAdvt(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-vac" className="text-[11px]">
                  Total Posts
                </Label>
                <Input
                  id="edit-vac"
                  type="number"
                  min={0}
                  className="h-8 text-xs tabular-nums"
                  placeholder="Optional"
                  value={editVacancies}
                  onChange={(e) => setEditVacancies(e.target.value)}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="edit-status" className="text-[11px]">
                  Status
                </Label>
                <Select
                  value={editStatus}
                  onValueChange={(v) => setEditStatus(v as LatestExamStatus)}
                >
                  <SelectTrigger id="edit-status" className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PUBLISHED">Published</SelectItem>
                    <SelectItem value="DRAFT">Draft</SelectItem>
                    <SelectItem value="HIDDEN">Hidden</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-cycle" className="text-[11px]">
                  RankPulse Calculator Link
                </Label>
                <Select
                  value={editLinkedCycleId}
                  onValueChange={setEditLinkedCycleId}
                >
                  <SelectTrigger id="edit-cycle" className="h-8 text-xs">
                    <SelectValue placeholder="Unlinked" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">Unlinked</SelectItem>
                    {examCycles.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <div className="space-y-1">
                <Label htmlFor="edit-begin" className="text-[11px]">
                  Opens
                </Label>
                <Input
                  id="edit-begin"
                  type="date"
                  className="h-8 text-xs"
                  value={editBegin}
                  onChange={(e) => setEditBegin(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-last" className="text-[11px]">
                  Last Date
                </Label>
                <Input
                  id="edit-last"
                  type="date"
                  className="h-8 text-xs"
                  value={editLast}
                  onChange={(e) => setEditLast(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-exam-date" className="text-[11px]">
                  Exam Date
                </Label>
                <Input
                  id="edit-exam-date"
                  type="date"
                  className="h-8 text-xs"
                  value={editExamDate}
                  onChange={(e) => setEditExamDate(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-expiry" className="text-[11px]">
                  Auto-Expiry
                </Label>
                <Input
                  id="edit-expiry"
                  type="date"
                  className="h-8 text-xs"
                  value={editExpiresDate}
                  onChange={(e) => setEditExpiresDate(e.target.value)}
                />
              </div>
            </div>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditingItem(null)}>
              Cancel
            </Button>
            <Button
              loading={patchItemMutation.isPending}
              loadingText="Saving..."
              disabled={!editTitle.trim()}
              onClick={() => {
                if (!editingItem) return;
                const parsedVac = editVacancies.trim()
                  ? Number.parseInt(editVacancies.trim(), 10)
                  : null;
                patchItemMutation.mutate({
                  id: editingItem.id,
                  patch: {
                    title: editTitle.trim(),
                    examBody: editBody.trim() || editingItem.examBody,
                    advertisementNo: editAdvt.trim() || null,
                    totalVacancies:
                      parsedVac !== null && Number.isFinite(parsedVac)
                        ? parsedVac
                        : null,
                    applicationBeginAt: editBegin || null,
                    lastDateApply: editLast || null,
                    examDateIso: editExamDate || null,
                    expiresAt: editExpiresDate
                      ? new Date(
                          `${editExpiresDate}T18:29:59.000Z`,
                        ).toISOString()
                      : null,
                    linkedExamCycleId:
                      editLinkedCycleId === "NONE" ? null : editLinkedCycleId,
                    status: editStatus,
                  },
                });
              }}
            >
              Save Changes
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
