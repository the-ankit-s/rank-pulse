import { z } from "zod";

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "production", "test"])
      .default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    CORS_ORIGIN: z.url().default("http://localhost:3000"),
    DATABASE_URL: z.url().optional(),
    /** Maximum Postgres connections per process (use 2 for serverless hosts like AWS Amplify SSR). */
    DB_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),
    REDIS_URL: z.url().optional(),
    BETTER_AUTH_SECRET: z.string().min(32).optional(),
    BETTER_AUTH_URL: z.url().default("http://localhost:3001"),
    /** Optional Google OAuth credentials enabling 1-click Google Sign-In/Sign-Up via better-auth. */
    GOOGLE_CLIENT_ID: z.string().min(1).optional(),
    GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
    /** Optional shared cookie domain (e.g. ".rankpulse.in") when web and API live on sibling subdomains. */
    COOKIE_DOMAIN: z.string().min(1).optional(),
    /** Enable SameSite=None; Secure cookies when web and API live on different root domains. */
    CROSS_SITE_COOKIES: z
      .enum(["true", "false"])
      .optional()
      .transform((val) => val === "true"),
    CAPTURE_ENCRYPTION_KEY: z.string().min(1).optional(),
    /** Private HTML capture backend: "fs" (local/persistent volume) or "db" (gzip+AES in Postgres for serverless). */
    CAPTURE_STORAGE_MODE: z.enum(["fs", "db"]).default("fs"),
    /** Bearer token guarding POST /api/internal/cron/* (returns 503 when unset so endpoints fail closed). */
    CRON_SECRET: z.string().min(24).optional(),
    /** Server-secret HMAC key used to compute non-guessable candidate_key from roll numbers. */
    CANDIDATE_HMAC_SECRET: z.string().min(16).optional(),
    /** Minimum verified submissions in a shift before displaying normalized scores (default 500). */
    MIN_SHIFT_SAMPLES_FOR_NORM: z.coerce
      .number()
      .int()
      .min(1)
      .max(100_000)
      .default(500),
    /** Background stats aggregator interval in milliseconds (default 120s = 2 min). */
    AGGREGATOR_INTERVAL_MS: z.coerce
      .number()
      .int()
      .min(10_000)
      .max(600_000)
      .default(120_000),
    /** Polite SSC URL fetch queue settings (defaults tuned for peak release-day load). */
    FETCH_WORKER_ENABLED: z
      .enum(["true", "false"])
      .optional()
      .transform((val) => val !== "false"),
    FETCH_INITIAL_CONCURRENCY: z.coerce
      .number()
      .int()
      .min(1)
      .max(20)
      .default(5),
    FETCH_MAX_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(15),
    FETCH_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(500)
      .max(60_000)
      .default(30_000),
    FETCH_REQUEUE_DELAY_MS: z.coerce
      .number()
      .int()
      .min(1_000)
      .max(3_600_000)
      .default(180_000),
    FETCH_BREAKER_MIN_COOLDOWN_MS: z.coerce
      .number()
      .int()
      .min(1_000)
      .max(600_000)
      .default(60_000),
    FETCH_BREAKER_MAX_COOLDOWN_MS: z.coerce
      .number()
      .int()
      .min(1_000)
      .max(600_000)
      .default(120_000),
    /** Dev-only exact loopback host:port allowlist (e.g. "localhost:4010") for local mock servers. Forbidden in production. */
    DEV_ALLOWED_LOOPBACK_HOSTS: z
      .string()
      .optional()
      .transform((val) =>
        val
          ? val
              .split(",")
              .map((h) => h.trim().toLowerCase())
              .filter(Boolean)
          : [],
      ),
    /** Graceful shutdown hard-timeout ceiling in milliseconds (default 25s). */
    SHUTDOWN_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(1_000)
      .max(120_000)
      .default(25_000),
    /** Optional Telegram Bot credentials for instant uptime & threshold alerts (zero PII). */
    ALERT_TELEGRAM_BOT_TOKEN: z.string().min(10).optional(),
    ALERT_TELEGRAM_CHAT_ID: z.string().min(1).optional(),
    /** Minimum cooldown between repeated alerts for the same firing key (default 5 min). */
    ALERT_COOLDOWN_MS: z.coerce
      .number()
      .int()
      .min(10_000)
      .max(3_600_000)
      .default(300_000),
    /** Open DLQ count threshold that triggers a silent Telegram warning (default 5). */
    ALERT_DLQ_THRESHOLD: z.coerce.number().int().min(1).max(10_000).default(5),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
    LOG_PRETTY: z
      .enum(["true", "false"])
      .optional()
      .transform((val) => (val === undefined ? undefined : val === "true")),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production") {
      if (!data.DATABASE_URL) {
        ctx.addIssue({
          code: "custom",
          path: ["DATABASE_URL"],
          message: "DATABASE_URL is required in production",
        });
      }
      if (!data.BETTER_AUTH_SECRET) {
        ctx.addIssue({
          code: "custom",
          path: ["BETTER_AUTH_SECRET"],
          message: "BETTER_AUTH_SECRET is required in production",
        });
      }
      if (data.DEV_ALLOWED_LOOPBACK_HOSTS.length > 0) {
        ctx.addIssue({
          code: "custom",
          path: ["DEV_ALLOWED_LOOPBACK_HOSTS"],
          message: "DEV_ALLOWED_LOOPBACK_HOSTS must be empty in production",
        });
      }
    }
  });

export type ApiEnv = z.infer<typeof envSchema>;

export function parseEnv(raw: Record<string, string | undefined>): ApiEnv {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const formatted = z.prettifyError(parsed.error);
    throw new Error(`Invalid API environment variables:\n${formatted}`);
  }
  return parsed.data;
}

export const env = parseEnv(process.env);
