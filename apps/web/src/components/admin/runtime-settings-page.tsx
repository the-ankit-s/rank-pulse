"use client";

import {
  DEFAULT_RUNTIME_SETTINGS_RECOMMENDED,
  type NormScheduleMode,
  type RuntimeSettingsDto,
  type RuntimeSettingsUpdateInput,
} from "@repo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bell,
  Briefcase,
  Gauge,
  Globe,
  Lock,
  PauseCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Shield,
  Trophy,
  X,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useQueryState } from "nuqs";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { LatestExamsSettingsForm } from "@/components/admin/latest-exams-settings-form";
import {
  SettingsNumberField,
  SettingsPresetBar,
  SettingsSaveBar,
  SettingsToggleRow,
} from "@/components/admin/settings-primitives";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { adminApi } from "@/lib/admin-api";
import { extractApiError } from "@/lib/http";
import { cn } from "@/lib/utils";

type EditableSettings = Omit<
  RuntimeSettingsDto,
  "normLastDailyRunDateIst" | "primaryCorsOrigin" | "updatedBy" | "updatedAt"
>;

const EDITABLE_KEYS: (keyof EditableSettings)[] = [
  "fetchWorkerEnabled",
  "hostConcurrency",
  "fetchMaxConcurrency",
  "fetchTimeoutMs",
  "maxAttemptsPerWave",
  "maxRequeueRounds",
  "fetchRequeueDelayMs",
  "staleLockMs",
  "fetchBreakerMinCooldownMs",
  "fetchBreakerMaxCooldownMs",
  "fetchBreakerFailureRatePct",
  "fetchBreakerMinSamples",
  "maxHtmlBytes",
  "parseFailurePauseThresholdPct",
  "parseFailurePauseMinSamples",
  "minShiftSamplesForNorm",
  "aggregatorIntervalMs",
  "normScheduleMode",
  "normDailyRunTimeIst",
  "rawHtmlRetentionDays",
  "autoRescoreEnabled",
  "autoRescoreMinQuorum",
  "autoRescoreMaxFlipPct",
  "rateLimitSubmissionsPerMin",
  "rateLimitJobPollPerMin",
  "rateLimitRollLoginPerMin",
  "rateLimitApiPerMin",
  "rateLimitAdminPerMin",
  "rateLimitProfileChangePerMin",
  "submissionsPaused",
  "chartsEnabled",
  "championsEnabled",
  "allowedOrigins",
];

const SETTING_LABELS: Record<keyof EditableSettings, string> = {
  fetchWorkerEnabled: "Background Fetch Worker",
  hostConcurrency: "Initial Parallel Requests / Host",
  fetchMaxConcurrency: "Max Parallel Requests / Host",
  fetchTimeoutMs: "Fetch Timeout",
  maxAttemptsPerWave: "Attempts Per Wave",
  maxRequeueRounds: "Max Requeue Rounds",
  fetchRequeueDelayMs: "Requeue Delay",
  staleLockMs: "Stale Lock Recovery",
  fetchBreakerMinCooldownMs: "Breaker Min Cooldown",
  fetchBreakerMaxCooldownMs: "Breaker Max Cooldown",
  fetchBreakerFailureRatePct: "Breaker Trip Failure Rate",
  fetchBreakerMinSamples: "Breaker Min Samples",
  maxHtmlBytes: "Max HTML Size",
  parseFailurePauseThresholdPct: "Parse-Failure Auto-Pause %",
  parseFailurePauseMinSamples: "Parse-Failure Min Samples",
  minShiftSamplesForNorm: "Min Shift Samples for Norm",
  aggregatorIntervalMs: "Aggregator Interval",
  normScheduleMode: "Normalization Schedule Mode",
  normDailyRunTimeIst: "Daily Normalization Time (IST)",
  rawHtmlRetentionDays: "Raw HTML Retention",
  autoRescoreEnabled: "Auto Final-Key Re-Score",
  autoRescoreMinQuorum: "Auto Re-Score Min Quorum",
  autoRescoreMaxFlipPct: "Auto Re-Score Max Flip Cap",
  rateLimitSubmissionsPerMin: "Submissions Rate Limit / min",
  rateLimitJobPollPerMin: "Job Polling Rate Limit / min",
  rateLimitRollLoginPerMin: "Roll Login Rate Limit / min",
  rateLimitApiPerMin: "General API Rate Limit / min",
  rateLimitAdminPerMin: "Admin API Rate Limit / min",
  rateLimitProfileChangePerMin: "Profile Change Rate Limit / min",
  submissionsPaused: "Pause New Submissions",
  chartsEnabled: "Distribution Charts",
  championsEnabled: "Top Rankers Board",
  allowedOrigins: "Additional Allowed Origins (CORS & Auth)",
};

function formatSettingValue<K extends keyof EditableSettings>(
  key: K,
  value: EditableSettings[K],
): string {
  if (typeof value === "boolean") return value ? "On" : "Off";
  if (
    key === "fetchTimeoutMs" ||
    key === "fetchRequeueDelayMs" ||
    key === "staleLockMs" ||
    key === "fetchBreakerMinCooldownMs" ||
    key === "fetchBreakerMaxCooldownMs" ||
    key === "aggregatorIntervalMs"
  ) {
    return `${Math.round(Number(value) / 1000)}s`;
  }
  if (key === "maxHtmlBytes") {
    const mb = Math.round((Number(value) / (1024 * 1024)) * 10) / 10;
    return `${mb} MB`;
  }
  if (
    key === "fetchBreakerFailureRatePct" ||
    key === "parseFailurePauseThresholdPct" ||
    key === "autoRescoreMaxFlipPct"
  ) {
    return `${value}%`;
  }
  if (key === "rawHtmlRetentionDays") return `${value} days`;
  if (Array.isArray(value)) {
    return value.length === 0 ? "None" : value.join(", ");
  }
  return String(value);
}

function dtoToEditable(dto: RuntimeSettingsDto): EditableSettings {
  const out = {} as EditableSettings;
  for (const key of EDITABLE_KEYS) {
    (out as Record<string, unknown>)[key] = dto[key];
  }
  return out;
}

const VALID_TABS = new Set([
  "fetch",
  "breaker",
  "analytics",
  "ratelimits",
  "network",
  "switches",
  "latest-exams",
]);

const SETTING_TAB_MAP: Record<keyof EditableSettings, string> = {
  fetchWorkerEnabled: "fetch",
  hostConcurrency: "fetch",
  fetchMaxConcurrency: "fetch",
  fetchTimeoutMs: "fetch",
  maxAttemptsPerWave: "fetch",
  maxRequeueRounds: "fetch",
  fetchRequeueDelayMs: "fetch",
  staleLockMs: "fetch",
  fetchBreakerMinCooldownMs: "breaker",
  fetchBreakerMaxCooldownMs: "breaker",
  fetchBreakerFailureRatePct: "breaker",
  fetchBreakerMinSamples: "breaker",
  maxHtmlBytes: "breaker",
  parseFailurePauseThresholdPct: "breaker",
  parseFailurePauseMinSamples: "breaker",
  minShiftSamplesForNorm: "analytics",
  aggregatorIntervalMs: "analytics",
  normScheduleMode: "analytics",
  normDailyRunTimeIst: "analytics",
  rawHtmlRetentionDays: "analytics",
  autoRescoreEnabled: "analytics",
  autoRescoreMinQuorum: "analytics",
  autoRescoreMaxFlipPct: "analytics",
  rateLimitSubmissionsPerMin: "ratelimits",
  rateLimitJobPollPerMin: "ratelimits",
  rateLimitRollLoginPerMin: "ratelimits",
  rateLimitApiPerMin: "ratelimits",
  rateLimitAdminPerMin: "ratelimits",
  rateLimitProfileChangePerMin: "ratelimits",
  submissionsPaused: "switches",
  chartsEnabled: "switches",
  championsEnabled: "switches",
  allowedOrigins: "network",
};

const TAB_LABELS: Record<string, string> = {
  fetch: "Fetch & Queue",
  breaker: "Circuit Breaker",
  analytics: "Analytics & Rank",
  ratelimits: "Rate Limits",
  network: "Network & Origins",
  switches: "Kill Switches",
  "latest-exams": "Latest Exams",
};

const RUNTIME_PRESETS = [
  {
    key: "BALANCED" as const,
    label: "Balanced (Recommended)",
    description: "Safe daily defaults for normal traffic and slow portals",
    apply: (cur: EditableSettings): EditableSettings => ({
      ...cur,
      ...DEFAULT_RUNTIME_SETTINGS_RECOMMENDED,
      allowedOrigins: cur.allowedOrigins,
    }),
  },
  {
    key: "PEAK_DAY" as const,
    label: "Peak Exam Day",
    description: "Higher concurrency, faster retries & auto-smart snapshots",
    apply: (cur: EditableSettings): EditableSettings => ({
      ...cur,
      ...DEFAULT_RUNTIME_SETTINGS_RECOMMENDED,
      hostConcurrency: 8,
      fetchMaxConcurrency: 20,
      rateLimitSubmissionsPerMin: Math.max(
        DEFAULT_RUNTIME_SETTINGS_RECOMMENDED.rateLimitSubmissionsPerMin,
        60,
      ),
      rateLimitJobPollPerMin: Math.max(
        DEFAULT_RUNTIME_SETTINGS_RECOMMENDED.rateLimitJobPollPerMin,
        120,
      ),
      submissionsPaused: false,
      allowedOrigins: cur.allowedOrigins,
    }),
  },
  {
    key: "MAINTENANCE" as const,
    label: "Safe Maintenance",
    description: "Pauses new submissions while keeping scorecards live",
    apply: (cur: EditableSettings): EditableSettings => ({
      ...cur,
      submissionsPaused: true,
      fetchWorkerEnabled: false,
      allowedOrigins: cur.allowedOrigins,
    }),
  },
] as const;

function ToggleRow({
  id,
  label,
  description,
  checked,
  onChange,
  dangerWhenOn = false,
  dirty = false,
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  dangerWhenOn?: boolean;
  dirty?: boolean;
}) {
  return (
    <SettingsToggleRow
      id={id}
      label={label}
      description={description}
      checked={checked}
      onChange={onChange}
      dangerWhenOn={dangerWhenOn}
      dirty={dirty}
    />
  );
}

function NumberField({
  id,
  label,
  hint,
  unit,
  value,
  min,
  max,
  step = 1,
  dirty = false,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  unit?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  dirty?: boolean;
  onChange: (next: number) => void;
}) {
  return (
    <SettingsNumberField
      id={id}
      label={label}
      hint={hint}
      unit={unit}
      value={value}
      min={min}
      max={max}
      step={step}
      dirty={dirty}
      onChange={onChange}
    />
  );
}

export function RuntimeSettingsPage() {
  const queryClient = useQueryClient();
  const [rawTab, setRawTab] = useQueryState("tab", { defaultValue: "fetch" });
  const activeTab = VALID_TABS.has(rawTab) ? rawTab : "fetch";

  const settingsQuery = useQuery({
    queryKey: ["admin", "runtime-settings"],
    queryFn: adminApi.getRuntimeSettings,
    refetchInterval: 30_000,
  });

  const serverSettings = settingsQuery.data?.settings;
  const securityPosture = settingsQuery.data?.securityPosture;
  const [draft, setDraft] = useState<EditableSettings | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [newOriginInput, setNewOriginInput] = useState("");
  const [settingSearch, setSettingSearch] = useState("");

  const searchMatches = useMemo(() => {
    const q = settingSearch.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{ key: string; label: string; tab: string }> = [];
    for (const k of EDITABLE_KEYS) {
      const label = SETTING_LABELS[k];
      if (
        label.toLowerCase().includes(q) ||
        k.toLowerCase().includes(q) ||
        TAB_LABELS[SETTING_TAB_MAP[k]]?.toLowerCase().includes(q)
      ) {
        results.push({ key: k, label, tab: SETTING_TAB_MAP[k] });
      }
    }
    if ("latest exams rss sync retention purge expiry jobs".includes(q)) {
      results.push({
        key: "latest-exams",
        label: "Latest Exams Sync & Auto-Cleanup",
        tab: "latest-exams",
      });
    }
    if ("telegram bot token quiet hours alerts".includes(q)) {
      results.push({
        key: "telegram",
        label: "Telegram & Uptime Alerts",
        tab: "switches",
      });
    }
    return results.slice(0, 8);
  }, [settingSearch]);

  useEffect(() => {
    if (serverSettings && draft === null) {
      setDraft(dtoToEditable(serverSettings));
    }
  }, [serverSettings, draft]);

  const setField = <K extends keyof EditableSettings>(
    key: K,
    value: EditableSettings[K],
  ) => {
    setDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const changedKeys = useMemo(() => {
    if (!serverSettings || !draft) return [];
    return EDITABLE_KEYS.filter((k) => {
      const a = draft[k];
      const b = serverSettings[k];
      if (Array.isArray(a) && Array.isArray(b)) {
        return JSON.stringify(a) !== JSON.stringify(b);
      }
      return a !== b;
    });
  }, [serverSettings, draft]);

  const validationErrors = useMemo(() => {
    if (!draft) return [];
    const errs: string[] = [];
    if (draft.hostConcurrency > draft.fetchMaxConcurrency) {
      errs.push(
        "Max parallel requests per host must be >= initial parallel requests.",
      );
    }
    if (draft.fetchBreakerMinCooldownMs > draft.fetchBreakerMaxCooldownMs) {
      errs.push("Breaker max cooldown must be >= breaker min cooldown.");
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.normDailyRunTimeIst)) {
      errs.push("Daily normalization time must use 24-hour HH:MM IST format.");
    }
    return errs;
  }, [draft]);

  const staleLockTightWarning =
    draft !== null && draft.staleLockMs < draft.fetchTimeoutMs + 30_000;

  const saveMutation = useMutation({
    mutationFn: (payload: RuntimeSettingsUpdateInput) =>
      adminApi.updateRuntimeSettings(payload),
    onSuccess: (res) => {
      toast.success("Live runtime settings saved and broadcast");
      queryClient.setQueryData(["admin", "runtime-settings"], res);
      void queryClient.invalidateQueries({
        queryKey: ["admin", "fetch-queue-status"],
      });
      void queryClient.invalidateQueries({
        queryKey: ["admin", "audit-logs"],
      });
      setDraft(dtoToEditable(res.settings));
      setReason("");
      setConfirmOpen(false);
    },
    onError: (err) => {
      toast.error(extractApiError(err).message);
    },
  });

  const handleConfirmSave = () => {
    if (!draft || !serverSettings || changedKeys.length === 0) return;
    if (!reason.trim()) {
      toast.error("Enter a short audit reason before saving.");
      return;
    }
    if (validationErrors.length > 0) {
      toast.error(validationErrors[0]);
      return;
    }
    const patch: Record<string, unknown> = { reason: reason.trim() };
    for (const key of changedKeys) {
      patch[key] = draft[key];
    }
    saveMutation.mutate(patch as RuntimeSettingsUpdateInput);
  };

  const handleResetRecommended = () => {
    setDraft({ ...DEFAULT_RUNTIME_SETTINGS_RECOMMENDED });
    toast.info(
      "Loaded recommended defaults into draft — review and save with an audit reason to apply.",
    );
  };

  const isDirty = (key: keyof EditableSettings) => {
    if (!serverSettings || !draft) return false;
    const a = draft[key];
    const b = serverSettings[key];
    if (Array.isArray(a) && Array.isArray(b)) {
      return JSON.stringify(a) !== JSON.stringify(b);
    }
    return a !== b;
  };

  const handleAddOrigin = (raw: string) => {
    if (!draft) return;
    const trimmed = raw.trim();
    if (!trimmed) return;
    try {
      const parsed = new URL(
        /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`,
      );
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        toast.error("Origin must use http:// or https://");
        return;
      }
      if (parsed.pathname !== "/" || parsed.search || parsed.hash) {
        toast.error(
          "Enter origin only without path/query (e.g. http://192.168.31.235:3000)",
        );
        return;
      }
      const normalized = parsed.origin;
      if (draft.allowedOrigins.includes(normalized)) {
        toast.info(`${normalized} is already in the list`);
        return;
      }
      setField("allowedOrigins", [...draft.allowedOrigins, normalized]);
      setNewOriginInput("");
    } catch {
      toast.error("Enter a valid origin (e.g. http://192.168.31.235:3000)");
    }
  };

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="Live Runtime Settings"
        description="Tune timeouts, queue limits, circuit breakers, normalization thresholds, rate limits, and emergency switches without redeploying."
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            <ActionTooltip content="Applies globally across all exams and servers.">
              <Badge variant="info" className="cursor-help text-[10px]">
                Global
              </Badge>
            </ActionTooltip>
            <Badge variant="safe">Zero-Restart Live</Badge>
            {serverSettings?.updatedAt &&
              serverSettings.updatedAt !== new Date(0).toISOString() && (
                <Badge variant="neutral">
                  Updated{" "}
                  {formatDistanceToNow(new Date(serverSettings.updatedAt), {
                    addSuffix: true,
                  })}
                </Badge>
              )}
          </div>
        }
        secondaryAction={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              tooltip="Re-fetch current active settings from PostgreSQL"
              onClick={() => {
                void settingsQuery.refetch().then((res) => {
                  if (res.data?.settings) {
                    setDraft(dtoToEditable(res.data.settings));
                  }
                });
              }}
            >
              <RefreshCw
                className={cn(
                  "h-3.5 w-3.5",
                  settingsQuery.isFetching && "animate-spin",
                )}
              />
              Refresh
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!draft}
              tooltip="Populate form with recommended peak-day defaults (does not save automatically)"
              onClick={handleResetRecommended}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset to Recommended
            </Button>
          </div>
        }
        primaryAction={
          <Button
            type="button"
            size="sm"
            disabled={changedKeys.length === 0 || validationErrors.length > 0}
            tooltip={
              validationErrors.length > 0
                ? validationErrors[0]
                : changedKeys.length === 0
                  ? "No unsaved changes"
                  : "Review before/after diff and save with an audit reason"
            }
            onClick={() => setConfirmOpen(true)}
          >
            <Save className="h-3.5 w-3.5" />
            Save Changes
            {changedKeys.length > 0 ? ` (${changedKeys.length})` : ""}
          </Button>
        }
      />

      {settingsQuery.isError && (
        <QueryErrorState
          error={settingsQuery.error}
          isRetrying={settingsQuery.isFetching}
          onRetry={() => void settingsQuery.refetch()}
        />
      )}

      <SettingsSaveBar
        dirtyCount={activeTab === "latest-exams" ? 0 : changedKeys.length}
        errorText={validationErrors.length > 0 ? validationErrors[0] : null}
        saveLabel="Review & Save"
        sticky={false}
        onDiscard={() => {
          if (serverSettings) setDraft(dtoToEditable(serverSettings));
        }}
        onSave={() => setConfirmOpen(true)}
      />

      {!draft ? (
        <Card className="p-8 text-center text-xs text-muted-foreground">
          Loading live runtime settings...
        </Card>
      ) : (
        <div className="space-y-4">
          {activeTab !== "latest-exams" && (
            <SettingsPresetBar
              presets={RUNTIME_PRESETS}
              activeKey="CUSTOM"
              onSelect={(key) => {
                const preset = RUNTIME_PRESETS.find((p) => p.key === key);
                if (!preset || !draft) return;
                setDraft(preset.apply(draft));
                toast.info(
                  `Loaded "${preset.label}" into draft — review & save with an audit reason to apply.`,
                );
              }}
            />
          )}

          {/* Quick cross-tab settings search */}
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search all settings"
              placeholder="Jump to any setting (e.g. timeout, cors, rate limit, retention, telegram)..."
              className="h-9 rounded-xl pr-9 pl-9 text-xs"
              value={settingSearch}
              onChange={(e) => setSettingSearch(e.target.value)}
            />
            {settingSearch && (
              <button
                type="button"
                aria-label="Clear settings search"
                onClick={() => setSettingSearch("")}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-surface-muted hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            {searchMatches.length > 0 && (
              <div className="absolute right-0 left-0 z-30 mt-1.5 overflow-hidden rounded-xl border border-border bg-surface shadow-lg">
                {searchMatches.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => {
                      void setRawTab(m.tab);
                      setSettingSearch("");
                    }}
                    className="flex w-full items-center justify-between gap-2 px-3.5 py-2 text-left text-xs transition-colors hover:bg-surface-muted/60"
                  >
                    <span className="font-semibold text-foreground">
                      {m.label}
                    </span>
                    <Badge variant="neutral" className="text-[10px]">
                      {TAB_LABELS[m.tab] ?? m.tab}
                    </Badge>
                  </button>
                ))}
              </div>
            )}
          </div>

          <Tabs
            value={activeTab}
            onValueChange={(v) => void setRawTab(v)}
            className="space-y-4"
          >
            <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 rounded-xl border border-border bg-surface p-1">
              <TabsTrigger value="fetch" className="gap-1.5 text-xs">
                <Gauge className="h-3.5 w-3.5" />
                Fetch &amp; Queue
              </TabsTrigger>
              <TabsTrigger value="breaker" className="gap-1.5 text-xs">
                <Shield className="h-3.5 w-3.5" />
                Circuit Breaker &amp; Safety
              </TabsTrigger>
              <TabsTrigger value="analytics" className="gap-1.5 text-xs">
                <BarChart3 className="h-3.5 w-3.5" />
                Analytics &amp; Rank
              </TabsTrigger>
              <TabsTrigger value="ratelimits" className="gap-1.5 text-xs">
                <Zap className="h-3.5 w-3.5" />
                Rate Limits
              </TabsTrigger>
              <TabsTrigger value="network" className="gap-1.5 text-xs">
                <Globe className="h-3.5 w-3.5" />
                Network &amp; Origins
              </TabsTrigger>
              <TabsTrigger value="switches" className="gap-1.5 text-xs">
                <PauseCircle className="h-3.5 w-3.5" />
                Kill Switches &amp; Telegram
              </TabsTrigger>
              <TabsTrigger value="latest-exams" className="gap-1.5 text-xs">
                <Briefcase className="h-3.5 w-3.5" />
                Latest Exams
              </TabsTrigger>
            </TabsList>

            {/* Tab 1: Fetch & Queue */}
            <TabsContent value="fetch" className="space-y-3">
              <Card className="space-y-3 p-4 sm:p-5">
                <div>
                  <h2 className="text-sm font-semibold">
                    Polite Fetch Worker &amp; Queue Limits
                  </h2>
                  <p className="text-[11px] text-muted-foreground">
                    Changes broadcast to every running API &amp; worker instance
                    within ~5 seconds (instant on the current instance).
                  </p>
                </div>

                <ToggleRow
                  id="set-worker-enabled"
                  label="Background Fetch Worker Enabled"
                  description="Turn off to stop claiming queued jobs temporarily while students can still enter the queue safely."
                  checked={draft.fetchWorkerEnabled}
                  onChange={(v) => setField("fetchWorkerEnabled", v)}
                  dirty={isDirty("fetchWorkerEnabled")}
                />

                {staleLockTightWarning && (
                  <div className="flex items-start gap-2 rounded-xl border border-warning-border bg-warning-soft px-3.5 py-2.5 text-[11px] text-warning-foreground">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      Stale lock recovery (
                      {Math.round(draft.staleLockMs / 1000)}
                      s) is tighter than Fetch Timeout + 30s (
                      {Math.round(draft.fetchTimeoutMs / 1000) + 30}s). Per-part
                      heartbeats help, but raising Stale Lock above that margin
                      is safer.
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <NumberField
                    id="set-host-concurrency"
                    label="Initial Parallel Requests / Host"
                    hint="Starting polite concurrency per official host (e.g. 5 on peak release day)."
                    unit="req"
                    value={draft.hostConcurrency}
                    min={1}
                    max={50}
                    dirty={isDirty("hostConcurrency")}
                    onChange={(v) => setField("hostConcurrency", Math.round(v))}
                  />
                  <NumberField
                    id="set-max-concurrency"
                    label="Max Parallel Requests / Host"
                    hint="Ceiling that AIMD auto-scaling climbs up to during healthy streaks. Must be >= initial."
                    unit="req"
                    value={draft.fetchMaxConcurrency}
                    min={1}
                    max={50}
                    dirty={isDirty("fetchMaxConcurrency")}
                    onChange={(v) =>
                      setField("fetchMaxConcurrency", Math.round(v))
                    }
                  />
                  <NumberField
                    id="set-fetch-timeout"
                    label="Fetch Timeout"
                    hint="Maximum wait for headers + HTML body per sheet/part before FETCH_TIMEOUT. Bun idleTimeout is 180s."
                    unit="sec"
                    value={Math.round(draft.fetchTimeoutMs / 1000)}
                    min={5}
                    max={120}
                    dirty={isDirty("fetchTimeoutMs")}
                    onChange={(v) =>
                      setField(
                        "fetchTimeoutMs",
                        Math.min(120, Math.max(5, Math.round(v))) * 1000,
                      )
                    }
                  />
                  <NumberField
                    id="set-stale-lock"
                    label="Stale Lock Recovery"
                    hint="How long a FETCHING row can go without a heartbeat before being unlocked back to QUEUED."
                    unit="sec"
                    value={Math.round(draft.staleLockMs / 1000)}
                    min={60}
                    max={600}
                    step={10}
                    dirty={isDirty("staleLockMs")}
                    onChange={(v) =>
                      setField(
                        "staleLockMs",
                        Math.min(600, Math.max(60, Math.round(v))) * 1000,
                      )
                    }
                  />
                  <NumberField
                    id="set-max-attempts"
                    label="Attempts Per Wave"
                    hint="Quick retries before backing off into a longer requeue round."
                    unit="tries"
                    value={draft.maxAttemptsPerWave}
                    min={1}
                    max={10}
                    dirty={isDirty("maxAttemptsPerWave")}
                    onChange={(v) =>
                      setField("maxAttemptsPerWave", Math.round(v))
                    }
                  />
                  <NumberField
                    id="set-max-requeue"
                    label="Max Requeue Rounds"
                    hint="Number of long backoff waves before archiving the job to the Dead-Letter Queue."
                    unit="rounds"
                    value={draft.maxRequeueRounds}
                    min={0}
                    max={10}
                    dirty={isDirty("maxRequeueRounds")}
                    onChange={(v) =>
                      setField("maxRequeueRounds", Math.round(v))
                    }
                  />
                  <NumberField
                    id="set-requeue-delay"
                    label="Requeue Delay"
                    hint="Base wait between requeue rounds (random jitter up to 120s is added automatically)."
                    unit="sec"
                    value={Math.round(draft.fetchRequeueDelayMs / 1000)}
                    min={10}
                    max={3600}
                    step={10}
                    dirty={isDirty("fetchRequeueDelayMs")}
                    onChange={(v) =>
                      setField(
                        "fetchRequeueDelayMs",
                        Math.min(3600, Math.max(10, Math.round(v))) * 1000,
                      )
                    }
                  />
                </div>
              </Card>
            </TabsContent>

            {/* Tab 2: Circuit Breaker & Safety */}
            <TabsContent value="breaker" className="space-y-3">
              <Card className="space-y-3 p-4 sm:p-5">
                <div>
                  <h2 className="text-sm font-semibold">
                    Circuit Breaker &amp; Parse Safety Guards
                  </h2>
                  <p className="text-[11px] text-muted-foreground">
                    Protects official exam portals from hammering during outages
                    and guards histograms against broken layouts or oversized
                    files. Updates live without resetting rolling windows.
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <NumberField
                    id="set-breaker-min"
                    label="Breaker Min Cooldown"
                    hint="Shortest pause duration after a host circuit breaker trips OPEN."
                    unit="sec"
                    value={Math.round(draft.fetchBreakerMinCooldownMs / 1000)}
                    min={10}
                    max={600}
                    step={5}
                    dirty={isDirty("fetchBreakerMinCooldownMs")}
                    onChange={(v) =>
                      setField(
                        "fetchBreakerMinCooldownMs",
                        Math.min(600, Math.max(10, Math.round(v))) * 1000,
                      )
                    }
                  />
                  <NumberField
                    id="set-breaker-max"
                    label="Breaker Max Cooldown"
                    hint="Upper bound for random cooldown before testing a HALF_OPEN probe."
                    unit="sec"
                    value={Math.round(draft.fetchBreakerMaxCooldownMs / 1000)}
                    min={10}
                    max={600}
                    step={5}
                    dirty={isDirty("fetchBreakerMaxCooldownMs")}
                    onChange={(v) =>
                      setField(
                        "fetchBreakerMaxCooldownMs",
                        Math.min(600, Math.max(10, Math.round(v))) * 1000,
                      )
                    }
                  />
                  <NumberField
                    id="set-breaker-rate"
                    label="Breaker Trip Failure Rate"
                    hint="Percentage of failing responses in the rolling window that pauses a host."
                    unit="%"
                    value={draft.fetchBreakerFailureRatePct}
                    min={10}
                    max={100}
                    dirty={isDirty("fetchBreakerFailureRatePct")}
                    onChange={(v) =>
                      setField("fetchBreakerFailureRatePct", Math.round(v))
                    }
                  />
                  <NumberField
                    id="set-breaker-samples"
                    label="Breaker Min Samples"
                    hint="Minimum recent requests before the breaker is allowed to trip OPEN."
                    unit="reqs"
                    value={draft.fetchBreakerMinSamples}
                    min={2}
                    max={100}
                    dirty={isDirty("fetchBreakerMinSamples")}
                    onChange={(v) =>
                      setField("fetchBreakerMinSamples", Math.round(v))
                    }
                  />
                  <NumberField
                    id="set-max-html-mb"
                    label="Max HTML Sheet Size"
                    hint="Applies live to URL fetches, Parser Sandbox tests, and student .html uploads (outer DoS ceiling: 12 MB)."
                    unit="MB"
                    value={
                      Math.round((draft.maxHtmlBytes / (1024 * 1024)) * 10) / 10
                    }
                    min={0.5}
                    max={10}
                    step={0.5}
                    dirty={isDirty("maxHtmlBytes")}
                    onChange={(v) =>
                      setField(
                        "maxHtmlBytes",
                        Math.min(
                          10_485_760,
                          Math.max(524_288, Math.round(v * 1024 * 1024)),
                        ),
                      )
                    }
                  />
                  <NumberField
                    id="set-parse-pause-pct"
                    label="Parse-Failure Auto-Pause %"
                    hint="Stops counting into histograms for a cycle if 5-minute parse failures exceed this %."
                    unit="%"
                    value={draft.parseFailurePauseThresholdPct}
                    min={1}
                    max={100}
                    dirty={isDirty("parseFailurePauseThresholdPct")}
                    onChange={(v) =>
                      setField("parseFailurePauseThresholdPct", Math.round(v))
                    }
                  />
                  <NumberField
                    id="set-parse-pause-samples"
                    label="Parse-Failure Min Samples"
                    hint="Minimum parse attempts in the 5-minute window before auto-pause can trigger."
                    unit="sheets"
                    value={draft.parseFailurePauseMinSamples}
                    min={5}
                    max={500}
                    dirty={isDirty("parseFailurePauseMinSamples")}
                    onChange={(v) =>
                      setField("parseFailurePauseMinSamples", Math.round(v))
                    }
                  />
                </div>
              </Card>
            </TabsContent>

            {/* Tab 3: Analytics & Rank */}
            <TabsContent value="analytics" className="space-y-3">
              <Card className="space-y-3 p-4 sm:p-5">
                <div>
                  <h2 className="text-sm font-semibold">
                    Analytics, Normalization &amp; Retention
                  </h2>
                  <p className="text-[11px] text-muted-foreground">
                    Controls snapshot refresh cadence, shift minimum samples,
                    retention pruning, and automatic final-key re-scoring.
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <NumberField
                    id="set-min-shift-samples"
                    label="Min Shift Samples for Normalization"
                    hint="Fallback threshold when an exam's primary formula does not specify its own minimum sample count."
                    unit="students"
                    value={draft.minShiftSamplesForNorm}
                    min={1}
                    max={100_000}
                    step={10}
                    dirty={isDirty("minShiftSamplesForNorm")}
                    onChange={(v) =>
                      setField("minShiftSamplesForNorm", Math.round(v))
                    }
                  />
                  <NumberField
                    id="set-agg-interval"
                    label="Aggregator Refresh Interval"
                    hint="How often background rank & normalization snapshots rebuild from histograms."
                    unit="sec"
                    value={Math.round(draft.aggregatorIntervalMs / 1000)}
                    min={30}
                    max={3600}
                    step={15}
                    dirty={isDirty("aggregatorIntervalMs")}
                    onChange={(v) =>
                      setField(
                        "aggregatorIntervalMs",
                        Math.min(3600, Math.max(30, Math.round(v))) * 1000,
                      )
                    }
                  />
                  <div
                    className={cn(
                      "rounded-xl border p-3.5",
                      isDirty("normScheduleMode")
                        ? "border-warning-border bg-warning-soft/40"
                        : "border-border bg-background",
                    )}
                  >
                    <Label
                      htmlFor="set-norm-mode"
                      className="text-xs font-semibold"
                    >
                      Normalization Schedule Mode
                    </Label>
                    <Select
                      value={draft.normScheduleMode}
                      onValueChange={(v) =>
                        setField("normScheduleMode", v as NormScheduleMode)
                      }
                    >
                      <SelectTrigger id="set-norm-mode" className="mt-2 h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="AUTO_SMART">
                          Auto Smart (recommended)
                        </SelectItem>
                        <SelectItem value="DAILY_IST">
                          Daily at IST Time
                        </SelectItem>
                        <SelectItem value="INTERVAL_ONLY">
                          Every Aggregator Interval
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="mt-1.5 text-[11px] text-muted-foreground">
                      Controls automatic normalization recompute timing across
                      active exam cycles.
                    </p>
                  </div>
                  <div
                    className={cn(
                      "rounded-xl border p-3.5",
                      isDirty("normDailyRunTimeIst")
                        ? "border-warning-border bg-warning-soft/40"
                        : "border-border bg-background",
                    )}
                  >
                    <Label
                      htmlFor="set-norm-time"
                      className="text-xs font-semibold"
                    >
                      Daily Normalization Time (IST)
                    </Label>
                    <Input
                      id="set-norm-time"
                      type="text"
                      placeholder="00:00"
                      value={draft.normDailyRunTimeIst}
                      onChange={(e) =>
                        setField("normDailyRunTimeIst", e.target.value)
                      }
                      className="mt-2 h-9 max-w-[140px] tabular-nums"
                    />
                    <p className="mt-1.5 text-[11px] text-muted-foreground">
                      24-hour HH:MM IST time (used for nightly / scheduled
                      runs).
                    </p>
                  </div>
                  <NumberField
                    id="set-retention-days"
                    label="Raw HTML Retention"
                    hint="Encrypted raw response sheets older than this are eligible for automated cleanup."
                    unit="days"
                    value={draft.rawHtmlRetentionDays}
                    min={7}
                    max={365}
                    dirty={isDirty("rawHtmlRetentionDays")}
                    onChange={(v) =>
                      setField("rawHtmlRetentionDays", Math.round(v))
                    }
                  />
                  <NumberField
                    id="set-rescore-quorum"
                    label="Auto Re-Score Min Quorum"
                    hint="Distinct verified students reporting the same key revision before auto-applying."
                    unit="students"
                    value={draft.autoRescoreMinQuorum}
                    min={1}
                    max={20}
                    dirty={isDirty("autoRescoreMinQuorum")}
                    onChange={(v) =>
                      setField("autoRescoreMinQuorum", Math.round(v))
                    }
                  />
                  <NumberField
                    id="set-rescore-flip-cap"
                    label="Auto Re-Score Max Flip Cap"
                    hint="If more than this % of a shift's questions flip, hold for manual admin review."
                    unit="%"
                    value={draft.autoRescoreMaxFlipPct}
                    min={1}
                    max={100}
                    dirty={isDirty("autoRescoreMaxFlipPct")}
                    onChange={(v) =>
                      setField("autoRescoreMaxFlipPct", Math.round(v))
                    }
                  />
                </div>

                <ToggleRow
                  id="set-auto-rescore"
                  label="Automatic Final-Key Re-Scoring"
                  description="Automatically re-score when quorum is reached and flip % stays under the safety cap."
                  checked={draft.autoRescoreEnabled}
                  onChange={(v) => setField("autoRescoreEnabled", v)}
                  dirty={isDirty("autoRescoreEnabled")}
                />
              </Card>
            </TabsContent>

            {/* Tab 4: Rate Limits */}
            <TabsContent value="ratelimits" className="space-y-3">
              <Card className="space-y-3 p-4 sm:p-5">
                <div>
                  <h2 className="text-sm font-semibold">
                    Live API Rate Limits (per 60-second window)
                  </h2>
                  <p className="text-[11px] text-muted-foreground">
                    Applied dynamically via Redis/memory limiters with zero
                    restart. Keep IP limits generous because many mobile users
                    in India share one carrier IP (CGNAT).
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <NumberField
                    id="set-rl-submit"
                    label="Answer-Key Submissions"
                    hint="URL submit, HTML upload, and generic calculator submissions per minute."
                    unit="/ min"
                    value={draft.rateLimitSubmissionsPerMin}
                    min={1}
                    max={500}
                    dirty={isDirty("rateLimitSubmissionsPerMin")}
                    onChange={(v) =>
                      setField("rateLimitSubmissionsPerMin", Math.round(v))
                    }
                  />
                  <NumberField
                    id="set-rl-poll"
                    label="Queue Job Polling"
                    hint="Waiting-card status polls while a student waits in the queue."
                    unit="/ min"
                    value={draft.rateLimitJobPollPerMin}
                    min={10}
                    max={1000}
                    step={10}
                    dirty={isDirty("rateLimitJobPollPerMin")}
                    onChange={(v) =>
                      setField("rateLimitJobPollPerMin", Math.round(v))
                    }
                  />
                  <NumberField
                    id="set-rl-login"
                    label="Roll-Number Lookup Login"
                    hint="Protects existing scorecard retrieval from brute-force guessing."
                    unit="/ min"
                    value={draft.rateLimitRollLoginPerMin}
                    min={5}
                    max={300}
                    dirty={isDirty("rateLimitRollLoginPerMin")}
                    onChange={(v) =>
                      setField("rateLimitRollLoginPerMin", Math.round(v))
                    }
                  />
                  <NumberField
                    id="set-rl-profile"
                    label="Profile Change Requests"
                    hint="Student category/region/language correction requests."
                    unit="/ min"
                    value={draft.rateLimitProfileChangePerMin}
                    min={1}
                    max={100}
                    dirty={isDirty("rateLimitProfileChangePerMin")}
                    onChange={(v) =>
                      setField("rateLimitProfileChangePerMin", Math.round(v))
                    }
                  />
                  <NumberField
                    id="set-rl-api"
                    label="General API Ceiling"
                    hint="Default per-IP cap for public scorecards, rank lookups, and analytics reads."
                    unit="/ min"
                    value={draft.rateLimitApiPerMin}
                    min={30}
                    max={3000}
                    step={10}
                    dirty={isDirty("rateLimitApiPerMin")}
                    onChange={(v) =>
                      setField("rateLimitApiPerMin", Math.round(v))
                    }
                  />
                  <NumberField
                    id="set-rl-admin"
                    label="Admin Console API Ceiling"
                    hint="Authenticated admin console requests per minute."
                    unit="/ min"
                    value={draft.rateLimitAdminPerMin}
                    min={30}
                    max={3000}
                    step={10}
                    dirty={isDirty("rateLimitAdminPerMin")}
                    onChange={(v) =>
                      setField("rateLimitAdminPerMin", Math.round(v))
                    }
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Security note: Authentication endpoints (
                  <code>/api/auth/*</code>: 30/min), manual re-scores (5/min),
                  and broadcasts (10/min) keep fixed conservative limits.
                </p>
              </Card>
            </TabsContent>

            {/* Tab 5: Network, CORS & Trusted Origins */}
            <TabsContent value="network" className="space-y-3">
              <Card className="space-y-4 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold">
                      Allowed Origins (CORS &amp; Auth Trusted Origins)
                    </h2>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Add LAN IP addresses (e.g.{" "}
                      <code>http://192.168.31.235:3000</code>) or domains that
                      can call the API and sign in without restarting the
                      server.
                    </p>
                  </div>
                  {isDirty("allowedOrigins") && (
                    <Badge variant="warning">Modified</Badge>
                  )}
                </div>

                {/* Locked Primary Origin from .env */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-muted/45 px-3.5 py-2.5">
                  <div className="flex items-center gap-2 text-xs">
                    <Lock className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="font-mono font-semibold text-foreground">
                      {serverSettings?.primaryCorsOrigin ??
                        "http://localhost:3000"}
                    </span>
                  </div>
                  <Badge variant="neutral" className="text-[10px]">
                    Primary (.env locked)
                  </Badge>
                </div>

                {/* Add Origin Input */}
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    id="set-new-origin"
                    placeholder="http://192.168.31.235:3000 or https://app.example.com"
                    className="h-9 min-w-[240px] flex-1 font-mono text-xs"
                    value={newOriginInput}
                    onChange={(e) => setNewOriginInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddOrigin(newOriginInput);
                      }
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    className="h-9 gap-1.5"
                    onClick={() => handleAddOrigin(newOriginInput)}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Origin
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-9 text-xs"
                    onClick={() => {
                      if (typeof window !== "undefined") {
                        handleAddOrigin(window.location.origin);
                      }
                    }}
                  >
                    + Add Current Browser Origin
                  </Button>
                </div>

                {/* Editable List */}
                {draft.allowedOrigins.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                    No additional origins configured — only the primary{" "}
                    <code>.env</code> origin is active.
                  </p>
                ) : (
                  <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                    {draft.allowedOrigins.map((origin) => (
                      <div
                        key={origin}
                        className="flex items-center justify-between gap-2 bg-background px-3.5 py-2.5"
                      >
                        <span className="inline-flex min-w-0 items-center gap-2 truncate font-mono text-xs font-medium text-foreground">
                          <Globe className="h-3.5 w-3.5 shrink-0 text-accent-text" />
                          {origin}
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 shrink-0 p-0 text-muted-foreground hover:bg-danger-soft hover:text-danger-foreground"
                          aria-label={`Remove ${origin}`}
                          onClick={() =>
                            setField(
                              "allowedOrigins",
                              draft.allowedOrigins.filter((o) => o !== origin),
                            )
                          }
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="rounded-xl border border-info-border bg-info-soft/50 px-3.5 py-2.5 text-[11px] leading-relaxed text-info-foreground">
                  <strong>LAN Tip:</strong> Opening{" "}
                  <code>http://192.168.31.235:3000</code> from another device on
                  Wi-Fi automatically routes browser API requests to{" "}
                  <code>http://192.168.31.235:3001</code>. If another device
                  cannot reach it, allow inbound TCP ports <code>3000</code> and{" "}
                  <code>3001</code> in Windows Defender Firewall.
                </div>
              </Card>
            </TabsContent>

            {/* Tab 6: Kill Switches & Telegram */}
            <TabsContent value="switches" className="space-y-3">
              <Card className="space-y-3 p-4 sm:p-5">
                <div>
                  <h2 className="text-sm font-semibold">
                    Emergency Peak-Day Kill Switches
                  </h2>
                  <p className="text-[11px] text-muted-foreground">
                    Degrade gracefully under extreme traffic without taking
                    existing scorecards offline.
                  </p>
                </div>
                <ToggleRow
                  id="set-pause-subs"
                  label="Pause New Submissions"
                  description="Stops accepting new URL/HTML submissions while keeping existing scorecards readable."
                  checked={draft.submissionsPaused}
                  dangerWhenOn
                  onChange={(v) => setField("submissionsPaused", v)}
                  dirty={isDirty("submissionsPaused")}
                />
                <ToggleRow
                  id="set-charts-enabled"
                  label="Distribution Charts Enabled"
                  description="Disable temporarily to cut rendering/payload load during massive spikes."
                  checked={draft.chartsEnabled}
                  onChange={(v) => setField("chartsEnabled", v)}
                  dirty={isDirty("chartsEnabled")}
                />
                <ToggleRow
                  id="set-champions-enabled"
                  label="Top Rankers Board Enabled"
                  description="Toggle public Champions / Top Rankers board visibility."
                  checked={draft.championsEnabled}
                  onChange={(v) => setField("championsEnabled", v)}
                  dirty={isDirty("championsEnabled")}
                />
              </Card>

              <Card className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
                    <Bell className="h-4 w-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold">
                      Telegram &amp; Uptime Alerts
                    </h3>
                    <p className="text-[11px] text-muted-foreground">
                      Encrypted Bot Token, Chat ID, warning quiet hours, DLQ
                      alert thresholds, and public community link live in their
                      dedicated page.
                    </p>
                  </div>
                </div>
                <Button asChild size="sm" variant="outline">
                  <Link href="/admin/telegram">
                    Open Telegram Settings
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </Card>

              <Card className="space-y-2.5 p-4 sm:p-5">
                <div className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-accent" />
                  <h3 className="text-sm font-semibold">
                    Auth &amp; Claim Security Posture (Read-Only)
                  </h3>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Live status of student authentication, fake-claim risk guards,
                  and claim endpoints. Secret credentials are never returned to
                  the browser.
                </p>
                {securityPosture ? (
                  <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2 lg:grid-cols-3">
                    <div className="rounded-xl border border-border bg-background/70 p-3">
                      <p className="text-[10.5px] font-medium text-muted-foreground">
                        Google 1-Click OAuth
                      </p>
                      <div className="mt-1 flex items-center gap-2">
                        <Badge
                          variant={
                            securityPosture.googleOAuthConfigured
                              ? "safe"
                              : "warning"
                          }
                          className="text-[10px]"
                        >
                          {securityPosture.googleOAuthConfigured
                            ? "Configured"
                            : "Not Configured"}
                        </Badge>
                      </div>
                      <p className="mt-1 truncate font-mono text-[10px] text-muted-foreground">
                        {securityPosture.googleCallbackUrl}
                      </p>
                    </div>
                    <div className="rounded-xl border border-border bg-background/70 p-3">
                      <p className="text-[10.5px] font-medium text-muted-foreground">
                        Public HTML Upload
                      </p>
                      <div className="mt-1">
                        <Badge
                          variant={
                            securityPosture.publicHtmlUploadEnabled
                              ? "warning"
                              : "safe"
                          }
                          className="text-[10px]"
                        >
                          {securityPosture.publicHtmlUploadEnabled
                            ? "Enabled"
                            : "Hidden (URL Only)"}
                        </Badge>
                      </div>
                      <p className="mt-1 text-[10px] text-muted-foreground">
                        Controlled via shared flag
                      </p>
                    </div>
                    <div className="rounded-xl border border-border bg-background/70 p-3">
                      <p className="text-[10.5px] font-medium text-muted-foreground">
                        Fake-Claim Risk Thresholds
                      </p>
                      <p className="mt-1 font-mono text-xs font-bold text-foreground tabular-nums">
                        WARN ≥ {securityPosture.riskThresholds.warn} · BLOCK ≥{" "}
                        {securityPosture.riskThresholds.block}
                      </p>
                      <p className="mt-1 text-[10px] text-muted-foreground">
                        Claim: {securityPosture.claimRateLimit} · Check:{" "}
                        {securityPosture.localClaimCheckRateLimit}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-muted-foreground">
                    Restart the API server to populate live security posture.
                  </p>
                )}
              </Card>

              <Card className="space-y-2.5 p-4 sm:p-5">
                <div className="flex items-center gap-2">
                  <Lock className="h-4 w-4 text-muted-foreground" />
                  <h3 className="text-sm font-semibold">
                    Environment-Locked Secrets &amp; Infrastructure (Read-Only)
                  </h3>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  These secrets and process settings stay strictly in{" "}
                  <code>.env</code> / deployment config and are never editable
                  from the database for security:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "DATABASE_URL",
                    "REDIS_URL",
                    "BETTER_AUTH_SECRET",
                    "CAPTURE_ENCRYPTION_KEY",
                    "CANDIDATE_HMAC_SECRET",
                    "DEV_ALLOWED_LOOPBACK_HOSTS",
                    "PORT",
                    "CORS_ORIGIN (primary locked fallback)",
                    "Bun idleTimeout: 180s",
                  ].map((name) => (
                    <Badge
                      key={name}
                      variant="neutral"
                      className="font-mono text-[10px]"
                    >
                      {name}
                    </Badge>
                  ))}
                </div>
              </Card>
            </TabsContent>
            {/* Tab 7: Latest Exams Feed & Auto-Cleanup */}
            <TabsContent value="latest-exams" className="space-y-4">
              <LatestExamsSettingsForm canWrite />
            </TabsContent>
          </Tabs>
        </div>
      )}

      {/* Quick shortcut bar showing live kill-switch summary */}
      {draft && (
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Trophy className="h-3 w-3" />
            All writes run inside a single PostgreSQL transaction and record an
            immutable <code>audit_logs</code> entry.
          </span>
        </div>
      )}

      {/* Save Confirmation Dialog with Before -> After Diff */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="max-w-lg">
          <DialogTitle>Review &amp; Save Live Settings</DialogTitle>
          <DialogDescription>
            Confirm the changes below. They broadcast to active servers and
            workers immediately without a restart.
          </DialogDescription>

          {serverSettings && draft && (
            <div className="mt-3 max-h-56 divide-y divide-border overflow-y-auto rounded-lg border border-border">
              {changedKeys.map((key) => (
                <div
                  key={key}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                >
                  <span className="font-medium text-foreground">
                    {SETTING_LABELS[key]}
                  </span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {formatSettingValue(key, serverSettings[key])}{" "}
                    <span className="text-foreground">→</span>{" "}
                    <strong className="text-accent-text">
                      {formatSettingValue(key, draft[key])}
                    </strong>
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="mt-3 space-y-1.5">
            <Label htmlFor="settings-audit-reason" className="text-xs">
              Audit Reason (required)
            </Label>
            <Textarea
              id="settings-audit-reason"
              rows={2}
              maxLength={500}
              placeholder="e.g., Raised fetch timeout to 45s while SSC portal is slow"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>

          <div className="mt-4 flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              loading={saveMutation.isPending}
              loadingText="Saving..."
              disabled={!reason.trim() || validationErrors.length > 0}
              onClick={handleConfirmSave}
            >
              Confirm &amp; Broadcast
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
