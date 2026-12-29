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
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { DetailDrawer } from "@/components/admin/detail-drawer";
import {
  SettingsNumberField,
  SettingsSaveBar,
  SettingsSection,
  SettingsToggleRow,
} from "@/components/admin/settings-primitives";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { QueryErrorState } from "@/components/ui/query-error-state";
import { adminApi } from "@/lib/admin-api";
import { extractApiError } from "@/lib/http";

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

export function TelegramSettingsForm({
  canEdit,
  enabled = true,
  compact = false,
  onSaved,
}: {
  canEdit: boolean;
  enabled?: boolean;
  compact?: boolean;
  onSaved?: () => void;
}) {
  const queryClient = useQueryClient();
  const settingsQuery = useQuery({
    queryKey: ["admin", "alerts", "settings"],
    queryFn: adminApi.getTelegramSettings,
    enabled,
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

  const resetFromServer = () => {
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
  };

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

  const dirtyCount = useMemo(() => {
    if (!serverSettings) return 0;
    let count = 0;
    if (botTokenDraft.trim()) count++;
    if (chatId.trim() !== (serverSettings.chatId ?? "")) count++;
    if (alertsEnabled !== serverSettings.alertsEnabled) count++;
    if (JSON.stringify(toggles) !== JSON.stringify(serverSettings.alertToggles))
      count++;
    if (quietEnabled !== serverSettings.quietHoursEnabled) count++;
    if (quietStart !== serverSettings.quietStartIst) count++;
    if (quietEnd !== serverSettings.quietEndIst) count++;
    if (dlqThreshold !== serverSettings.dlqThreshold) count++;
    if (
      cooldownMin !==
      Math.max(1, Math.round(serverSettings.cooldownMs / 60_000))
    ) {
      count++;
    }
    if (publicHandle.trim() !== serverSettings.publicHandle) count++;
    if (publicUrl.trim() !== serverSettings.publicUrl) count++;
    return count;
  }, [
    serverSettings,
    botTokenDraft,
    chatId,
    alertsEnabled,
    toggles,
    quietEnabled,
    quietStart,
    quietEnd,
    dlqThreshold,
    cooldownMin,
    publicHandle,
    publicUrl,
  ]);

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
    <div className="space-y-4 text-xs">
      {settingsQuery.isError && (
        <QueryErrorState
          variant="inline"
          error={settingsQuery.error}
          isRetrying={settingsQuery.isFetching}
          onRetry={() => void settingsQuery.refetch()}
        />
      )}

      <SettingsSection
        title="Bot Credentials (AES-256-GCM Encrypted)"
        description="Tokens are encrypted at rest and always masked in Audit Logs."
        icon={<ShieldCheck className="h-4 w-4" />}
        badge={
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
        }
      >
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
      </SettingsSection>

      <SettingsSection
        title="Alert Switches"
        description="Turn uptime notifications on or off individually. Critical outages always ring."
        icon={<Bell className="h-4 w-4" />}
        badge={
          <Badge
            variant={alertsEnabled ? "safe" : "neutral"}
            className="text-[10px]"
          >
            {alertsEnabled ? "Master ON" : "Muted"}
          </Badge>
        }
      >
        <SettingsToggleRow
          id="tg-master-enabled"
          label="Master Alerts Enabled"
          description="Turn off to silence all Telegram uptime alerts temporarily."
          checked={alertsEnabled}
          disabled={!canEdit}
          compact
          onChange={setAlertsEnabled}
        />

        <div className="grid gap-2">
          {ALERT_SWITCH_META.map((item) => (
            <SettingsToggleRow
              key={item.key}
              id={`tg-alert-${item.key}`}
              label={item.label}
              description={item.desc}
              badge={
                <Badge
                  variant={item.severity === "critical" ? "reach" : "warning"}
                  className="px-1.5 py-0 text-[9px]"
                >
                  {item.severity === "critical" ? "Rings" : "Silent"}
                </Badge>
              }
              checked={toggles[item.key]}
              disabled={!canEdit || !alertsEnabled}
              compact
              onChange={() =>
                setToggles((prev) => ({
                  ...prev,
                  [item.key]: !prev[item.key],
                }))
              }
            />
          ))}
        </div>
      </SettingsSection>

      <SettingsSection
        title="Thresholds & Quiet Hours (Warnings Only)"
        description="Control alert sensitivity and overnight quiet windows (IST)."
        icon={<Moon className="h-4 w-4" />}
      >
        <div className={compact ? "space-y-2.5" : "grid gap-3 sm:grid-cols-2"}>
          <SettingsNumberField
            id="tg-dlq-thresh"
            label="DLQ warning threshold"
            unit="jobs"
            value={dlqThreshold}
            min={1}
            max={10000}
            step={1}
            disabled={!canEdit}
            hint="Sends a warning once open dead-letter jobs reach this count."
            onChange={(v) => setDlqThreshold(Math.max(1, v))}
          />
          <SettingsNumberField
            id="tg-cooldown"
            label="Alert cooldown"
            unit="min"
            value={cooldownMin}
            min={1}
            max={60}
            step={1}
            disabled={!canEdit}
            hint="Minimum gap between duplicate notifications for the same incident."
            onChange={(v) => setCooldownMin(Math.max(1, Math.min(60, v)))}
          />
        </div>

        <SettingsToggleRow
          id="tg-quiet-enabled"
          label="Mute non-critical warnings overnight (IST)"
          description="Critical outages (DB down, worker/aggregator stalled) ALWAYS ring even during quiet hours."
          checked={quietEnabled}
          disabled={!canEdit}
          compact
          onChange={setQuietEnabled}
        />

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
      </SettingsSection>

      <SettingsSection
        title="Public Community Channel"
        description="Updates the public footer CTA and scorecard Telegram link immediately."
        icon={<Send className="h-4 w-4" />}
      >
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
      </SettingsSection>

      {canEdit && (
        <SettingsSaveBar
          dirtyCount={dirtyCount}
          saving={saveMutation.isPending}
          saveLabel="Save Telegram Settings"
          sticky={!compact}
          onDiscard={resetFromServer}
          onSave={() => saveMutation.mutate(false)}
        />
      )}
    </div>
  );
}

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
  return (
    <DetailDrawer
      open={open}
      onOpenChange={onOpenChange}
      title="Telegram Settings & Alerts"
      description="Manage encrypted uptime alert credentials, per-alert mute switches, warning quiet hours, and your public community channel."
      footer={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          Close
        </Button>
      }
    >
      <TelegramSettingsForm
        canEdit={canEdit}
        enabled={open}
        compact
        onSaved={onSaved}
      />
    </DetailDrawer>
  );
}
