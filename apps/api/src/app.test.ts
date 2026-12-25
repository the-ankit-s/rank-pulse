import { describe, expect, it } from "bun:test";
import {
  healthResponseSchema,
  helloResponseSchema,
  validationErrorResponseSchema,
} from "@repo/shared";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { app, handleError } from "./app";
import { cacheKeys, storage } from "./lib/storage";
import { createScopedRateLimiter } from "./middleware/rate-limit";

describe("API", () => {
  it("GET /health returns schema-valid ok status and X-Request-Id", async () => {
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    expect(res.headers.get("x-request-id")).toBeTruthy();
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("SAMEORIGIN");

    const data = healthResponseSchema.parse(await res.json());
    expect(data.status).toBe("ok");
    expect(data.runtime).toContain("bun");
  });

  it("GET /health/ready reports cache driver and optional service status", async () => {
    const res = await app.request("/health/ready");
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      status: string;
      cacheDriver: string;
      databaseConfigured: boolean;
      authConfigured: boolean;
    };
    expect(data.status).toBe("ok");
    expect(["memory-lru", "memory-lru+pg-notify", "redis"]).toContain(
      data.cacheDriver,
    );
    expect(typeof data.databaseConfigured).toBe("boolean");
  });

  it("GET /api/hello greets default and custom names", async () => {
    const defaultRes = await app.request("/api/hello");
    expect(defaultRes.status).toBe(200);
    const defaultData = helloResponseSchema.parse(await defaultRes.json());
    expect(defaultData.message).toBe("Hello, world!");

    const customRes = await app.request("/api/hello?name=Hono");
    expect(customRes.status).toBe(200);
    const customData = helloResponseSchema.parse(await customRes.json());
    expect(customData.message).toBe("Hello, Hono!");
    expect(customData.name).toBe("Hono");
  });

  it("GET /api/hello rejects invalid query parameters with 400", async () => {
    const emptyRes = await app.request("/api/hello?name=%20%20");
    expect(emptyRes.status).toBe(400);
    const emptyError = validationErrorResponseSchema.parse(
      await emptyRes.json(),
    );
    expect(emptyError.error).toBe("Validation failed");
    expect(emptyError.issues[0]?.slot).toBe("query");

    const tooLongRes = await app.request(`/api/hello?name=${"a".repeat(51)}`);
    expect(tooLongRes.status).toBe(400);
    const tooLongError = validationErrorResponseSchema.parse(
      await tooLongRes.json(),
    );
    expect(tooLongError.error).toBe("Validation failed");
    expect(tooLongError.issues[0]?.issues[0]?.path).toBe("name");
  });

  it("protects /api/admin/me when auth is unconfigured or unauthenticated", async () => {
    const res = await app.request("/api/admin/me");
    expect([401, 503]).toContain(res.status);
  });

  it("enforces rate limiting with HTTP 429", async () => {
    const limitedApp = new Hono()
      .use(
        "*",
        createScopedRateLimiter({
          scope: "test",
          windowMs: 60_000,
          limit: 2,
        }),
      )
      .get("/ping", (c) => c.json({ ok: true }));

    const r1 = await limitedApp.request("/ping");
    const r2 = await limitedApp.request("/ping");
    const r3 = await limitedApp.request("/ping");
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
  });

  it("supports unstorage cache reads and writes", async () => {
    const key = cacheKeys.parserProfile("cycle-test");
    await storage.setItem(key, { version: 1 });
    expect(await storage.getItem<{ version: number }>(key)).toEqual({
      version: 1,
    });
    await storage.removeItem(key);
    expect(await storage.getItem(key)).toBeNull();
  });

  it("returns JSON 404 for unknown routes", async () => {
    const res = await app.request("/missing");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Not Found" });
  });

  it("handles unexpected errors and HTTPException cleanly", async () => {
    const testApp = new Hono()
      .onError(handleError)
      .get("/boom", () => {
        throw new Error("boom");
      })
      .get("/bad", () => {
        throw new HTTPException(400, { message: "Bad request" });
      });

    const boomRes = await testApp.request("/boom");
    expect(boomRes.status).toBe(500);
    expect(await boomRes.json()).toEqual({ error: "Internal Server Error" });

    const badRes = await testApp.request("/bad");
    expect(badRes.status).toBe(400);
    expect(await badRes.json()).toEqual({ error: "Bad request" });
  });
});
