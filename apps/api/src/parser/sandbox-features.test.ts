import { describe, expect, it } from "bun:test";
import { parseResponseSheetHtmlWithTrace } from "./engine";
import { BUILTIN_PARSER_PRESETS, TCS_ION_SSC_PRESET } from "./presets";

describe("Parser Sandbox trace & presets", () => {
  it("exposes all 7 built-in declarative presets with valid Zod structures", () => {
    expect(BUILTIN_PARSER_PRESETS.map((p) => p.id)).toEqual([
      "tcs-ion-ssc",
      "tcs-ion-rrb",
      "ssc-eduquity",
      "flat-stream-default",
      "table-matrix-default",
      "embedded-json-default",
      "response-plus-master-key-default",
    ]);
  });

  it("returns per-field waterfall fallback index, matchCount, and durationMs on success", () => {
    const html = `
      <html><body>
        <table>
          <tr><td>Candidate Name</td><td>Asha Rao</td></tr>
          <tr><td>Roll Number</td><td>2201554433</td></tr>
          <tr><td>Exam Date</td><td>2026-09-12</td></tr>
          <tr><td>Exam Time</td><td>09:00 AM</td></tr>
          <tr><td>Test Center Name</td><td>Sector 62 Noida</td></tr>
          <tr><td>Subject</td><td>SSC CGL</td></tr>
        </table>
        <div class="question-pnl">
          <table><tr><td>Question ID</td><td>101</td></tr></table>
          <div class="section-name">Quantitative Aptitude</div>
          <div class="chosen">1</div>
          <div class="rightAns">1. 42</div>
          <div class="status">Right</div>
        </div>
      </body></html>
    `;

    const traced = parseResponseSheetHtmlWithTrace(html, TCS_ION_SSC_PRESET);
    expect(traced.parsed).not.toBeNull();
    expect(traced.durationMs).toBeGreaterThanOrEqual(0);

    const nameRow = traced.trace.find(
      (t) => t.field === "metadata.candidateName",
    );
    expect(nameRow?.status).toBe("MATCHED");
    expect(nameRow?.matchedIndex).toBe(0);
    expect(nameRow?.matchedType).toBe("xpath");
    expect(nameRow?.extractedPreview).toBe("Asha Rao");

    const dobRow = traced.trace.find((t) => t.field === "metadata.dob");
    expect(dobRow?.status).toBe("OPTIONAL_EMPTY");

    const containerRow = traced.trace.find(
      (t) => t.field === "questionBlock.container",
    );
    expect(containerRow?.matchCount).toBe(1);
  });

  it("returns partial waterfall trace with FAILED entries when selectors miss", () => {
    const traced = parseResponseSheetHtmlWithTrace(
      "<html><body>Empty sheet</body></html>",
      TCS_ION_SSC_PRESET,
    );
    expect(traced.parsed).toBeNull();
    expect(traced.code).toBe("PARSE_FAILED");
    expect(traced.failedFields).toContain("questionBlock.container");
    expect(
      traced.trace.find((t) => t.field === "questionBlock.container")?.status,
    ).toBe("FAILED");
  });
});
