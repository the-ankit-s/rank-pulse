import { describe, expect, it } from "bun:test";
import type { ParserProfileConfig } from "@repo/shared";
import { fetchResponseSheetSafely } from "../../ingestion/fetch/fetcher";
import { SsrfBlockedError } from "../../ingestion/fetch/ssrf";
import { parseResponseSheetHtml } from "../core/multi-part";
import { ParseFailureError } from "../errors";
import {
  clearCycleContextOverrides,
  getActiveExamCycleContext,
  invalidateParserProfileCache,
  registerCycleContextForTesting,
} from "../profile-cache";
import {
  assertSafeRegexPattern,
  UnsafeRegexError,
} from "../selectors/safe-regex";
import { generateDomSkeleton } from "../skeleton";
import { applyFieldTransforms } from "../transforms/field-transforms";
import { applyHtmlPreTransforms } from "../transforms/html-pre-transforms";
import { validateSectionCounts } from "../validate";

const BASE_PROFILE_V1: ParserProfileConfig = {
  schemaVersion: 1,
  strategyType: "nested_block",
  fetch: {
    allowedHosts: ["ssc.digialm.com"],
    timeoutMs: 10_000,
    allowedHeaders: {},
    encoding: "utf-8",
    retryCount: 0,
  },
  preTransforms: [],
  skipUnknownSections: false,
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
      transforms: [],
    },
    rollNumber: {
      selectors: [
        { type: "css", expr: ".roll-no" },
        { type: "xpath", expr: "//tr[contains(.,'Roll Number')]/td[2]" },
      ],
      regexGroup: 1,
      transforms: [],
    },
    dob: {
      selectors: [{ type: "xpath", expr: "//td[@data-field='dob']" }],
      regexGroup: 1,
      transforms: [],
    },
    examDate: {
      selectors: [{ type: "css", expr: ".exam-date" }],
      regexGroup: 1,
      transforms: [],
    },
    examTime: {
      selectors: [{ type: "css", expr: ".exam-time" }],
      regexGroup: 1,
      transforms: [],
    },
    venue: {
      selectors: [{ type: "css", expr: ".venue" }],
      regexGroup: 1,
      transforms: [],
    },
    examSubject: {
      selectors: [{ type: "css", expr: ".exam-subject" }],
      regexGroup: 1,
      transforms: [],
    },
  },
  questionBlock: {
    container: {
      selectors: [{ type: "css", expr: ".question-pnl" }],
      regexGroup: 1,
      transforms: [],
    },
    questionId: {
      selectors: [{ type: "css", expr: ".qid" }],
      regex: "(\\d+)",
      regexGroup: 1,
      transforms: [],
    },
    section: {
      selectors: [{ type: "css", expr: ".section-name" }],
      regexGroup: 1,
      transforms: [],
    },
    chosenOption: {
      selectors: [{ type: "css", expr: ".chosen" }],
      regexGroup: 1,
      transforms: [],
    },
    officialKey: {
      selectors: [{ type: "css", expr: ".official-key" }],
      regexGroup: 1,
      transforms: [],
    },
    optionTexts: {
      selectors: [{ type: "css", expr: "li.opt" }],
      regexGroup: 1,
      transforms: [],
    },
    statusToken: {
      selectors: [{ type: "css", expr: ".status" }],
      regexGroup: 1,
      transforms: [],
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

  it("supports declarative preTransforms, field transforms, and skipUnknownSections", () => {
    const htmlWithNoise = SAMPLE_HTML_A.replace(
      `<div class="qid">Q.ID: 9001</div>`,
      `<!-- comment --><script>alert(1)</script><style>.x{}</style><span style="display: none">HIDDEN_VALUE</span><div class="qid">Q.ID: 9001</div>`,
    )
      .replace("2201099887", "  2201 099 887  ")
      .replace(
        `</body>`,
        `<div class="question-pnl"><div class="qid">9999</div><div class="section-name">Mock Practice Section</div><div class="chosen">1</div><div class="official-key">1</div><div class="status">Right</div></div></body>`,
      );

    const cleaned = applyHtmlPreTransforms(htmlWithNoise, [
      "strip_comments",
      "strip_scripts",
      "strip_styles",
      "strip_hidden",
    ]);
    expect(cleaned).not.toContain("HIDDEN_VALUE");
    expect(cleaned).not.toContain("alert(1)");
    expect(cleaned).not.toContain("<!-- comment -->");

    expect(applyFieldTransforms("  Abc 12-34  ", ["trim", "digits_only"])).toBe(
      "1234",
    );
    expect(
      applyFieldTransforms("e\u0301cole", ["normalize_unicode", "upper"]),
    ).toBe("\u00c9COLE");

    const profileWithUpgrades: ParserProfileConfig = {
      ...BASE_PROFILE_V1,
      preTransforms: ["strip_comments", "strip_scripts", "strip_hidden"],
      skipUnknownSections: true,
      metadata: {
        ...BASE_PROFILE_V1.metadata,
        rollNumber: {
          ...BASE_PROFILE_V1.metadata.rollNumber,
          transforms: ["trim", "remove_spaces", "digits_only"],
        },
      },
      expectedSectionCounts: {
        "Subject-1": 25,
        "Subject-2": 1,
      },
    };

    const parsed = parseResponseSheetHtml(htmlWithNoise, profileWithUpgrades);
    expect(parsed.metadata.rollNumber).toBe("2201099887");
    // Unknown section block 9999 was skipped
    expect(parsed.questions).toHaveLength(5);
    expect(parsed.warnings?.some((w) => w.type === "count_mismatch")).toBe(
      true,
    );
    expect(parsed.warnings?.some((w) => w.type === "extra_section")).toBe(true);

    const missingIssues = validateSectionCounts(parsed.questions.slice(0, 1), {
      "Subject-1": 1,
      "Subject-4": 25,
    });
    expect(missingIssues.some((w) => w.type === "missing_section")).toBe(true);
  });

  it("generates a text-free DOM skeleton collapsing repeated siblings", () => {
    const html = `
      <html><body>
        <table id="resp">
          <tr class="q"><td>Priya Sharma</td></tr>
          <tr class="q"><td>2201099887</td></tr>
          <tr class="q"><td>Secret Text</td></tr>
          <tr class="q"><td>More Text</td></tr>
        </table>
      </body></html>
    `;
    const { skeleton, lineCount } = generateDomSkeleton(html, {
      collapseRepeats: true,
    });
    expect(skeleton).toContain("<table#resp>");
    expect(skeleton).toContain("×3 more <tr>");
    expect(skeleton).not.toContain("Priya Sharma");
    expect(skeleton).not.toContain("2201099887");
    expect(lineCount).toBeGreaterThan(2);
  });

  it("blocks .internal hosts & non-standard ports and retries transient 5xx responses", async () => {
    await expect(
      fetchResponseSheetSafely({
        url: "https://metadata.google.internal/computeMetadata/v1/",
        allowedHosts: ["metadata.google.internal"],
        dnsResolver: async () => ["93.184.216.34"],
      }),
    ).rejects.toThrow(SsrfBlockedError);

    await expect(
      fetchResponseSheetSafely({
        url: "https://ssc.digialm.com:8443/sheet.html",
        allowedHosts: ["ssc.digialm.com"],
        dnsResolver: async () => ["93.184.216.34"],
      }),
    ).rejects.toMatchObject({ code: "DISALLOWED_PORT" });

    let calls = 0;
    const fetched = await fetchResponseSheetSafely({
      url: "https://ssc.digialm.com/sheet.html",
      allowedHosts: ["ssc.digialm.com"],
      retryCount: 1,
      encoding: "utf-8",
      dnsResolver: async () => ["93.184.216.34"],
      fetchImpl: (async () => {
        calls += 1;
        if (calls === 1) {
          return new Response("Temporary Error", { status: 503 });
        }
        return new Response("<html><body>ok-after-retry</body></html>", {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        });
      }) as unknown as typeof globalThis.fetch,
    });
    expect(calls).toBe(2);
    expect(fetched.html).toContain("ok-after-retry");
  });
});
