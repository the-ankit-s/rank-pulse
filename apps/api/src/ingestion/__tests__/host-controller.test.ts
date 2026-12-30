import { describe, expect, it } from "bun:test";
import { HostController } from "../fetch/host-controller";

describe("HostController AIMD adaptive concurrency & circuit breaker", () => {
  const host = "sscexams.cbexams.com";

  it("starts at 5 concurrent requests, grows on healthy streaks, and halves on failures", () => {
    const ctrl = new HostController({
      initialConcurrency: 5,
      maxConcurrency: 8,
      increaseAfterSuccesses: 3,
      minWindowSamples: 20, // keep breaker closed for pure AIMD test
    });

    // Acquire 5 slots; 6th should be blocked.
    for (let i = 0; i < 5; i++) {
      expect(ctrl.tryAcquire(host)).toBe(true);
    }
    expect(ctrl.tryAcquire(host)).toBe(false);

    // 3 consecutive successes -> concurrency grows 5 -> 6
    for (let i = 0; i < 3; i++) {
      ctrl.recordSuccess(host);
    }
    expect(ctrl.getHostState(host).currentConcurrency).toBe(6);

    // 1 failure halves concurrency 6 -> 3
    ctrl.recordFailure(host);
    expect(ctrl.getHostState(host).currentConcurrency).toBe(3);

    // Another failure halves 3 -> 1 (floor)
    ctrl.recordFailure(host);
    expect(ctrl.getHostState(host).currentConcurrency).toBe(1);
  });

  it("trips OPEN at >=50% failure rate, pauses for 1-2 min, then probes with exactly 1 request", () => {
    let fakeNow = 1_000_000;
    const ctrl = new HostController({
      initialConcurrency: 5,
      windowSize: 10,
      minWindowSamples: 6,
      failureRateThreshold: 0.5,
      minCooldownMs: 60_000,
      maxCooldownMs: 120_000,
      now: () => fakeNow,
      random: () => 0.5, // -> 90_000 ms cooldown
    });

    // 3 successes + 3 failures = 50% over 6 samples -> OPEN
    for (let i = 0; i < 3; i++) {
      expect(ctrl.tryAcquire(host)).toBe(true);
      ctrl.recordSuccess(host);
    }
    for (let i = 0; i < 3; i++) {
      expect(ctrl.tryAcquire(host)).toBe(true);
      ctrl.recordFailure(host);
    }

    expect(ctrl.getHostState(host).breakerState).toBe("OPEN");
    expect(ctrl.tryAcquire(host)).toBe(false);

    // Advance 89s -> still OPEN
    fakeNow += 89_000;
    expect(ctrl.tryAcquire(host)).toBe(false);

    // Advance past 90s -> HALF_OPEN, allows EXACTLY 1 probe!
    fakeNow += 2_000;
    expect(ctrl.tryAcquire(host)).toBe(true);
    expect(ctrl.getHostState(host).breakerState).toBe("HALF_OPEN");
    expect(ctrl.tryAcquire(host)).toBe(false);

    // Probe fails -> back to OPEN for another 90s
    ctrl.recordFailure(host);
    expect(ctrl.getHostState(host).breakerState).toBe("OPEN");
    expect(ctrl.tryAcquire(host)).toBe(false);

    // Advance 90s again, probe succeeds -> CLOSED at initial concurrency (5)
    fakeNow += 90_000;
    expect(ctrl.tryAcquire(host)).toBe(true);
    ctrl.recordSuccess(host);
    expect(ctrl.getHostState(host).breakerState).toBe("CLOSED");
    expect(ctrl.getHostState(host).currentConcurrency).toBe(5);
  });

  it("releases unused slots without polluting rolling window outcomes", () => {
    const ctrl = new HostController({ initialConcurrency: 2 });
    expect(ctrl.tryAcquire(host)).toBe(true);
    ctrl.releaseUnused(host);
    const snap = ctrl.getSnapshots().find((s) => s.host === host);
    expect(snap?.inFlight).toBe(0);
    expect(snap?.windowTotal).toBe(0);
  });

  it("updates CLOSED host concurrency immediately via setLimits()", () => {
    const ctrl = new HostController({
      initialConcurrency: 5,
      maxConcurrency: 15,
    });
    expect(ctrl.getHostState(host).currentConcurrency).toBe(5);

    ctrl.setLimits({ initialConcurrency: 12, maxConcurrency: 20 });
    expect(ctrl.getHostState(host).currentConcurrency).toBe(12);

    ctrl.setLimits({ initialConcurrency: 2, maxConcurrency: 15 });
    expect(ctrl.getHostState(host).currentConcurrency).toBe(2);
  });

  it("resets an OPEN host breaker back to CLOSED and restores initialConcurrency via resetHost()", () => {
    const fakeNow = 2_000_000;
    const ctrl = new HostController({
      initialConcurrency: 5,
      minWindowSamples: 6,
      failureRateThreshold: 0.5,
      now: () => fakeNow,
    });

    expect(ctrl.resetHost("never-seen.example.com")).toBeNull();

    for (let i = 0; i < 6; i++) {
      expect(ctrl.tryAcquire(host)).toBe(true);
      ctrl.recordFailure(host);
    }
    expect(ctrl.getHostState(host).breakerState).toBe("OPEN");

    const reset = ctrl.resetHost(host);
    expect(reset).not.toBeNull();
    expect(reset?.before.breakerState).toBe("OPEN");
    expect(reset?.after.breakerState).toBe("CLOSED");
    expect(reset?.after.currentConcurrency).toBe(5);
    expect(reset?.after.windowTotal).toBe(0);
    expect(reset?.after.pausedUntil).toBeNull();
    expect(ctrl.tryAcquire(host)).toBe(true);
  });
});
