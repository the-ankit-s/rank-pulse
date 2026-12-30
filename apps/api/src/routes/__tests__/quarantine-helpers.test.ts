import { describe, expect, it } from "bun:test";
import {
  quarantineBulkActionSchema,
  quarantineReviewSchema,
  stripUntrustedHtmlForPreview,
} from "@repo/shared";
import {
  DECISION_REASON_LABELS,
  formatDecisionNote,
} from "../../ingestion/scoring/retry-parse";

describe("Quarantine HTML preview sanitizer", () => {
  it("strips scripts, iframes, objects, embeds, forms, event handlers, and dangerous URIs", () => {
    const dirty = `<!doctype html><html><head>
      <base href="https://evil.example/">
      <meta http-equiv="refresh" content="0;url=https://evil.example">
      <link rel="import" href="https://evil.example/x.html">
      <script>alert("xss")</script>
    </head><body onload="steal()">
      <table class="sheet"><tr><td onclick="evil()">Roll No.</td><td>226130049110</td></tr></table>
      <a href="javascript:alert(1)">Bad</a>
      <a href="data:text/html,<script>alert(1)</script>">DataXSS</a>
      <img src="x" onerror="alert(2)">
      <iframe src="https://evil.example" srcdoc="<script>x</script>"></iframe>
      <object data="x.swf"></object>
      <embed src="x.swf">
      <form action="https://evil.example"><button formaction="vbscript:msgbox(1)">Submit</button></form>
      <noscript><img src="track"></noscript>
    </body></html>`;

    const clean = stripUntrustedHtmlForPreview(dirty);
    expect(clean.toLowerCase()).not.toContain("<script");
    expect(clean.toLowerCase()).not.toContain("<iframe");
    expect(clean.toLowerCase()).not.toContain("<object");
    expect(clean.toLowerCase()).not.toContain("<embed");
    expect(clean.toLowerCase()).not.toContain("<base");
    expect(clean.toLowerCase()).not.toContain("<form");
    expect(clean.toLowerCase()).not.toContain("<noscript");
    expect(clean.toLowerCase()).not.toContain("http-equiv");
    expect(clean.toLowerCase()).not.toContain("onload=");
    expect(clean.toLowerCase()).not.toContain("onclick=");
    expect(clean.toLowerCase()).not.toContain("onerror=");
    expect(clean.toLowerCase()).not.toContain("srcdoc=");
    expect(clean.toLowerCase()).not.toContain("javascript:");
    expect(clean.toLowerCase()).not.toContain("vbscript:");
    expect(clean.toLowerCase()).not.toContain("data:text/html");
    // Preserves legitimate response-sheet markup and student data for visual review
    expect(clean).toContain('<table class="sheet">');
    expect(clean).toContain("226130049110");
  });
});

describe("Quarantine review & bulk action schemas", () => {
  const validId = "00000000-0000-4000-8000-000000000901";

  it("remains backward compatible with legacy status + resolutionNote payloads", () => {
    const parsed = quarantineReviewSchema.safeParse({
      status: "APPROVED",
      resolutionNote: "Verified manually",
    });
    expect(parsed.success).toBe(true);
  });

  it("accepts structured action + decisionReason without redundant resolutionNote", () => {
    const parsed = quarantineReviewSchema.safeParse({
      action: "DISMISS",
      decisionReason: { code: "PORTAL_LOGIN_ERROR_PAGE" },
    });
    expect(parsed.success).toBe(true);
  });

  it("accepts DISMISSED and ESCALATED statuses and duplicateResolution", () => {
    expect(
      quarantineReviewSchema.safeParse({
        status: "DISMISSED",
        decisionReason: {
          code: "WRONG_FILE_UPLOADED",
          note: "Uploaded admit card",
        },
      }).success,
    ).toBe(true);
    expect(
      quarantineReviewSchema.safeParse({
        status: "ESCALATED",
        decisionReason: { code: "ESCALATED_ENGINEERING" },
      }).success,
    ).toBe(true);
    expect(
      quarantineReviewSchema.safeParse({
        duplicateResolution: "REPLACE_WITH_NEW",
      }).success,
    ).toBe(true);
  });

  it("rejects empty review payloads or missing note/reason", () => {
    expect(quarantineReviewSchema.safeParse({}).success).toBe(false);
    expect(
      quarantineReviewSchema.safeParse({ action: "DISMISS" }).success,
    ).toBe(false);
  });

  it("enforces bulk action UUID bounds and allowed action enum", () => {
    expect(
      quarantineBulkActionSchema.safeParse({
        ids: [],
        action: "DISMISS",
      }).success,
    ).toBe(false);
    expect(
      quarantineBulkActionSchema.safeParse({
        ids: [validId],
        action: "APPROVE",
      }).success,
    ).toBe(false);
    expect(
      quarantineBulkActionSchema.safeParse({
        ids: [validId],
        action: "RETRY_PARSE",
      }).success,
    ).toBe(true);
    expect(
      quarantineBulkActionSchema.safeParse({
        ids: Array.from({ length: 51 }, () => validId),
        action: "DISMISS",
      }).success,
    ).toBe(false);
  });

  it("formats readable audit decision notes", () => {
    expect(formatDecisionNote("PORTAL_LOGIN_ERROR_PAGE")).toBe(
      DECISION_REASON_LABELS.PORTAL_LOGIN_ERROR_PAGE,
    );
    expect(
      formatDecisionNote("WRONG_FILE_UPLOADED", "Uploaded hall ticket instead"),
    ).toBe("Wrong file uploaded: Uploaded hall ticket instead");
  });
});
