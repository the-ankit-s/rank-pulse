import { describe, expect, it } from "bun:test";
import { runtimeSettingsUpdateSchema } from "@repo/shared";
import { Hono } from "hono";
import { sleepWithAbort } from "../../../../../scripts/mock-ssc-server/server";
import { createScopedRateLimiter } from "../../middleware/rate-limit";
import {
  classifyUpstreamFetchError,
  fetchResponseSheetSafely,
} from "../fetch/fetcher";
import { HostController } from "../fetch/host-controller";

describe("classifyUpstreamFetchError", () => {
  it("classifies TimeoutError, AbortError, and ofetch timeout messages as FETCH_TIMEOUT", () => {
    const domTimeout = new DOMException("Timed out", "TimeoutError");
    expect(classifyUpstreamFetchError(domTimeout, 30_000)).toEqual({
      code: "FETCH_TIMEOUT",
      message: "Upstream server did not respond within 30s.",
    });

    const abortErr = new DOMException("Aborted", "AbortError");
    expect(classifyUpstreamFetchError(abortErr, 45_000).code).toBe(
      "FETCH_TIMEOUT",
    );

    expect(
      classifyUpstreamFetchError(
        new Error("The operation was aborted due to timeout"),
        20_000,
      ),
    ).toEqual({
      code: "FETCH_TIMEOUT",
      message: "Upstream server did not respond within 20s.",
    });
  });

  it("classifies Bun socket close and ECONNRESET as UPSTREAM_CONNECTION_RESET", () => {
    const bunErr = new Error(
      '[GET] "http://localhost:4010/sheet": <no response> The socket connection was closed unexpectedly.',
    );
    expect(classifyUpstreamFetchError(bunErr, 30_000)).toEqual({
      code: "UPSTREAM_CONNECTION_RESET",
      message:
        "Upstream server closed the connection before sending a response.",
    });

    expect(
      classifyUpstreamFetchError(new Error("read ECONNRESET"), 30_000).code,
    ).toBe("UPSTREAM_CONNECTION_RESET");
  });

  it("falls back to UPSTREAM_ERROR for generic HTTP failures", () => {
    const out = classifyUpstreamFetchError(
      new Error("Upstream response-sheet fetch failed with status 503"),
      30_000,
    );
    expect(out.code).toBe("UPSTREAM_ERROR");
    expect(out.message).toContain("503");
  });
});

describe("fetchResponseSheetSafely body timeout", () => {
  it("aborts cleanly when response headers arrive but body stream stalls past timeoutMs", async () => {
    const stallingFetch = ((
      _url: string | URL | Request,
      init?: RequestInit,
    ) => {
      const signal = init?.signal;
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("<html>partial"));
          signal?.addEventListener("abort", () => {
            controller.error(
              signal.reason ??
                new DOMException("Aborted due to timeout", "TimeoutError"),
            );
          });
        },
      });
      return Promise.resolve(
        new Response(stream, {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        }),
      );
    }) as typeof globalThis.fetch;

    let caught: unknown = null;
    const started = Date.now();
    try {
      await fetchResponseSheetSafely({
        url: "http://localhost:4010/test.aspx",
        allowedHosts: ["localhost:4010"],
        devLoopbackHosts: ["localhost:4010"],
        timeoutMs: 80,
        fetchImpl: stallingFetch,
      });
    } catch (err) {
      caught = err;
    }
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(classifyUpstreamFetchError(caught, 80).code).toBe("FETCH_TIMEOUT");
  });
});

describe("sleepWithAbort", () => {
  it("returns true immediately when signal aborts", async () => {
    const ac = new AbortController();
    const started = Date.now();
    setTimeout(() => ac.abort(), 30);
    const aborted = await sleepWithAbort(5_000, ac.signal);
    expect(aborted).toBe(true);
    expect(Date.now() - started).toBeLessThan(500);
  });

  it("returns false when full delay elapses", async () => {
    const aborted = await sleepWithAbort(20, new AbortController().signal);
    expect(aborted).toBe(false);
  });
});

describe("HostController.updateConfig", () => {
  it("updates limits and breaker thresholds live without discarding rolling outcomes", () => {
    const ctrl = new HostController({
      initialConcurrency: 5,
      maxConcurrency: 10,
      minWindowSamples: 6,
      failureRateThreshold: 0.5,
      minCooldownMs: 60_000,
      maxCooldownMs: 120_000,
    });
    ctrl.recordFailure("localhost:4010");
    ctrl.recordFailure("localhost:4010");
    ctrl.recordSuccess("localhost:4010");
    expect(ctrl.getHostState("localhost:4010").breakerState).toBe("CLOSED");

    ctrl.updateConfig({
      initialConcurrency: 3,
      maxConcurrency: 8,
      minCooldownMs: 15_000,
      maxCooldownMs: 30_000,
      failureRateThreshold: 0.5,
      minWindowSamples: 4,
    });

    const beforeTrip = ctrl
      .getSnapshots()
      .find((s) => s.host === "localhost:4010");
    expect(beforeTrip?.windowTotal).toBe(3);
    expect(beforeTrip?.currentConcurrency).toBe(3);

    ctrl.recordFailure("localhost:4010"); // 4th sample, 3/4 = 75% >= 50% -> OPEN immediately
    expect(ctrl.getHostState("localhost:4010").breakerState).toBe("OPEN");
  });
});

describe("runtimeSettingsUpdateSchema cross-field validation", () => {
  it("accepts valid updates and rejects crossed bounds", () => {
    expect(
      runtimeSettingsUpdateSchema.safeParse({
        hostConcurrency: 5,
        fetchMaxConcurrency: 15,
        fetchTimeoutMs: 120_000,
        fetchBreakerMinCooldownMs: 30_000,
        fetchBreakerMaxCooldownMs: 90_000,
        reason: "peak day tuning",
      }).success,
    ).toBe(true);

    expect(
      runtimeSettingsUpdateSchema.safeParse({
        hostConcurrency: 20,
        fetchMaxConcurrency: 10,
        reason: "invalid concurrency",
      }).success,
    ).toBe(false);

    expect(
      runtimeSettingsUpdateSchema.safeParse({
        fetchBreakerMinCooldownMs: 120_000,
        fetchBreakerMaxCooldownMs: 30_000,
        reason: "invalid cooldown",
      }).success,
    ).toBe(false);

    expect(
      runtimeSettingsUpdateSchema.safeParse({
        fetchTimeoutMs: 125_000,
        reason: "above 120s cap",
      }).success,
    ).toBe(false);
  });
});

describe("createScopedRateLimiter dynamic limit", () => {
  it("reflects updated limit immediately without rebuilding middleware", async () => {
    let dynamicLimit = 1;
    const app = new Hono().get(
      "/ping",
      createScopedRateLimiter({
        scope: `dyn-test-${crypto.randomUUID()}`,
        windowMs: 60_000,
        limit: () => dynamicLimit,
      }),
      (c) => c.json({ ok: true }),
    );

    const r1 = await app.request("/ping");
    expect(r1.status).toBe(200);
    const r2 = await app.request("/ping");
    expect(r2.status).toBe(429);

    dynamicLimit = 5;
    const r3 = await app.request("/ping");
    expect(r3.status).toBe(200);
  });
});
