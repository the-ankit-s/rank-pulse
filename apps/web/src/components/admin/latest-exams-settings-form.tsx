"use client";

import {
  LATEST_EXAMS_SETTINGS_PRESETS,
  type LatestExamsPresetKey,
  type LatestExamsSettingsDto,
  matchLatestExamsPreset,
} from "@repo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  Clock,
  Link2,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  SettingsNumberField,
  SettingsPresetBar,
  SettingsSaveBar,
  SettingsSection,
  SettingsSummaryStrip,
  SettingsToggleRow,
} from "@/components/admin/settings-primitives";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { QueryErrorState } from "@/components/ui/query-error-state";
import { adminApi } from "@/lib/admin-api";
import { extractApiError } from "@/lib/http";
import { cn } from "@/lib/utils";

const DEFAULT_LISTING_URL = "https://www.sarkariresult.com/latestjob/";
const INTERVAL_QUICK_CHIPS = [1, 2, 4, 6, 12, 24] as const;

type EditableLatestExams = {
  enabled: boolean;
  autoPublish: boolean;
  supportedOnly: boolean;
  listingUrl: string;
  topListSyncEnabled: boolean;
  topListIntervalHours: number;
  postExamGraceDays: number;
  awaitingExamGraceDays: number;
  backfillClosedWindowDays: number;
  keepLinkedCycles: boolean;
};

function dtoToDraft(s: LatestExamsSettingsDto): EditableLatestExams {
  return {
    enabled: s.enabled,
    autoPublish: s.autoPublish,
    supportedOnly: s.supportedOnly,
    listingUrl: s.listingUrl,
    topListSyncEnabled: s.topListSyncEnabled,
    topListIntervalHours: s.topListIntervalHours,
    postExamGraceDays: s.postExamGraceDays,
    awaitingExamGraceDays: s.awaitingExamGraceDays,
    backfillClosedWindowDays: s.backfillClosedWindowDays,
    keepLinkedCycles: s.keepLinkedCycles,
  };
}

function formatApproxSpan(days: number): string {
  if (days >= 60) {
    const months = Math.round((days / 30) * 10) / 10;
    return `~${months} mo`;
  }
  if (days >= 14) {
    const weeks = Math.round((days / 7) * 10) / 10;
    return `~${weeks} wk`;
  }
  return `${days}d`;
}

export function buildLatestExamsSummaryText(
  s: Pick<
    EditableLatestExams,
    | "enabled"
    | "topListSyncEnabled"
    | "topListIntervalHours"
    | "autoPublish"
    | "postExamGraceDays"
    | "awaitingExamGraceDays"
    | "keepLinkedCycles"
    | "supportedOnly"
  >,
): string {
  const parts: string[] = [];
  if (!s.enabled && !s.topListSyncEnabled) {
    parts.push("Manual sync only");
  } else if (s.topListSyncEnabled) {
    parts.push(`Auto-checks every ${s.topListIntervalHours}h`);
  } else {
    parts.push("RSS auto-sync on");
  }
  parts.push(s.autoPublish ? "Publishes live" : "Holds new in Draft");
  parts.push(`Deletes ${s.postExamGraceDays}d after exam`);
  if (s.supportedOnly) parts.push("Major boards only");
  if (s.keepLinkedCycles) parts.push("Keeps linked calculators");
  return parts.join(" · ");
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function LatestExamsSettingsForm({
  canWrite,
  initialSettings,
  compact = false,
  onSaved,
}: {
  canWrite: boolean;
  initialSettings?: LatestExamsSettingsDto;
  compact?: boolean;
  onSaved?: (next: LatestExamsSettingsDto) => void;
}) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["admin", "latest-exams"],
    queryFn: () => adminApi.listAdminLatestExams(),
    enabled: !initialSettings,
  });

  const serverSettings = initialSettings ?? query.data?.settings;
  const [draft, setDraft] = useState<EditableLatestExams | null>(
    serverSettings ? dtoToDraft(serverSettings) : null,
  );

  useEffect(() => {
    if (serverSettings && draft === null) {
      setDraft(dtoToDraft(serverSettings));
    }
  }, [serverSettings, draft]);

  const dirtyKeys = useMemo(() => {
    if (!serverSettings || !draft)
      return [] as Array<keyof EditableLatestExams>;
    const base = dtoToDraft(serverSettings);
    return (Object.keys(base) as Array<keyof EditableLatestExams>).filter(
      (k) => draft[k] !== base[k],
    );
  }, [serverSettings, draft]);

  const urlError = useMemo(() => {
    if (!draft) return null;
    if (!draft.listingUrl.trim()) return "Source listing URL is required.";
    if (!isValidHttpUrl(draft.listingUrl)) {
      return "Listing URL must start with https:// or http://";
    }
    return null;
  }, [draft]);

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!draft) throw new Error("Settings not loaded");
      return adminApi.updateLatestExamsSettings({
        ...draft,
        listingUrl: draft.listingUrl.trim(),
      });
    },
    onSuccess: (res) => {
      setDraft(dtoToDraft(res.settings));
      void queryClient.invalidateQueries({
        queryKey: ["admin", "latest-exams"],
      });
      toast.success("Latest Exams settings saved & active immediately");
      onSaved?.(res.settings);
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const setField = <K extends keyof EditableLatestExams>(
    key: K,
    val: EditableLatestExams[K],
  ) => {
    setDraft((prev) => (prev ? { ...prev, [key]: val } : prev));
  };

  const applyPreset = (key: LatestExamsPresetKey) => {
    const preset = LATEST_EXAMS_SETTINGS_PRESETS.find((p) => p.key === key);
    if (!preset) return;
    setDraft((prev) => (prev ? { ...prev, ...preset.values } : prev));
  };

  if (query.isError && !serverSettings) {
    return (
      <QueryErrorState
        error={query.error}
        isRetrying={query.isFetching}
        onRetry={() => void query.refetch()}
        title="Could not load Latest Exams settings"
      />
    );
  }

  if (!draft || !serverSettings) {
    return (
      <div className="space-y-3">
        <div className="h-24 animate-pulse rounded-2xl bg-surface-muted" />
        <div className="h-44 animate-pulse rounded-2xl bg-surface-muted" />
      </div>
    );
  }

  const base = dtoToDraft(serverSettings);
  const activePreset = matchLatestExamsPreset(draft);
  const isDirty = (k: keyof EditableLatestExams) => draft[k] !== base[k];

  return (
    <div className="space-y-4">
      <SettingsSummaryStrip
        text={buildLatestExamsSummaryText(draft)}
        meta={
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">
            {serverSettings.lastListSyncAt && (
              <span>
                Synced{" "}
                {format(
                  new Date(serverSettings.lastListSyncAt),
                  "dd MMM, h:mm a",
                )}
              </span>
            )}
            {serverSettings.lastPurgeAt && (
              <span>· Last purge: {serverSettings.lastPurgeCount} removed</span>
            )}
          </span>
        }
      />

      {/* 1-Click Presets */}
      <SettingsPresetBar
        presets={LATEST_EXAMS_SETTINGS_PRESETS}
        activeKey={activePreset}
        disabled={!canWrite}
        onSelect={applyPreset}
      />

      {/* Essential Sync & Publish Controls */}
      <SettingsSection
        title="Sync & Publishing"
        description="Choose how often new recruitment notices are fetched and whether they go live automatically."
        icon={<Clock className="h-4 w-4" />}
        badge={
          <Badge
            variant={
              draft.enabled || draft.topListSyncEnabled ? "safe" : "neutral"
            }
            className="text-[10px]"
          >
            {draft.enabled || draft.topListSyncEnabled ? "Auto ON" : "Manual"}
          </Badge>
        }
      >
        <div className={cn("grid gap-2.5", !compact && "sm:grid-cols-2")}>
          <SettingsToggleRow
            id="le-set-rss"
            label="Auto-ingest from RSS"
            description="Watches the lightweight feed for newly released exams."
            help="Uses conditional ETag caching (~13 KB) so idle checks cost almost nothing."
            checked={draft.enabled}
            disabled={!canWrite}
            dirty={isDirty("enabled")}
            compact={compact}
            onChange={(v) => setField("enabled", v)}
          />
          <SettingsToggleRow
            id="le-set-toplist"
            label="Periodic Full-List Sync"
            description="Checks all ~100 active jobs in the top list for new posts."
            help="Saves compact lazy cards immediately — detail pages only fetch when a student clicks them."
            checked={draft.topListSyncEnabled}
            disabled={!canWrite}
            dirty={isDirty("topListSyncEnabled")}
            compact={compact}
            onChange={(v) => setField("topListSyncEnabled", v)}
          />
          <SettingsToggleRow
            id="le-set-autopub"
            label="Auto-publish new notices"
            description="ON publishes live right away; OFF holds new jobs in Draft for review."
            checked={draft.autoPublish}
            disabled={!canWrite}
            dirty={isDirty("autoPublish")}
            compact={compact}
            onChange={(v) => setField("autoPublish", v)}
          />
          <SettingsToggleRow
            id="le-set-linked"
            label="Keep calculator-linked notices"
            description="Never auto-delete notices linked to an active RankPulse calculator."
            checked={draft.keepLinkedCycles}
            disabled={!canWrite}
            dirty={isDirty("keepLinkedCycles")}
            compact={compact}
            onChange={(v) => setField("keepLinkedCycles", v)}
          />
        </div>

        {/* Interval Picker: Quick Pills + Custom Stepper */}
        <div className="space-y-2 rounded-xl border border-border/80 bg-background/60 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label className="text-xs font-semibold text-foreground">
              Full-list sync interval
            </Label>
            <span className="text-[11px] font-medium text-accent-text tabular-nums">
              ~
              {Math.max(
                1,
                Math.round(24 / Math.max(1, draft.topListIntervalHours)),
              )}{" "}
              checks/day
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {INTERVAL_QUICK_CHIPS.map((hrs) => {
              const active = draft.topListIntervalHours === hrs;
              return (
                <button
                  key={hrs}
                  type="button"
                  disabled={!canWrite || !draft.topListSyncEnabled}
                  aria-pressed={active}
                  onClick={() => setField("topListIntervalHours", hrs)}
                  className={cn(
                    "rounded-lg border px-2.5 py-1 text-[11px] font-semibold tabular-nums transition-colors disabled:opacity-45",
                    active
                      ? "border-accent bg-accent text-accent-foreground"
                      : "border-border bg-surface text-muted-foreground hover:border-accent-border hover:text-foreground",
                  )}
                >
                  {hrs}h
                </button>
              );
            })}
          </div>
          <SettingsNumberField
            id="le-set-interval-custom"
            label="Custom interval"
            unit="hours"
            value={draft.topListIntervalHours}
            min={1}
            max={24}
            step={1}
            disabled={!canWrite || !draft.topListSyncEnabled}
            dirty={isDirty("topListIntervalHours")}
            hint="Use quick chips above or set any exact hour between 1 and 24."
            onChange={(v) =>
              setField("topListIntervalHours", Math.max(1, Math.min(24, v)))
            }
          />
        </div>
      </SettingsSection>

      {/* Auto-Expiry & Cleanup */}
      <SettingsSection
        title="Auto-Cleanup & Retention"
        description="Notices remove themselves after exams finish so your database stays lean with zero manual work."
        icon={<Trash2 className="h-4 w-4" />}
      >
        <div className={cn("grid gap-2.5", !compact && "sm:grid-cols-2")}>
          <SettingsNumberField
            id="le-set-post-exam"
            label="Keep after exam date"
            unit="days"
            value={draft.postExamGraceDays}
            min={3}
            max={90}
            step={1}
            disabled={!canWrite}
            dirty={isDirty("postExamGraceDays")}
            liveHint={`Auto-deletes ${formatApproxSpan(draft.postExamGraceDays)} after exam ends`}
            hint="Once an exam date passes, the notice stays visible briefly for reference before purging."
            onChange={(v) =>
              setField("postExamGraceDays", Math.max(3, Math.min(90, v)))
            }
          />
          <SettingsNumberField
            id="le-set-awaiting"
            label="Keep when exam date is TBA"
            unit="days"
            value={draft.awaitingExamGraceDays}
            min={14}
            max={365}
            step={5}
            disabled={!canWrite}
            dirty={isDirty("awaitingExamGraceDays")}
            liveHint={`Holds for ${formatApproxSpan(draft.awaitingExamGraceDays)} after application closes`}
            hint="Applies when the board has not announced an exam date yet."
            onChange={(v) =>
              setField("awaitingExamGraceDays", Math.max(14, Math.min(365, v)))
            }
          />
        </div>
      </SettingsSection>

      {/* Advanced / Custom Controls (Collapsed by Default for Calm UX) */}
      <SettingsSection
        title="Advanced & Source Controls"
        description="Filter boards, override the source listing URL, or tune backfill age limits."
        icon={<SlidersHorizontal className="h-4 w-4" />}
        collapsible
        defaultOpen={false}
      >
        <SettingsToggleRow
          id="le-set-supported"
          label="Supported boards only"
          description="OFF imports all latest jobs; ON skips niche notices outside major exam boards."
          checked={draft.supportedOnly}
          disabled={!canWrite}
          dirty={isDirty("supportedOnly")}
          compact={compact}
          onChange={(v) => setField("supportedOnly", v)}
        />

        <SettingsNumberField
          id="le-set-backfill-win"
          label="Backfill closed-window limit"
          unit="days"
          value={draft.backfillClosedWindowDays}
          min={0}
          max={180}
          step={5}
          disabled={!canWrite}
          dirty={isDirty("backfillClosedWindowDays")}
          liveHint={
            draft.backfillClosedWindowDays === 0
              ? "Skips already-closed jobs during full backfill"
              : `Includes jobs closed within the last ${formatApproxSpan(draft.backfillClosedWindowDays)}`
          }
          hint="Set to 0 if you only want currently open and upcoming notices on full sync."
          onChange={(v) =>
            setField("backfillClosedWindowDays", Math.max(0, Math.min(180, v)))
          }
        />

        <div
          className={cn(
            "space-y-1.5 rounded-xl border p-3.5",
            isDirty("listingUrl")
              ? "border-warning-border bg-warning-soft/35"
              : "border-border/80 bg-background/60",
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label
              htmlFor="le-set-url"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground"
            >
              <Link2 className="h-3.5 w-3.5 text-muted-foreground" />
              Source listing URL
            </Label>
            {draft.listingUrl !== DEFAULT_LISTING_URL && canWrite && (
              <button
                type="button"
                onClick={() => setField("listingUrl", DEFAULT_LISTING_URL)}
                className="text-[11px] font-semibold text-accent-text hover:underline"
              >
                Reset default
              </button>
            )}
          </div>
          <Input
            id="le-set-url"
            disabled={!canWrite}
            className="h-8 font-mono text-xs"
            value={draft.listingUrl}
            onChange={(e) => setField("listingUrl", e.target.value)}
          />
          {urlError && (
            <p className="text-[11px] font-medium text-danger-foreground">
              {urlError}
            </p>
          )}
        </div>
      </SettingsSection>

      {canWrite && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 text-xs text-muted-foreground"
            onClick={() => applyPreset("BALANCED")}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset to Balanced Defaults
          </Button>
          {dirtyKeys.length === 0 && !urlError && (
            <span className="text-[11px] text-muted-foreground">
              All changes saved
            </span>
          )}
        </div>
      )}

      {canWrite && (
        <SettingsSaveBar
          dirtyCount={dirtyKeys.length}
          saving={saveMutation.isPending}
          errorText={urlError}
          sticky={!compact}
          onDiscard={() => setDraft(dtoToDraft(serverSettings))}
          onSave={() => saveMutation.mutate()}
        />
      )}
    </div>
  );
}
