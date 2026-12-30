import { describe, expect, it } from "bun:test";
import { createStorage } from "unstorage";
import {
  CACHE_INVALIDATION_CHANNELS,
  cacheKeys,
  clearAnalyticsCachesForCycle,
  createLruMemoryDriver,
  handleCacheInvalidationMessage,
  storage,
} from "../storage/cache";

describe("bounded LRU memory driver", () => {
  it("evicts the least-recently-used key when exceeding maxEntries", async () => {
    const store = createStorage({ driver: createLruMemoryDriver(3) });

    await store.setItem("a", 1);
    await store.setItem("b", 2);
    await store.setItem("c", 3);

    // Reading "a" promotes it ahead of "b" and "c".
    expect(await store.getItem("a")).toBe(1);

    await store.setItem("d", 4);

    expect(await store.hasItem("b")).toBe(false);
    expect(await store.hasItem("a")).toBe(true);
    expect(await store.hasItem("c")).toBe(true);
    expect(await store.hasItem("d")).toBe(true);
    expect((await store.getKeys()).length).toBe(3);
  });

  it("supports prefix filtering and scoped clear", async () => {
    const driver = createLruMemoryDriver(10);
    const store = createStorage({ driver });

    await store.setItem("cycle1:a", "1");
    await store.setItem("cycle1:b", "2");
    await store.setItem("cycle2:a", "3");

    expect((await store.getKeys("cycle1:")).sort()).toEqual([
      "cycle1:a",
      "cycle1:b",
    ]);

    // unstorage's storage.clear(base) only targets sub-mounts; verify the driver's scoped clear directly.
    await driver.clear?.("cycle1:", {});
    expect(await store.hasItem("cycle1:a")).toBe(false);
    expect(await store.hasItem("cycle1:b")).toBe(false);
    expect(await store.hasItem("cycle2:a")).toBe(true);

    await store.clear();
    expect((await store.getKeys()).length).toBe(0);
  });

  it("rejects non-positive maxEntries", () => {
    expect(() => createLruMemoryDriver(0)).toThrow(RangeError);
    expect(() => createLruMemoryDriver(-5)).toThrow(RangeError);
  });

  it("promotes cached null entries on read so they are not prematurely evicted", async () => {
    const store = createStorage({ driver: createLruMemoryDriver(2) });
    await store.setItem("null-key", null);
    await store.setItem("other", "v");

    expect(await store.getItem("null-key")).toBeNull();
    expect(await store.hasItem("null-key")).toBe(true);

    // Adding a third key should evict "other", NOT the recently read "null-key".
    await store.setItem("third", "w");
    expect(await store.hasItem("null-key")).toBe(true);
    expect(await store.hasItem("other")).toBe(false);
  });
});

describe("cache invalidation message handler", () => {
  it("clears parser profile, normalization formula, and analytics caches by channel", async () => {
    const cycleId = "00000000-0000-4000-8000-000000000999";
    const otherCycleId = "00000000-0000-4000-8000-000000000888";

    await storage.setItem(cacheKeys.parserProfile(cycleId), { v: 1 });
    await storage.setItem(cacheKeys.normalizationFormula(cycleId), { v: 1 });
    await storage.setItem(
      cacheKeys.histogram(cycleId, "raw", "0.50000", "S1", "UR"),
      { buckets: [] },
    );
    await storage.setItem(cacheKeys.objections(cycleId, "S1"), { items: [] });
    await storage.setItem(cacheKeys.shiftAggregate(cycleId, "S1"), { n: 10 });
    await storage.setItem(cacheKeys.rankRefresh(cycleId), "2026-12-25");
    await storage.setItem(cacheKeys.objections(otherCycleId, "S1"), {
      items: ["keep"],
    });

    await handleCacheInvalidationMessage(
      CACHE_INVALIDATION_CHANNELS.parserProfile,
      cycleId,
    );
    expect(await storage.hasItem(cacheKeys.parserProfile(cycleId))).toBe(false);
    expect(await storage.hasItem(cacheKeys.normalizationFormula(cycleId))).toBe(
      true,
    );

    await handleCacheInvalidationMessage(
      CACHE_INVALIDATION_CHANNELS.normalizationFormula,
      cycleId,
    );
    expect(await storage.hasItem(cacheKeys.normalizationFormula(cycleId))).toBe(
      false,
    );

    await clearAnalyticsCachesForCycle(cycleId);
    expect(
      await storage.hasItem(
        cacheKeys.histogram(cycleId, "raw", "0.50000", "S1", "UR"),
      ),
    ).toBe(false);
    expect(await storage.hasItem(cacheKeys.objections(cycleId, "S1"))).toBe(
      false,
    );
    expect(await storage.hasItem(cacheKeys.shiftAggregate(cycleId, "S1"))).toBe(
      false,
    );
    expect(await storage.hasItem(cacheKeys.rankRefresh(cycleId))).toBe(false);

    // Unrelated cycle cache must remain untouched.
    expect(
      await storage.hasItem(cacheKeys.objections(otherCycleId, "S1")),
    ).toBe(true);
    await storage.removeItem(cacheKeys.objections(otherCycleId, "S1"));
  });
});
