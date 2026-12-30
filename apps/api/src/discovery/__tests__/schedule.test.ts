import { describe, expect, test } from "bun:test";
import {
  computeBaseIntervalMs,
  computeNextRunAtMs,
  DEFAULT_SCHEDULE_CONFIG,
  getIstHour,
  isFastWatchActive,
  isIstPeakWindow,
  isSourceDue,
  rollSourceStats24h,
} from "../answer-keys/schedule";

describe("adaptive IST discovery scheduler", () => {
  test("computes IST hours and peak/off-peak windows including wraparound", () => {
    // 2026-12-28T03:29:00Z => 08:59 IST (off-peak)
    const beforePeak = Date.parse("2026-12-28T03:29:00Z");
    // 2026-12-28T03:30:00Z => 09:00 IST (peak)
    const atPeakStart = Date.parse("2026-12-28T03:30:00Z");
    // 2026-12-28T16:30:00Z => 22:00 IST (off-peak)
    const atPeakEnd = Date.parse("2026-12-28T16:30:00Z");

    expect(getIstHour(beforePeak)).toBe(8);
    expect(getIstHour(atPeakStart)).toBe(9);
    expect(getIstHour(atPeakEnd)).toBe(22);

    expect(isIstPeakWindow(beforePeak, 9, 22)).toBe(false);
    expect(isIstPeakWindow(atPeakStart, 9, 22)).toBe(true);
    expect(isIstPeakWindow(atPeakEnd, 9, 22)).toBe(false);

    // Wraparound overnight window (22 -> 6)
    expect(isIstPeakWindow(atPeakEnd, 22, 6)).toBe(true);
    expect(isIstPeakWindow(atPeakStart, 22, 6)).toBe(false);
  });

  test("resolves AUTO_ADAPTIVE, active FAST_WATCH, expired FAST_WATCH, and FIXED cadences", () => {
    const peak = Date.parse("2026-12-28T06:00:00Z"); // 11:30 IST
    const offPeak = Date.parse("2026-12-28T20:00:00Z"); // 01:30 IST

    expect(
      computeBaseIntervalMs({
        source: "sarkari_rss",
        scheduleMode: "AUTO_ADAPTIVE",
        fixedIntervalMs: 1_800_000,
        scheduleConfig: DEFAULT_SCHEDULE_CONFIG,
        nowMs: peak,
      }),
    ).toBe(600_000);

    expect(
      computeBaseIntervalMs({
        source: "sarkari_rss",
        scheduleMode: "AUTO_ADAPTIVE",
        fixedIntervalMs: 1_800_000,
        scheduleConfig: DEFAULT_SCHEDULE_CONFIG,
        nowMs: offPeak,
      }),
    ).toBe(3_600_000);

    const activeUntil = new Date(peak + 3_600_000).toISOString();
    expect(isFastWatchActive(activeUntil, peak)).toBe(true);
    expect(
      computeBaseIntervalMs({
        source: "sarkari_rss",
        scheduleMode: "FAST_WATCH",
        fixedIntervalMs: 1_800_000,
        scheduleConfig: DEFAULT_SCHEDULE_CONFIG,
        fastWatchUntil: activeUntil,
        nowMs: peak,
      }),
    ).toBe(300_000);

    // Expired FAST_WATCH falls back to adaptive cadence cleanly.
    const expiredUntil = new Date(peak - 1_000).toISOString();
    expect(
      computeBaseIntervalMs({
        source: "telegram_web",
        scheduleMode: "FAST_WATCH",
        fixedIntervalMs: 1_800_000,
        scheduleConfig: DEFAULT_SCHEDULE_CONFIG,
        fastWatchUntil: expiredUntil,
        nowMs: peak,
      }),
    ).toBe(900_000);
  });

  test("applies +/-15% jitter and caps ERROR (6h) and BLOCKED (12h) backoff", () => {
    const now = 1_000_000;
    const low = computeNextRunAtMs({
      nowMs: now,
      baseIntervalMs: 600_000,
      status: "OK",
      consecutiveFailures: 0,
      randomFn: () => 0,
    });
    const high = computeNextRunAtMs({
      nowMs: now,
      baseIntervalMs: 600_000,
      status: "NOT_MODIFIED",
      consecutiveFailures: 0,
      randomFn: () => 1,
    });
    expect(low - now).toBe(510_000);
    expect(high - now).toBe(690_000);

    const errMax = computeNextRunAtMs({
      nowMs: now,
      baseIntervalMs: 3_600_000,
      status: "ERROR",
      consecutiveFailures: 10,
      randomFn: () => 0.5,
    });
    expect(errMax - now).toBe(6 * 60 * 60 * 1000);

    const blockedMax = computeNextRunAtMs({
      nowMs: now,
      baseIntervalMs: 1_800_000,
      status: "BLOCKED",
      consecutiveFailures: 10,
      randomFn: () => 0.5,
    });
    expect(blockedMax - now).toBe(12 * 60 * 60 * 1000);
  });

  test("checks due timestamps and rolls 24h counters cleanly", () => {
    const now = Date.parse("2026-12-28T12:00:00Z");
    expect(isSourceDue(undefined, now)).toBe(true);
    expect(
      isSourceDue(
        {
          consecutiveFailures: 0,
          nextRunAt: new Date(now + 10_000).toISOString(),
        },
        now,
      ),
    ).toBe(false);

    const first = rollSourceStats24h(undefined, now, {
      notModified: true,
      inserted: 0,
    });
    expect(first.checks).toBe(1);
    expect(first.notModified).toBe(1);

    const second = rollSourceStats24h(first, now + 60_000, { inserted: 2 });
    expect(second.checks).toBe(2);
    expect(second.inserted).toBe(2);

    // After 24h it resets cleanly.
    const rolled = rollSourceStats24h(second, now + 86_400_001, {
      notModified: true,
    });
    expect(rolled.checks).toBe(1);
    expect(rolled.inserted).toBe(0);
    expect(rolled.notModified).toBe(1);
  });
});
