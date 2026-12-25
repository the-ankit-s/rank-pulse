import { describe, expect, it } from "bun:test";
import type { ParserProfileConfig } from "@repo/shared";
import { ParseFailureError, parseResponseSheetHtml } from "./engine";
import {
  clearCycleContextOverrides,
  getActiveExamCycleContext,
  invalidateParserProfileCache,
  registerCycleContextForTesting,
} from "./profile-cache";
import { assertSafeRegexPattern, UnsafeRegexError } from "./safe-regex";

const BASE_PROFILE_V1: ParserProfileConfig = {
  schemaVersion: 1,
  fetch: {
    allowedHosts: ["ssc.digialm.com"],
    timeoutMs: 10_000,
    allowedHeaders: {},
  },
  metadata: {
    candidateName: {
      selectors: [
        { type: "css", expr: ".missing-primary-name" },
        {
          type: "xpath",
          expr: "//tr[contains(.,'Candidate Name')]/td[2]",
        },
      ],
      regexGroup: 1,
    },
    rollNumber: {
      selectors: [
        { type: "css", expr: ".roll-no" },
        { type: "xpath", expr: "//tr[contains(.,'Roll Number')]/td[2]" },
      ],
      regexGroup: 1,
    },
    dob: {
      selectors: [{ type: "xpath", expr: "//td[@data-field='dob']" }],
      regexGroup: 1,
    },
    examDate: {
      selectors: [{ type: "css", expr: ".exam-date" }],
      regexGroup: 1,
    },
    examTime: {
      selectors: [{ type: "css", expr: ".exam-time" }],
      regexGroup: 1,
    },
    venue: {
      selectors: [{ type: "css", expr: ".venue" }],
      regexGroup: 1,
    },
    examSubject: {
      selectors: [{ type: "css", expr: ".exam-subject" }],
      regexGroup: 1,
    },
  },
  questionBlock: {
    container: {
      selectors: [{ type: "css", expr: ".question-pnl" }],
      regexGroup: 1,
    },
    questionId: {
      selectors: [{ type: "css", expr: ".qid" }],
      regex: "(\\d+)",
      regexGroup: 1,
    },
    section: {
      selectors: [{ type: "css", expr: ".section-name" }],
      regexGroup: 1,
    },
    chosenOption: {
      selectors: [{ type: "css", expr: ".chosen" }],
      regexGroup: 1,
    },
    officialKey: {
      selectors: [{ type: "css", expr: ".official-key" }],
      regexGroup: 1,
    },
    optionTexts: {
      selectors: [{ type: "css", expr: "li.opt" }],
      regexGroup: 1,
    },
    statusToken: {
      selectors: [{ type: "css", expr: ".status" }],
      regexGroup: 1,
    },
  },
  tokenMap: {
    right: ["Right", "Correct"],
    wrong: ["Wrong", "Incorrect"],
    unattempted: ["--", "Not Attempted", "N/A"],
    bonus: ["Bonus", "All Correct"],
    dropped: ["Dropped", "Cancelled"],
  },
  sectionMap: {
    "General Intelligence": "Subject-1",
    "General Awareness": "Subject-2",
    "Quantitative Aptitude": "Subject-3",
    "English Comprehension": "Subject-4",
  },
  optionNormalizer: {
    trim: true,
    collapseWhitespace: true,
    stripPrefixRegex: "^(?:\\(?[A-D1-4][).:]\\s*)",
    caseFold: true,
  },
  integrity: {
    requiredMarkers: ["response-sheet-root"],
    checksumSelector: { type: "css", expr: "[data-checksum]" },
    rejectScriptTags: false,
  },
  expectedQuestionCount: 100,
};

const SAMPLE_HTML_A = `
<!doctype html>
<html>
<body>
  <div id="response-sheet-root" data-checksum="SHA256:abc123">
    <table>
      <tr><td>Candidate Name</td><td>Priya Sharma</td></tr>
      <tr><td>Roll Number</td><td>2201099887</td></tr>
      <tr><td>DOB</td><td data-field="dob">1999-05-14</td></tr>
    </table>
    <span class="exam-date">2026-09-12</span>
    <span class="exam-time">09:00 AM - 10:00 AM</span>
    <span class="venue">iON Digital Zone IDZ Sector 62 Noida</span>
    <span class="exam-subject">SSC CGL Tier 1</span>

    <div class="question-pnl">
      <div class="qid">Q.ID: 9001</div>
      <div class="section-name">General Intelligence and Reasoning</div>
      <ul class="opts">
        <li class="opt">A.   New   Delhi</li>
        <li class="opt">B. Mumbai</li>
        <li class="opt">C. Kolkata</li>
        <li class="opt">D. Chennai</li>
      </ul>
      <div class="chosen">1</div>
      <div class="official-key">1</div>
      <div class="status">Right</div>
    </div>

    <div class="question-pnl">
      <div class="qid">Q.ID: 9002</div>
      <div class="section-name">General Awareness</div>
      <ul class="opts">
        <li class="opt">1. Oxygen</li>
        <li class="opt">2. Nitrogen</li>
      </ul>
      <div class="chosen">2</div>
      <div class="official-key">1</div>
      <div class="status">Wrong</div>
    </div>

    <div class="question-pnl">
      <div class="qid">Q.ID: 9003</div>
      <div class="section-name">Quantitative Aptitude</div>
      <ul class="opts">
        <li class="opt">A) 42</li>
        <li class="opt">B) 48</li>
      </ul>
      <div class="chosen">--</div>
      <div class="official-key">2</div>
      <div class="status">Not Attempted</div>
    </div>

    <div class="question-pnl">
      <div class="qid">Q.ID: 9004</div>
      <div class="section-name">English Comprehension</div>
      <ul class="opts">
        <li class="opt">A. Ephemeral</li>
        <li class="opt">B. Eternal</li>
      </ul>
      <div class="chosen">1</div>
      <div class="official-key">Bonus</div>
      <div class="status">Bonus</div>
    </div>

    <div class="question-pnl">
      <div class="qid">Q.ID: 9005</div>
      <div class="section-name">English Comprehension</div>
      <ul class="opts">
        <li class="opt">A. Option X</li>
        <li class="opt">B. Option Y</li>
      </ul>
      <div class="chosen">1</div>
      <div class="official-key">Dropped</div>
      <div class="status">Dropped</div>
    </div>
  </div>
</body>
</html>
`;

describe("Declarative response-sheet parser engine", () => {
  it("preserves all 7 unstripped student metadata fields using CSS/XPath fallbacks", () => {
    const parsed = parseResponseSheetHtml(SAMPLE_HTML_A, BASE_PROFILE_V1);

    expect(parsed.metadata).toEqual({
      candidateName: "Priya Sharma",
      rollNumber: "2201099887",
      dob: "1999-05-14",
      examDate: "2026-09-12",
      examTime: "09:00 AM - 10:00 AM",
      venue: "iON Digital Zone IDZ Sector 62 Noida",
      examSubject: "SSC CGL Tier 1",
    });
    expect(parsed.questions).toHaveLength(5);
    expect(parsed.questions.map((q) => q.normalizedSubject)).toEqual([
      "Subject-1",
      "Subject-2",
      "Subject-3",
      "Subject-4",
      "Subject-4",
    ]);
    expect(parsed.questions.map((q) => q.status)).toEqual([
      "RIGHT",
      "WRONG",
      "UNATTEMPTED",
      "BONUS",
      "DROPPED",
    ]);
  });

  it("produces identical canonicalOptionKey for shuffled options with differing prefixes/whitespace", () => {
    const shuffledHtml = SAMPLE_HTML_A.replace(
      `<ul class="opts">
        <li class="opt">A.   New   Delhi</li>
        <li class="opt">B. Mumbai</li>
        <li class="opt">C. Kolkata</li>
        <li class="opt">D. Chennai</li>
      </ul>
      <div class="chosen">1</div>
      <div class="official-key">1</div>`,
      `<ul class="opts">
        <li class="opt">1. Chennai</li>
        <li class="opt">2. Kolkata</li>
        <li class="opt">3)  new delhi</li>
        <li class="opt">4. Mumbai</li>
      </ul>
      <div class="chosen">3</div>
      <div class="official-key">3</div>`,
    );

    const parsedA = parseResponseSheetHtml(SAMPLE_HTML_A, BASE_PROFILE_V1);
    const parsedB = parseResponseSheetHtml(shuffledHtml, BASE_PROFILE_V1);

    expect(parsedA.questions[0]?.chosenCanonicalOptionKey).toBeTruthy();
    expect(parsedA.questions[0]?.chosenCanonicalOptionKey).toBe(
      parsedB.questions[0]?.chosenCanonicalOptionKey,
    );
    expect(parsedA.questions[0]?.officialCanonicalOptionKey).toBe(
      parsedB.questions[0]?.officialCanonicalOptionKey,
    );
  });

  it("throws ParseFailureError listing missing metadata fields", () => {
    expect(() =>
      parseResponseSheetHtml(
        "<html><body>Empty</body></html>",
        BASE_PROFILE_V1,
      ),
    ).toThrow(ParseFailureError);
  });

  it("rejects ReDoS-prone regex patterns", () => {
    expect(() => assertSafeRegexPattern("(a+)+$")).toThrow(UnsafeRegexError);
    expect(() => assertSafeRegexPattern("([a-z]+)*")).toThrow(UnsafeRegexError);
    expect(() => assertSafeRegexPattern("(a)\\1")).toThrow(UnsafeRegexError);
    expect(() => assertSafeRegexPattern("(?=foo)bar")).toThrow(
      UnsafeRegexError,
    );
    expect(() => assertSafeRegexPattern("a".repeat(201))).toThrow(
      UnsafeRegexError,
    );
    expect(() => assertSafeRegexPattern("^Q\\.ID:\\s*(\\d+)$")).not.toThrow();
  });

  it("caches active parser profile in unstorage and refreshes after invalidation (v1 -> v2)", async () => {
    const cycleId = "00000000-0000-4000-8000-000000000101";
    const scheme = {
      rightMarks: "2.00000",
      wrongMarks: "0.50000",
      maxMarks: "200.00000",
      bonusPolicy: "INCLUDE_IN_TOTAL" as const,
    };

    try {
      registerCycleContextForTesting({
        examCycleId: cycleId,
        parserProfileId: "00000000-0000-4000-8000-000000000201",
        parserProfileVersion: 1,
        profile: BASE_PROFILE_V1,
        markingScheme: scheme,
        allowedHosts: ["ssc.digialm.com"],
        parseFailureThresholdPct: "2.00000",
      });

      const v1 = await getActiveExamCycleContext(cycleId);
      expect(v1?.parserProfileVersion).toBe(1);

      // Update override to v2 — cache still serves v1 until invalidated
      registerCycleContextForTesting({
        examCycleId: cycleId,
        parserProfileId: "00000000-0000-4000-8000-000000000202",
        parserProfileVersion: 2,
        profile: BASE_PROFILE_V1,
        markingScheme: scheme,
        allowedHosts: ["ssc.digialm.com"],
        parseFailureThresholdPct: "2.00000",
      });
      expect(
        (await getActiveExamCycleContext(cycleId))?.parserProfileVersion,
      ).toBe(1);

      await invalidateParserProfileCache(cycleId);
      expect(
        (await getActiveExamCycleContext(cycleId))?.parserProfileVersion,
      ).toBe(2);
    } finally {
      await invalidateParserProfileCache(cycleId);
      clearCycleContextOverrides();
    }
  });
});
