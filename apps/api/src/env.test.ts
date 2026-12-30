import { describe, expect, it } from "bun:test";
import { parseEnv } from "./env";

describe("API env validation", () => {
  it("applies defaults when optional variables are omitted", () => {
    expect(parseEnv({})).toEqual({
      NODE_ENV: "development",
      PORT: 3001,
      CORS_ORIGIN: "http://localhost:3000",
      DATABASE_URL: undefined,
      DB_POOL_MAX: 10,
      REDIS_URL: undefined,
      BETTER_AUTH_SECRET: undefined,
      BETTER_AUTH_URL: "http://localhost:3001",
      GOOGLE_CLIENT_ID: undefined,
      GOOGLE_CLIENT_SECRET: undefined,
      CROSS_SITE_COOKIES: false,
      CAPTURE_STORAGE_MODE: "fs",
      LOG_LEVEL: "info",
      LOG_PRETTY: undefined,
      DEV_ALLOWED_LOOPBACK_HOSTS: [],
      FETCH_WORKER_ENABLED: true,
      FETCH_INITIAL_CONCURRENCY: 5,
      FETCH_MAX_CONCURRENCY: 15,
      FETCH_TIMEOUT_MS: 30_000,
      FETCH_REQUEUE_DELAY_MS: 180_000,
      FETCH_BREAKER_MIN_COOLDOWN_MS: 60_000,
      FETCH_BREAKER_MAX_COOLDOWN_MS: 120_000,
      MIN_SHIFT_SAMPLES_FOR_NORM: 500,
      AGGREGATOR_INTERVAL_MS: 120_000,
      SHUTDOWN_TIMEOUT_MS: 25_000,
      ALERT_COOLDOWN_MS: 300_000,
      ALERT_DLQ_THRESHOLD: 5,
    });
  });

  it("coerces PORT and transforms LOG_PRETTY", () => {
    expect(
      parseEnv({
        NODE_ENV: "production",
        PORT: "8080",
        CORS_ORIGIN: "https://example.com",
        DATABASE_URL:
          "postgresql://postgres:postgres@localhost:5432/rank_mitra",
        REDIS_URL: "redis://localhost:6379",
        BETTER_AUTH_SECRET: "a".repeat(32),
        BETTER_AUTH_URL: "https://api.example.com",
        LOG_LEVEL: "warn",
        LOG_PRETTY: "false",
      }),
    ).toEqual({
      NODE_ENV: "production",
      PORT: 8080,
      CORS_ORIGIN: "https://example.com",
      DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/rank_mitra",
      DB_POOL_MAX: 10,
      REDIS_URL: "redis://localhost:6379",
      BETTER_AUTH_SECRET: "a".repeat(32),
      BETTER_AUTH_URL: "https://api.example.com",
      GOOGLE_CLIENT_ID: undefined,
      GOOGLE_CLIENT_SECRET: undefined,
      CROSS_SITE_COOKIES: false,
      CAPTURE_STORAGE_MODE: "fs",
      LOG_LEVEL: "warn",
      LOG_PRETTY: false,
      DEV_ALLOWED_LOOPBACK_HOSTS: [],
      FETCH_WORKER_ENABLED: true,
      FETCH_INITIAL_CONCURRENCY: 5,
      FETCH_MAX_CONCURRENCY: 15,
      FETCH_TIMEOUT_MS: 30_000,
      FETCH_REQUEUE_DELAY_MS: 180_000,
      FETCH_BREAKER_MIN_COOLDOWN_MS: 60_000,
      FETCH_BREAKER_MAX_COOLDOWN_MS: 120_000,
      MIN_SHIFT_SAMPLES_FOR_NORM: 500,
      AGGREGATOR_INTERVAL_MS: 120_000,
      SHUTDOWN_TIMEOUT_MS: 25_000,
      ALERT_COOLDOWN_MS: 300_000,
      ALERT_DLQ_THRESHOLD: 5,
    });

    expect(parseEnv({ LOG_PRETTY: "true" }).LOG_PRETTY).toBe(true);
  });

  it("requires DATABASE_URL and BETTER_AUTH_SECRET in production", () => {
    expect(() => parseEnv({ NODE_ENV: "production" })).toThrow(
      "DATABASE_URL is required in production",
    );
    expect(() =>
      parseEnv({
        NODE_ENV: "production",
        DATABASE_URL:
          "postgresql://postgres:postgres@localhost:5432/rank_mitra",
      }),
    ).toThrow("BETTER_AUTH_SECRET is required in production");
    expect(() =>
      parseEnv({
        NODE_ENV: "production",
        DATABASE_URL:
          "postgresql://postgres:postgres@localhost:5432/rank_mitra",
        BETTER_AUTH_SECRET: "a".repeat(32),
        DEV_ALLOWED_LOOPBACK_HOSTS: "localhost:4010",
      }),
    ).toThrow("DEV_ALLOWED_LOOPBACK_HOSTS must be empty in production");
  });

  it("rejects invalid PORT, CORS_ORIGIN, and LOG_LEVEL", () => {
    expect(() => parseEnv({ PORT: "0" })).toThrow(
      "Invalid API environment variables",
    );
    expect(() => parseEnv({ PORT: "99999" })).toThrow(
      "Invalid API environment variables",
    );
    expect(() => parseEnv({ PORT: "abc" })).toThrow(
      "Invalid API environment variables",
    );
    expect(() => parseEnv({ CORS_ORIGIN: "not-a-url" })).toThrow(
      "Invalid API environment variables",
    );
    expect(() => parseEnv({ LOG_LEVEL: "verbose" })).toThrow(
      "Invalid API environment variables",
    );
  });
});
