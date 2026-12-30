import { describe, expect, test } from "bun:test";
import {
  computeNextNormalizationRun,
  formatDurationCompact,
} from "../admin/prefs";

describe("admin-prefs normalization countdown", () => {
  test("formats durations cleanly", () => {
    expect(formatDurationCompact(45_000)).toBe("45s");
    expect(formatDurationCompact(5 * 60_000)).toBe("5m");
    expect(formatDurationCompact(2 * 3_600_000 + 15 * 60_000)).toBe("2h 15m");
    expect(formatDurationCompact(3 * 3_600_000)).toBe("3h");
  });

  test("computes DAILY_SCHEDULED target in IST correctly", () => {
    // 2026-12-27 12:30 UTC == 2026-12-27 18:00 IST -> next 00:00 IST is 6h away
    const nowMs = new Date("2026-12-27T12:30:00.000Z").getTime();
    const res = computeNextNormalizationRun(
      {
        normScheduleMode: "DAILY_SCHEDULED",
        normDailyRunTimeIst: "00:00",
        normLastDailyRunDateIst: null,
        aggregatorIntervalMs: 300_000,
      },
      null,
      nowMs,
    );
    expect(res.modeLabel).toBe("Daily IST");
    expect(res.countdownLabel).toBe("in 6h");
  });

  test("skips to tomorrow when already ran today in IST", () => {
    // 2026-12-27 00:00 UTC == 2026-12-27 05:30 IST, daily time 08:00 IST, already ran today
    const nowMs = new Date("2026-12-27T00:00:00.000Z").getTime();
    const res = computeNextNormalizationRun(
      {
        normScheduleMode: "AUTO_SMART",
        normDailyRunTimeIst: "08:00",
        normLastDailyRunDateIst: "2026-12-27",
        aggregatorIntervalMs: 300_000,
      },
      null,
      nowMs,
    );
    expect(res.modeLabel).toBe("Auto Smart");
    expect(res.countdownLabel).toBe("in 26h 30m");
  });

  test("handles INTERVAL_ONLY overdue vs upcoming", () => {
    const nowMs = new Date("2026-12-27T12:05:00.000Z").getTime();
    const upcoming = computeNextNormalizationRun(
      {
        normScheduleMode: "INTERVAL_ONLY",
        normDailyRunTimeIst: "00:00",
        normLastDailyRunDateIst: null,
        aggregatorIntervalMs: 600_000,
      },
      "2026-12-27T12:00:00.000Z",
      nowMs,
    );
    expect(upcoming.countdownLabel).toBe("~5m");

    const due = computeNextNormalizationRun(
      {
        normScheduleMode: "INTERVAL_ONLY",
        normDailyRunTimeIst: "00:00",
        normLastDailyRunDateIst: null,
        aggregatorIntervalMs: 300_000,
      },
      "2026-12-27T11:50:00.000Z",
      nowMs,
    );
    expect(due.countdownLabel).toBe("Due now");
  });
});
