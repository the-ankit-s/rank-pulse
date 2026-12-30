import { describe, expect, test } from "bun:test";
import { fillHourlyVelocityBuckets } from "../shared/overview-helpers";

describe("fillHourlyVelocityBuckets", () => {
  test("produces 12 contiguous UTC hour buckets filling zero gaps", () => {
    const nowMs = new Date("2026-12-27T12:35:00.000Z").getTime();
    const out = fillHourlyVelocityBuckets(
      [
        { hourIso: "2026-12-27T10:00:00Z", count: 4 },
        { hourIso: "2026-12-27T12:00:00Z", count: 7 },
      ],
      nowMs,
      12,
    );

    expect(out).toHaveLength(12);
    expect(out[0]?.hourIso).toBe("2026-12-27T01:00:00Z");
    expect(out[11]?.hourIso).toBe("2026-12-27T12:00:00Z");
    expect(out[9]?.count).toBe(4);
    expect(out[10]?.count).toBe(0);
    expect(out[11]?.count).toBe(7);
  });

  test("sums duplicate hour rows cleanly", () => {
    const nowMs = new Date("2026-12-27T05:00:00.000Z").getTime();
    const out = fillHourlyVelocityBuckets(
      [
        { hourIso: "2026-12-27T05:00:00Z", count: 3 },
        { hourIso: "2026-12-27T05:00:00Z", count: 2 },
      ],
      nowMs,
      3,
    );
    expect(out).toEqual([
      { hourIso: "2026-12-27T03:00:00Z", count: 0 },
      { hourIso: "2026-12-27T04:00:00Z", count: 0 },
      { hourIso: "2026-12-27T05:00:00Z", count: 5 },
    ]);
  });
});
