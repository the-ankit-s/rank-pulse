/**
 * Process lifecycle & background-worker heartbeat tracker.
 * Used by ordered graceful shutdown, deep `/health/ready`, and Telegram uptime alerts.
 */

export interface HeartbeatSnapshot {
  workerHeartbeatAt: number | null;
  aggregatorHeartbeatAt: number | null;
  workerHeartbeatAgeSec: number | null;
  aggregatorHeartbeatAgeSec: number | null;
}

let shuttingDown = false;
let shuttingDownSinceMs: number | null = null;
let workerHeartbeatMs: number | null = null;
let aggregatorHeartbeatMs: number | null = null;

export function markShuttingDown(): void {
  if (!shuttingDown) {
    shuttingDown = true;
    shuttingDownSinceMs = Date.now();
  }
}

export function isShuttingDown(): boolean {
  return shuttingDown;
}

export function getShuttingDownSince(): string | null {
  return shuttingDownSinceMs !== null
    ? new Date(shuttingDownSinceMs).toISOString()
    : null;
}

export function recordWorkerHeartbeat(nowMs = Date.now()): void {
  workerHeartbeatMs = nowMs;
}

export function recordAggregatorHeartbeat(nowMs = Date.now()): void {
  aggregatorHeartbeatMs = nowMs;
}

export function getHeartbeatSnapshot(nowMs = Date.now()): HeartbeatSnapshot {
  return {
    workerHeartbeatAt: workerHeartbeatMs,
    aggregatorHeartbeatAt: aggregatorHeartbeatMs,
    workerHeartbeatAgeSec:
      workerHeartbeatMs !== null
        ? Math.max(0, Math.floor((nowMs - workerHeartbeatMs) / 1000))
        : null,
    aggregatorHeartbeatAgeSec:
      aggregatorHeartbeatMs !== null
        ? Math.max(0, Math.floor((nowMs - aggregatorHeartbeatMs) / 1000))
        : null,
  };
}

/** Reset helper strictly for unit tests. */
export function resetLifecycleStateForTest(): void {
  shuttingDown = false;
  shuttingDownSinceMs = null;
  workerHeartbeatMs = null;
  aggregatorHeartbeatMs = null;
}
