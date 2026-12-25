import type { ParserProfileConfig } from "@repo/shared";
import { SSC_EDUQUITY_PROFILE_V1 } from "./ssc-eduquity";

export interface ParserPresetDefinition {
  id: string;
  label: string;
  board: "SSC" | "RRB" | "EDUQUITY" | "GENERIC";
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

export const FLAT_STREAM_PRESET: ParserProfileConfig = {
  schemaVersion: 1,
  strategyType: "flat_stream",
  fingerprint: {
    hostPatterns: [],
    requiredSelectors: [{ type: "css", expr: ".sheet-stream" }],
    forbiddenSelectors: [],
    textMarkers: [],
    minQuestionCount: 1,
  },
  fetch: {
    allowedHosts: [],
    timeoutMs: 10_000,
    allowedHeaders: {},
    encoding: "utf-8",
    retryCount: 0,
  },
  preTransforms: ["strip_comments", "strip_scripts"],
  skipUnknownSections: false,
  metadata: COMMON_META,
  stream: {
    rootSelector: { type: "css", expr: ".sheet-stream" },
    childSelector: { type: "css", expr: "> *" },
    sectionStart: {
      selectors: [{ type: "css", expr: "h2.section, .sec-hdr" }],
      regexGroup: 1,
      transforms: ["trim"],
    },
    questionStart: {
      selectors: [{ type: "css", expr: ".q-start, h3.q" }],
      regexGroup: 1,
    },
    questionId: {
      selectors: [{ type: "css", expr: ".qid, .q-start" }],
      regex: "(\\d+)",
      regexGroup: 1,
      transforms: ["trim", "digits_only"],
    },
    optionItem: {
      selectors: [{ type: "css", expr: ".opt" }],
      regexGroup: 1,
      transforms: ["trim"],
    },
    chosenOption: {
      selectors: [{ type: "css", expr: ".chosen" }],
      regexGroup: 1,
      transforms: ["trim"],
    },
    officialKey: {
      selectors: [{ type: "css", expr: ".key" }],
      regexGroup: 1,
      transforms: ["trim"],
    },
    statusToken: {
      selectors: [{ type: "css", expr: ".status" }],
      regexGroup: 1,
      transforms: ["trim"],
    },
  },
  tokenMap: COMMON_TOKENS,
  sectionMap: COMMON_SECTIONS,
  defaultSubject: "Subject-1",
  optionNormalizer: {
    trim: true,
    collapseWhitespace: true,
    stripPrefixRegex: "^(?:\\(?[A-D1-4][).:]\\s*)",
    caseFold: true,
  },
  integrity: { requiredMarkers: [], rejectScriptTags: false },
};

export const TABLE_MATRIX_PRESET: ParserProfileConfig = {
  schemaVersion: 1,
  strategyType: "table_matrix",
  fingerprint: {
    hostPatterns: [],
    requiredSelectors: [{ type: "css", expr: "table.response-matrix" }],
    forbiddenSelectors: [],
    textMarkers: ["Chosen"],
    minQuestionCount: 1,
  },
  fetch: {
    allowedHosts: [],
    timeoutMs: 10_000,
    allowedHeaders: {},
    encoding: "utf-8",
    retryCount: 0,
  },
  preTransforms: ["strip_comments", "strip_scripts"],
  skipUnknownSections: false,
  metadata: COMMON_META,
  tableMatrix: {
    tableSelector: { type: "css", expr: "table.response-matrix" },
    columns: {
      questionId: "question id",
      section: "section",
      chosenOption: "chosen",
      officialKey: "official key",
      statusToken: "status",
      optionTexts: "options",
    },
    headerAliases: {
      "question id": ["q.id", "qid", "qno"],
      chosen: ["candidate answer", "selected", "response"],
      "official key": ["correct", "answer key", "key"],
      section: ["subject", "part"],
    },
  },
  tokenMap: COMMON_TOKENS,
  sectionMap: COMMON_SECTIONS,
  defaultSubject: "Subject-1",
  optionNormalizer: {
    trim: true,
    collapseWhitespace: true,
    caseFold: true,
  },
  integrity: { requiredMarkers: [], rejectScriptTags: false },
};

export const EMBEDDED_JSON_PRESET: ParserProfileConfig = {
  schemaVersion: 1,
  strategyType: "embedded_json",
  fingerprint: {
    hostPatterns: [],
    requiredSelectors: [
      { type: "css", expr: "script#__NEXT_DATA__, script.response-data" },
    ],
    forbiddenSelectors: [],
    textMarkers: ["questions"],
    minQuestionCount: 1,
  },
  fetch: {
    allowedHosts: [],
    timeoutMs: 10_000,
    allowedHeaders: {},
    encoding: "utf-8",
    retryCount: 0,
  },
  preTransforms: [],
  skipUnknownSections: false,
  metadata: COMMON_META,
  embeddedJson: {
    scriptSelector: {
      type: "css",
      expr: "script#__NEXT_DATA__, script.response-data",
    },
    extractionRegex: "(\\{[\\s\\S]*\\})",
    regexGroup: 1,
    rootPath: "props.pageProps.sheet",
    candidatePathMap: {
      candidateName: "candidate.name",
      rollNumber: "candidate.rollNumber",
      dob: "candidate.dob",
      examDate: "exam.date",
      examTime: "exam.time",
      venue: "exam.venue",
      examSubject: "exam.subject",
    },
    questionsPath: "questions",
    questionPathMap: {
      questionId: "id",
      section: "section",
      chosenOption: "chosen",
      officialKey: "key",
      statusToken: "status",
      optionsPath: "options",
    },
  },
  tokenMap: COMMON_TOKENS,
  sectionMap: COMMON_SECTIONS,
  defaultSubject: "Subject-1",
  optionNormalizer: {
    trim: true,
    collapseWhitespace: true,
    caseFold: true,
  },
  integrity: { requiredMarkers: [], rejectScriptTags: false },
};

export const RESPONSE_PLUS_MASTER_KEY_PRESET: ParserProfileConfig = {
  schemaVersion: 1,
  strategyType: "response_plus_master_key",
  fingerprint: {
    hostPatterns: [],
    requiredSelectors: [{ type: "css", expr: ".omr-row" }],
    forbiddenSelectors: [],
    textMarkers: [],
    minQuestionCount: 1,
  },
  fetch: {
    allowedHosts: [],
    timeoutMs: 10_000,
    allowedHeaders: {},
    encoding: "utf-8",
    retryCount: 0,
  },
  preTransforms: ["strip_comments", "strip_scripts"],
  skipUnknownSections: false,
  metadata: COMMON_META,
  responseKeyJoin: {
    rowSelector: {
      selectors: [{ type: "css", expr: ".omr-row" }],
      regexGroup: 1,
    },
    questionId: {
      selectors: [{ type: "css", expr: ".qid" }],
      regex: "(\\d+)",
      regexGroup: 1,
      transforms: ["trim", "digits_only"],
    },
    chosenOption: {
      selectors: [{ type: "css", expr: ".chosen" }],
      regexGroup: 1,
      transforms: ["trim"],
    },
    section: {
      selectors: [{ type: "css", expr: ".sec" }],
      regexGroup: 1,
      optional: true,
      transforms: ["trim"],
    },
    optionTexts: {
      selectors: [{ type: "css", expr: ".opts" }],
      regexGroup: 1,
      optional: true,
    },
  },
  tokenMap: COMMON_TOKENS,
  sectionMap: COMMON_SECTIONS,
  defaultSubject: "Subject-1",
  optionNormalizer: {
    trim: true,
    collapseWhitespace: true,
    caseFold: true,
  },
  integrity: { requiredMarkers: [], rejectScriptTags: false },
};

export const BUILTIN_PARSER_PRESETS: ParserPresetDefinition[] = [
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
  {
    id: "ssc-eduquity",
    label: "SSC Eduquity (cbexams.com)",
    board: "EDUQUITY",
    description:
      "Multi-part PART-A..PART-D sheets with bgcolor status & image options.",
    profile: SSC_EDUQUITY_PROFILE_V1,
  },
  {
    id: "flat-stream-default",
    label: "Flat Stream Walker",
    board: "GENERIC",
    description:
      "Linear DOM sibling walker with section-start & question-start boundaries.",
    profile: FLAT_STREAM_PRESET,
  },
  {
    id: "table-matrix-default",
    label: "Table Matrix",
    board: "GENERIC",
    description:
      "Header-matched tabular column mapper with configurable aliases.",
    profile: TABLE_MATRIX_PRESET,
  },
  {
    id: "embedded-json-default",
    label: "Embedded JSON",
    board: "GENERIC",
    description:
      "ReDoS-safe regex + pure JSON.parse + prototype-safe dot-path mapping.",
    profile: EMBEDDED_JSON_PRESET,
  },
  {
    id: "response-plus-master-key-default",
    label: "Response + Master Key Join",
    board: "GENERIC",
    description:
      "Extracts roll & chosen options and joins against shift master key.",
    profile: RESPONSE_PLUS_MASTER_KEY_PRESET,
  },
];
