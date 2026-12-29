import type { HostBreakerState, HostControllerSnapshot } from "@repo/shared";

export interface HostControllerOptions {
  initialConcurrency?: number;
  minConcurrency?: number;
  maxConcurrency?: number;
  /** Number of consecutive healthy responses before adding +1 concurrency. */
  increaseAfterSuccesses?: number;
  /** Rolling sample count for circuit-breaker failure rate calculation. */
  windowSize?: number;
  /** Minimum rolling samples before the breaker can trip OPEN. */
  minWindowSamples?: number;
  /** Failure rate threshold in [0, 1] that trips OPEN (default 0.5 = 50%). */
  failureRateThreshold?: number;
  minCooldownMs?: number;
  maxCooldownMs?: number;
  now?: () => number;
  random?: () => number;
}

interface HostState {
  host: string;
  breakerState: HostBreakerState;
  currentConcurrency: number;
  inFlight: number;
  consecutiveSuccesses: number;
  /** Rolling outcome ring buffer: true = success, false = failure. */
  outcomes: boolean[];
  pausedUntilMs: number | null;
  halfOpenProbeActive: boolean;
}

/**
 * Per-host AIMD adaptive concurrency controller + circuit breaker.
 * - Starts politely at ~5 parallel requests.
 * - Adds +1 after healthy streak (up to maxConcurrency).
 * - Halves concurrency immediately on timeouts, 5xx, 429, busy, or cut-off responses.
 * - Pauses for 1–2 minutes when ~50% of recent requests fail, then probes with 1 request.
 */
export class HostController {
  private initialConcurrency: number;
  private readonly minConcurrency: number;
  private maxConcurrency: number;
  private readonly increaseAfterSuccesses: number;
  private readonly windowSize: number;
  private minWindowSamples: number;
  private failureRateThreshold: number;
  private minCooldownMs: number;
  private maxCooldownMs: number;
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly hosts = new Map<string, HostState>();

  constructor(options?: HostControllerOptions) {
    this.initialConcurrency = options?.initialConcurrency ?? 5;
    this.minConcurrency = options?.minConcurrency ?? 1;
    this.maxConcurrency = Math.max(
      this.initialConcurrency,
      options?.maxConcurrency ?? 15,
    );
    this.increaseAfterSuccesses = options?.increaseAfterSuccesses ?? 10;
    this.windowSize = options?.windowSize ?? 20;
    this.minWindowSamples = options?.minWindowSamples ?? 6;
    this.failureRateThreshold = options?.failureRateThreshold ?? 0.5;
    this.minCooldownMs = options?.minCooldownMs ?? 60_000;
    this.maxCooldownMs = Math.max(
      this.minCooldownMs,
      options?.maxCooldownMs ?? 120_000,
    );
    this.now = options?.now ?? (() => Date.now());
    this.random = options?.random ?? (() => Math.random());
  }

  private getOrCreate(rawHost: string): HostState {
    const host = rawHost.trim().toLowerCase();
    let state = this.hosts.get(host);
    if (!state) {
      state = {
        host,
        breakerState: "CLOSED",
        currentConcurrency: this.initialConcurrency,
        inFlight: 0,
        consecutiveSuccesses: 0,
        outcomes: [],
        pausedUntilMs: null,
        halfOpenProbeActive: false,
      };
      this.hosts.set(host, state);
    }
    return state;
  }

  private refreshBreakerClock(state: HostState): void {
    if (
      state.breakerState === "OPEN" &&
      state.pausedUntilMs !== null &&
      this.now() >= state.pausedUntilMs
    ) {
      state.breakerState = "HALF_OPEN";
      state.pausedUntilMs = null;
      state.halfOpenProbeActive = false;
    }
  }

  private pickCooldownMs(): number {
    if (this.maxCooldownMs <= this.minCooldownMs) return this.minCooldownMs;
    const span = this.maxCooldownMs - this.minCooldownMs;
    return this.minCooldownMs + Math.floor(this.random() * span);
  }

  /**
   * Adjusts live concurrency limits, circuit-breaker thresholds, and cooldowns at runtime
   * without discarding active rolling outcome windows or breaker states.
   */
  updateConfig(config: {
    initialConcurrency?: number;
    maxConcurrency?: number;
    minCooldownMs?: number;
    maxCooldownMs?: number;
    failureRateThreshold?: number;
    minWindowSamples?: number;
  }): void {
    this.setLimits({
      initialConcurrency: config.initialConcurrency,
      maxConcurrency: config.maxConcurrency,
    });
    if (config.minCooldownMs !== undefined) {
      this.minCooldownMs = Math.max(1_000, Math.floor(config.minCooldownMs));
    }
    if (config.maxCooldownMs !== undefined) {
      this.maxCooldownMs = Math.max(
        this.minCooldownMs,
        Math.floor(config.maxCooldownMs),
      );
    } else if (this.maxCooldownMs < this.minCooldownMs) {
      this.maxCooldownMs = this.minCooldownMs;
    }
    if (config.failureRateThreshold !== undefined) {
      this.failureRateThreshold = Math.min(
        1,
        Math.max(0.05, config.failureRateThreshold),
      );
    }
    if (config.minWindowSamples !== undefined) {
      this.minWindowSamples = Math.max(1, Math.floor(config.minWindowSamples));
    }
  }

  /**
   * Adjusts live concurrency limits at runtime (e.g. from the Peak-Day Admin slider).
   * Immediately updates CLOSED hosts so operator changes take effect without restart.
   */
  setLimits(limits: {
    initialConcurrency?: number;
    maxConcurrency?: number;
  }): void {
    const nextInitial =
      limits.initialConcurrency !== undefined
        ? Math.max(this.minConcurrency, Math.floor(limits.initialConcurrency))
        : this.initialConcurrency;
    const nextMax =
      limits.maxConcurrency !== undefined
        ? Math.max(nextInitial, Math.floor(limits.maxConcurrency))
        : Math.max(nextInitial, this.maxConcurrency);

    const changed =
      nextInitial !== this.initialConcurrency ||
      nextMax !== this.maxConcurrency;
    this.initialConcurrency = nextInitial;
    this.maxConcurrency = nextMax;

    if (!changed) return;

    for (const state of this.hosts.values()) {
      if (state.breakerState === "CLOSED") {
        state.currentConcurrency = Math.min(
          this.maxConcurrency,
          Math.max(this.minConcurrency, this.initialConcurrency),
        );
      } else if (state.currentConcurrency > this.maxConcurrency) {
        state.currentConcurrency = this.maxConcurrency;
      }
    }
  }

  tryAcquire(rawHost: string): boolean {
    const state = this.getOrCreate(rawHost);
    this.refreshBreakerClock(state);

    if (state.breakerState === "OPEN") {
      return false;
    }

    if (state.breakerState === "HALF_OPEN") {
      if (state.halfOpenProbeActive || state.inFlight > 0) {
        return false;
      }
      state.halfOpenProbeActive = true;
      state.inFlight += 1;
      return true;
    }

    if (state.inFlight >= state.currentConcurrency) {
      return false;
    }

    state.inFlight += 1;
    return true;
  }

  releaseUnused(rawHost: string): void {
    const state = this.hosts.get(rawHost.trim().toLowerCase());
    if (!state) return;
    state.inFlight = Math.max(0, state.inFlight - 1);
    if (state.breakerState === "HALF_OPEN" && state.inFlight === 0) {
      state.halfOpenProbeActive = false;
    }
  }

  recordSuccess(rawHost: string): void {
    const state = this.getOrCreate(rawHost);
    state.inFlight = Math.max(0, state.inFlight - 1);
    state.outcomes.push(true);
    if (state.outcomes.length > this.windowSize) {
      state.outcomes.shift();
    }

    if (state.breakerState === "HALF_OPEN") {
      // Single probe succeeded: resume politely at initial concurrency.
      state.breakerState = "CLOSED";
      state.halfOpenProbeActive = false;
      state.pausedUntilMs = null;
      state.currentConcurrency = this.initialConcurrency;
      state.consecutiveSuccesses = 0;
      state.outcomes = [true];
      return;
    }

    state.consecutiveSuccesses += 1;
    if (state.consecutiveSuccesses >= this.increaseAfterSuccesses) {
      state.consecutiveSuccesses = 0;
      state.currentConcurrency = Math.min(
        this.maxConcurrency,
        state.currentConcurrency + 1,
      );
    }
  }

  recordFailure(rawHost: string): void {
    const state = this.getOrCreate(rawHost);
    state.inFlight = Math.max(0, state.inFlight - 1);
    state.consecutiveSuccesses = 0;
    state.outcomes.push(false);
    if (state.outcomes.length > this.windowSize) {
      state.outcomes.shift();
    }

    // Multiplicative decrease: halve concurrency immediately on failure.
    state.currentConcurrency = Math.max(
      this.minConcurrency,
      Math.floor(state.currentConcurrency / 2),
    );

    if (state.breakerState === "HALF_OPEN") {
      state.breakerState = "OPEN";
      state.halfOpenProbeActive = false;
      state.pausedUntilMs = this.now() + this.pickCooldownMs();
      return;
    }

    if (state.outcomes.length >= this.minWindowSamples) {
      const failures = state.outcomes.filter((ok) => !ok).length;
      const rate = failures / state.outcomes.length;
      if (rate >= this.failureRateThreshold) {
        state.breakerState = "OPEN";
        state.pausedUntilMs = this.now() + this.pickCooldownMs();
      }
    }
  }

  getHostState(rawHost: string): {
    breakerState: HostBreakerState;
    pausedUntil: string | null;
    currentConcurrency: number;
  } {
    const state = this.getOrCreate(rawHost);
    this.refreshBreakerClock(state);
    return {
      breakerState: state.breakerState,
      pausedUntil:
        state.pausedUntilMs !== null
          ? new Date(state.pausedUntilMs).toISOString()
          : null,
      currentConcurrency: state.currentConcurrency,
    };
  }

  /**
   * Manually resets a host circuit breaker back to CLOSED and restores initial concurrency.
   * Returns before/after snapshots for audit logging, or null if the host has not been seen yet.
   */
  resetHost(rawHost: string): {
    before: HostControllerSnapshot;
    after: HostControllerSnapshot;
  } | null {
    const host = rawHost.trim().toLowerCase();
    const state = this.hosts.get(host);
    if (!state) return null;

    this.refreshBreakerClock(state);
    const snapshot = (): HostControllerSnapshot => {
      const total = state.outcomes.length;
      const failures = state.outcomes.filter((ok) => !ok).length;
      return {
        host: state.host,
        breakerState: state.breakerState,
        currentConcurrency: state.currentConcurrency,
        inFlight: state.inFlight,
        consecutiveSuccesses: state.consecutiveSuccesses,
        windowTotal: total,
        windowFailures: failures,
        failureRatePct:
          total > 0 ? Math.round((failures / total) * 1000) / 10 : 0,
        pausedUntil:
          state.pausedUntilMs !== null
            ? new Date(state.pausedUntilMs).toISOString()
            : null,
        halfOpenProbeActive: state.halfOpenProbeActive,
      };
    };

    const before = snapshot();
    state.breakerState = "CLOSED";
    state.pausedUntilMs = null;
    state.halfOpenProbeActive = false;
    state.consecutiveSuccesses = 0;
    state.outcomes = [];
    state.currentConcurrency = this.initialConcurrency;
    const after = snapshot();
    return { before, after };
  }

  getSnapshots(): HostControllerSnapshot[] {
    const list: HostControllerSnapshot[] = [];
    for (const state of this.hosts.values()) {
      this.refreshBreakerClock(state);
      const total = state.outcomes.length;
      const failures = state.outcomes.filter((ok) => !ok).length;
      list.push({
        host: state.host,
        breakerState: state.breakerState,
        currentConcurrency: state.currentConcurrency,
        inFlight: state.inFlight,
        consecutiveSuccesses: state.consecutiveSuccesses,
        windowTotal: total,
        windowFailures: failures,
        failureRatePct:
          total > 0 ? Math.round((failures / total) * 1000) / 10 : 0,
        pausedUntil:
          state.pausedUntilMs !== null
            ? new Date(state.pausedUntilMs).toISOString()
            : null,
        halfOpenProbeActive: state.halfOpenProbeActive,
      });
    }
    return list.sort((a, b) => a.host.localeCompare(b.host));
  }
}
