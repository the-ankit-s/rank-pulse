import { describe, expect, test } from "bun:test";
import {
  CANDIDATE_STATUS_FILTERS,
  candidateExplorerFilterSchema,
  type FetchJobPartState,
} from "@repo/shared";
import { buildSafePartSummary, toJobRow } from "../queue/fetch-queue-admin";

describe("Admin dashboard progressive fetch alignment", () => {
  test("buildSafePartSummary sorts by index and strips raw URLs, storage keys, and hashes", () => {
    const partStates: Record<string, FetchJobPartState> = {
      "part-2": {
        url: "https://ssc.gov.in/secret?enckey=supersecret2",
        index: 2,
        storageKey: "captures/2026/job-1/part-2.enc",
        sha256: "abc222",
        sections: ["Quantitative Aptitude"],
        questionCount: 50,
        hasMetadata: false,
        fetchedAt: "2026-12-27T12:00:05.000Z",
      },
      "part-0": {
        url: "https://ssc.gov.in/secret?enckey=supersecret0",
        index: 0,
        storageKey: "captures/2026/job-1/part-0.enc",
        sha256: "abc000",
        sections: ["General Intelligence"],
        questionCount: 50,
        hasMetadata: true,
        fetchedAt: "2026-12-27T12:00:01.000Z",
      },
    };

    const summary = buildSafePartSummary(partStates);
    expect(summary).toHaveLength(2);
    expect(summary[0]?.index).toBe(0);
    expect(summary[1]?.index).toBe(2);

    for (const item of summary) {
      expect("url" in item).toBe(false);
      expect("storageKey" in item).toBe(false);
      expect("sha256" in item).toBe(false);
      expect(typeof item.questionCount).toBe("number");
      expect(typeof item.hasMetadata).toBe("boolean");
    }
    expect(summary[0]?.hasMetadata).toBe(true);
    expect(summary[1]?.hasMetadata).toBe(false);
  });

  test("toJobRow sets awaitingMetadata only when multi-part non-completed job lacks primarySubmissionId", () => {
    const base = {
      id: "11111111-1111-4111-8111-111111111111",
      examCycleId: "22222222-2222-4222-8222-222222222222",
      examCycleName: "SSC CPO 2026",
      canonicalUrl: "http://localhost:4010/ViewCandResponse3.aspx?enckey=abc",
      targetHost: "localhost:4010",
      attemptCount: 1,
      requeueRound: 0,
      nextRunAt: new Date("2026-12-27T12:00:00.000Z"),
      lockedAt: new Date("2026-12-27T12:00:00.000Z"),
      workerId: "w-1",
      lastError: null,
      lastErrorCode: null,
      rawHtmlSha256: null,
      createdAt: new Date("2026-12-27T11:59:00.000Z"),
      updatedAt: new Date("2026-12-27T12:00:00.000Z"),
      completedAt: null,
      waiterCount: 1,
    };

    const nowMs = new Date("2026-12-27T12:00:10.000Z").getTime();

    const waiting = toJobRow(
      {
        ...base,
        status: "FETCHING",
        loadedParts: 1,
        totalParts: 4,
        primarySubmissionId: null,
      },
      nowMs,
      120_000,
    );
    expect(waiting.awaitingMetadata).toBe(true);

    const published = toJobRow(
      {
        ...base,
        status: "FETCHING",
        loadedParts: 2,
        totalParts: 4,
        primarySubmissionId: "33333333-3333-4333-8333-333333333333",
      },
      nowMs,
      120_000,
    );
    expect(published.awaitingMetadata).toBe(false);

    const completed = toJobRow(
      {
        ...base,
        status: "COMPLETED",
        loadedParts: 4,
        totalParts: 4,
        primarySubmissionId: null,
      },
      nowMs,
      120_000,
    );
    expect(completed.awaitingMetadata).toBe(false);
  });

  test("candidate explorer filter accepts PARTIAL status", () => {
    expect(CANDIDATE_STATUS_FILTERS).toContain("PARTIAL");
    const parsed = candidateExplorerFilterSchema.safeParse({
      examCycleId: "22222222-2222-4222-8222-222222222222",
      status: "PARTIAL",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.status).toBe("PARTIAL");
    }
  });
});
