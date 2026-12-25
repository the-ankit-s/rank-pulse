import type { ParserProfileConfig } from "@repo/shared";

/**
 * Declarative parser profile for official SSC Eduquity (sscexams.cbexams.com)
 * response sheets (e.g., SSC CPO Tier 1 2026 PART-A..PART-D).
 *
 * - Keeps all 6 metadata fields present in Eduquity HTML unstripped (DOB is absent on Eduquity).
 * - Decodes RIGHT / WRONG / UNATTEMPTED from <td bgcolor="green|red|yellow|gray"> indicators.
 * - Matches option rows structurally (works on both 8-row PART-A/B/C and 7-row PART-D tables).
 * - Auto-follows sibling PART-A..PART-D links via SSRF-safe fetcher (100 Qs total).
 */
export const SSC_EDUQUITY_PROFILE_V1: ParserProfileConfig = {
  schemaVersion: 1,
  strategyType: "nested_block",
  fingerprint: {
    hostPatterns: ["sscexams.cbexams.com"],
    requiredSelectors: [{ type: "css", expr: "table" }],
    forbiddenSelectors: [{ type: "css", expr: ".question-pnl" }],
    textMarkers: ["Q.No:", "PART-"],
    minQuestionCount: 1,
  },
  fetch: {
    allowedHosts: ["sscexams.cbexams.com"],
    timeoutMs: 10_000,
    allowedHeaders: {},
    encoding: "utf-8",
    retryCount: 1,
  },
  preTransforms: ["strip_comments", "strip_scripts"],
  skipUnknownSections: false,
  expectedSectionCounts: {
    "Subject-1": 25,
    "Subject-2": 25,
    "Subject-3": 25,
    "Subject-4": 25,
  },
  metadata: {
    candidateName: {
      selectors: [{ type: "css", expr: "tr" }],
      filter: {
        excludeDescendantTag: "table",
        mustContainText: "Candidate Name",
      },
      regex: "Candidate Name\\s*:\\s*([^\\n]+)",
      regexGroup: 1,
      transforms: ["trim", "normalize_unicode"],
    },
    rollNumber: {
      selectors: [{ type: "css", expr: "tr" }],
      filter: {
        excludeDescendantTag: "table",
        mustContainText: "Roll No.",
      },
      regex: "Roll No\\.\\s*:\\s*([A-Za-z0-9]+)",
      regexGroup: 1,
      transforms: ["trim", "remove_spaces"],
    },
    dob: {
      selectors: [{ type: "css", expr: "tr" }],
      filter: {
        excludeDescendantTag: "table",
        mustContainText: "DOB",
      },
      regex: "DOB\\s*:\\s*([^\\n]+)",
      regexGroup: 1,
      optional: true,
      transforms: ["trim"],
    },
    examDate: {
      selectors: [{ type: "css", expr: "tr" }],
      filter: {
        excludeDescendantTag: "table",
        mustContainText: "Test Date",
      },
      regex: "Test Date\\s*:\\s*([^\\n]+)",
      regexGroup: 1,
      transforms: ["trim"],
    },
    examTime: {
      selectors: [{ type: "css", expr: "tr" }],
      filter: {
        excludeDescendantTag: "table",
        mustContainText: "Test Time",
      },
      regex: ":\\s*([^\\n]+)",
      regexGroup: 1,
      transforms: ["trim"],
    },
    venue: {
      selectors: [{ type: "css", expr: "tr" }],
      filter: {
        excludeDescendantTag: "table",
        mustContainText: "Centre Name",
      },
      regex: "Centre Name\\s*:\\s*([^\\n]+)",
      regexGroup: 1,
      transforms: ["trim"],
    },
    examSubject: {
      selectors: [
        { type: "css", expr: "#ddltest option[selected]" },
        { type: "css", expr: "#ddltest option" },
        { type: "css", expr: "tr" },
      ],
      regexGroup: 1,
      transforms: ["trim"],
    },
  },
  questionBlock: {
    container: {
      selectors: [{ type: "css", expr: "table" }],
      regexGroup: 1,
      filter: {
        excludeDescendantTag: "table",
        mustContainText: "Q.No:",
      },
    },
    questionId: {
      selectors: [{ type: "css", expr: "tr" }],
      regex: "Q\\.No:\\s*(\\d+)",
      regexGroup: 1,
      filter: {
        mustContainText: "Q.No:",
      },
      transforms: ["trim", "digits_only"],
    },
    section: {
      selectors: [{ type: "css", expr: ".section-name" }],
      regexGroup: 1,
      optional: true,
    },
    sectionFallback: {
      selectors: [
        { type: "css", expr: "#lblsubject" },
        { type: "css", expr: "a[aria-current='page']" },
        { type: "css", expr: "input[id^='P'][disabled]" },
        { type: "css", expr: "b, font, span, td, p" },
      ],
      regex: "(PART-[A-D])",
      regexGroup: 1,
      filter: {
        mustContainText: "PART-",
      },
      transforms: ["trim", "upper"],
    },
    chosenOption: {
      selectors: [
        { type: "css", expr: "td[bgcolor='green'], td[bgcolor='red']" },
      ],
      regexGroup: 1,
      optional: true,
    },
    officialKey: {
      selectors: [
        { type: "css", expr: "td[bgcolor='green'], td[bgcolor='yellow']" },
      ],
      regexGroup: 1,
      optional: true,
    },
    optionTexts: {
      selectors: [{ type: "css", expr: "img" }],
      attribute: "src",
      regexGroup: 1,
      optional: true,
    },
    optionRows: {
      selectors: [{ type: "css", expr: "tr" }],
      regexGroup: 1,
      filter: {
        afterRowContaining: "Q.No:",
        mustContainTag: "img",
        excludeTextContaining: "Not Answered",
      },
    },
    optionImageAttr: "src",
    colorStatus: {
      indicatorSelector: { type: "css", expr: "td" },
      rightColors: ["green"],
      wrongColors: ["red"],
      correctKeyColors: ["yellow"],
      unattemptedColors: ["gray", "grey"],
    },
  },
  multiPart: {
    enabled: true,
    partLinkSelector: {
      type: "css",
      expr: "a[id^='P'][href]",
    },
    maxParts: 4,
    siblingUrlPattern: {
      markerSelector: {
        type: "css",
        expr: "input[id^='P'][type='submit']",
      },
      matchRegex: "^(.*/)ViewCandResponse\\d*\\.aspx$",
      pageNames: [
        "ViewCandResponse.aspx",
        "ViewCandResponse2.aspx",
        "ViewCandResponse3.aspx",
        "ViewCandResponse4.aspx",
      ],
    },
  },
  tokenMap: {
    right: ["Right", "Correct"],
    wrong: ["Wrong", "Incorrect"],
    unattempted: ["Not Answered", "Not Attempted", "--", "N/A"],
    bonus: ["Bonus", "All Correct"],
    dropped: ["Dropped", "Cancelled"],
  },
  sectionMap: {
    "PART-A": "Subject-1",
    "General Intelligence": "Subject-1",
    "PART-B": "Subject-2",
    "General Knowledge": "Subject-2",
    "General Awareness": "Subject-2",
    "PART-C": "Subject-3",
    "Quantitative Aptitude": "Subject-3",
    "PART-D": "Subject-4",
    "English Comprehension": "Subject-4",
  },
  optionNormalizer: {
    trim: true,
    collapseWhitespace: true,
    caseFold: true,
  },
  integrity: {
    requiredMarkers: ["Q.No:"],
    rejectScriptTags: false,
  },
  expectedQuestionCount: 100,
};
