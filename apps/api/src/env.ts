import { z } from "zod";

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "production", "test"])
      .default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    CORS_ORIGIN: z.url().default("http://localhost:3000"),
    DATABASE_URL: z.url().optional(),
    REDIS_URL: z.url().optional(),
    BETTER_AUTH_SECRET: z.string().min(32).optional(),
    BETTER_AUTH_URL: z.url().default("http://localhost:3001"),
    CAPTURE_ENCRYPTION_KEY: z.string().min(1).optional(),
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
