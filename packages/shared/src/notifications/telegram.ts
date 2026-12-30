import { z } from "zod";
import {
  DEFAULT_PUBLIC_TELEGRAM_HANDLE,
  DEFAULT_PUBLIC_TELEGRAM_URL,
} from "../contracts";

export const TELEGRAM_ALERT_KEYS = [
  "db_down",
  "worker_stale",
  "aggregator_stale",
  "dlq_threshold",
  "host_breaker_open",
  "redis_down",
] as const;

export type TelegramAlertKey = (typeof TELEGRAM_ALERT_KEYS)[number];

export const telegramAlertTogglesSchema = z.object({
  db_down: z.boolean().default(true),
  worker_stale: z.boolean().default(true),
  aggregator_stale: z.boolean().default(true),
  dlq_threshold: z.boolean().default(true),
  host_breaker_open: z.boolean().default(true),
  redis_down: z.boolean().default(true),
});
export type TelegramAlertToggles = z.infer<typeof telegramAlertTogglesSchema>;

export const DEFAULT_TELEGRAM_ALERT_TOGGLES: TelegramAlertToggles = {
  db_down: true,
  worker_stale: true,
  aggregator_stale: true,
  dlq_threshold: true,
  host_breaker_open: true,
  redis_down: true,
};

export const istTimeHmSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour HH:MM IST format");

export const telegramPublicUrlSchema = z
  .string()
  .trim()
  .url("Enter a valid https://t.me/... link")
  .refine((u) => /^https:\/\/t\.me\/[a-zA-Z0-9_/+]+$/.test(u), {
    message: "Public Telegram URL must start with https://t.me/",
  });

export const telegramSettingsUpdateSchema = z.object({
  /** Leave undefined to keep existing stored/env token; provide value to replace & encrypt in DB. */
  botToken: z.string().trim().min(10).max(200).optional(),
  clearBotToken: z.boolean().optional(),
  chatId: z.string().trim().max(64).optional(),
  alertsEnabled: z.boolean().optional(),
  alertToggles: telegramAlertTogglesSchema.optional(),
  quietHoursEnabled: z.boolean().optional(),
  quietStartIst: istTimeHmSchema.optional(),
  quietEndIst: istTimeHmSchema.optional(),
  dlqThreshold: z.number().int().min(1).max(10_000).optional(),
  cooldownMs: z.number().int().min(10_000).max(3_600_000).optional(),
  publicHandle: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .refine((h) => h.startsWith("@") || /^[a-zA-Z0-9_]+$/.test(h), {
      message: "Handle should start with @ (e.g. @RankPulse)",
    })
    .optional(),
  publicUrl: telegramPublicUrlSchema.optional(),
  reason: z.string().trim().max(300).optional(),
});
export type TelegramSettingsUpdateInput = z.infer<
  typeof telegramSettingsUpdateSchema
>;

export const telegramVerifyTokenSchema = z.object({
  /** When omitted, verifies the currently active token (DB encrypted or .env fallback). */
  botToken: z.string().trim().min(10).max(200).optional(),
});
export type TelegramVerifyTokenInput = z.infer<
  typeof telegramVerifyTokenSchema
>;

export interface TelegramSettingsDto {
  tokenSource: "db" | "env" | "none";
  tokenMaskedHint: string | null;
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

export interface TelegramVerifyTokenResult {
  ok: boolean;
  botUsername?: string;
  botName?: string;
  error?: string;
}

export interface PublicSiteConfigDto {
  appName: string;
  tagline: string;
  telegramHandle: string;
  telegramUrl: string;
}

export const DEFAULT_PUBLIC_SITE_CONFIG: PublicSiteConfigDto = {
  appName: "RankPulse",
  tagline: "Live marks, fair normalization, instant rank.",
  telegramHandle: DEFAULT_PUBLIC_TELEGRAM_HANDLE,
  telegramUrl: DEFAULT_PUBLIC_TELEGRAM_URL,
};
