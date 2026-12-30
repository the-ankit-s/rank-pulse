import { afterEach, describe, expect, it } from "bun:test";
import { app } from "../../app";
import {
  getHeartbeatSnapshot,
  getShuttingDownSince,
  isShuttingDown,
  markShuttingDown,
  recordAggregatorHeartbeat,
  recordWorkerHeartbeat,
  resetLifecycleStateForTest,
} from "../infra/lifecycle";

describe("lifecycle & /health/ready shutdown drain", () => {
  afterEach(() => {
    resetLifecycleStateForTest();
  });

  it("tracks worker & aggregator heartbeat ages", () => {
    const base = 1_700_000_000_000;
    recordWorkerHeartbeat(base - 12_000);
    recordAggregatorHeartbeat(base - 45_000);
    const snap = getHeartbeatSnapshot(base);
    expect(snap.workerHeartbeatAgeSec).toBe(12);
    expect(snap.aggregatorHeartbeatAgeSec).toBe(45);
  });

  it("flips /health/ready to 503 draining once markShuttingDown is called", async () => {
    expect(isShuttingDown()).toBe(false);
    expect(getShuttingDownSince()).toBeNull();

    markShuttingDown();
    expect(isShuttingDown()).toBe(true);
    expect(getShuttingDownSince()).not.toBeNull();

    const res = await app.request("/health/ready");
    expect(res.status).toBe(503);
    const body = (await res.json()) as {
      status: string;
      shutdown: { draining: boolean };
    };
    expect(body.status).toBe("draining");
    expect(body.shutdown.draining).toBe(true);
  });
});
