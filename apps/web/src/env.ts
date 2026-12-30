import { z } from "zod";

const envSchema = z.object({
  NEXT_PUBLIC_API_URL: z.url().default("http://localhost:3001"),
  NEXT_PUBLIC_SITE_URL: z.url().optional(),
});

export type WebEnv = z.infer<typeof envSchema>;

export function parseEnv(raw: Record<string, string | undefined>): WebEnv {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const formatted = z.prettifyError(parsed.error);
    throw new Error(`Invalid web environment variables:\n${formatted}`);
  }
  return parsed.data;
}

export const env = parseEnv({
  // Explicit property access ensures Next.js inlines NEXT_PUBLIC_* on the client.
  NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
});
