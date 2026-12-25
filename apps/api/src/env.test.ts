import { describe, expect, it } from "bun:test";
import { parseEnv } from "./env";

describe("API env validation", () => {
  it("applies defaults when optional variables are omitted", () => {
    expect(parseEnv({})).toEqual({
      NODE_ENV: "development",
      PORT: 3001,
      CORS_ORIGIN: "http://localhost:3000",
      DATABASE_URL: undefined,
      REDIS_URL: undefined,
      BETTER_AUTH_SECRET: undefined,
      BETTER_AUTH_URL: "http://localhost:3001",
      LOG_LEVEL: "info",
      LOG_PRETTY: undefined,
      DEV_ALLOWED_LOOPBACK_HOSTS: [],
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
      REDIS_URL: "redis://localhost:6379",
      BETTER_AUTH_SECRET: "a".repeat(32),
      BETTER_AUTH_URL: "https://api.example.com",
      LOG_LEVEL: "warn",
      LOG_PRETTY: false,
      DEV_ALLOWED_LOOPBACK_HOSTS: [],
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
