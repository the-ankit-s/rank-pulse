import { describe, expect, it } from "bun:test";
import {
  candidateBulkActionSchema,
  candidateExplorerQuerySchema,
  candidateProfileUpdateSchema,
  candidateQuarantineToggleSchema,
} from "@repo/shared";
import {
  decodeExplorerCursor,
  encodeExplorerCursor,
  escapeCsvCell,
} from "../admin/candidates";

describe("Candidate Explorer cursor encoding & validation", () => {
  const validId = "00000000-0000-4000-8000-000000000777";

  it("round-trips composite cursor payloads including nullable sort values", () => {
    const encoded = encodeExplorerCursor({
      sort: "normalized_desc",
      v: null,
      id: validId,
    });
    expect(decodeExplorerCursor(encoded, "normalized_desc")).toEqual({
      sort: "normalized_desc",
      v: null,
      id: validId,
    });

    const encodedScore = encodeExplorerCursor({
      sort: "raw_desc",
      v: "152.50000",
      id: validId,
    });
    expect(decodeExplorerCursor(encodedScore, "raw_desc")).toEqual({
      sort: "raw_desc",
      v: "152.50000",
      id: validId,
    });
  });

  it("rejects tampered, invalid-UUID, or mismatched-sort cursors", () => {
    const encoded = encodeExplorerCursor({
      sort: "raw_desc",
      v: "100.00000",
      id: validId,
    });
    expect(decodeExplorerCursor(encoded, "raw_asc")).toBeNull();
    expect(decodeExplorerCursor("not-valid-base64-json", "newest")).toBeNull();
    const badId = encodeExplorerCursor({
      sort: "newest",
      v: "2026-12-25T00:00:00.000000Z",
      id: "not-a-uuid",
    });
    expect(decodeExplorerCursor(badId, "newest")).toBeNull();
  });
});

describe("CSV export formula injection protection", () => {
  it("escapes quotes, commas, newlines, and spreadsheet formula prefixes", () => {
    expect(escapeCsvCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(escapeCsvCell("+919876543210")).toBe("'+919876543210");
    expect(escapeCsvCell("-10.5")).toBe("'-10.5");
    expect(escapeCsvCell("@cmd")).toBe("'@cmd");
    expect(escapeCsvCell('Aardvark, "B"')).toBe('"Aardvark, ""B"""');
    expect(escapeCsvCell(null)).toBe("");
    expect(escapeCsvCell("Normal Name")).toBe("Normal Name");
  });
});

describe("Candidate Explorer Zod schemas", () => {
  const cycleId = "00000000-0000-4000-8000-000000000102";
  const subId = "00000000-0000-4000-8000-000000000888";

  it("parses faceted explorer queries and coerces hasFinalDiff/limit", () => {
    const parsed = candidateExplorerQuerySchema.safeParse({
      examCycleId: cycleId,
      q: "ANKIT",
      status: "ACTIVE",
      sourceType: "HTML_UPLOAD",
      minRawScore: "40.5",
      maxRawScore: "180.00000",
      hasFinalDiff: "true",
      sort: "normalized_desc",
      limit: "25",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.hasFinalDiff).toBe(true);
      expect(parsed.data.limit).toBe(25);
      expect(parsed.data.sort).toBe("normalized_desc");
    }
  });

  it("validates bulk actions for both explicit IDs and verified filter scope", () => {
    expect(
      candidateBulkActionSchema.safeParse({
        scope: "ids",
        action: "QUARANTINE",
        ids: [subId],
        reason: "Edited HTML detected",
      }).success,
    ).toBe(true);

    expect(
      candidateBulkActionSchema.safeParse({
        scope: "filter",
        action: "RESCORE",
        filter: { examCycleId: cycleId, status: "ACTIVE" },
        expectedCount: 120,
        reason: "Updated shift marking scheme",
      }).success,
    ).toBe(true);

    expect(
      candidateBulkActionSchema.safeParse({
        scope: "filter",
        action: "RESTORE",
        filter: { examCycleId: cycleId },
        expectedCount: 501,
        reason: "Too many rows",
      }).success,
    ).toBe(false);
  });

  it("requires audit reason on profile updates and quarantine toggles", () => {
    expect(
      candidateProfileUpdateSchema.safeParse({
        verticalCategory: "OBC",
        reason: "",
      }).success,
    ).toBe(false);
    expect(
      candidateQuarantineToggleSchema.safeParse({
        action: "RESTORE",
        reason: "Verified original sheet",
      }).success,
    ).toBe(true);
  });
});
