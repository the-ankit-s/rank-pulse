"use client";

import type {
  LatestExamDetailDto,
  LatestExamLifecycle,
  LatestExamScanMode,
  LatestExamStatus,
} from "@repo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  Briefcase,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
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

function SwitchRow({
  id,
  checked,
  disabled,
  label,
  description,
  onChange,
}: {
  id: string;
  checked: boolean;
  disabled?: boolean;
  label: string;
  description: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors disabled:opacity-50",
          checked
            ? "border-accent bg-accent"
            : "border-border bg-surface-muted",
        )}
      >
        <span
          className={cn(
            "inline-block h-3.5 w-3.5 rounded-full bg-on-solid shadow-xs transition-transform",
            checked ? "translate-x-4" : "translate-x-0.5",
          )}
        />
      </button>
      <div className="min-w-0">
        <label
          htmlFor={id}
          className="cursor-pointer text-xs font-medium text-foreground"
        >
          {label}
        </label>
        <p className="text-[11px] text-muted-foreground">{description}</p>
      </div>
    </div>
  );
}

function expiryBadgeText(expiresAt: string | null): string {
  if (!expiresAt) return "No expiry";
  const diffDays = Math.ceil((Date.parse(expiresAt) - Date.now()) / 86_400_000);
  if (diffDays <= 0) return "Expired";
  if (diffDays === 1) return "Expires in 1d";
  return `Expires in ${diffDays}d`;
}

export function LatestExamsPanel({
  canWrite,
  examCycles,
}: {
  canWrite: boolean;
  examCycles: AdminExamCycle[];
}) {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<LatestExamStatus | "ALL">(
    "ALL",
  );
  const [lifecycleFilter, setLifecycleFilter] = useState<
    LatestExamLifecycle | "ALL"
  >("ALL");
  const [boardFilter, setBoardFilter] = useState("ALL");
  const [search, setSearch] = useState("");

  const [enabled, setEnabled] = useState(false);
  const [autoPublish, setAutoPublish] = useState(true);
  const [supportedOnly, setSupportedOnly] = useState(false);
  const [listingUrl, setListingUrl] = useState(
    "https://www.sarkariresult.com/latestjob/",
  );
  const [topListSyncEnabled, setTopListSyncEnabled] = useState(true);
  const [topListIntervalHours, setTopListIntervalHours] = useState(6);
  const [postExamGraceDays, setPostExamGraceDays] = useState(15);
  const [awaitingExamGraceDays, setAwaitingExamGraceDays] = useState(120);
  const [backfillClosedWindowDays, setBackfillClosedWindowDays] = useState(60);
  const [keepLinkedCycles, setKeepLinkedCycles] = useState(true);
  const [dirty, setDirty] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [importUrl, setImportUrl] = useState("");
  const [importTitle, setImportTitle] = useState("");

  const [editingItem, setEditingItem] = useState<LatestExamDetailDto | null>(
    null,
  );
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const [editBegin, setEditBegin] = useState("");
  const [editLast, setEditLast] = useState("");
  const [editExamDate, setEditExamDate] = useState("");
  const [editStatus, setEditStatus] = useState<LatestExamStatus>("PUBLISHED");

  const query = useQuery({
    queryKey: [
      "admin",
      "latest-exams",
      statusFilter,
      lifecycleFilter,
      boardFilter,
      search,
    ],
    queryFn: () =>
      adminApi.listAdminLatestExams({
        status: statusFilter,
        lifecycle: lifecycleFilter,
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

  useEffect(() => {
    const s = query.data?.settings;
    if (!s || dirty) return;
    setEnabled(s.enabled);
    setAutoPublish(s.autoPublish);
    setSupportedOnly(s.supportedOnly);
    setListingUrl(s.listingUrl);
    setTopListSyncEnabled(s.topListSyncEnabled);
    setTopListIntervalHours(s.topListIntervalHours);
    setPostExamGraceDays(s.postExamGraceDays);
    setAwaitingExamGraceDays(s.awaitingExamGraceDays);
    setBackfillClosedWindowDays(s.backfillClosedWindowDays);
    setKeepLinkedCycles(s.keepLinkedCycles);
  }, [query.data?.settings, dirty]);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "latest-exams"] });
  };

  const saveSettingsMutation = useMutation({
    mutationFn: () =>
      adminApi.updateLatestExamsSettings({
        enabled,
        autoPublish,
        supportedOnly,
        listingUrl: listingUrl.trim(),
        topListSyncEnabled,
        topListIntervalHours,
        postExamGraceDays,
        awaitingExamGraceDays,
        backfillClosedWindowDays,
        keepLinkedCycles,
      }),
    onSuccess: () => {
      setDirty(false);
      toast.success("Latest Exams settings & retention policy saved");
      invalidate();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const scanMutation = useMutation({
    mutationFn: (mode: LatestExamScanMode) => adminApi.scanLatestExamsNow(mode),
    onSuccess: (res) => {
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
      setImportOpen(false);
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
        applicationBeginAt?: string | null;
        lastDateApply?: string | null;
        examDateIso?: string | null;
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
    onSuccess: () => {
      toast.success("Deleted exam listing");
      invalidate();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const openEdit = (item: LatestExamDetailDto) => {
    setEditingItem(item);
    setEditTitle(item.title);
    setEditBody(item.examBody);
    setEditBegin(item.applicationBeginAt ?? "");
    setEditLast(item.lastDateApply ?? "");
    setEditExamDate(item.examDateIso ?? "");
    setEditStatus(item.status);
  };

  const kpis = query.data?.kpis;
  const items: LatestExamDetailDto[] = query.data?.items ?? [];
  const settings = query.data?.settings;
  const pct =
    scanStatus && scanStatus.total > 0
      ? Math.min(
          100,
          Math.round((scanStatus.processed / scanStatus.total) * 100),
        )
      : 0;

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: "Total Stored", val: kpis?.total ?? 0, tone: "default" },
          { label: "Open Now", val: kpis?.open ?? 0, tone: "safe" },
          { label: "Upcoming", val: kpis?.upcoming ?? 0, tone: "info" },
          {
            label: "Closing ≤5d",
            val: kpis?.closingSoon ?? 0,
            tone: "warning",
          },
          {
            label: "Updated (72h)",
            val: kpis?.updatedRecently ?? 0,
            tone: "info",
          },
          {
            label: "Expiring ≤7d",
            val: kpis?.expiringSoon ?? 0,
            tone: "warning",
          },
        ].map((tile) => (
          <Card key={tile.label} className="p-3.5">
            <p className="text-[11px] font-medium text-muted-foreground">
              {tile.label}
            </p>
            <p
              className={cn(
                "mt-1 text-xl font-extrabold tabular-nums",
                tile.tone === "safe" && "text-success-foreground",
                tile.tone === "info" && "text-info-foreground",
                tile.tone === "warning" && "text-warning-foreground",
                tile.tone === "default" && "text-foreground",
              )}
            >
              {tile.val}
            </p>
          </Card>
        ))}
      </div>

      {/* Action Bar & Live Scan Progress */}
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={enabled ? "safe" : "neutral"}>
              {enabled
                ? autoPublish
                  ? "Auto-Sync ON · Auto-Publish"
                  : "Auto-Sync ON · Draft Mode"
                : "Manual Sync Only"}
            </Badge>
            {settings?.lastListSyncAt && (
              <span className="text-[11px] text-muted-foreground">
                Last full sync:{" "}
                {format(new Date(settings.lastListSyncAt), "dd MMM, h:mm a")}
              </span>
            )}
          </div>

          {canWrite && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setImportOpen(true)}
              >
                <Plus className="h-3.5 w-3.5" />
                Import URL
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={purgeMutation.isPending}
                onClick={() => purgeMutation.mutate()}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Purge Expired
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={isScanning || scanMutation.isPending}
                onClick={() => scanMutation.mutate("REFRESH_PENDING")}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Re-check Updates
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={isScanning || scanMutation.isPending}
                onClick={() => scanMutation.mutate("RSS")}
              >
                Scan RSS
              </Button>
              <Button
                size="sm"
                disabled={isScanning || scanMutation.isPending}
                onClick={() => scanMutation.mutate("FULL_ACTIVE")}
              >
                {isScanning ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                {isScanning ? "Syncing..." : "Full Active Sync"}
              </Button>
            </div>
          )}
        </div>

        {scanStatus && scanStatus.state !== "IDLE" && (
          <div className="space-y-2 rounded-xl border border-border bg-surface-muted/40 p-3">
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
                  {scanStatus.inserted} added · ~{scanStatus.updated} updated ·{" "}
                  {scanStatus.skipped} skipped
                </span>
                {isScanning && canWrite && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-6 gap-1 px-2 text-[11px]"
                    onClick={() => stopScanMutation.mutate()}
                  >
                    <Square className="h-2.5 w-2.5" />
                    Stop
                  </Button>
                )}
              </div>
            </div>
            {scanStatus.total > 0 && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface">
                <div
                  className="h-full rounded-full bg-accent transition-all duration-300"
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
        )}
      </Card>

      {/* Two-Column Settings Cards: Feed & Zero-Maintenance Retention */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3.5 p-4">
          <h2 className="text-xs font-bold tracking-wider text-foreground uppercase">
            Feed &amp; Discovery Settings
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <SwitchRow
              id="le-enabled"
              checked={enabled}
              disabled={!canWrite}
              label="Auto-ingest from RSS"
              description="Piggybacks on the 13 KB conditional /feed/ poll."
              onChange={(v) => {
                setEnabled(v);
                setDirty(true);
              }}
            />
            <SwitchRow
              id="le-toplist-sync"
              checked={topListSyncEnabled}
              disabled={!canWrite}
              label="Periodic Top-List Sync"
              description="Diffs all ~100 active jobs in /latestjob/."
              onChange={(v) => {
                setTopListSyncEnabled(v);
                setDirty(true);
              }}
            />
            <SwitchRow
              id="le-autopublish"
              checked={autoPublish}
              disabled={!canWrite}
              label="Auto-publish new exams"
              description="Off holds new jobs in DRAFT first."
              onChange={(v) => {
                setAutoPublish(v);
                setDirty(true);
              }}
            />
            <SwitchRow
              id="le-supported"
              checked={supportedOnly}
              disabled={!canWrite}
              label="Supported boards only"
              description="Off shows all latest jobs."
              onChange={(v) => {
                setSupportedOnly(v);
                setDirty(true);
              }}
            />
          </div>
          <div className="grid gap-3 pt-1 sm:grid-cols-[1fr_110px]">
            <div className="space-y-1">
              <Label htmlFor="le-listing-url" className="text-[11px]">
                Listing URL
              </Label>
              <Input
                id="le-listing-url"
                className="h-8 font-mono text-xs"
                disabled={!canWrite}
                value={listingUrl}
                onChange={(e) => {
                  setListingUrl(e.target.value);
                  setDirty(true);
                }}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="le-interval" className="text-[11px]">
                Interval (hrs)
              </Label>
              <Input
                id="le-interval"
                type="number"
                min={1}
                max={24}
                className="h-8 text-xs tabular-nums"
                disabled={!canWrite}
                value={topListIntervalHours}
                onChange={(e) => {
                  setTopListIntervalHours(
                    Math.max(1, Math.min(24, Number(e.target.value) || 6)),
                  );
                  setDirty(true);
                }}
              />
            </div>
          </div>
        </Card>

        <Card className="space-y-3.5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-bold tracking-wider text-foreground uppercase">
              Zero-Maintenance Retention &amp; Auto-Purge
            </h2>
            {settings?.lastPurgeAt && (
              <span className="text-[10px] text-muted-foreground">
                Last purge: {settings.lastPurgeCount} removed (
                {format(new Date(settings.lastPurgeAt), "dd MMM, h:mm a")})
              </span>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="le-post-exam" className="text-[11px]">
                After Exam Date (d)
              </Label>
              <Input
                id="le-post-exam"
                type="number"
                min={3}
                max={90}
                className="h-8 text-xs tabular-nums"
                disabled={!canWrite}
                value={postExamGraceDays}
                onChange={(e) => {
                  setPostExamGraceDays(
                    Math.max(3, Math.min(90, Number(e.target.value) || 15)),
                  );
                  setDirty(true);
                }}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="le-awaiting" className="text-[11px]">
                Awaiting Exam (d)
              </Label>
              <Input
                id="le-awaiting"
                type="number"
                min={14}
                max={365}
                className="h-8 text-xs tabular-nums"
                disabled={!canWrite}
                value={awaitingExamGraceDays}
                onChange={(e) => {
                  setAwaitingExamGraceDays(
                    Math.max(14, Math.min(365, Number(e.target.value) || 120)),
                  );
                  setDirty(true);
                }}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="le-backfill-win" className="text-[11px]">
                Backfill Closed (d)
              </Label>
              <Input
                id="le-backfill-win"
                type="number"
                min={0}
                max={180}
                className="h-8 text-xs tabular-nums"
                disabled={!canWrite}
                value={backfillClosedWindowDays}
                onChange={(e) => {
                  setBackfillClosedWindowDays(
                    Math.max(0, Math.min(180, Number(e.target.value) || 0)),
                  );
                  setDirty(true);
                }}
              />
            </div>
          </div>
          <SwitchRow
            id="le-keep-linked"
            checked={keepLinkedCycles}
            disabled={!canWrite}
            label="Keep notices linked to active RankPulse calculators"
            description="Auto-deletes all other expired notices every 6 hours."
            onChange={(v) => {
              setKeepLinkedCycles(v);
              setDirty(true);
            }}
          />
          {canWrite && (
            <div className="flex justify-end pt-1">
              <Button
                size="sm"
                disabled={!dirty || saveSettingsMutation.isPending}
                onClick={() => saveSettingsMutation.mutate()}
              >
                {saveSettingsMutation.isPending ? "Saving..." : "Save Settings"}
              </Button>
            </div>
          )}
        </Card>
      </div>

      {/* Filters & Search */}
      <Card className="flex flex-wrap items-center gap-2.5 p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Search latest exams"
            placeholder="Search title, board, advt no., or update note..."
            className="h-8 pl-8 text-xs"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select value={boardFilter} onValueChange={setBoardFilter}>
          <SelectTrigger className="h-8 w-[140px] text-xs">
            <SelectValue placeholder="All Boards" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Boards</SelectItem>
            <SelectItem value="SSC">SSC</SelectItem>
            <SelectItem value="RRB">RRB</SelectItem>
            <SelectItem value="BANKING">Banking &amp; LIC</SelectItem>
            <SelectItem value="PSC">UPSC / PSC</SelectItem>
            <SelectItem value="DEFENCE">Defence</SelectItem>
            <SelectItem value="OTHER">Other</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={lifecycleFilter}
          onValueChange={(v) =>
            setLifecycleFilter(v as LatestExamLifecycle | "ALL")
          }
        >
          <SelectTrigger className="h-8 w-[135px] text-xs">
            <SelectValue placeholder="All Phases" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Phases</SelectItem>
            <SelectItem value="OPEN">Open</SelectItem>
            <SelectItem value="UPCOMING">Upcoming</SelectItem>
            <SelectItem value="CLOSING_SOON">Closing Soon</SelectItem>
            <SelectItem value="CLOSED">Closed</SelectItem>
          </SelectContent>
        </Select>
        <div className="flex flex-wrap gap-1">
          {(["ALL", "PUBLISHED", "DRAFT", "HIDDEN"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={cn(
                "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                statusFilter === s
                  ? "border-accent bg-accent text-accent-foreground"
                  : "border-border bg-background text-muted-foreground hover:text-foreground",
              )}
            >
              {s === "ALL" ? "All" : s}
            </button>
          ))}
        </div>
      </Card>

      {/* Main Table */}
      {query.isError ? (
        <QueryErrorState
          error={query.error}
          onRetry={() => query.refetch()}
          isRetrying={query.isFetching}
          title="Could not load latest exams"
        />
      ) : items.length === 0 ? (
        <Card className="p-10 text-center">
          <Briefcase className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-2 text-sm font-semibold">No matching exam notices</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Click Full Active Sync to pull all active jobs or adjust your
            filters.
          </p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-surface-muted/50 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                <tr>
                  <th className="px-4 py-2.5">Exam / Recruitment</th>
                  <th className="px-4 py-2.5">Dates &amp; Vacancies</th>
                  <th className="px-4 py-2.5">Auto-Expiry</th>
                  <th className="px-4 py-2.5">Calculator Link</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-surface-muted/30">
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="neutral" className="text-[10px]">
                          {item.examBody}
                        </Badge>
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
                        className="mt-0.5 inline-flex items-center gap-1 font-semibold text-foreground hover:text-accent-text"
                      >
                        {item.title}
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </Link>
                      {item.updateNote && (
                        <p className="text-[10px] font-medium text-info-foreground">
                          {item.updateNote}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[11px] tabular-nums">
                      <p className="font-semibold">
                        {item.totalVacancies
                          ? `${item.totalVacancies.toLocaleString("en-IN")} Posts`
                          : "—"}
                      </p>
                      <p className="text-muted-foreground">
                        {item.applicationBeginAt ?? "?"} →{" "}
                        {item.lastDateApply ?? "?"}
                      </p>
                      {item.examDateIso && (
                        <p className="text-accent-text">
                          Exam: {item.examDateIso}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[11px] tabular-nums">
                      <Badge
                        variant={item.isExpiringSoon ? "warning" : "neutral"}
                        className="text-[10px]"
                      >
                        {expiryBadgeText(item.expiresAt)}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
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
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          item.status === "PUBLISHED"
                            ? "safe"
                            : item.status === "DRAFT"
                              ? "warning"
                              : "neutral"
                        }
                      >
                        {item.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canWrite && (
                        <div className="flex justify-end gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0"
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
                            aria-label={`Edit ${item.title}`}
                            onClick={() => openEdit(item)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0"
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
                            aria-label={`Delete ${item.title}`}
                            onClick={() => deleteMutation.mutate(item.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Import Dialog */}
      <Dialog open={importOpen} onOpenChange={setImportOpen}>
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
            <Button variant="outline" onClick={() => setImportOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!importUrl.trim() || importMutation.isPending}
              onClick={() => importMutation.mutate()}
            >
              {importMutation.isPending ? "Importing..." : "Import / Refresh"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog
        open={Boolean(editingItem)}
        onOpenChange={(open) => !open && setEditingItem(null)}
      >
        <DialogContent className="max-w-md">
          <DialogTitle>Edit Exam Notice</DialogTitle>
          <DialogDescription>
            Update core metadata, announced exam date, or publishing status.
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
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="edit-body">Board</Label>
                <Input
                  id="edit-body"
                  value={editBody}
                  onChange={(e) => setEditBody(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-status">Status</Label>
                <Select
                  value={editStatus}
                  onValueChange={(v) => setEditStatus(v as LatestExamStatus)}
                >
                  <SelectTrigger id="edit-status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PUBLISHED">PUBLISHED</SelectItem>
                    <SelectItem value="DRAFT">DRAFT</SelectItem>
                    <SelectItem value="HIDDEN">HIDDEN</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="edit-begin" className="text-[11px]">
                  Start Date
                </Label>
                <Input
                  id="edit-begin"
                  type="date"
                  className="text-xs"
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
                  className="text-xs"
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
                  className="text-xs"
                  value={editExamDate}
                  onChange={(e) => setEditExamDate(e.target.value)}
                />
              </div>
            </div>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditingItem(null)}>
              Cancel
            </Button>
            <Button
              disabled={!editTitle.trim() || patchItemMutation.isPending}
              onClick={() => {
                if (!editingItem) return;
                patchItemMutation.mutate({
                  id: editingItem.id,
                  patch: {
                    title: editTitle.trim(),
                    examBody: editBody.trim() || editingItem.examBody,
                    applicationBeginAt: editBegin || null,
                    lastDateApply: editLast || null,
                    examDateIso: editExamDate || null,
                    status: editStatus,
                  },
                });
              }}
            >
              {patchItemMutation.isPending ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
