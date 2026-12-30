import {
  type AdminRole,
  DEFAULT_PUBLIC_SITE_CONFIG,
  DEFAULT_PUBLIC_TELEGRAM_HANDLE,
  DEFAULT_PUBLIC_TELEGRAM_URL,
  DEFAULT_TELEGRAM_ALERT_TOGGLES,
  type PublicSiteConfigDto,
  type TelegramAlertToggles,
  type TelegramSettingsDto,
  type TelegramSettingsUpdateInput,
  type TelegramVerifyTokenResult,
  telegramAlertTogglesSchema,
} from "@repo/shared";
import { ofetch } from "ofetch";
import { env } from "../../env";
import { logger } from "../../logger";
import { eq, getDb, schema } from "../infra/db";
import {
  decryptSecret,
  deriveSecretBoxKey,
  encryptSecret,
  maskSecretHint,
} from "../security/secret-box";
import {
  CACHE_INVALIDATION_CHANNELS,
  publishCacheInvalidation,
  registerRuntimeSettingsInvalidationHook,
} from "../storage/cache";

const RUNTIME_SETTINGS_ID = 1;
const CACHE_TTL_MS = 15_000;

export interface ResolvedTelegramConfig {
  botToken: string | null;
  tokenSource: "db" | "env" | "none";
  chatId: string | null;
  chatIdSource: "db" | "env" | "none";
  alertsEnabled: boolean;
  alertToggles: TelegramAlertToggles;
  quietHoursEnabled: boolean;
  quietStartIst: string;
  quietEndIst: string;
  dlqThreshold: number;
  cooldownMs: number;
  publicHandle: string;
  publicUrl: string;
  updatedAt: string;
}

let cachedResolved: ResolvedTelegramConfig | null = null;
let cachedAtMs = 0;

export function invalidateTelegramConfigCache(): void {
  cachedResolved = null;
  cachedAtMs = 0;
}

registerRuntimeSettingsInvalidationHook(() => {
  invalidateTelegramConfigCache();
});

function getSecretBoxSource(): string | undefined {
  return env.CAPTURE_ENCRYPTION_KEY ?? env.BETTER_AUTH_SECRET;
}

function normalizeHandle(handle: string): string {
  const trimmed = handle.trim();
  return trimmed.startsWith("@") ? trimmed : `@${trimmed}`;
}

function parseToggles(raw: unknown): TelegramAlertToggles {
  const parsed = telegramAlertTogglesSchema.safeParse(raw);
  return parsed.success ? parsed.data : { ...DEFAULT_TELEGRAM_ALERT_TOGGLES };
}

function buildEnvFallback(): ResolvedTelegramConfig {
  return {
    botToken: env.ALERT_TELEGRAM_BOT_TOKEN ?? null,
    tokenSource: env.ALERT_TELEGRAM_BOT_TOKEN ? "env" : "none",
    chatId: env.ALERT_TELEGRAM_CHAT_ID ?? null,
    chatIdSource: env.ALERT_TELEGRAM_CHAT_ID ? "env" : "none",
    alertsEnabled: true,
    alertToggles: { ...DEFAULT_TELEGRAM_ALERT_TOGGLES },
    quietHoursEnabled: false,
    quietStartIst: "23:00",
    quietEndIst: "07:00",
    dlqThreshold: env.ALERT_DLQ_THRESHOLD,
    cooldownMs: env.ALERT_COOLDOWN_MS,
    publicHandle: DEFAULT_PUBLIC_TELEGRAM_HANDLE,
    publicUrl: DEFAULT_PUBLIC_TELEGRAM_URL,
    updatedAt: new Date(0).toISOString(),
  };
}

export async function getResolvedTelegramConfig(): Promise<ResolvedTelegramConfig> {
  if (cachedResolved && Date.now() - cachedAtMs < CACHE_TTL_MS) {
    return cachedResolved;
  }

  const db = getDb();
  if (!db) {
    return buildEnvFallback();
  }

  try {
    const [row] = await db
      .select({
        telegramBotTokenEnc: schema.runtimeSettings.telegramBotTokenEnc,
        telegramChatId: schema.runtimeSettings.telegramChatId,
        telegramAlertsEnabled: schema.runtimeSettings.telegramAlertsEnabled,
        telegramAlertToggles: schema.runtimeSettings.telegramAlertToggles,
        telegramQuietHoursEnabled:
          schema.runtimeSettings.telegramQuietHoursEnabled,
        telegramQuietStartIst: schema.runtimeSettings.telegramQuietStartIst,
        telegramQuietEndIst: schema.runtimeSettings.telegramQuietEndIst,
        alertDlqThreshold: schema.runtimeSettings.alertDlqThreshold,
        alertCooldownMs: schema.runtimeSettings.alertCooldownMs,
        telegramPublicHandle: schema.runtimeSettings.telegramPublicHandle,
        telegramPublicUrl: schema.runtimeSettings.telegramPublicUrl,
        updatedAt: schema.runtimeSettings.updatedAt,
      })
      .from(schema.runtimeSettings)
      .where(eq(schema.runtimeSettings.id, RUNTIME_SETTINGS_ID))
      .limit(1);

    if (!row) {
      const fb = buildEnvFallback();
      cachedResolved = fb;
      cachedAtMs = Date.now();
      return fb;
    }

    let botToken: string | null = env.ALERT_TELEGRAM_BOT_TOKEN ?? null;
    let tokenSource: "db" | "env" | "none" = botToken ? "env" : "none";

    if (row.telegramBotTokenEnc) {
      try {
        const key = deriveSecretBoxKey(getSecretBoxSource());
        botToken = decryptSecret(row.telegramBotTokenEnc, key);
        tokenSource = "db";
      } catch (err) {
        logger.error(
          { err },
          "Failed decrypting stored Telegram bot token; falling back to env",
        );
      }
    }

    const dbChatId = row.telegramChatId?.trim() || null;
    const chatId = dbChatId ?? env.ALERT_TELEGRAM_CHAT_ID ?? null;
    const chatIdSource: "db" | "env" | "none" = dbChatId
      ? "db"
      : env.ALERT_TELEGRAM_CHAT_ID
        ? "env"
        : "none";

    const resolved: ResolvedTelegramConfig = {
      botToken,
      tokenSource,
      chatId,
      chatIdSource,
      alertsEnabled: row.telegramAlertsEnabled,
      alertToggles: parseToggles(row.telegramAlertToggles),
      quietHoursEnabled: row.telegramQuietHoursEnabled,
      quietStartIst: row.telegramQuietStartIst || "23:00",
      quietEndIst: row.telegramQuietEndIst || "07:00",
      dlqThreshold: row.alertDlqThreshold,
      cooldownMs: row.alertCooldownMs,
      publicHandle: row.telegramPublicHandle || DEFAULT_PUBLIC_TELEGRAM_HANDLE,
      publicUrl: row.telegramPublicUrl || DEFAULT_PUBLIC_TELEGRAM_URL,
      updatedAt: row.updatedAt.toISOString(),
    };

    cachedResolved = resolved;
    cachedAtMs = Date.now();
    return resolved;
  } catch (err) {
    logger.warn(
      { err },
      "Failed reading Telegram settings from DB; using env fallback",
    );
    return buildEnvFallback();
  }
}

export function toTelegramSettingsDto(
  resolved: ResolvedTelegramConfig,
): TelegramSettingsDto {
  return {
    tokenSource: resolved.tokenSource,
    tokenMaskedHint: maskSecretHint(resolved.botToken),
    chatId: resolved.chatId,
    chatIdSource: resolved.chatIdSource,
    alertsEnabled: resolved.alertsEnabled,
    alertToggles: resolved.alertToggles,
    quietHoursEnabled: resolved.quietHoursEnabled,
    quietStartIst: resolved.quietStartIst,
    quietEndIst: resolved.quietEndIst,
    dlqThreshold: resolved.dlqThreshold,
    cooldownMs: resolved.cooldownMs,
    publicHandle: resolved.publicHandle,
    publicUrl: resolved.publicUrl,
    updatedAt: resolved.updatedAt,
  };
}

export async function getPublicSiteConfig(): Promise<PublicSiteConfigDto> {
  const resolved = await getResolvedTelegramConfig();
  return {
    ...DEFAULT_PUBLIC_SITE_CONFIG,
    telegramHandle: resolved.publicHandle,
    telegramUrl: resolved.publicUrl,
  };
}

export async function updateTelegramSettings(params: {
  input: TelegramSettingsUpdateInput;
  actorId: string;
  actorRole: AdminRole;
  requestId: string | null;
}): Promise<TelegramSettingsDto> {
  const db = getDb();
  if (!db) {
    throw new Error("Database is not configured");
  }

  let encryptedTokenPatch: string | null | undefined;
  let maskedTokenHintForAudit: string | null | undefined;

  if (params.input.clearBotToken) {
    encryptedTokenPatch = null;
    maskedTokenHintForAudit = null;
  } else if (params.input.botToken && params.input.botToken.trim().length > 0) {
    const key = deriveSecretBoxKey(getSecretBoxSource());
    encryptedTokenPatch = encryptSecret(params.input.botToken.trim(), key);
    maskedTokenHintForAudit = maskSecretHint(params.input.botToken.trim());
  }

  await db.transaction(async (tx) => {
    await tx
      .insert(schema.runtimeSettings)
      .values({ id: RUNTIME_SETTINGS_ID })
      .onConflictDoNothing({ target: schema.runtimeSettings.id });

    const [before] = await tx
      .select({
        hasDbToken: schema.runtimeSettings.telegramBotTokenEnc,
        telegramChatId: schema.runtimeSettings.telegramChatId,
        telegramAlertsEnabled: schema.runtimeSettings.telegramAlertsEnabled,
        telegramAlertToggles: schema.runtimeSettings.telegramAlertToggles,
        telegramQuietHoursEnabled:
          schema.runtimeSettings.telegramQuietHoursEnabled,
        telegramQuietStartIst: schema.runtimeSettings.telegramQuietStartIst,
        telegramQuietEndIst: schema.runtimeSettings.telegramQuietEndIst,
        alertDlqThreshold: schema.runtimeSettings.alertDlqThreshold,
        alertCooldownMs: schema.runtimeSettings.alertCooldownMs,
        telegramPublicHandle: schema.runtimeSettings.telegramPublicHandle,
        telegramPublicUrl: schema.runtimeSettings.telegramPublicUrl,
      })
      .from(schema.runtimeSettings)
      .where(eq(schema.runtimeSettings.id, RUNTIME_SETTINGS_ID))
      .limit(1);

    const setPayload: Partial<typeof schema.runtimeSettings.$inferInsert> = {
      updatedBy: params.actorId,
      updatedAt: new Date(),
    };
    if (encryptedTokenPatch !== undefined) {
      setPayload.telegramBotTokenEnc = encryptedTokenPatch;
    }
    if (params.input.chatId !== undefined) {
      setPayload.telegramChatId = params.input.chatId.trim() || null;
    }
    if (params.input.alertsEnabled !== undefined) {
      setPayload.telegramAlertsEnabled = params.input.alertsEnabled;
    }
    if (params.input.alertToggles !== undefined) {
      setPayload.telegramAlertToggles = params.input.alertToggles;
    }
    if (params.input.quietHoursEnabled !== undefined) {
      setPayload.telegramQuietHoursEnabled = params.input.quietHoursEnabled;
    }
    if (params.input.quietStartIst !== undefined) {
      setPayload.telegramQuietStartIst = params.input.quietStartIst;
    }
    if (params.input.quietEndIst !== undefined) {
      setPayload.telegramQuietEndIst = params.input.quietEndIst;
    }
    if (params.input.dlqThreshold !== undefined) {
      setPayload.alertDlqThreshold = params.input.dlqThreshold;
    }
    if (params.input.cooldownMs !== undefined) {
      setPayload.alertCooldownMs = params.input.cooldownMs;
    }
    if (params.input.publicHandle !== undefined) {
      setPayload.telegramPublicHandle = normalizeHandle(
        params.input.publicHandle,
      );
    }
    if (params.input.publicUrl !== undefined) {
      setPayload.telegramPublicUrl = params.input.publicUrl.trim();
    }

    await tx
      .update(schema.runtimeSettings)
      .set(setPayload)
      .where(eq(schema.runtimeSettings.id, RUNTIME_SETTINGS_ID));

    // Strictly mask secret values — NEVER store plaintext bot token in audit_logs.
    await tx.insert(schema.auditLogs).values({
      actorUserId: params.actorId,
      actorRole: params.actorRole,
      action: "TELEGRAM_SETTINGS_UPDATE",
      targetType: "runtime_settings",
      targetId: String(RUNTIME_SETTINGS_ID),
      beforeJson: before
        ? {
            hasDbToken: Boolean(before.hasDbToken),
            chatId: before.telegramChatId,
            alertsEnabled: before.telegramAlertsEnabled,
            alertToggles: before.telegramAlertToggles,
            quietHoursEnabled: before.telegramQuietHoursEnabled,
            quietStartIst: before.telegramQuietStartIst,
            quietEndIst: before.telegramQuietEndIst,
            dlqThreshold: before.alertDlqThreshold,
            cooldownMs: before.alertCooldownMs,
            publicHandle: before.telegramPublicHandle,
            publicUrl: before.telegramPublicUrl,
          }
        : null,
      afterJson: {
        ...(encryptedTokenPatch !== undefined
          ? {
              tokenAction: params.input.clearBotToken ? "cleared" : "replaced",
              tokenMaskedHint: maskedTokenHintForAudit,
            }
          : {}),
        ...(setPayload.telegramChatId !== undefined
          ? { chatId: setPayload.telegramChatId }
          : {}),
        ...(setPayload.telegramAlertsEnabled !== undefined
          ? { alertsEnabled: setPayload.telegramAlertsEnabled }
          : {}),
        ...(setPayload.telegramAlertToggles !== undefined
          ? { alertToggles: setPayload.telegramAlertToggles }
          : {}),
        ...(setPayload.telegramQuietHoursEnabled !== undefined
          ? { quietHoursEnabled: setPayload.telegramQuietHoursEnabled }
          : {}),
        ...(setPayload.telegramQuietStartIst !== undefined
          ? { quietStartIst: setPayload.telegramQuietStartIst }
          : {}),
        ...(setPayload.telegramQuietEndIst !== undefined
          ? { quietEndIst: setPayload.telegramQuietEndIst }
          : {}),
        ...(setPayload.alertDlqThreshold !== undefined
          ? { dlqThreshold: setPayload.alertDlqThreshold }
          : {}),
        ...(setPayload.alertCooldownMs !== undefined
          ? { cooldownMs: setPayload.alertCooldownMs }
          : {}),
        ...(setPayload.telegramPublicHandle !== undefined
          ? { publicHandle: setPayload.telegramPublicHandle }
          : {}),
        ...(setPayload.telegramPublicUrl !== undefined
          ? { publicUrl: setPayload.telegramPublicUrl }
          : {}),
        reason: params.input.reason || "Updated Telegram settings",
      },
      requestId: params.requestId,
    });
  });

  invalidateTelegramConfigCache();
  await publishCacheInvalidation(
    CACHE_INVALIDATION_CHANNELS.runtimeSettings,
    String(RUNTIME_SETTINGS_ID),
  );
  const refreshed = await getResolvedTelegramConfig();
  return toTelegramSettingsDto(refreshed);
}

/** Checks whether current IST wall-clock falls inside `[startHm, endHm)` (handles overnight ranges). */
export function isWithinIstQuietHours(params: {
  enabled: boolean;
  startHm: string;
  endHm: string;
  nowMs?: number;
}): boolean {
  if (!params.enabled) return false;
  const parseMin = (hm: string): number => {
    const [h, m] = hm.split(":").map(Number);
    return (h ?? 0) * 60 + (m ?? 0);
  };
  const start = parseMin(params.startHm);
  const end = parseMin(params.endHm);
  if (start === end) return false;

  // Convert UTC timestamp -> IST (+05:30 = +330 min)
  const istDate = new Date((params.nowMs ?? Date.now()) + 330 * 60_000);
  const curMin = istDate.getUTCHours() * 60 + istDate.getUTCMinutes();

  if (start < end) {
    return curMin >= start && curMin < end;
  }
  // Overnight window (e.g. 23:00 -> 07:00)
  return curMin >= start || curMin < end;
}

export type TelegramGetMeFetcher = (
  botToken: string,
) => Promise<TelegramVerifyTokenResult>;

const defaultGetMeFetcher: TelegramGetMeFetcher = async (botToken) => {
  const res = await ofetch<{
    ok: boolean;
    result?: { username?: string; first_name?: string };
    description?: string;
  }>(`https://api.telegram.org/bot${botToken}/getMe`, {
    method: "GET",
    timeout: 5_000,
    retry: 0,
  });
  if (!res.ok || !res.result) {
    return {
      ok: false,
      error: res.description ?? "Telegram rejected this bot token.",
    };
  }
  return {
    ok: true,
    botUsername: res.result.username,
    botName: res.result.first_name,
  };
};

export async function verifyTelegramBotToken(
  botToken: string,
  fetcher: TelegramGetMeFetcher = defaultGetMeFetcher,
): Promise<TelegramVerifyTokenResult> {
  try {
    return await fetcher(botToken.trim());
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Could not reach api.telegram.org";
    return { ok: false, error: msg };
  }
}
