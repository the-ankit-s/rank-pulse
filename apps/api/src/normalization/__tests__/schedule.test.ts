import { describe, expect, it } from "bun:test";
import {
  computeNextScheduledRefreshLabel,
  getIstDateAndTime,
  isDailyRunDue,
} from "../runtime/schedule";

describe("normalization IST scheduler helpers", () => {
  it("converts UTC timestamp to IST date and time accurately", () => {
    // 2026-12-26 18:30:00 UTC === 2026-12-27 00:00:00 IST (midnight rollover!)
    const res = getIstDateAndTime(new Date("2026-12-26T18:30:00.000Z"));
    expect(res.dateIst).toBe("2026-12-27");
    expect(res.hhmmIst).toBe("00:00");
    expect(res.minutesOfDay).toBe(0);
  });

  it("fires daily IST pass exactly once per day at or after configured time", () => {
    const beforeMidnight = new Date("2026-12-26T18:29:00.000Z"); // 23:59 IST
    const atMidnight = new Date("2026-12-26T18:30:00.000Z"); // 00:00 IST next day

    expect(
      isDailyRunDue({
        mode: "DAILY_SCHEDULED",
        dailyRunTimeIst: "00:00",
        lastDailyRunDateIst: "2026-12-26",
        now: beforeMidnight,
      }),
    ).toBe(false);

    expect(
      isDailyRunDue({
        mode: "DAILY_SCHEDULED",
        dailyRunTimeIst: "00:00",
        lastDailyRunDateIst: "2026-12-26",
        now: atMidnight,
      }),
    ).toBe(true);

    // Already ran on 2026-12-27 -> never repeats after restart.
    expect(
      isDailyRunDue({
        mode: "DAILY_SCHEDULED",
        dailyRunTimeIst: "00:00",
        lastDailyRunDateIst: "2026-12-27",
        now: atMidnight,
      }),
    ).toBe(false);

    // INTERVAL_ONLY never triggers daily pass.
    expect(
      isDailyRunDue({
        mode: "INTERVAL_ONLY",
        dailyRunTimeIst: "00:00",
        lastDailyRunDateIst: null,
        now: atMidnight,
      }),
    ).toBe(false);
  });

  it("formats plain-English schedule labels for scorecards", () => {
    expect(
      computeNextScheduledRefreshLabel({
        mode: "DAILY_SCHEDULED",
        dailyRunTimeIst: "00:00",
        intervalMs: 900_000,
      }),
    ).toBe("Daily at Midnight (00:00 IST)");

    expect(
      computeNextScheduledRefreshLabel({
        mode: "AUTO_SMART",
        dailyRunTimeIst: "00:00",
        intervalMs: 900_000,
      }),
    ).toBe("Every 15m when active + Midnight (00:00 IST)");
  });
});
