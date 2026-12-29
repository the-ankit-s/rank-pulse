"use client";

import type {
  ApproveDiscoveryInput,
  DiscoveryItemDto,
  DiscoveryListFilter,
  DiscoveryOfficialLink,
  DiscoveryScheduleMode,
  DiscoverySourceKey,
  DiscoverySourceState,
  DiscoverySourceStrategy,
  PaperLanguage,
  RegionType,
  TieBreakerRule,
} from "@repo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import {
  AlertTriangle,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Flame,
  Globe,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Rss,
  Send,
  ShieldAlert,
  Sparkles,
  XCircle,
} from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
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
import { Textarea } from "@/components/ui/textarea";
import {
  type AdminExamCycle,
  adminApi,
  type GlobalParserTemplateRow,
} from "@/lib/admin-api";
import { extractApiError } from "@/lib/http";
import { cn } from "@/lib/utils";

const DEFAULT_TIE_BREAKERS: TieBreakerRule[] = [
  { order: 1, rule: "SECTION_SCORE", subject: "Subject-1" },
  { order: 2, rule: "NEGATIVE_MARKS" },
  { order: 3, rule: "DOB_OLDER_FIRST" },
  { order: 4, rule: "ALPHABETICAL_NAME" },
];

const INTERVAL_OPTIONS = [
  { value: "600000", label: "Every 10 min" },
  { value: "900000", label: "Every 15 min" },
  { value: "1800000", label: "Every 30 min" },
  { value: "3600000", label: "Every 1 hour" },
  { value: "7200000", label: "Every 2 hours" },
  { value: "21600000", label: "Every 6 hours" },
] as const;

const STRATEGY_LABELS: Record<DiscoverySourceStrategy, string> = {
  PRIMARY_WITH_FALLBACK: "Primary RSS + Telegram Fallback (Recommended)",
  RSS_ONLY: "Sarkari RSS Only",
  TELEGRAM_ONLY: "Telegram Preview Only",
  BOTH_MERGED: "Both Sources (Merged)",
};

const SOURCE_LABELS: Record<
  DiscoverySourceKey,
  { title: string; subtitle: string; icon: typeof Rss }
> = {
  sarkari_rss: {
    title: "Sarkari RSS Feed",
    subtitle: "Primary · ETag / 304 cached (13 KB)",
    icon: Rss,
  },
  telegram_web: {
    title: "Telegram Preview",
    subtitle: "Backup mirror · auto-fallback on failure",
    icon: Send,
  },
  sarkari_html: {
    title: "Sarkari HTML Backfill",
    subtitle: "Daily sweep · unseen URLs only",
    icon: Globe,
  },
};

interface SwitchButtonProps {
  id: string;
  checked: boolean;
  disabled?: boolean;
  label: string;
  description?: string;
  onChange: (next: boolean) => void;
}

function SwitchButton({
  id,
  checked,
  disabled,
  label,
  description,
  onChange,
}: SwitchButtonProps) {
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
          "relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50",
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
        {description && (
          <p className="text-[11px] text-muted-foreground">{description}</p>
        )}
      </div>
    </div>
  );
}

function formatMarkingBadge(wrongMarks: string, rightMarks: string): string {
  const right = Number(rightMarks);
  const wrong = Math.abs(Number(wrongMarks));
  const rLabel = Number.isFinite(right) ? `+${right}` : `+${rightMarks}`;
  const wLabel = Number.isFinite(wrong) ? `-${wrong}` : `-${wrongMarks}`;
  return `${rLabel} / ${wLabel}`;
}

function sourceBadgeMeta(sourceType: DiscoveryItemDto["sourceType"]) {
  if (sourceType === "TELEGRAM_WEB") {
    return { label: "Telegram", icon: Send, variant: "info" as const };
  }
  if (sourceType === "MANUAL_URL") {
    return { label: "Manual URL", icon: Link2, variant: "neutral" as const };
  }
  return { label: "Sarkari", icon: Rss, variant: "info" as const };
}

function isPrimaryOrKeyLink(link: DiscoveryOfficialLink): boolean {
  if (link.category === "PRIMARY" || link.category === "PORTAL") return true;
  if (
    link.category === "NOTICE" &&
    /answer\s*key|response\s*sheet|objection|challenge/i.test(link.label)
  ) {
    return true;
  }
  return !link.category;
}

function getSourceStateBadge(
  sourceKey: DiscoverySourceKey,
  strategy: DiscoverySourceStrategy,
  state?: DiscoverySourceState,
) {
  if (sourceKey === "telegram_web" && strategy === "RSS_ONLY") {
    return { label: "Off", variant: "neutral" as const };
  }
  if (
    (sourceKey === "sarkari_rss" || sourceKey === "sarkari_html") &&
    strategy === "TELEGRAM_ONLY"
  ) {
    return { label: "Off", variant: "neutral" as const };
  }
  if (
    sourceKey === "telegram_web" &&
    strategy === "PRIMARY_WITH_FALLBACK" &&
    !state?.lastStatus
  ) {
    return { label: "Standby", variant: "neutral" as const };
  }
  if (!state?.lastStatus) {
    return { label: "Idle", variant: "neutral" as const };
  }
  if (state.lastStatus === "BLOCKED") {
    return { label: "Blocked", variant: "reach" as const };
  }
  if (state.lastStatus === "ERROR") {
    return { label: "Error", variant: "warning" as const };
  }
  if (state.lastStatus === "NOT_MODIFIED") {
    return { label: "304 Cached", variant: "safe" as const };
  }
  return { label: "Healthy", variant: "safe" as const };
}

interface ExamDiscoveryPanelProps {
  canWrite: boolean;
  examCycles: AdminExamCycle[];
  globalTemplates: GlobalParserTemplateRow[];
  onPendingCountChange?: (count: number) => void;
  onCycleCreated: (cycle: AdminExamCycle) => void;
}

export function ExamDiscoveryPanel({
  canWrite,
  examCycles,
  globalTemplates,
  onPendingCountChange,
  onCycleCreated,
}: ExamDiscoveryPanelProps) {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<DiscoveryListFilter>("NEW");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showOlderLinks, setShowOlderLinks] = useState(false);

  // Settings local draft synced from API
  const [enabled, setEnabled] = useState(false);
  const [sourceStrategy, setSourceStrategy] = useState<DiscoverySourceStrategy>(
    "PRIMARY_WITH_FALLBACK",
  );
  const [scheduleMode, setScheduleMode] =
    useState<DiscoveryScheduleMode>("AUTO_ADAPTIVE");
  const [intervalMs, setIntervalMs] = useState("1800000");
  const [sarkariRssUrl, setSarkariRssUrl] = useState(
    "https://www.sarkariresult.com/feed/",
  );
  const [sarkariUrl, setSarkariUrl] = useState(
    "https://www.sarkariresult.com/answerkey/",
  );
  const [telegramHandle, setTelegramHandle] = useState("SarkariResult2012");
  const [supportedOnly, setSupportedOnly] = useState(true);
  const [settingsDirty, setSettingsDirty] = useState(false);

  // Import URL dialog state
  const [importOpen, setImportOpen] = useState(false);
  const [importUrl, setImportUrl] = useState("");
  const [importTitle, setImportTitle] = useState("");

  // Review & Create modal state
  const [reviewItem, setReviewItem] = useState<DiscoveryItemDto | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftSlug, setDraftSlug] = useState("");
  const [draftBody, setDraftBody] = useState("SSC");
  const [draftRegionType, setDraftRegionType] =
    useState<RegionType>("STATES_36");
  const [draftRightMarks, setDraftRightMarks] = useState("1.00000");
  const [draftWrongMarks, setDraftWrongMarks] = useState("0.25000");
  const [draftMaxMarks, setDraftMaxMarks] = useState("100.00000");
  const [draftFee, setDraftFee] = useState("100");
  const [draftParserKey, setDraftParserKey] = useState("NONE");
  const [draftNormKey, setDraftNormKey] = useState<string | null>(null);
  const [draftHostsText, setDraftHostsText] = useState("");
  const [draftLanguages, setDraftLanguages] = useState<PaperLanguage[]>([
    "EN",
    "HI",
  ]);
  const [saveAsBp, setSaveAsBp] = useState(false);
  const [bpName, setBpName] = useState("");
  const [bpKeywords, setBpKeywords] = useState("");

  // Dismiss dialog state
  const [dismissItem, setDismissItem] = useState<DiscoveryItemDto | null>(null);
  const [dismissReason, setDismissReason] = useState("");

  const discoveryQuery = useQuery({
    queryKey: ["admin", "exam-discovery", statusFilter],
    queryFn: () => adminApi.listDiscoveryItems(statusFilter),
    refetchInterval: 60_000,
  });

  useEffect(() => {
    const data = discoveryQuery.data;
    if (!data) return;
    onPendingCountChange?.(data.newCount);
    if (!settingsDirty) {
      setEnabled(data.settings.enabled);
      setSourceStrategy(data.settings.sourceStrategy);
      setScheduleMode(data.settings.scheduleMode);
      setIntervalMs(String(data.settings.intervalMs));
      setSarkariRssUrl(data.settings.sarkariRssUrl);
      setSarkariUrl(data.settings.sarkariUrl);
      setTelegramHandle(data.settings.telegramHandle ?? "");
      setSupportedOnly(data.settings.supportedOnly);
    }
  }, [discoveryQuery.data, onPendingCountChange, settingsDirty]);

  const cycleById = useMemo(
    () => new Map(examCycles.map((c) => [c.id, c])),
    [examCycles],
  );

  const invalidateAll = () => {
    void queryClient.invalidateQueries({
      queryKey: ["admin", "exam-discovery"],
    });
    void queryClient.invalidateQueries({ queryKey: ["admin", "overview"] });
  };

  const saveSettingsMutation = useMutation({
    mutationFn: () =>
      adminApi.updateDiscoverySettings({
        enabled,
        sourceStrategy,
        scheduleMode,
        intervalMs: Number(intervalMs),
        sarkariRssUrl: sarkariRssUrl.trim(),
        sarkariUrl: sarkariUrl.trim(),
        telegramHandle: telegramHandle.trim() || null,
        supportedOnly,
      }),
    onSuccess: (res) => {
      setSettingsDirty(false);
      setTelegramHandle(res.settings.telegramHandle ?? "");
      toast.success("Discovery settings saved");
      invalidateAll();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const scanNowMutation = useMutation({
    mutationFn: (deep: boolean) => adminApi.scanDiscoveryNow(deep),
    onSuccess: (res) => {
      const {
        status,
        inserted,
        merged,
        skippedExisting,
        notModifiedSources,
        ranFallback,
        errors,
      } = res.summary;
      if (status === "BLOCKED") {
        toast.warning(
          errors[0] ||
            "Upstream anti-bot gate detected. Use Import URL instead.",
        );
      } else if (status === "ERROR") {
        toast.error(errors[0] || "Discovery scan reported an error");
      } else if (inserted > 0) {
        toast.success(
          `Found ${inserted} new item${inserted === 1 ? "" : "s"}${merged > 0 ? `, merged ${merged}` : ""}${ranFallback ? " (via Telegram fallback)" : ""}.`,
        );
        setStatusFilter("NEW");
      } else if (notModifiedSources.length > 0) {
        toast.success(
          `Cached (304 Not Modified) — no new answer keys since last scan.`,
        );
      } else {
        toast.success(
          `No new items (${skippedExisting} already saved${merged > 0 ? `, ${merged} merged` : ""}).`,
        );
      }
      invalidateAll();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const markSeenMutation = useMutation({
    mutationFn: (ids?: string[]) => adminApi.markDiscoverySeen(ids),
    onSuccess: (res) => {
      toast.success(
        res.markedCount > 0
          ? `Marked ${res.markedCount} item${res.markedCount === 1 ? "" : "s"} as seen`
          : "All items already seen",
      );
      invalidateAll();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const fastWatchMutation = useMutation({
    mutationFn: (durationMinutes: number) =>
      adminApi.setDiscoveryFastWatch(durationMinutes),
    onSuccess: (res) => {
      setScheduleMode(res.settings.scheduleMode);
      toast.success(
        res.settings.scheduleMode === "FAST_WATCH"
          ? "2h Fast Watch enabled (5m RSS / 10m fallback)"
          : "Returned to Smart Adaptive schedule",
      );
      invalidateAll();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const importMutation = useMutation({
    mutationFn: () =>
      adminApi.importDiscoveryUrl({
        url: importUrl.trim(),
        ...(importTitle.trim() ? { titleOverride: importTitle.trim() } : {}),
      }),
    onSuccess: (res) => {
      toast.success(
        res.inserted
          ? `Imported "${res.item.suggestedPayload.name}" into New inbox`
          : `URL already saved ("${res.item.suggestedPayload.name}")`,
      );
      setImportOpen(false);
      setImportUrl("");
      setImportTitle("");
      setStatusFilter(res.inserted ? "NEW" : "PENDING");
      invalidateAll();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const approveMutation = useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string;
      payload: ApproveDiscoveryInput;
    }) => {
      const res = await adminApi.approveDiscoveryItem(id, payload);
      if (saveAsBp && bpName.trim()) {
        const bpSlug = bpName
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 72);
        const bpPayload = {
          displayName: bpName.trim(),
          examBody: payload.examBody,
          regionType: payload.regionType,
          supportedLanguages: payload.supportedLanguages,
          markingScheme: payload.markingScheme,
          tieBreakerSequence: payload.tieBreakerSequence,
          extraFieldsSchema: payload.extraFieldsSchema,
          allowedHosts: payload.allowedHosts,
          challengeFeeInr: payload.challengeFeeInr ?? null,
          parseFailureThresholdPct: payload.parseFailureThresholdPct,
          objectionThresholds: payload.objectionThresholds ?? null,
          defaultParserTemplateKey: payload.parserTemplateKey ?? null,
          defaultNormalizationPresetKey: payload.normalizationPresetKey ?? null,
          matchKeywords: bpKeywords
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          hostPatterns: payload.allowedHosts.slice(0, 3),
          priority: 100,
          enabled: true,
        };
        const existing = await adminApi.listExamBlueprints();
        const found = existing.blueprints.find((b) => b.slugKey === bpSlug);
        if (found) {
          await adminApi.updateExamBlueprint(found.id, bpPayload);
        } else {
          await adminApi.createExamBlueprint({ slugKey: bpSlug, ...bpPayload });
        }
      }
      return res;
    },
    onSuccess: (res) => {
      toast.success(
        res.examCycle.status === "ACTIVE"
          ? `Published "${res.examCycle.name}" live${saveAsBp ? " & saved blueprint" : ""}`
          : `Saved "${res.examCycle.name}" as Draft${saveAsBp ? " & saved blueprint" : ""}`,
      );
      setSaveAsBp(false);
      setReviewItem(null);
      invalidateAll();
      void queryClient.invalidateQueries({
        queryKey: ["admin", "exam-blueprints"],
      });
      onCycleCreated(res.examCycle);
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const dismissMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      adminApi.dismissDiscoveryItem(id, { reason: reason.trim() || undefined }),
    onSuccess: () => {
      toast.success("Discovery item dismissed");
      setDismissItem(null);
      setDismissReason("");
      invalidateAll();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const openReviewModal = (item: DiscoveryItemDto) => {
    const p = item.suggestedPayload;
    setShowOlderLinks(false);
    setReviewItem(item);
    setDraftName(p.name);
    setDraftSlug(p.slug);
    setDraftBody(p.examBody);
    setDraftRegionType(p.regionType);
    setDraftRightMarks(p.markingScheme.rightMarks);
    setDraftWrongMarks(String(Math.abs(Number(p.markingScheme.wrongMarks))));
    setDraftMaxMarks(p.markingScheme.maxMarks);
    setDraftFee(p.challengeFeeInr !== null ? String(p.challengeFeeInr) : "");
    setDraftParserKey(
      p.suggestedParserKey &&
        globalTemplates.some((t) => t.variantKey === p.suggestedParserKey)
        ? p.suggestedParserKey
        : "NONE",
    );
    setDraftNormKey(p.normalizationPresetKey ?? null);
    setDraftHostsText(p.allowedHosts.join("\n"));
    setDraftLanguages(p.supportedLanguages);
    setSaveAsBp(false);
    setBpName(
      p.blueprintName ?? p.name.replace(/\s*\(?\d{4}\)?\s*/g, "").trim(),
    );
    setBpKeywords(p.examBody);
  };

  const submitApproval = (status: "DRAFT" | "ACTIVE") => {
    if (!reviewItem) return;
    const allowedHosts = draftHostsText
      .split(/\r?\n|,/)
      .map((h) => h.trim())
      .filter(Boolean);
    if (allowedHosts.length === 0) {
      toast.error("Add at least one official host to the SSRF allowlist.");
      return;
    }

    const parsedFee = draftFee.trim() ? Number.parseInt(draftFee, 10) : null;
    if (parsedFee !== null && (!Number.isFinite(parsedFee) || parsedFee < 0)) {
      toast.error("Challenge fee must be a non-negative integer.");
      return;
    }

    const chosenTemplate =
      draftParserKey !== "NONE"
        ? globalTemplates.find((t) => t.variantKey === draftParserKey)
        : undefined;

    approveMutation.mutate({
      id: reviewItem.id,
      payload: {
        name: draftName.trim(),
        slug: draftSlug.trim(),
        examBody: draftBody.trim() || "OTHER",
        regionType: draftRegionType,
        supportedLanguages:
          draftLanguages.length > 0 ? draftLanguages : ["EN", "HI"],
        markingScheme: {
          rightMarks: draftRightMarks.trim(),
          wrongMarks: draftWrongMarks.trim(),
          maxMarks: draftMaxMarks.trim(),
          bonusPolicy:
            draftBody.toUpperCase() === "RRB"
              ? "DROPPED_ALL"
              : "INCLUDE_IN_TOTAL",
        },
        tieBreakerSequence: DEFAULT_TIE_BREAKERS,
        extraFieldsSchema:
          draftBody.toUpperCase() === "RRB"
            ? [
                {
                  key: "ccaaQualified",
                  label: "CCAA Qualified (Course Completed Act Apprentices)",
                  type: "boolean",
                  required: false,
                },
                {
                  key: "nacPercentage",
                  label: "NAC Percentage",
                  type: "decimal",
                  required: false,
                },
              ]
            : [],
        allowedHosts,
        challengeFeeInr: parsedFee,
        parseFailureThresholdPct: "2.00000",
        status,
        ...(chosenTemplate
          ? {
              assignParser: { source: "template", sourceId: chosenTemplate.id },
              parserTemplateKey: chosenTemplate.variantKey,
            }
          : {}),
        ...(draftNormKey ? { normalizationPresetKey: draftNormKey } : {}),
      },
    });
  };

  const settings = discoveryQuery.data?.settings;
  const items = discoveryQuery.data?.items ?? [];
  const newCount = discoveryQuery.data?.newCount ?? 0;
  const pendingCount = discoveryQuery.data?.pendingCount ?? 0;
  const lastSummary = settings?.lastScanSummary ?? null;
  const isFastWatch = Boolean(
    settings?.scheduleMode === "FAST_WATCH" && settings.fastWatchUntil,
  );

  const modalLinks = useMemo(() => {
    const all = reviewItem?.officialLinks ?? [];
    const primary = all.filter(isPrimaryOrKeyLink);
    const older = all.filter((l) => !isPrimaryOrKeyLink(l));
    return {
      primary: primary.length > 0 ? primary : all.slice(0, 4),
      older: primary.length > 0 ? older : all.slice(4),
    };
  }, [reviewItem?.officialLinks]);

  return (
    <div className="space-y-4">
      {/* Source Health, Strategy & Controls Card */}
      <Card className="space-y-4 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-4 w-4 text-accent-text" />
              <h2 className="text-sm font-semibold text-foreground">
                Discovery Sources & Health
              </h2>
              {isFastWatch && settings?.fastWatchUntil && (
                <Badge variant="warning" className="gap-1">
                  <Flame className="h-3 w-3" />
                  Fast Watch · ends{" "}
                  {formatDistanceToNow(new Date(settings.fastWatchUntil), {
                    addSuffix: true,
                  })}
                </Badge>
              )}
              {!isFastWatch && (
                <Badge variant={settings?.enabled ? "safe" : "neutral"}>
                  {settings?.enabled
                    ? settings.scheduleMode === "AUTO_ADAPTIVE"
                      ? "Smart Adaptive"
                      : "Fixed Schedule"
                    : "Manual Only"}
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Checks Sarkari Result RSS (ETag / 304 cached) as primary and
              auto-falls back to Telegram only when needed — preventing
              redundant fetches and duplicate cards.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {canWrite && (
              <>
                <Button
                  size="sm"
                  variant={isFastWatch ? "danger" : "outline"}
                  disabled={fastWatchMutation.isPending}
                  tooltip={
                    isFastWatch
                      ? "Stop temporary burst polling and return to Smart Adaptive"
                      : "Temporarily poll faster (5m RSS) for 2 hours on exam key release days"
                  }
                  onClick={() =>
                    fastWatchMutation.mutate(isFastWatch ? 0 : 120)
                  }
                >
                  <Flame className="h-3.5 w-3.5" />
                  {isFastWatch ? "Stop Fast Watch" : "2h Fast Watch"}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  tooltip="Paste any Sarkari Result, Telegram, or official portal URL directly into the inbox"
                  onClick={() => setImportOpen(true)}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Import URL
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={scanNowMutation.isPending}
                  tooltip="Also runs the /answerkey/ HTML backfill to pick up older posts outside the RSS feed"
                  onClick={() => scanNowMutation.mutate(true)}
                >
                  Deep Scan
                </Button>
                <Button
                  size="sm"
                  disabled={scanNowMutation.isPending}
                  tooltip="Run one cached check now across your configured primary source"
                  onClick={() => scanNowMutation.mutate(false)}
                >
                  {scanNowMutation.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  {scanNowMutation.isPending ? "Scanning..." : "Scan Now"}
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Last Scan Cache Result Banner */}
        {lastSummary && (
          <div
            role="status"
            className={cn(
              "flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs",
              lastSummary.status === "BLOCKED"
                ? "border-danger/30 bg-danger-soft text-danger-foreground"
                : lastSummary.status === "ERROR"
                  ? "border-warning/30 bg-warning-soft text-warning-foreground"
                  : "border-border bg-surface-muted/50 text-foreground",
            )}
          >
            <span className="flex items-center gap-2">
              {lastSummary.status === "BLOCKED" ||
              lastSummary.status === "ERROR" ? (
                <ShieldAlert className="h-4 w-4 shrink-0" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-success-foreground" />
              )}
              <span>
                {lastSummary.inserted > 0
                  ? `Synced · ${lastSummary.inserted} new${lastSummary.merged > 0 ? `, ${lastSummary.merged} merged` : ""}`
                  : lastSummary.notModifiedSources.length > 0
                    ? `Cached · No new answer keys (${lastSummary.notModifiedSources.join(", ")} 304 unchanged)`
                    : lastSummary.status === "BLOCKED"
                      ? `Blocked politely: ${lastSummary.errors[0] ?? "Upstream anti-bot gate"}`
                      : `Up to date · 0 new, ${lastSummary.skippedExisting} already saved${lastSummary.merged > 0 ? `, ${lastSummary.merged} merged` : ""}`}
                {lastSummary.ranFallback ? " · Telegram fallback ran" : ""}
              </span>
            </span>
            <span className="text-[11px] text-muted-foreground">
              {formatDistanceToNow(new Date(lastSummary.at), {
                addSuffix: true,
              })}
            </span>
          </div>
        )}

        {/* Per-Source Health Strip */}
        <div className="grid gap-2 border-t border-border/70 pt-3 md:grid-cols-3">
          {(["sarkari_rss", "telegram_web", "sarkari_html"] as const).map(
            (key) => {
              const meta = SOURCE_LABELS[key];
              const Icon = meta.icon;
              const state = settings?.sourceStates[key];
              const badge = getSourceStateBadge(
                key,
                settings?.sourceStrategy ?? sourceStrategy,
                state,
              );
              const stats = state?.stats24h;
              return (
                <div
                  key={key}
                  className="rounded-lg border border-border bg-surface-muted/30 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                      {meta.title}
                    </span>
                    <Badge variant={badge.variant} className="text-[10px]">
                      {badge.label}
                    </Badge>
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {meta.subtitle}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px] text-muted-foreground tabular-nums">
                    <span>
                      {stats
                        ? `${stats.checks} checks · ${stats.notModified} cached`
                        : "No runs yet"}
                    </span>
                    {state?.nextRunAt && settings?.enabled && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatDistanceToNow(new Date(state.nextRunAt), {
                          addSuffix: true,
                        })}
                      </span>
                    )}
                  </div>
                </div>
              );
            },
          )}
        </div>

        {/* Strategy & Schedule Controls */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-t border-border/70 pt-3">
          <div className="flex flex-wrap items-end gap-4">
            <div className="space-y-1">
              <Label className="text-xs">Source Strategy</Label>
              <Select
                value={sourceStrategy}
                disabled={!canWrite}
                onValueChange={(v) => {
                  setSourceStrategy(v as DiscoverySourceStrategy);
                  setSettingsDirty(true);
                }}
              >
                <SelectTrigger className="h-8 w-[280px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(
                    Object.keys(STRATEGY_LABELS) as DiscoverySourceStrategy[]
                  ).map((key) => (
                    <SelectItem key={key} value={key}>
                      {STRATEGY_LABELS[key]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Schedule Mode</Label>
              <Select
                value={
                  scheduleMode === "FAST_WATCH" ? "AUTO_ADAPTIVE" : scheduleMode
                }
                disabled={!canWrite}
                onValueChange={(v) => {
                  setScheduleMode(v as DiscoveryScheduleMode);
                  setSettingsDirty(true);
                }}
              >
                <SelectTrigger className="h-8 w-[190px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="AUTO_ADAPTIVE">
                    Smart Adaptive (IST)
                  </SelectItem>
                  <SelectItem value="FIXED">Fixed Interval</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {scheduleMode === "FIXED" && (
              <div className="space-y-1">
                <Label className="text-xs">Fixed Interval</Label>
                <Select
                  value={intervalMs}
                  disabled={!canWrite}
                  onValueChange={(v) => {
                    setIntervalMs(v);
                    setSettingsDirty(true);
                  }}
                >
                  <SelectTrigger className="h-8 w-[150px] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {INTERVAL_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            {showAdvanced ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
            Source URLs
          </button>
        </div>

        {showAdvanced && (
          <div className="grid gap-3 rounded-lg border border-border bg-surface-muted/30 p-3 lg:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="discovery-rss-url" className="text-xs">
                Sarkari RSS Feed URL (Primary)
              </Label>
              <Input
                id="discovery-rss-url"
                className="h-8 font-mono text-xs"
                disabled={!canWrite}
                value={sarkariRssUrl}
                onChange={(e) => {
                  setSarkariRssUrl(e.target.value);
                  setSettingsDirty(true);
                }}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="discovery-sarkari-url" className="text-xs">
                Sarkari HTML Listing URL (Daily Backfill)
              </Label>
              <Input
                id="discovery-sarkari-url"
                className="h-8 font-mono text-xs"
                disabled={!canWrite}
                value={sarkariUrl}
                onChange={(e) => {
                  setSarkariUrl(e.target.value);
                  setSettingsDirty(true);
                }}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="discovery-telegram-handle" className="text-xs">
                <span className="inline-flex items-center gap-1">
                  Telegram Backup Handle
                  <HelpTooltip content="Accepts @handle or https://t.me/handle. Only fetched on fallback unless Both Sources is selected." />
                </span>
              </Label>
              <Input
                id="discovery-telegram-handle"
                className="h-8 font-mono text-xs"
                placeholder="SarkariResult2012"
                disabled={!canWrite}
                value={telegramHandle}
                onChange={(e) => {
                  setTelegramHandle(e.target.value);
                  setSettingsDirty(true);
                }}
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border/70 pt-3">
          <div className="flex flex-wrap gap-6">
            <SwitchButton
              id="discovery-enabled"
              checked={enabled}
              disabled={!canWrite}
              label="Auto-poll enabled"
              description="Peak (9 AM–10 PM IST): 10m RSS · Night: 60m RSS · Backfill daily."
              onChange={(next) => {
                setEnabled(next);
                setSettingsDirty(true);
              }}
            />
            <SwitchButton
              id="discovery-supported-only"
              checked={supportedOnly}
              disabled={!canWrite}
              label="Supported boards only"
              description="Filter SSC, RRB, IBPS, SBI, UPPRPB, UPSSSC & State PSCs before detail fetches."
              onChange={(next) => {
                setSupportedOnly(next);
                setSettingsDirty(true);
              }}
            />
          </div>

          {canWrite && (
            <Button
              size="sm"
              disabled={!settingsDirty || saveSettingsMutation.isPending}
              onClick={() => saveSettingsMutation.mutate()}
            >
              {saveSettingsMutation.isPending ? "Saving..." : "Save Settings"}
            </Button>
          )}
        </div>
      </Card>

      {/* Filter Pills + Mark all seen */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(["NEW", "PENDING", "APPROVED", "DISMISSED", "ALL"] as const).map(
            (status) => {
              const label =
                status === "NEW"
                  ? `New (${newCount})`
                  : status === "PENDING"
                    ? `All Pending (${pendingCount})`
                    : status === "APPROVED"
                      ? "Approved"
                      : status === "DISMISSED"
                        ? "Dismissed"
                        : "All";
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-[11px] font-medium transition-colors",
                    statusFilter === status
                      ? "border-accent bg-accent text-accent-foreground"
                      : "border-border bg-surface text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label}
                </button>
              );
            },
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {canWrite && newCount > 0 && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              disabled={markSeenMutation.isPending}
              onClick={() => markSeenMutation.mutate(undefined)}
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Mark all seen
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="h-7 text-xs"
            onClick={() => discoveryQuery.refetch()}
          >
            <RefreshCw
              className={cn(
                "h-3 w-3",
                discoveryQuery.isFetching && "animate-spin",
              )}
            />
            Refresh
          </Button>
        </div>
      </div>

      {/* Discovery Inbox List */}
      {discoveryQuery.isError ? (
        <QueryErrorState
          error={discoveryQuery.error}
          onRetry={() => discoveryQuery.refetch()}
          isRetrying={discoveryQuery.isFetching}
          title="Could not load discovery inbox"
        />
      ) : discoveryQuery.isLoading ? (
        <Card className="p-8 text-center text-xs text-muted-foreground">
          Loading discovered announcements...
        </Card>
      ) : items.length === 0 ? (
        <Card className="p-10 text-center">
          <Sparkles className="mx-auto h-8 w-8 text-muted-foreground" />
          <h3 className="mt-3 text-sm font-semibold">
            {statusFilter === "NEW"
              ? "No new answer keys right now"
              : "No items in this filter"}
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            {statusFilter === "NEW" && pendingCount > 0
              ? `All ${pendingCount} pending item${pendingCount === 1 ? "" : "s"} have been marked seen — switch to All Pending to review them.`
              : canWrite
                ? "Click Scan Now for a cached check, or paste a link with Import URL."
                : "New answer-key announcements discovered automatically will appear here."}
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {items.map((item, idx) => {
            const p = item.suggestedPayload;
            const srcMeta = sourceBadgeMeta(item.sourceType);
            const SrcIcon = srcMeta.icon;
            const dupCycle = item.duplicateCycleId
              ? cycleById.get(item.duplicateCycleId)
              : undefined;
            const createdCycle = item.createdCycleId
              ? cycleById.get(item.createdCycleId)
              : undefined;
            const verifyMarking = p.verifyFlags.includes("MARKING_SCHEME");
            const isUnread = item.status === "PENDING" && !item.seenAt;
            const releasedLabel = item.publishedAtSource
              ? `Released ${format(new Date(item.publishedAtSource), "dd MMM yyyy, h:mm a")}`
              : `Discovered ${formatDistanceToNow(new Date(item.createdAt), { addSuffix: true })}`;

            return (
              <motion.div
                key={item.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.2,
                  delay: Math.min(idx * 0.03, 0.18),
                }}
              >
                <Card className="p-4 transition-colors hover:border-border-strong">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isUnread && (
                          <Badge variant="safe" className="text-[10px]">
                            New
                          </Badge>
                        )}
                        <Badge variant={srcMeta.variant} className="gap-1">
                          <SrcIcon className="h-3 w-3" />
                          {srcMeta.label}
                        </Badge>
                        {item.alsoSeenIn.length > 0 && (
                          <Badge variant="neutral" className="text-[10px]">
                            Also via{" "}
                            {item.alsoSeenIn
                              .map((s) =>
                                s.sourceType === "TELEGRAM_WEB"
                                  ? "Telegram"
                                  : "Sarkari",
                              )
                              .join(", ")}
                          </Badge>
                        )}
                        <Badge variant="neutral">{p.examBody}</Badge>
                        {p.blueprintName && (
                          <Badge variant="safe" className="text-[10px]">
                            Blueprint: {p.blueprintName}
                          </Badge>
                        )}
                        <Badge
                          variant={
                            p.confidence === "HIGH"
                              ? "safe"
                              : p.confidence === "MEDIUM"
                                ? "info"
                                : "warning"
                          }
                        >
                          {p.confidence} confidence
                        </Badge>
                        {!p.isSupportedBoard && (
                          <Badge variant="warning">Other board</Badge>
                        )}
                        {item.status === "APPROVED" && (
                          <Badge variant="safe" className="gap-1">
                            <CheckCircle2 className="h-3 w-3" />
                            Approved
                          </Badge>
                        )}
                        {item.status === "DISMISSED" && (
                          <Badge variant="neutral" className="gap-1">
                            <XCircle className="h-3 w-3" />
                            Dismissed
                          </Badge>
                        )}
                      </div>

                      <div>
                        <h3 className="text-sm font-semibold text-foreground">
                          {p.name}
                        </h3>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          <a
                            href={item.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 underline-offset-2 hover:text-foreground hover:underline"
                          >
                            {item.rawTitle}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                          {" · "}
                          {releasedLabel}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-muted/50 px-2 py-0.5 font-mono tabular-nums">
                          {formatMarkingBadge(
                            p.markingScheme.wrongMarks,
                            p.markingScheme.rightMarks,
                          )}
                          {verifyMarking && !p.blueprintId && (
                            <span className="rounded bg-warning-soft px-1 text-[10px] font-sans font-medium text-warning-foreground">
                              Verify
                            </span>
                          )}
                        </span>
                        <span className="rounded-md border border-border bg-surface-muted/50 px-2 py-0.5 text-muted-foreground">
                          {p.regionType === "RRB_ZONES_21"
                            ? "21 RRB Zones"
                            : "36 States/UTs"}
                        </span>
                        <span className="rounded-md border border-border bg-surface-muted/50 px-2 py-0.5 font-mono text-muted-foreground">
                          {p.suggestedParserKey ?? "Choose parser"}
                        </span>
                        {item.detectedHosts.map((host) => (
                          <span
                            key={host}
                            className="rounded-md border border-border bg-background px-2 py-0.5 font-mono text-accent-text"
                          >
                            {host}
                          </span>
                        ))}
                      </div>

                      {item.duplicateCycleId && (
                        <div className="inline-flex items-center gap-1.5 rounded-md border border-warning/30 bg-warning-soft px-2.5 py-1 text-[11px] text-warning-foreground">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          Possible duplicate of{" "}
                          <strong className="font-semibold">
                            {dupCycle?.name ?? item.duplicateCycleId}
                          </strong>
                        </div>
                      )}

                      {item.status === "DISMISSED" && item.dismissReason && (
                        <p className="text-[11px] text-muted-foreground">
                          Reason: {item.dismissReason}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {item.status === "APPROVED" && createdCycle ? (
                        <Button size="sm" variant="outline" asChild>
                          <Link
                            href={`/admin/parser?cycle=${encodeURIComponent(createdCycle.id)}`}
                          >
                            Open Parser
                          </Link>
                        </Button>
                      ) : canWrite && item.status !== "APPROVED" ? (
                        <>
                          <Button
                            size="sm"
                            tooltip="Inspect prefilled fields, pick a parser template, and create as Draft or Live"
                            onClick={() => openReviewModal(item)}
                          >
                            Review & Create
                          </Button>
                          {item.status === "PENDING" && (
                            <Button
                              size="sm"
                              variant="outline"
                              tooltip="Hide this announcement from the pending inbox"
                              onClick={() => {
                                setDismissItem(item);
                                setDismissReason("");
                              }}
                            >
                              Dismiss
                            </Button>
                          )}
                        </>
                      ) : null}
                    </div>
                  </div>
                </Card>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Import URL Dialog */}
      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="max-w-md">
          <DialogTitle>Import Answer-Key URL</DialogTitle>
          <DialogDescription>
            Paste a Sarkari Result post, public Telegram post, or official
            portal URL to extract links and prefill an exam cycle.
          </DialogDescription>
          <div className="mt-4 space-y-3">
            <div className="space-y-1">
              <Label htmlFor="import-url">URL</Label>
              <Input
                id="import-url"
                className="font-mono text-xs"
                placeholder="https://www.sarkariresult.com/..."
                value={importUrl}
                onChange={(e) => setImportUrl(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="import-title">Title Override (Optional)</Label>
              <Input
                id="import-title"
                placeholder="e.g. SSC CHSL Tier 1 (2026)"
                value={importTitle}
                onChange={(e) => setImportTitle(e.target.value)}
              />
              <p className="text-[11px] text-muted-foreground">
                Helpful if the target official portal requires login or blocks
                automated page reads.
              </p>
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
              {importMutation.isPending ? "Importing..." : "Add to Inbox"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Review & Create Exam Cycle Modal */}
      <Dialog
        open={Boolean(reviewItem)}
        onOpenChange={(open) => {
          if (!open) setReviewItem(null);
        }}
      >
        <DialogContent className="flex max-h-[90vh] max-w-2xl flex-col overflow-hidden p-0">
          <div className="shrink-0 border-b border-border px-6 py-4">
            <DialogTitle>Review & Create Exam Cycle</DialogTitle>
            <DialogDescription>
              Verify the suggested marking rules, allowed official hosts, and
              parser template before saving.
            </DialogDescription>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            {reviewItem?.duplicateCycleId && (
              <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-xs text-warning-foreground">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  This matches existing cycle{" "}
                  <strong>
                    {cycleById.get(reviewItem.duplicateCycleId)?.name ??
                      reviewItem.duplicateCycleId}
                  </strong>
                  . Make sure you give it a unique slug if this is a new tier or
                  phase.
                </span>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="rev-name">Display Name</Label>
                <Input
                  id="rev-name"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="rev-slug">URL Slug</Label>
                <Input
                  id="rev-slug"
                  className="font-mono text-xs"
                  value={draftSlug}
                  onChange={(e) => setDraftSlug(e.target.value)}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="rev-body">Exam Body</Label>
                <Input
                  id="rev-body"
                  value={draftBody}
                  onChange={(e) => setDraftBody(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Region Scope</Label>
                <Select
                  value={draftRegionType}
                  onValueChange={(v) => setDraftRegionType(v as RegionType)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="STATES_36">36 States / UTs</SelectItem>
                    <SelectItem value="RRB_ZONES_21">21 RRB Zones</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Parser Template</Label>
                <Select
                  value={draftParserKey}
                  onValueChange={setDraftParserKey}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Assign later" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">Assign later</SelectItem>
                    {globalTemplates.map((tpl) => (
                      <SelectItem key={tpl.id} value={tpl.variantKey}>
                        {tpl.variantKey}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <div className="space-y-1">
                <Label htmlFor="rev-right">Right Marks</Label>
                <Input
                  id="rev-right"
                  className="font-mono text-xs"
                  value={draftRightMarks}
                  onChange={(e) => setDraftRightMarks(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="rev-wrong">Wrong Penalty</Label>
                <Input
                  id="rev-wrong"
                  className="font-mono text-xs"
                  value={draftWrongMarks}
                  onChange={(e) => setDraftWrongMarks(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="rev-max">Max Marks</Label>
                <Input
                  id="rev-max"
                  className="font-mono text-xs"
                  value={draftMaxMarks}
                  onChange={(e) => setDraftMaxMarks(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="rev-fee">Challenge Fee (INR)</Label>
                <Input
                  id="rev-fee"
                  className="font-mono text-xs"
                  placeholder="100"
                  value={draftFee}
                  onChange={(e) => setDraftFee(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="rev-hosts">
                Allowed Official Hosts (SSRF Allowlist, one per line)
              </Label>
              <Textarea
                id="rev-hosts"
                rows={3}
                className="font-mono text-xs"
                value={draftHostsText}
                onChange={(e) => setDraftHostsText(e.target.value)}
              />
            </div>

            {reviewItem && reviewItem.officialLinks.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-foreground">
                  Extracted Official Links
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {modalLinks.primary.map((lnk) => (
                    <a
                      key={lnk.url}
                      href={lnk.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-muted/50 px-2.5 py-1 text-[11px] text-accent-text hover:bg-surface-muted"
                    >
                      <span className="font-medium text-foreground">
                        {lnk.label}
                      </span>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        · {lnk.host}
                      </span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  ))}
                  {modalLinks.older.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowOlderLinks((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-md border border-dashed border-border px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                    >
                      {showOlderLinks
                        ? "Hide older notices"
                        : `+${modalLinks.older.length} older notice${modalLinks.older.length === 1 ? "" : "s"}`}
                    </button>
                  )}
                </div>
                {showOlderLinks && modalLinks.older.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {modalLinks.older.map((lnk) => (
                      <a
                        key={lnk.url}
                        href={lnk.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-background px-2.5 py-1 text-[11px] text-muted-foreground hover:text-foreground"
                      >
                        <span>{lnk.label}</span>
                        <span className="font-mono text-[10px] opacity-80">
                          · {lnk.host}
                        </span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}

            <p className="text-[11px] text-muted-foreground">
              Languages prefilled: {draftLanguages.join(", ")} (you can adjust
              all languages & tie-breakers anytime in Edit Cycle).
            </p>

            {canWrite && (
              <div className="space-y-2 rounded-lg border border-border bg-surface-muted/30 p-3">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={saveAsBp}
                    onChange={(e) => setSaveAsBp(e.target.checked)}
                  />
                  Also save / update as Blueprint for future Auto-Discovery
                  matches
                </label>
                {saveAsBp && (
                  <div className="grid gap-2 pt-1 sm:grid-cols-2">
                    <Input
                      className="h-8 text-xs"
                      placeholder="Blueprint name"
                      value={bpName}
                      onChange={(e) => setBpName(e.target.value)}
                    />
                    <Input
                      className="h-8 font-mono text-xs"
                      placeholder="Match keywords (comma-separated)"
                      value={bpKeywords}
                      onChange={(e) => setBpKeywords(e.target.value)}
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border bg-surface-muted/30 px-6 py-3">
            <Button variant="outline" onClick={() => setReviewItem(null)}>
              Cancel
            </Button>
            <Button
              variant="outline"
              disabled={approveMutation.isPending}
              onClick={() => submitApproval("DRAFT")}
            >
              Save as Draft
            </Button>
            <Button
              disabled={approveMutation.isPending}
              onClick={() => submitApproval("ACTIVE")}
            >
              {approveMutation.isPending
                ? "Creating..."
                : "Create & Publish Live"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dismiss Dialog */}
      <Dialog
        open={Boolean(dismissItem)}
        onOpenChange={(open) => {
          if (!open) setDismissItem(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogTitle>Dismiss Discovered Item</DialogTitle>
          <DialogDescription>
            Hide{" "}
            <strong className="text-foreground">
              {dismissItem?.suggestedPayload.name}
            </strong>{" "}
            from the pending inbox. You can still view it under Dismissed.
          </DialogDescription>
          <div className="mt-4 space-y-1">
            <Label htmlFor="dismiss-reason">Reason (Optional)</Label>
            <Input
              id="dismiss-reason"
              placeholder="e.g. Already covered or unsupported exam"
              value={dismissReason}
              onChange={(e) => setDismissReason(e.target.value)}
            />
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDismissItem(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={!dismissItem || dismissMutation.isPending}
              onClick={() =>
                dismissItem &&
                dismissMutation.mutate({
                  id: dismissItem.id,
                  reason: dismissReason,
                })
              }
            >
              {dismissMutation.isPending ? "Dismissing..." : "Dismiss"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
