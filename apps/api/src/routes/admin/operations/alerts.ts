import {
  telegramSettingsUpdateSchema,
  telegramVerifyTokenSchema,
} from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import { getDb, schema } from "../../../lib/infra/db";
import {
  getResolvedTelegramConfig,
  toTelegramSettingsDto,
  updateTelegramSettings,
  verifyTelegramBotToken,
} from "../../../lib/alerts/telegram-settings";
import {
  computeReadinessSnapshot,
} from "../../../lib/alerts/readiness";
import {
  isTelegramAlertConfigured,
} from "../../../lib/alerts/telegram-sender";
import {
  uptimeAlerts,
} from "../../../lib/alerts/dispatcher";
import {
  type AuthVariables,
  getAuthUser,
  requireRole,
} from "../../../middleware/rbac";
import { toAdminRole } from "../../shared/params";

export const adminAlertsRouter = new Hono<{ Variables: AuthVariables }>()
  // --- Uptime Readiness & Telegram Alert Controls (never exposes secrets) ---
  .get(
    "/alerts/status",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    async (c) => {
      c.header("Cache-Control", "no-store");
      const [readiness, cfg, telegramConfigured] = await Promise.all([
        computeReadinessSnapshot(),
        getResolvedTelegramConfig(),
        isTelegramAlertConfigured(),
      ]);
      return c.json({
        telegramConfigured,
        alertsEnabled: cfg.alertsEnabled,
        dlqThreshold: cfg.dlqThreshold,
        cooldownMs: cfg.cooldownMs,
        quietHoursEnabled: cfg.quietHoursEnabled,
        quietStartIst: cfg.quietStartIst,
        quietEndIst: cfg.quietEndIst,
        activeAlerts: uptimeAlerts.getActiveAlerts(),
        readiness,
      });
    },
  )
  .get(
    "/alerts/settings",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    async (c) => {
      c.header("Cache-Control", "no-store");
      const cfg = await getResolvedTelegramConfig();
      return c.json({ settings: toTelegramSettingsDto(cfg) });
    },
  )
  .put(
    "/alerts/settings",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: telegramSettingsUpdateSchema })(
      async (c, { json }) => {
        c.header("Cache-Control", "no-store");
        const actor = getAuthUser(c);
        try {
          const settings = await updateTelegramSettings({
            input: json,
            actorId: actor.id,
            actorRole: toAdminRole(actor.role),
            requestId: c.res.headers.get("x-request-id") ?? null,
          });
          return c.json({ settings });
        } catch (err) {
          return c.json(
            {
              error:
                err instanceof Error
                  ? err.message
                  : "Failed to save Telegram settings",
            },
            400,
          );
        }
      },
    ),
  )
  .post(
    "/alerts/verify-token",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: telegramVerifyTokenSchema })(async (c, { json }) => {
      c.header("Cache-Control", "no-store");
      let token = json.botToken?.trim();
      if (!token) {
        const cfg = await getResolvedTelegramConfig();
        token = cfg.botToken ?? undefined;
      }
      if (!token) {
        return c.json(
          {
            ok: false,
            error: "No Bot Token provided or configured yet.",
          },
          400,
        );
      }
      const result = await verifyTelegramBotToken(token);
      if (!result.ok) {
        return c.json(result, 400);
      }
      return c.json(result);
    }),
  )
  .post("/alerts/test", requireRole("SUPER_ADMIN"), async (c) => {
    c.header("Cache-Control", "no-store");
    const db = getDb();
    const actor = getAuthUser(c);
    const result = await uptimeAlerts.sendDirectTest(actor.email || actor.id);
    if (db) {
      await db.insert(schema.auditLogs).values({
        actorUserId: actor.id,
        actorRole: toAdminRole(actor.role),
        action: "UPTIME_ALERT_TEST",
        targetType: "uptime_alerts",
        targetId: "telegram",
        beforeJson: null,
        afterJson: { sent: result.sent, reason: result.reason ?? null },
        requestId: c.res.headers.get("x-request-id") ?? null,
      });
    }
    if (!result.sent) {
      return c.json({ ok: false, error: result.reason }, 400);
    }
    return c.json({ ok: true, channel: "telegram" });
  });
