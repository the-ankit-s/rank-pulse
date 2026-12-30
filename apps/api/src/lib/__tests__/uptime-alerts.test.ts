import { describe, expect, it } from "bun:test";
import { DEFAULT_TELEGRAM_ALERT_TOGGLES } from "@repo/shared";
import { UptimeAlertDispatcher } from "../alerts/dispatcher";
import {
  formatTelegramAlertText,
  type TelegramSender,
} from "../alerts/telegram-sender";
import {
  isWithinIstQuietHours,
  type ResolvedTelegramConfig,
  verifyTelegramBotToken,
} from "../alerts/telegram-settings";

function makeCfg(
  overrides?: Partial<ResolvedTelegramConfig>,
): ResolvedTelegramConfig {
  return {
    botToken: "123456:TEST_TOKEN_VALUE",
    tokenSource: "db",
    chatId: "999999",
    chatIdSource: "db",
    alertsEnabled: true,
    alertToggles: { ...DEFAULT_TELEGRAM_ALERT_TOGGLES },
    quietHoursEnabled: false,
    quietStartIst: "23:00",
    quietEndIst: "07:00",
    dlqThreshold: 5,
    cooldownMs: 300_000,
    publicHandle: "@RankPulse",
    publicUrl: "https://t.me/RankPulse",
    updatedAt: "2026-12-27T00:00:00.000Z",
    ...overrides,
  };
}

describe("Telegram uptime alerts & quiet hours", () => {
  it("formats RankPulse alerts cleanly with zero PII fields", () => {
    const text = formatTelegramAlertText({
      alertKey: "dlq_threshold",
      severity: "warning",
      title: "DLQ Threshold Reached",
      summary: "Open DLQ entries reached 5.",
      metrics: { openCount: 5, threshold: 5 },
      timestamp: "2026-12-27T10:00:00.000Z",
    });
    expect(text).toContain("RankPulse");
    expect(text).toContain("WARNING");
    expect(text).toContain("openCount=5");
    expect(text).not.toContain("password");
  });

  it("rings with sound for critical, sends silent for warnings/recovery, and respects cooldown", async () => {
    const sent: Array<{ text: string; disableNotification: boolean }> = [];
    const sender: TelegramSender = async (p) => {
      sent.push({ text: p.text, disableNotification: p.disableNotification });
    };
    const dispatcher = new UptimeAlertDispatcher({
      sender,
      configLoader: async () => makeCfg(),
    });

    const t0 = 1_700_000_000_000;
    const r1 = await dispatcher.evaluateCondition({
      alertKey: "dlq_threshold",
      firing: true,
      severity: "warning",
      title: "DLQ Warning",
      summary: "Open DLQ = 5",
      nowMs: t0,
    });
    expect(r1).toBe("sent_firing");
    expect(sent[0]?.disableNotification).toBe(true);

    expect(
      await dispatcher.evaluateCondition({
        alertKey: "dlq_threshold",
        firing: true,
        severity: "warning",
        title: "DLQ Warning",
        summary: "Open DLQ = 6",
        nowMs: t0 + 60_000,
      }),
    ).toBe("suppressed");

    expect(
      await dispatcher.evaluateCondition({
        alertKey: "dlq_threshold",
        firing: true,
        severity: "critical",
        title: "DLQ Critical",
        summary: "DB down",
        nowMs: t0 + 65_000,
      }),
    ).toBe("sent_firing");
    expect(sent[1]?.disableNotification).toBe(false);

    expect(
      await dispatcher.evaluateCondition({
        alertKey: "dlq_threshold",
        firing: false,
        severity: "critical",
        title: "DLQ Critical",
        summary: "Recovered",
        nowMs: t0 + 90_000,
      }),
    ).toBe("sent_resolved");
    expect(sent[2]?.disableNotification).toBe(true);
    expect(sent[2]?.text).toContain("RESOLVED");
  });

  it("mutes warnings during overnight IST quiet hours while critical outages STILL ring", async () => {
    // 2026-12-27 18:30 UTC == 2026-12-28 00:00 IST (inside 23:00 -> 07:00)
    const midnightIst = Date.parse("2026-12-27T18:30:00.000Z");
    expect(
      isWithinIstQuietHours({
        enabled: true,
        startHm: "23:00",
        endHm: "07:00",
        nowMs: midnightIst,
      }),
    ).toBe(true);

    // 2026-12-27 06:30 UTC == 12:00 IST (outside)
    const noonIst = Date.parse("2026-12-27T06:30:00.000Z");
    expect(
      isWithinIstQuietHours({
        enabled: true,
        startHm: "23:00",
        endHm: "07:00",
        nowMs: noonIst,
      }),
    ).toBe(false);

    const sent: Array<{ disableNotification: boolean }> = [];
    const dispatcher = new UptimeAlertDispatcher({
      sender: async (p) => {
        sent.push({ disableNotification: p.disableNotification });
      },
      configLoader: async () =>
        makeCfg({
          quietHoursEnabled: true,
          quietStartIst: "23:00",
          quietEndIst: "07:00",
        }),
    });

    expect(
      await dispatcher.evaluateCondition({
        alertKey: "dlq_threshold",
        firing: true,
        severity: "warning",
        title: "DLQ Warning",
        summary: "Quiet hours test",
        nowMs: midnightIst,
      }),
    ).toBe("suppressed");
    expect(
      await dispatcher.evaluateCondition({
        alertKey: "db_down",
        firing: true,
        severity: "critical",
        title: "DB Down",
        summary: "Must always ring",
        nowMs: midnightIst,
      }),
    ).toBe("sent_firing");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.disableNotification).toBe(false);
  });

  it("respects per-alert mute switches and mocked verifyTelegramBotToken", async () => {
    const sent: unknown[] = [];
    const dispatcher = new UptimeAlertDispatcher({
      sender: async (p) => {
        sent.push(p);
      },
      configLoader: async () =>
        makeCfg({
          alertToggles: {
            ...DEFAULT_TELEGRAM_ALERT_TOGGLES,
            redis_down: false,
          },
        }),
    });
    expect(
      await dispatcher.evaluateCondition({
        alertKey: "redis_down",
        firing: true,
        severity: "warning",
        title: "Redis",
        summary: "Muted",
      }),
    ).toBe("suppressed");
    expect(sent).toHaveLength(0);

    const ok = await verifyTelegramBotToken("fake-token", async () => ({
      ok: true,
      botUsername: "rankpulse_ops_bot",
      botName: "RankPulse Ops",
    }));
    expect(ok.ok).toBe(true);
    expect(ok.botUsername).toBe("rankpulse_ops_bot");
  });
});
