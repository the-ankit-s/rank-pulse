import { eq, getDb, schema } from "../../lib/infra/db";
import { recordAggregatorHeartbeat } from "../../lib/infra/lifecycle";
import {
  getRuntimeSettings,
  markDailyNormRunCompleted,
} from "../../lib/settings/runtime-settings";
import { logger } from "../../logger";
import { ensureCycleHasPrimaryFormula } from "../../normalization/runtime/auto-provision";
import {
  getIstDateAndTime,
  isDailyRunDue,
} from "../../normalization/runtime/schedule";
import { buildStatsSnapshot } from "./snapshot-builder";
import { lastCycleRebuildAtMs } from "./snapshot-cache";

const SCHEDULER_TICK_MS = 60_000;

let aggTimer: ReturnType<typeof setTimeout> | null = null;
let aggStopped = true;
let activeAggRunPromise: Promise<void> | null = null;

export interface AggregatorTickResult {
  cyclesChecked: number;
  cyclesRebuilt: number;
  dailyRunTriggered: boolean;
}

/**
 * Single-pass stats/normalization tick (shared by the long-running Bun loop
 * and serverless POST /api/internal/cron/* endpoints).
 */
export async function runStatsAggregatorTick(options?: {
  isStartup?: boolean;
  force?: boolean;
}): Promise<AggregatorTickResult> {
  recordAggregatorHeartbeat();
  const db = getDb();
  if (!db) {
    return { cyclesChecked: 0, cyclesRebuilt: 0, dailyRunTriggered: false };
  }

  const isStartup = Boolean(options?.isStartup);
  const force = Boolean(options?.force);
  let cyclesChecked = 0;
  let cyclesRebuilt = 0;
  let dailyRunTriggered = false;

  try {
    const rt = await getRuntimeSettings();
    const cycles = await db
      .select({
        id: schema.examCycles.id,
        examBody: schema.examCycles.examBody,
        name: schema.examCycles.name,
        activeNormalizationFormulaId:
          schema.examCycles.activeNormalizationFormulaId,
      })
      .from(schema.examCycles)
      .where(eq(schema.examCycles.status, "ACTIVE"));

    cyclesChecked = cycles.length;

    // Self-heal any ACTIVE cycle missing a PRIMARY normalization formula (zero admin effort).
    for (const cycle of cycles) {
      if (!cycle.activeNormalizationFormulaId) {
        await ensureCycleHasPrimaryFormula(db, cycle, null);
      }
    }

    const now = new Date();
    const dailyDue = isDailyRunDue({
      mode: rt.normScheduleMode,
      dailyRunTimeIst: rt.normDailyRunTimeIst,
      lastDailyRunDateIst: rt.normLastDailyRunDateIst,
      now,
    });

    if (force || isStartup || dailyDue) {
      for (const cycle of cycles) {
        await buildStatsSnapshot(cycle.id, { force: force || dailyDue });
        cyclesRebuilt++;
      }
      if (dailyDue) {
        dailyRunTriggered = true;
        await markDailyNormRunCompleted(getIstDateAndTime(now).dateIst);
      }
      return { cyclesChecked, cyclesRebuilt, dailyRunTriggered };
    }

    if (rt.normScheduleMode === "DAILY_SCHEDULED") {
      // Pure scheduled mode skips daytime rebuilds unless a cycle has never been built yet.
      return { cyclesChecked, cyclesRebuilt, dailyRunTriggered };
    }

    // AUTO_SMART and INTERVAL_ONLY: respect cooldown and skip idle exams via dirty fingerprint.
    const nowMs = Date.now();
    for (const cycle of cycles) {
      const lastMs = lastCycleRebuildAtMs.get(cycle.id) ?? 0;
      if (nowMs - lastMs >= rt.aggregatorIntervalMs) {
        await buildStatsSnapshot(cycle.id);
        cyclesRebuilt++;
      }
    }
  } catch (err) {
    logger.error({ err }, "Background stats aggregator cycle failed");
  }

  return { cyclesChecked, cyclesRebuilt, dailyRunTriggered };
}

export function startStatsAggregator(): (
  drainTimeoutMs?: number,
) => Promise<void> {
  if (!getDb()) {
    return async () => undefined;
  }

  aggStopped = false;

  const launchTick = (isStartup: boolean) => {
    const p = runStatsAggregatorTick({ isStartup })
      .then(() => undefined)
      .finally(() => {
        if (activeAggRunPromise === p) activeAggRunPromise = null;
        scheduleNext();
      });
    activeAggRunPromise = p;
  };

  const scheduleNext = () => {
    if (aggStopped) return;
    aggTimer = setTimeout(() => {
      launchTick(false);
    }, SCHEDULER_TICK_MS);
  };

  launchTick(true);

  logger.info(
    { tickMs: SCHEDULER_TICK_MS },
    "Background hybrid normalization scheduler started (AUTO_SMART / DAILY_SCHEDULED / INTERVAL_ONLY)",
  );

  return async (drainTimeoutMs = 15_000) => {
    aggStopped = true;
    if (aggTimer) {
      clearTimeout(aggTimer);
      aggTimer = null;
    }
    if (activeAggRunPromise) {
      await Promise.race([
        activeAggRunPromise,
        new Promise<void>((resolve) => setTimeout(resolve, drainTimeoutMs)),
      ]);
    }
  };
}
