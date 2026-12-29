"use client";

import type { TelegramAlertKey, TelegramAlertToggles } from "@repo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  CheckCircle2,
  Moon,
  Send,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { DetailDrawer } from "@/components/admin/detail-drawer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { QueryErrorState } from "@/components/ui/query-error-state";
import { adminApi } from "@/lib/admin-api";
import { extractApiError } from "@/lib/http";
import { cn, interactivePressClass } from "@/lib/utils";

const ALERT_SWITCH_META: Array<{
  key: TelegramAlertKey;
  label: string;
  desc: string;
  severity: "critical" | "warning";
}> = [
  {
    key: "db_down",
    label: "Database Unreachable",
    desc: "Postgres fails health ping within 2s",
    severity: "critical",
  },
  {
    key: "worker_stale",
    label: "Fetch Worker Stalled",
    desc: "Queue worker stops ticking > 60s",
    severity: "critical",
  },
  {
    key: "aggregator_stale",
    label: "Stats Aggregator Stalled",
    desc: "Snapshot scheduler idle > 6 min",
    severity: "critical",
  },
  {
    key: "dlq_threshold",
    label: "DLQ Threshold Reached",
    desc: "Open Dead-Letter jobs hit threshold",
    severity: "warning",
  },
  {
    key: "host_breaker_open",
    label: "Exam Host Paused > 5m",
    desc: "Circuit breaker stayed OPEN over 5 min",
    severity: "warning",
  },
  {
    key: "redis_down",
    label: "Redis Cache Degraded",
    desc: "Redis PING failed (site falls back safely)",
    severity: "warning",
  },
];

export function TelegramSettingsDrawer({
  open,
  onOpenChange,
  canEdit,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canEdit: boolean;
  onSaved?: () => void;
}) {
  const queryClient = useQueryClient();
  const settingsQuery = useQuery({
    queryKey: ["admin", "alerts", "settings"],
    queryFn: adminApi.getTelegramSettings,
    enabled: open,
  });

  const [botTokenDraft, setBotTokenDraft] = useState("");
  const [chatId, setChatId] = useState("");
  const [alertsEnabled, setAlertsEnabled] = useState(true);
  const [toggles, setToggles] = useState<TelegramAlertToggles>({
    db_down: true,
    worker_stale: true,
    aggregator_stale: true,
    dlq_threshold: true,
    host_breaker_open: true,
    redis_down: true,
  });
  const [quietEnabled, setQuietEnabled] = useState(false);
  const [quietStart, setQuietStart] = useState("23:00");
  const [quietEnd, setQuietEnd] = useState("07:00");
  const [dlqThreshold, setDlqThreshold] = useState(5);
  const [cooldownMin, setCooldownMin] = useState(5);
  const [publicHandle, setPublicHandle] = useState("@RankPulse");
  const [publicUrl, setPublicUrl] = useState("https://t.me/RankPulse");
  const [verifiedBot, setVerifiedBot] = useState<string | null>(null);

  const serverSettings = settingsQuery.data?.settings;

  useEffect(() => {
    if (!serverSettings) return;
    setChatId(serverSettings.chatId ?? "");
    setAlertsEnabled(serverSettings.alertsEnabled);
    setToggles(serverSettings.alertToggles);
    setQuietEnabled(serverSettings.quietHoursEnabled);
    setQuietStart(serverSettings.quietStartIst);
    setQuietEnd(serverSettings.quietEndIst);
    setDlqThreshold(serverSettings.dlqThreshold);
    setCooldownMin(Math.max(1, Math.round(serverSettings.cooldownMs / 60_000)));
    setPublicHandle(serverSettings.publicHandle);
    setPublicUrl(serverSettings.publicUrl);
    setBotTokenDraft("");
    setVerifiedBot(null);
  }, [serverSettings]);

  const verifyMutation = useMutation({
    mutationFn: () =>
      adminApi.verifyTelegramToken(botTokenDraft.trim() || undefined),
    onSuccess: (res) => {
      const label = res.botUsername
        ? `@${res.botUsername}`
        : (res.botName ?? "Bot");
      setVerifiedBot(label);
      toast.success(`Verified Telegram bot: ${label}`);
    },
    onError: (err) => {
      setVerifiedBot(null);
      toast.error(extractApiError(err).message);
    },
  });

  const saveMutation = useMutation({
    mutationFn: (clearBotToken: boolean) =>
      adminApi.updateTelegramSettings({
        ...(clearBotToken
          ? { clearBotToken: true }
          : botTokenDraft.trim()
            ? { botToken: botTokenDraft.trim() }
            : {}),
        chatId: chatId.trim(),
        alertsEnabled,
        alertToggles: toggles,
        quietHoursEnabled: quietEnabled,
        quietStartIst: quietStart,
        quietEndIst: quietEnd,
        dlqThreshold: Math.max(1, Number(dlqThreshold) || 5),
        cooldownMs: Math.max(1, Number(cooldownMin) || 5) * 60_000,
        publicHandle: publicHandle.trim(),
        publicUrl: publicUrl.trim(),
      }),
    onSuccess: (res) => {
      setBotTokenDraft("");
      queryClient.setQueryData(["admin", "alerts", "settings"], res);
      void queryClient.invalidateQueries({
        queryKey: ["admin", "alerts", "status"],
      });
      void queryClient.invalidateQueries({
        queryKey: ["public", "site-config"],
      });
      toast.success("Telegram settings encrypted & saved");
      onSaved?.();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  return (
    <DetailDrawer
      open={open}
      onOpenChange={onOpenChange}
      title="Telegram Settings & Alerts"
      description="Manage encrypted uptime alert credentials, per-alert mute switches, warning quiet hours, and your public community channel."
      footer={
        canEdit ? (
          <>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              loading={saveMutation.isPending}
              loadingText="Saving..."
              tooltip="Encrypt bot token at rest and apply Telegram settings live"
              onClick={() => saveMutation.mutate(false)}
            >
              Save Telegram Settings
            </Button>
          </>
        ) : (
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        )
      }
    >
      {settingsQuery.isError && (
        <QueryErrorState
          variant="inline"
          error={settingsQuery.error}
          isRetrying={settingsQuery.isFetching}
          onRetry={() => void settingsQuery.refetch()}
        />
      )}

      <div className="space-y-5 text-xs">
        {/* Bot Credentials */}
        <section className="space-y-3 rounded-xl border border-border bg-surface p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-semibold text-foreground">
              <ShieldCheck className="h-4 w-4 text-accent" />
              Bot Credentials (AES-256-GCM Encrypted)
            </div>
            <Badge
              variant={
                serverSettings?.tokenSource === "db"
                  ? "safe"
                  : serverSettings?.tokenSource === "env"
                    ? "info"
                    : "warning"
              }
              className="text-[10px]"
            >
              {serverSettings?.tokenSource === "db"
                ? `DB Encrypted ${serverSettings.tokenMaskedHint ?? ""}`
                : serverSettings?.tokenSource === "env"
                  ? `.env fallback ${serverSettings.tokenMaskedHint ?? ""}`
                  : "Not configured"}
            </Badge>
          </div>

          <div className="space-y-1">
            <Label htmlFor="tg-bot-token" className="text-[11px]">
              Bot Token (leave blank to keep existing)
            </Label>
            <div className="flex gap-1.5">
              <Input
                id="tg-bot-token"
                type="password"
                autoComplete="off"
                disabled={!canEdit}
                placeholder="123456789:AAH..."
                value={botTokenDraft}
                onChange={(e) => {
                  setBotTokenDraft(e.target.value);
                  setVerifiedBot(null);
                }}
                className="h-8 font-mono text-xs"
              />
              <Button
                size="sm"
                variant="outline"
                loading={verifyMutation.isPending}
                loadingText="Checking..."
                disabled={
                  !canEdit ||
                  (!botTokenDraft.trim() &&
                    serverSettings?.tokenSource === "none")
                }
                tooltip="Verify token live with Telegram getMe before saving"
                onClick={() => verifyMutation.mutate()}
              >
                Verify
              </Button>
            </div>
            {verifiedBot && (
              <p className="inline-flex items-center gap-1 text-[11px] text-success-foreground">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Verified bot: <strong>{verifiedBot}</strong>
              </p>
            )}
          </div>

          <div className="flex items-end gap-2">
            <div className="flex-1 space-y-1">
              <Label htmlFor="tg-chat-id" className="text-[11px]">
                Target Chat / Channel ID
              </Label>
              <Input
                id="tg-chat-id"
                disabled={!canEdit}
                placeholder="e.g., 123456789 or -1001234567890"
                value={chatId}
                onChange={(e) => setChatId(e.target.value)}
                className="h-8 font-mono text-xs"
              />
            </div>
            {canEdit && serverSettings?.tokenSource === "db" && (
              <Button
                size="sm"
                variant="ghost"
                className="h-8 text-danger hover:bg-danger-soft"
                tooltip="Clear stored DB token (falls back to .env if set)"
                onClick={() => saveMutation.mutate(true)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
          <p className="text-[10px] text-muted-foreground">
            Tokens are encrypted at rest and strictly masked in Audit Logs.
          </p>
        </section>

        {/* Per-Alert Switches */}
        <section className="space-y-2.5 rounded-xl border border-border bg-surface p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-semibold text-foreground">
              <Bell className="h-4 w-4 text-accent" />
              Alert Switches
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px]">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={alertsEnabled}
                onChange={(e) => setAlertsEnabled(e.target.checked)}
                className="accent-accent"
              />
              Master Enabled
            </label>
          </div>

          <div className="divide-y divide-border/70 rounded-lg border border-border">
            {ALERT_SWITCH_META.map((item) => {
              const checked = toggles[item.key];
              return (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-3 px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-medium text-foreground">
                        {item.label}
                      </span>
                      <Badge
                        variant={
                          item.severity === "critical" ? "reach" : "warning"
                        }
                        className="px-1.5 py-0 text-[9px]"
                      >
                        {item.severity === "critical" ? "Rings" : "Silent"}
                      </Badge>
                    </div>
                    <p className="text-[10px] text-muted-foreground">
                      {item.desc}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    aria-label={item.label}
                    disabled={!canEdit || !alertsEnabled}
                    onClick={() =>
                      setToggles((prev) => ({
                        ...prev,
                        [item.key]: !prev[item.key],
                      }))
                    }
                    className={cn(
                      "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border disabled:opacity-50",
                      interactivePressClass,
                      checked && alertsEnabled
                        ? "border-success bg-success"
                        : "border-border bg-surface-muted",
                    )}
                  >
                    <span
                      className={cn(
                        "inline-block h-3.5 w-3.5 transform rounded-full bg-surface shadow-xs transition-transform",
                        checked ? "translate-x-4" : "translate-x-0.5",
                      )}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Thresholds & Warning-Only Quiet Hours */}
        <section className="space-y-3 rounded-xl border border-border bg-surface p-3.5">
          <div className="flex items-center gap-1.5 font-semibold text-foreground">
            <Moon className="h-4 w-4 text-accent" />
            Thresholds &amp; Quiet Hours (Warnings Only)
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="tg-dlq-thresh" className="text-[11px]">
                DLQ Warning Threshold
              </Label>
              <Input
                id="tg-dlq-thresh"
                type="number"
                min={1}
                max={10000}
                disabled={!canEdit}
                value={dlqThreshold}
                onChange={(e) => setDlqThreshold(Number(e.target.value) || 5)}
                className="h-8 font-mono text-xs tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="tg-cooldown" className="text-[11px]">
                Alert Cooldown (min)
              </Label>
              <Input
                id="tg-cooldown"
                type="number"
                min={1}
                max={60}
                disabled={!canEdit}
                value={cooldownMin}
                onChange={(e) => setCooldownMin(Number(e.target.value) || 5)}
                className="h-8 font-mono text-xs tabular-nums"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border bg-surface-muted/40 p-2.5">
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={quietEnabled}
              onChange={(e) => setQuietEnabled(e.target.checked)}
              className="mt-0.5 accent-accent"
            />
            <span>
              <span className="block font-medium text-foreground">
                Mute non-critical warnings overnight (IST)
              </span>
              <span className="text-[10px] text-muted-foreground">
                Critical outages (DB down, worker/aggregator stalled) ALWAYS
                ring even during quiet hours.
              </span>
            </span>
          </label>

          {quietEnabled && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="tg-quiet-start" className="text-[11px]">
                  Quiet Start (IST)
                </Label>
                <Input
                  id="tg-quiet-start"
                  type="time"
                  disabled={!canEdit}
                  value={quietStart}
                  onChange={(e) => setQuietStart(e.target.value)}
                  className="h-8 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="tg-quiet-end" className="text-[11px]">
                  Quiet End (IST)
                </Label>
                <Input
                  id="tg-quiet-end"
                  type="time"
                  disabled={!canEdit}
                  value={quietEnd}
                  onChange={(e) => setQuietEnd(e.target.value)}
                  className="h-8 font-mono text-xs"
                />
              </div>
            </div>
          )}
        </section>

        {/* Public Community Channel */}
        <section className="space-y-3 rounded-xl border border-border bg-surface p-3.5">
          <div className="flex items-center gap-1.5 font-semibold text-foreground">
            <Send className="h-4 w-4 text-accent" />
            Public Community Channel
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="tg-pub-handle" className="text-[11px]">
                Telegram Handle
              </Label>
              <Input
                id="tg-pub-handle"
                disabled={!canEdit}
                placeholder="@RankPulse"
                value={publicHandle}
                onChange={(e) => setPublicHandle(e.target.value)}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="tg-pub-url" className="text-[11px]">
                Invite URL (https://t.me/...)
              </Label>
              <Input
                id="tg-pub-url"
                disabled={!canEdit}
                placeholder="https://t.me/RankPulse"
                value={publicUrl}
                onChange={(e) => setPublicUrl(e.target.value)}
                className="h-8 text-xs"
              />
            </div>
          </div>
          <p className="text-[10px] text-muted-foreground">
            Updates the public footer CTA and scorecard Telegram link instantly.
          </p>
        </section>
      </div>
    </DetailDrawer>
  );
}
