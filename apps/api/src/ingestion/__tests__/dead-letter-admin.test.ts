import { describe, expect, it } from "bun:test";
import {
  dlqBulkReplaySchema,
  dlqDiscardInputSchema,
  dlqJobsQuerySchema,
} from "@repo/shared";
import { classifyDlqFailureCategory } from "../queue/dead-letter-admin";

describe("DLQ contracts & failure classification", () => {
  it("classifies terminal error codes accurately", () => {
    expect(
      classifyDlqFailureCategory({
        nonTransient: true,
        errorCode: "ADMIN_CANCELLED",
      }),
    ).toBe("ADMIN_CANCELLED");
    expect(
      classifyDlqFailureCategory({
        nonTransient: true,
        errorCode: "SSRF_PRIVATE_IP",
      }),
    ).toBe("NON_TRANSIENT_SSRF");
    expect(
      classifyDlqFailureCategory({
        nonTransient: false,
        errorCode: "INCOMPLETE_SHEET_COUNT",
      }),
    ).toBe("PARSE_INVARIANT");
    expect(
      classifyDlqFailureCategory({
        nonTransient: false,
        errorCode: "UPSTREAM_503",
      }),
    ).toBe("MAX_RETRIES_EXHAUSTED");
    expect(
      classifyDlqFailureCategory({
        nonTransient: true,
        errorCode: "UNKNOWN_FATAL",
      }),
    ).toBe("UNEXPECTED_WORKER_ERROR");
  });

  it("enforces required reason on discard and caps bulk replay at 200", () => {
    expect(dlqDiscardInputSchema.safeParse({ reason: "" }).success).toBe(false);
    expect(dlqDiscardInputSchema.safeParse({ reason: "ab" }).success).toBe(
      false,
    );
    expect(
      dlqDiscardInputSchema.safeParse({ reason: "Duplicate dead SSC URL" })
        .success,
    ).toBe(true);

    const tooMany = Array.from({ length: 201 }, () => crypto.randomUUID());
    expect(dlqBulkReplaySchema.safeParse({ dlqIds: tooMany }).success).toBe(
      false,
    );
    expect(
      dlqJobsQuerySchema.parse({ status: "OPEN", limit: "25" }).limit,
    ).toBe(25);
  });
});
