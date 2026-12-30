import {
  MemoryStore,
  RedisStore,
  rateLimiter,
  type Store,
} from "hono-rate-limiter";
import { getRedisClient } from "../lib/infra/redis";
import { getRuntimeSettings } from "../lib/settings/runtime-settings";

function createStore(prefix: string): Store {
  const redis = getRedisClient();
  if (!redis) return new MemoryStore();

  return new RedisStore({
    prefix: `rank-mitra:rl:${prefix}:`,
    client: {
      scriptLoad: (script) => redis.script("LOAD", script) as Promise<string>,
      evalsha: <TArgs extends unknown[], TData = unknown>(
        sha1: string,
        keys: string[],
        args: TArgs,
      ) =>
        redis.evalsha(
          sha1,
          keys.length,
          ...keys,
          ...(args as (string | number)[]),
        ) as Promise<TData>,
      decr: (key) => redis.decr(key),
      del: (key) => redis.del(key),
    },
  });
}

function getClientKey(
  ipHeader: string | undefined,
  scope: string,
  extra?: string,
) {
  const ip = ipHeader?.split(",")[0]?.trim() || "local";
  return extra ? `${scope}:${ip}:${extra}` : `${scope}:${ip}`;
}

export function createScopedRateLimiter(options: {
  scope: string;
  windowMs: number;
  limit: number | (() => number | Promise<number>);
}) {
  return rateLimiter({
    windowMs: options.windowMs,
    limit:
      typeof options.limit === "function"
        ? () => (options.limit as () => number | Promise<number>)()
        : options.limit,
    standardHeaders: "draft-6",
    store: createStore(options.scope),
    keyGenerator: (c) =>
      getClientKey(
        c.req.header("x-forwarded-for") ?? c.req.header("x-real-ip"),
        options.scope,
        c.req.header("x-exam-cycle-id"),
      ),
  });
}

export const apiRateLimiter = createScopedRateLimiter({
  scope: "api",
  windowMs: 60_000,
  limit: async () => (await getRuntimeSettings()).rateLimitApiPerMin,
});

/** Dedicated higher-ceiling limiter for cached public exam catalog GETs (protects SSR shared IP). */
export const publicCatalogRateLimiter = createScopedRateLimiter({
  scope: "public-catalog",
  windowMs: 60_000,
  limit: 1200,
});

/** Strict limiter for mutating auth endpoints (sign-in, sign-up, password reset). */
export const authRateLimiter = createScopedRateLimiter({
  scope: "auth",
  windowMs: 60_000,
  limit: 30,
});

/** Generous limiter for authenticated admin console reads & session checks. */
export const adminApiRateLimiter = createScopedRateLimiter({
  scope: "admin-api",
  windowMs: 60_000,
  limit: async () => (await getRuntimeSettings()).rateLimitAdminPerMin,
});

export const rescoreRateLimiter = createScopedRateLimiter({
  scope: "admin-rescore",
  windowMs: 60_000,
  limit: 5,
});

export const broadcastRateLimiter = createScopedRateLimiter({
  scope: "admin-broadcast",
  windowMs: 60_000,
  limit: 10,
});
