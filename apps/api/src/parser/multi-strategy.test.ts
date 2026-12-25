import { describe, expect, it } from "bun:test";
import {
  EMBEDDED_JSON_PRESET,
  FLAT_STREAM_PRESET,
  RESPONSE_PLUS_MASTER_KEY_PRESET,
  TABLE_MATRIX_PRESET,
  TCS_ION_SSC_PRESET,
} from "./presets";
import { routeAndParseWithVariants } from "./router";
import { readSafeDotPath } from "./strategies/embedded-json";
import { dispatchParseStrategy } from "./strategies/registry";

const META_TABLE = `
  <table>
    <tr><td>Candidate Name</td><td>Meera Iyer</td></tr>
    <tr><td>Roll Number</td><td>2201778899</td></tr>
    <tr><td>Date of Birth</td><td data-field="dob">2000-02-18</td></tr>
    <tr><td>Exam Date</td><td>2026-09-14</td></tr>
    <tr><td>Exam Time</td><td>09:00 AM</td></tr>
    <tr><td>Test Center Name</td><td>Chennai Tech Hub</td></tr>
    <tr><td>Subject</td><td>SSC Multi-Strategy</td></tr>
  </table>
`;

describe("Multi-strategy parser engine & fingerprint router", () => {
  it("parses flat_stream sheets via sectionStart and questionStart boundaries", () => {
    const html = `<html><body>${META_TABLE}
      <div class="sheet-stream">
        <h2 class="section">Quantitative Aptitude</h2>
        <h3 class="q">Q.1</h3>
        <div class="opt">A. 10</div>
        <div class="opt">B. 20</div>
        <div class="chosen">1</div>
        <div class="key">1</div>
        <div class="status">Right</div>
        <h2 class="section">English Comprehension</h2>
        <h3 class="q">Q.2</h3>
        <div class="chosen">2</div>
        <div class="key">1</div>
        <div class="status">Wrong</div>
      </div>
    </body></html>`;

    const parsed = dispatchParseStrategy(html, FLAT_STREAM_PRESET);
    expect(parsed.strategyType).toBe("flat_stream");
    expect(parsed.metadata.candidateName).toBe("Meera Iyer");
    expect(parsed.questions).toHaveLength(2);
    expect(parsed.questions[0]?.normalizedSubject).toBe("Subject-3");
    expect(parsed.questions[0]?.status).toBe("RIGHT");
    expect(parsed.questions[1]?.normalizedSubject).toBe("Subject-4");
    expect(parsed.questions[1]?.status).toBe("WRONG");
  });

  it("parses table_matrix sheets via header aliases", () => {
    const html = `<html><body>${META_TABLE}
      <table class="response-matrix">
        <thead><tr><th>QID</th><th>Subject</th><th>Selected</th><th>Answer Key</th><th>Status</th></tr></thead>
        <tbody>
          <tr><td>501</td><td>General Awareness</td><td>1</td><td>1</td><td>Right</td></tr>
          <tr><td>502</td><td>General Intelligence</td><td>--</td><td>2</td><td>Not Attempted</td></tr>
        </tbody>
      </table>
    </body></html>`;

    const parsed = dispatchParseStrategy(html, TABLE_MATRIX_PRESET);
    expect(parsed.strategyType).toBe("table_matrix");
    expect(parsed.questions).toHaveLength(2);
    expect(parsed.questions[0]?.questionId).toBe("501");
    expect(parsed.questions[0]?.normalizedSubject).toBe("Subject-2");
    expect(parsed.questions[0]?.status).toBe("RIGHT");
    expect(parsed.questions[1]?.status).toBe("UNATTEMPTED");
  });

  it("parses embedded_json safely with pure JSON.parse and blocks prototype pollution", () => {
    expect(() => readSafeDotPath({}, "__proto__.polluted")).toThrow();
    expect(() => readSafeDotPath({}, "constructor.prototype")).toThrow();

    const payload = {
      props: {
        pageProps: {
          sheet: {
            candidate: {
              name: "Meera Iyer",
              rollNumber: "2201778899",
              dob: "2000-02-18",
            },
            exam: {
              date: "2026-09-14",
              time: "09:00 AM",
              venue: "Chennai Tech Hub",
              subject: "SSC Embedded",
            },
            questions: [
              {
                id: "9001",
                section: "Quantitative Aptitude",
                chosen: "2",
                key: "2",
                status: "Right",
                options: ["10", "20", "30", "40"],
              },
            ],
          },
        },
      },
    };
    const html = `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(payload)}</script></body></html>`;

    const parsed = dispatchParseStrategy(html, EMBEDDED_JSON_PRESET);
    expect(parsed.strategyType).toBe("embedded_json");
    expect(parsed.metadata.rollNumber).toBe("2201778899");
    expect(parsed.questions).toHaveLength(1);
    expect(parsed.questions[0]?.status).toBe("RIGHT");
    expect(parsed.questions[0]?.options).toHaveLength(4);
  });

  it("parses response_plus_master_key sheets and joins against shift master key", () => {
    const html = `<html><body>${META_TABLE}
      <div class="omr-row"><span class="qid">11</span><span class="sec">General Awareness</span><span class="chosen">2</span></div>
      <div class="omr-row"><span class="qid">12</span><span class="sec">General Awareness</span><span class="chosen">1</span></div>
      <div class="omr-row"><span class="qid">13</span><span class="sec">General Awareness</span><span class="chosen">4</span></div>
    </body></html>`;

    const masterKeyFlat = new Map([
      [
        "11",
        { questionId: "11", officialKey: "2", transition: "RIGHT" as const },
      ],
      [
        "12",
        { questionId: "12", officialKey: "3", transition: "RIGHT" as const },
      ],
      [
        "13",
        { questionId: "13", officialKey: "4", transition: "BONUS" as const },
      ],
    ]);

    const parsed = dispatchParseStrategy(
      html,
      RESPONSE_PLUS_MASTER_KEY_PRESET,
      {
        masterKeyFlat,
      },
    );
    expect(parsed.strategyType).toBe("response_plus_master_key");
    expect(parsed.questions.map((q) => q.status)).toEqual([
      "RIGHT",
      "WRONG",
      "BONUS",
    ]);
  });

  it("routes by fingerprint score, disqualifies forbiddenSelectors, and falls back on invariant failure", () => {
    const html = `<html><body>${META_TABLE}
      <table class="response-matrix">
        <thead><tr><th>QID</th><th>Subject</th><th>Selected</th><th>Answer Key</th><th>Status</th></tr></thead>
        <tbody>
          <tr><td>1</td><td>General Awareness</td><td>1</td><td>1</td><td>Right</td></tr>
          <tr><td>2</td><td>General Awareness</td><td>2</td><td>2</td><td>Right</td></tr>
        </tbody>
      </table>
    </body></html>`;

    const routed = routeAndParseWithVariants({
      html,
      sourceUrl: "https://example.org/sheet.html",
      variants: [
        {
          variantId: "v-disq",
          profileId: "p-disq",
          version: 1,
          variantKey: "forbidden-variant",
          label: "Forbidden",
          strategyType: "nested_block",
          priority: 1,
          enabled: true,
          fingerprint: {
            hostPatterns: [],
            requiredSelectors: [],
            forbiddenSelectors: [
              { type: "css", expr: "table.response-matrix" },
            ],
            textMarkers: [],
          },
          profile: TCS_ION_SSC_PRESET,
        },
        {
          variantId: "v-fail-minq",
          profileId: "p-fail-minq",
          version: 1,
          variantKey: "strict-matrix",
          label: "Strict Matrix (min 50 Qs)",
          strategyType: "table_matrix",
          priority: 10,
          enabled: true,
          fingerprint: {
            hostPatterns: [],
            requiredSelectors: [{ type: "css", expr: "table.response-matrix" }],
            forbiddenSelectors: [],
            textMarkers: ["QID"],
            minQuestionCount: 50,
          },
          profile: TABLE_MATRIX_PRESET,
        },
        {
          variantId: "v-winner",
          profileId: "p-winner",
          version: 2,
          variantKey: "fallback-matrix",
          label: "Fallback Matrix",
          strategyType: "table_matrix",
          priority: 20,
          enabled: true,
          fingerprint: {
            hostPatterns: [],
            requiredSelectors: [{ type: "css", expr: "table.response-matrix" }],
            forbiddenSelectors: [],
            textMarkers: ["QID"],
            minQuestionCount: 1,
          },
          profile: TABLE_MATRIX_PRESET,
        },
      ],
    });

    expect(routed.winner?.variantKey).toBe("fallback-matrix");
    expect(routed.parsed?.questions).toHaveLength(2);
    expect(routed.parsed?.strategyType).toBe("table_matrix");

    const disqDiag = routed.diagnostics.find(
      (d) => d.variantKey === "forbidden-variant",
    );
    expect(disqDiag?.fingerprintScore).toBeNull();
    expect(disqDiag?.disqualifiedReason).toContain("forbidden");

    const failDiag = routed.diagnostics.find(
      (d) => d.variantKey === "strict-matrix",
    );
    expect(failDiag?.attempted).toBe(true);
    expect(failDiag?.succeeded).toBe(false);
    expect(failDiag?.error).toContain("minQuestionCount");
  });
});
