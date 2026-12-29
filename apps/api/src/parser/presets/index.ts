import type { ParserProfileConfig } from "@repo/shared";
import { SSC_EDUQUITY_PROFILE_V1 } from "./ssc-eduquity";

export interface ParserPresetDefinition {
  id: string;
  label: string;
  board: "SSC" | "RRB" | "EDUQUITY";
  description: string;
  profile: ParserProfileConfig;
}

const COMMON_META = {
  candidateName: {
    selectors: [
      {
        type: "xpath" as const,
        expr: "//tr[contains(.,'Candidate Name')]/td[2]",
      },
      { type: "css" as const, expr: ".candidate-name" },
    ],
    regexGroup: 1,
    transforms: ["trim" as const, "normalize_unicode" as const],
  },
  rollNumber: {
    selectors: [
      { type: "xpath" as const, expr: "//tr[contains(.,'Roll Number')]/td[2]" },
      { type: "css" as const, expr: ".roll-no" },
    ],
    regexGroup: 1,
    transforms: ["trim" as const, "remove_spaces" as const],
  },
  dob: {
    selectors: [
      { type: "xpath" as const, expr: "//td[@data-field='dob']" },
      {
        type: "xpath" as const,
        expr: "//tr[contains(.,'Date of Birth')]/td[2]",
      },
    ],
    regexGroup: 1,
    optional: true,
    transforms: ["trim" as const],
  },
  examDate: {
    selectors: [
      { type: "xpath" as const, expr: "//tr[contains(.,'Exam Date')]/td[2]" },
      { type: "css" as const, expr: ".exam-date" },
    ],
    regexGroup: 1,
    transforms: ["trim" as const],
  },
  examTime: {
    selectors: [
      { type: "xpath" as const, expr: "//tr[contains(.,'Exam Time')]/td[2]" },
      { type: "css" as const, expr: ".exam-time" },
    ],
    regexGroup: 1,
    transforms: ["trim" as const],
  },
  venue: {
    selectors: [
      {
        type: "xpath" as const,
        expr: "//tr[contains(.,'Test Center Name')]/td[2]",
      },
      { type: "css" as const, expr: ".venue" },
    ],
    regexGroup: 1,
    transforms: ["trim" as const],
  },
  examSubject: {
    selectors: [
      { type: "xpath" as const, expr: "//tr[contains(.,'Subject')]/td[2]" },
      { type: "css" as const, expr: ".exam-subject" },
    ],
    regexGroup: 1,
    transforms: ["trim" as const],
  },
};

const COMMON_TOKENS = {
  right: ["Right", "Correct"],
  wrong: ["Wrong", "Incorrect"],
  unattempted: ["--", "Not Attempted", "Not Answered", "N/A"],
  bonus: ["Bonus", "All Correct"],
  dropped: ["Dropped", "Cancelled"],
};

const COMMON_SECTIONS = {
  "General Intelligence": "Subject-1" as const,
  "General Awareness": "Subject-2" as const,
  "Quantitative Aptitude": "Subject-3" as const,
  "English Comprehension": "Subject-4" as const,
};

export const TCS_ION_SSC_PRESET: ParserProfileConfig = {
  schemaVersion: 1,
  strategyType: "nested_block",
  fingerprint: {
    hostPatterns: ["ssc.digialm.com"],
    requiredSelectors: [{ type: "css", expr: ".question-pnl" }],
    forbiddenSelectors: [],
    textMarkers: ["Question ID"],
    minQuestionCount: 1,
  },
  fetch: {
    allowedHosts: ["ssc.digialm.com"],
    timeoutMs: 10_000,
    allowedHeaders: {},
    encoding: "utf-8",
    retryCount: 1,
  },
  preTransforms: ["strip_comments", "strip_scripts"],
  skipUnknownSections: false,
  metadata: COMMON_META,
  questionBlock: {
    container: {
      selectors: [{ type: "css", expr: ".question-pnl" }],
      regexGroup: 1,
    },
    questionId: {
      selectors: [
        {
          type: "xpath",
          expr: "//td[contains(.,'Question ID')]/following-sibling::td[1]",
        },
        { type: "css", expr: ".qid" },
      ],
      regex: "(\\d+)",
      regexGroup: 1,
      transforms: ["trim", "digits_only"],
    },
    section: {
      selectors: [{ type: "css", expr: ".section-name" }],
      regexGroup: 1,
    },
    chosenOption: {
      selectors: [
        {
          type: "xpath",
          expr: "//td[contains(.,'Chosen Option')]/following-sibling::td[1]",
        },
        { type: "css", expr: ".chosen" },
      ],
      regexGroup: 1,
      transforms: ["trim"],
    },
    officialKey: {
      selectors: [{ type: "css", expr: ".rightAns, .official-key" }],
      regex: "^\\s*([1-4A-D])",
      regexGroup: 1,
      transforms: ["trim"],
    },
    optionTexts: {
      selectors: [{ type: "css", expr: ".ans, .rightAns, li.opt" }],
      regexGroup: 1,
      transforms: ["trim", "normalize_unicode"],
    },
    statusToken: {
      selectors: [
        {
          type: "xpath",
          expr: "//td[contains(.,'Status')]/following-sibling::td[1]",
        },
        { type: "css", expr: ".status" },
      ],
      regexGroup: 1,
      transforms: ["trim"],
    },
  },
  tokenMap: COMMON_TOKENS,
  sectionMap: COMMON_SECTIONS,
  optionNormalizer: {
    trim: true,
    collapseWhitespace: true,
    stripPrefixRegex: "^(?:\\(?[A-D1-4][).:]\\s*)",
    caseFold: true,
  },
  integrity: {
    requiredMarkers: ["question-pnl"],
    rejectScriptTags: false,
  },
  expectedQuestionCount: 100,
};

export const TCS_ION_RRB_PRESET: ParserProfileConfig = {
  ...TCS_ION_SSC_PRESET,
  fingerprint: {
    hostPatterns: ["rrb.digialm.com"],
    requiredSelectors: [{ type: "css", expr: ".question-pnl" }],
    forbiddenSelectors: [],
    textMarkers: ["Mathematics"],
    minQuestionCount: 1,
  },
  fetch: {
    allowedHosts: ["rrb.digialm.com"],
    timeoutMs: 10_000,
    allowedHeaders: {},
    encoding: "utf-8",
    retryCount: 1,
  },
  sectionMap: {
    Mathematics: "Subject-1",
    "General Intelligence": "Subject-2",
    "General Science": "Subject-3",
    "General Awareness": "Subject-4",
  },
};

export const BUILTIN_PARSER_PRESETS: ParserPresetDefinition[] = [
  {
    id: "ssc-eduquity",
    label: "SSC Eduquity (cbexams.com)",
    board: "EDUQUITY",
    description:
      "Multi-part PART-A..PART-D sheets with bgcolor status & image options.",
    profile: SSC_EDUQUITY_PROFILE_V1,
  },
  {
    id: "tcs-ion-ssc",
    label: "TCS iON SSC",
    board: "SSC",
    description:
      "Standard digialm.com SSC nested_block layout (.question-pnl).",
    profile: TCS_ION_SSC_PRESET,
  },
  {
    id: "tcs-ion-rrb",
    label: "TCS iON RRB",
    board: "RRB",
    description:
      "Railway rrb.digialm.com nested_block layout (Maths/GI/Science/GA).",
    profile: TCS_ION_RRB_PRESET,
  },
];
