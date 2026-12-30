import type { TelegramAlertKey, TelegramAlertToggles } from "@repo/shared";
import { logger } from "../../logger";
import {
  defaultTelegramSender,
  formatTelegramAlertText,
  type TelegramSender,
  type UptimeAlertEvent,
} from "./telegram-sender";
import {
  getResolvedTelegramConfig,
  isWithinIstQuietHours,
  type ResolvedTelegramConfig,
} from "./telegram-settings";

interface ActiveAlertState {
  severity: "critical" | "warning";
  title: string;
  summary: string;
  firstFiredAtMs: number;
  lastSentAtMs: number;
}

function isToggleEnabled(
  toggles: TelegramAlertToggles,
  alertKey: string,
): boolean {
  if (alertKey in toggles) {
    return toggles[alertKey as TelegramAlertKey];
  }
  return true;
}

/**
 * Deduplicated Telegram alert dispatcher honoring encrypted DB settings (fallback .env):
 * - `critical` sends with sound (`disable_notification: false`) EVEN during quiet hours.
 * - `warning` respects per-alert toggles + warning-only IST quiet hours + sends silently.
 * - `resolved` sends silently.
 */
export class UptimeAlertDispatcher {
  private readonly active = new Map<string, ActiveAlertState>();
  private readonly cooldownMsOverride?: number;
  private readonly sender: TelegramSender;
  private readonly configLoader: () => Promise<ResolvedTelegramConfig>;

  constructor(options?: {
    cooldownMs?: number;
    sender?: TelegramSender;
    configLoader?: () => Promise<ResolvedTelegramConfig>;
  }) {
    this.cooldownMsOverride = options?.cooldownMs;
    this.sender = options?.sender ?? defaultTelegramSender;
    this.configLoader = options?.configLoader ?? getResolvedTelegramConfig;
  }

  getActiveAlerts() {
    return Array.from(this.active.entries()).map(([alertKey, state]) => ({
      alertKey,
      severity: state.severity,
      title: state.title,
      summary: state.summary,
      firstFiredAt: new Date(state.firstFiredAtMs).toISOString(),
      lastSentAt: new Date(state.lastSentAtMs).toISOString(),
    }));
  }

  async sendDirectTest(
    actorLabel: string,
  ): Promise<{ sent: boolean; reason?: string }> {
    const cfg = await this.configLoader();
    if (!cfg.botToken || !cfg.chatId) {
      return {
        sent: false,
        reason:
          "Telegram alerts are not configured. Save a Bot Token & Chat ID inside Configure Telegram first.",
      };
    }

    const text = formatTelegramAlertText({
      alertKey: "manual_test",
      severity: "warning",
      title: "Test Alert Verified",
      summary: `Triggered from RankPulse Command Center by ${actorLabel}. Phone notifications are wired up.`,
      metrics: { source: cfg.tokenSource },
    });

    await this.sender({
      botToken: cfg.botToken,
      chatId: cfg.chatId,
      text,
      disableNotification: false,
    });
    return { sent: true };
  }

  async evaluateCondition(params: {
    alertKey: string;
    firing: boolean;
    severity: "critical" | "warning";
    title: string;
    summary: string;
    metrics?: Record<string, string | number | boolean | null>;
    nowMs?: number;
  }): Promise<"sent_firing" | "sent_resolved" | "suppressed" | "noop"> {
    const nowMs = params.nowMs ?? Date.now();
    const cfg = await this.configLoader();
    const existing = this.active.get(params.alertKey);

    if (!params.firing) {
      if (!existing) return "noop";
      this.active.delete(params.alertKey);
      if (!cfg.alertsEnabled) return "suppressed";
      await this.dispatchTelegram(cfg, {
        alertKey: params.alertKey,
        severity: "resolved",
        title: `Recovered: ${params.title}`,
        summary: params.summary,
        metrics: params.metrics,
        timestamp: new Date(nowMs).toISOString(),
      });
      return "sent_resolved";
    }

    // Master mute or per-alert toggle check (critical db_down still tracks active state).
    if (
      !cfg.alertsEnabled ||
      !isToggleEnabled(cfg.alertToggles, params.alertKey)
    ) {
      return "suppressed";
    }

    // Warning-only IST quiet hours (critical alerts ALWAYS ring even during quiet hours).
    if (
      params.severity === "warning" &&
      isWithinIstQuietHours({
        enabled: cfg.quietHoursEnabled,
        startHm: cfg.quietStartIst,
        endHm: cfg.quietEndIst,
        nowMs,
      })
    ) {
      return "suppressed";
    }

    const cooldownMs = this.cooldownMsOverride ?? cfg.cooldownMs;
    const escalated =
      existing?.severity === "warning" && params.severity === "critical";
    if (existing && !escalated && nowMs - existing.lastSentAtMs < cooldownMs) {
      return "suppressed";
    }

    this.active.set(params.alertKey, {
      severity: params.severity,
      title: params.title,
      summary: params.summary,
      firstFiredAtMs: existing?.firstFiredAtMs ?? nowMs,
      lastSentAtMs: nowMs,
    });

    await this.dispatchTelegram(cfg, {
      alertKey: params.alertKey,
      severity: params.severity,
      title: params.title,
      summary: params.summary,
      metrics: params.metrics,
      timestamp: new Date(nowMs).toISOString(),
    });
    return "sent_firing";
  }

  private async dispatchTelegram(
    cfg: ResolvedTelegramConfig,
    event: UptimeAlertEvent,
  ): Promise<void> {
    const disableNotification = event.severity !== "critical";

    if (!cfg.botToken || !cfg.chatId) {
      logger.warn(
        {
          alertKey: event.alertKey,
          severity: event.severity,
          title: event.title,
        },
        "Uptime alert triggered (Telegram credentials not configured)",
      );
      return;
    }

    try {
      await this.sender({
        botToken: cfg.botToken,
        chatId: cfg.chatId,
        text: formatTelegramAlertText(event),
        disableNotification,
      });
      logger.info(
        {
          alertKey: event.alertKey,
          severity: event.severity,
          silent: disableNotification,
        },
        "Sent Telegram uptime alert",
      );
    } catch (err) {
      logger.error(
        { err, alertKey: event.alertKey, severity: event.severity },
        "Failed to deliver Telegram uptime alert",
      );
    }
  }
}

export const uptimeAlerts = new UptimeAlertDispatcher();
