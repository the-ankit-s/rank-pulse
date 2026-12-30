export interface HourlyVelocityBucket {
  hourIso: string;
  count: number;
}

/**
 * Fills contiguous UTC hour buckets ending at the current hour so sparklines
 * never collapse missing zero-submission hours.
 */
export function fillHourlyVelocityBuckets(
  rows: Array<{ hourIso: string; count: number }>,
  nowMs: number,
  hours = 12,
): HourlyVelocityBucket[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    counts.set(row.hourIso, (counts.get(row.hourIso) ?? 0) + Number(row.count));
  }

  const endHourMs = Math.floor(nowMs / 3_600_000) * 3_600_000;
  const buckets: HourlyVelocityBucket[] = [];
  for (let i = hours - 1; i >= 0; i--) {
    const dt = new Date(endHourMs - i * 3_600_000);
    const iso = `${dt.toISOString().slice(0, 13)}:00:00Z`;
    buckets.push({
      hourIso: iso,
      count: counts.get(iso) ?? 0,
    });
  }
  return buckets;
}
