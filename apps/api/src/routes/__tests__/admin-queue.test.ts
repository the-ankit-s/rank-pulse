import { describe, expect, it } from "bun:test";
import {
  fetchQueueBulkRetrySchema,
  fetchQueueHostResetSchema,
  fetchQueueJobActionSchema,
  fetchQueueJobsQuerySchema,
} from "@repo/shared";
import {
  formatAgeShort,
  getQueueErrorTip,
  maskSheetUrl,
} from "../../../../web/src/components/admin/queue/queue-labels";
import { app } from "../../app";

describe("Admin Submission Queue routes & contracts", () => {
  const sampleJobId = "00000000-0000-4000-8000-000000000501";
  const sampleCycleId = "00000000-0000-4000-8000-000000000102";

  it("rejects unauthenticated requests across all /api/admin/fetch-queue/* endpoints", async () => {
    const endpoints: Array<[string, RequestInit?]> = [
      ["/api/admin/fetch-queue/status"],
      ["/api/admin/fetch-queue/jobs"],
      [`/api/admin/fetch-queue/jobs/${sampleJobId}`],
      [
        `/api/admin/fetch-queue/jobs/${sampleJobId}/retry`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ reason: "retry test" }),
        },
      ],
      [
        `/api/admin/fetch-queue/jobs/${sampleJobId}/release-lock`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ reason: "lock test" }),
        },
      ],
      [
        `/api/admin/fetch-queue/jobs/${sampleJobId}/cancel`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ reason: "cancel test" }),
        },
      ],
      [
        "/api/admin/fetch-queue/jobs/bulk-retry",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            jobIds: [sampleJobId],
            reason: "bulk retry",
          }),
        },
      ],
      [
        "/api/admin/fetch-queue/hosts/localhost/reset-breaker",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ reason: "reset test" }),
        },
      ],
    ];

    for (const [path, init] of endpoints) {
      const res = await app.request(path, init);
      expect([401, 503]).toContain(res.status);
    }
  });

  it("validates query, action, bulk-retry, and breaker-reset Zod schemas", () => {
    const q = fetchQueueJobsQuerySchema.safeParse({
      examCycleId: sampleCycleId,
      status: "ACTIVE",
      sort: "next_run",
      limit: "25",
      offset: "50",
    });
    expect(q.success).toBe(true);
    if (q.success) {
      expect(q.data.limit).toBe(25);
      expect(q.data.offset).toBe(50);
    }

    expect(
      fetchQueueJobsQuerySchema.safeParse({ examCycleId: "bad-id" }).success,
    ).toBe(false);
    expect(fetchQueueJobsQuerySchema.safeParse({ limit: "101" }).success).toBe(
      false,
    );
    expect(fetchQueueJobActionSchema.safeParse({ reason: "  " }).success).toBe(
      false,
    );
    expect(
      fetchQueueHostResetSchema.safeParse({ reason: "Portal back online" })
        .success,
    ).toBe(true);

    expect(
      fetchQueueBulkRetrySchema.safeParse({ reason: "missing" }).success,
    ).toBe(false);
    expect(
      fetchQueueBulkRetrySchema.safeParse({
        scope: { examCycleId: sampleCycleId, status: "FAILED" },
        reason: "Outage resolved",
      }).success,
    ).toBe(true);
    expect(
      fetchQueueBulkRetrySchema.safeParse({
        jobIds: Array.from({ length: 201 }, () => sampleJobId),
        reason: "Too many IDs",
      }).success,
    ).toBe(false);
  });

  it("masks sensitive URL tokens and formats ages and error tips cleanly", () => {
    const raw =
      "https://sscexams.cbexams.com/SicpoT1/ViewCandResponse.aspx?enckey=1NkhnqSVJ4Pzudrwqas&token=abcd1234";
    const masked = maskSheetUrl(raw);
    expect(masked).not.toContain("1NkhnqSVJ4Pzudrwqas");
    expect(masked).not.toContain("abcd1234");
    expect(masked).toContain("••••••qas");
    expect(masked).toContain("••••••234");

    expect(formatAgeShort(null)).toBe("—");
    expect(formatAgeShort(42)).toBe("42s");
    expect(formatAgeShort(125)).toBe("2m 5s");
    expect(formatAgeShort(3720)).toBe("1h 2m");

    expect(getQueueErrorTip("SERVER_BUSY_PAGE")).toContain("server busy");
    expect(getQueueErrorTip("TRUNCATED_HTML")).toContain("cut off");
    expect(getQueueErrorTip("MISSING_ROLL_NUMBER")).toContain("Roll number");
    expect(getQueueErrorTip("MISSING_SECTIONS")).toContain("sections");
    expect(getQueueErrorTip("INCOMPLETE_QUESTION_COUNT")).toContain(
      "question count",
    );
    expect(getQueueErrorTip("UNKNOWN_CODE")).toBeNull();
  });
});
