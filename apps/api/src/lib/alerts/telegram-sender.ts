import { ofetch } from "ofetch";
import { getResolvedTelegramConfig } from "./telegram-settings";

export type AlertSeverity = "critical" | "warning" | "resolved";

export interface UptimeAlertEvent {
  alertKey: string;
  severity: AlertSeverity;
  title: string;
  summary: string;
  metrics?: Record<string, string | number | boolean | null>;
  timestamp?: string;
}

export type TelegramSender = (payload: {
  botToken: string;
  chatId: string;
  text: string;
  disableNotification: boolean;
}) => Promise<void>;

export const defaultTelegramSender: TelegramSender = async ({
  botToken,
  chatId,
  text,
  disableNotification,
}) => {
  await ofetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    timeout: 5_000,
    retry: 0,
    body: {
      chat_id: chatId,
      text,
      disable_notification: disableNotification,
      disable_web_page_preview: true,
    },
  });
};

export async function isTelegramAlertConfigured(): Promise<boolean> {
  const cfg = await getResolvedTelegramConfig();
  return Boolean(cfg.botToken && cfg.chatId);
}

/** Formats concise, PII-free plain-text Telegram message (no student data, URLs, or secrets). */
export function formatTelegramAlertText(event: UptimeAlertEvent): string {
  const icon =
    event.severity === "critical"
      ? "🚨 CRITICAL"
      : event.severity === "warning"
        ? "⚠️ WARNING"
        : "✅ RESOLVED";
  const lines = [`${icon} · RankPulse`, `${event.title}`, event.summary];
  if (event.metrics && Object.keys(event.metrics).length > 0) {
    const metricPairs = Object.entries(event.metrics)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => `${k}=${v === null ? "n/a" : String(v)}`);
    if (metricPairs.length > 0) {
      lines.push(`Metrics: ${metricPairs.join(" · ")}`);
    }
  }
  lines.push(`Key: ${event.alertKey}`);
  lines.push(`Time: ${event.timestamp ?? new Date().toISOString()}`);
  return lines.join("\n");
}
