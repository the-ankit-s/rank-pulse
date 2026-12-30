import { describe, expect, it } from "bun:test";
import type { ParsedResponseSheet, ParserProfileConfig } from "@repo/shared";
import {
  inspectRawHtmlIntegrity,
  validateFetchedSheetCompleteness,
} from "../fetch/completeness";

const profile: ParserProfileConfig = {
  schemaVersion: 1,
  strategyType: "nested_block",
  fetch: { allowedHosts: [], timeoutMs: 30_000, allowedHeaders: {} },
  metadata: {
    candidateName: { selectors: [{ type: "css", expr: ".n" }], regexGroup: 1 },
    rollNumber: { selectors: [{ type: "css", expr: ".r" }], regexGroup: 1 },
    dob: { selectors: [{ type: "css", expr: ".d" }], regexGroup: 1 },
    examDate: { selectors: [{ type: "css", expr: ".ed" }], regexGroup: 1 },
    examTime: { selectors: [{ type: "css", expr: ".et" }], regexGroup: 1 },
    venue: { selectors: [{ type: "css", expr: ".v" }], regexGroup: 1 },
    examSubject: { selectors: [{ type: "css", expr: ".s" }], regexGroup: 1 },
  },
  questionBlock: {
    container: { selectors: [{ type: "css", expr: ".q" }], regexGroup: 1 },
    questionId: { selectors: [{ type: "css", expr: ".qid" }], regexGroup: 1 },
    section: { selectors: [{ type: "css", expr: ".sec" }], regexGroup: 1 },
    chosenOption: { selectors: [{ type: "css", expr: ".c" }], regexGroup: 1 },
    officialKey: { selectors: [{ type: "css", expr: ".k" }], regexGroup: 1 },
    optionTexts: { selectors: [{ type: "css", expr: ".o" }], regexGroup: 1 },
  },
  tokenMap: {
    right: ["Right"],
    wrong: ["Wrong"],
    unattempted: ["Unattempted"],
    bonus: [],
    dropped: [],
  },
  sectionMap: { Reasoning: "Subject-1", GK: "Subject-2" },
  optionNormalizer: { trim: true, collapseWhitespace: true, caseFold: true },
  integrity: { requiredMarkers: [], rejectScriptTags: false },
  expectedQuestionCount: 4,
  expectedSectionCounts: {
    "Subject-1": 2,
    "Subject-2": 2,
  },
};

function makeParsed(
  overrides?: Partial<ParsedResponseSheet>,
): ParsedResponseSheet {
  return {
    metadata: {
      candidateName: "ANKIT SINGH",
      rollNumber: "226130049110",
      dob: "2000-01-01",
      examDate: "25 Nov 2026",
      examTime: "01:30 PM",
      venue: "NOIDA",
      examSubject: "CPO",
    },
    questions: [
      {
        questionId: "1",
        rawSection: "Reasoning",
        normalizedSubject: "Subject-1",
        chosenOption: "1",
        officialKey: "1",
        rawStatusToken: "Right",
        options: [],
        chosenCanonicalOptionKey: "1",
        officialCanonicalOptionKey: "1",
        status: "RIGHT",
      },
      {
        questionId: "2",
        rawSection: "Reasoning",
        normalizedSubject: "Subject-1",
        chosenOption: "2",
        officialKey: "1",
        rawStatusToken: "Wrong",
        options: [],
        chosenCanonicalOptionKey: "2",
        officialCanonicalOptionKey: "1",
        status: "WRONG",
      },
      {
        questionId: "3",
        rawSection: "GK",
        normalizedSubject: "Subject-2",
        chosenOption: "1",
        officialKey: "1",
        rawStatusToken: "Right",
        options: [],
        chosenCanonicalOptionKey: "1",
        officialCanonicalOptionKey: "1",
        status: "RIGHT",
      },
      {
        questionId: "4",
        rawSection: "GK",
        normalizedSubject: "Subject-2",
        chosenOption: "",
        officialKey: "2",
        rawStatusToken: "Unattempted",
        options: [],
        chosenCanonicalOptionKey: null,
        officialCanonicalOptionKey: "2",
        status: "UNATTEMPTED",
      },
    ],
    declaredChecksum: null,
    answerDigestSha256: "abc",
    ...overrides,
  };
}

const fullHtml = `<!doctype html><html><head><title>Response Sheet</title></head><body><div>${"x".repeat(200)}</div></body></html>`;

describe("HTTP 200 completeness gate", () => {
  it("rejects disguised 'server busy' 200 pages", () => {
    const busy = `<!doctype html><html><head><title>Server Busy</title></head><body><h1>Server is busy, please try again later.</h1><p>${"a".repeat(200)}</p></body></html>`;
    const res = inspectRawHtmlIntegrity(busy);
    expect(res.complete).toBe(false);
    if (!res.complete) expect(res.code).toBe("SERVER_BUSY_PAGE");
  });

  it("rejects cut-off / truncated HTML missing closing tags", () => {
    const cutoff = `<!doctype html><html><body><table><tr><td>Q1 ${"x".repeat(300)}`;
    const res = inspectRawHtmlIntegrity(cutoff);
    expect(res.complete).toBe(false);
    if (!res.complete) expect(res.code).toBe("TRUNCATED_HTML");
  });

  it("rejects missing roll number, short question counts, and missing sections", () => {
    const noRoll = validateFetchedSheetCompleteness({
      htmlPages: [fullHtml],
      parsed: makeParsed({
        metadata: { ...makeParsed().metadata, rollNumber: "  " },
      }),
      profile,
    });
    expect(noRoll.complete).toBe(false);
    if (!noRoll.complete) expect(noRoll.code).toBe("MISSING_ROLL_NUMBER");

    const shortQs = validateFetchedSheetCompleteness({
      htmlPages: [fullHtml],
      parsed: makeParsed({ questions: makeParsed().questions.slice(0, 2) }),
      profile,
    });
    expect(shortQs.complete).toBe(false);
    if (!shortQs.complete)
      expect(shortQs.code).toBe("INCOMPLETE_QUESTION_COUNT");

    const missingSec = validateFetchedSheetCompleteness({
      htmlPages: [fullHtml],
      parsed: makeParsed({
        questions: makeParsed().questions.map((q) => ({
          ...q,
          normalizedSubject: "Subject-1",
        })),
      }),
      profile,
    });
    expect(missingSec.complete).toBe(false);
    if (!missingSec.complete) expect(missingSec.code).toBe("MISSING_SECTIONS");
  });

  it("accepts complete valid response sheets", () => {
    const ok = validateFetchedSheetCompleteness({
      htmlPages: [fullHtml],
      parsed: makeParsed(),
      profile,
    });
    expect(ok.complete).toBe(true);
  });
});
