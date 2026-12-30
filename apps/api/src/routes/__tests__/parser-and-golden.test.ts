import { describe, expect, it } from "bun:test";
import type { ParserProfileConfig } from "@repo/shared";
import { app } from "../../app";
import { runGoldenDataset } from "../../normalization/runners/golden-runner";
import { runParserFixtureSuite } from "../admin/parser";

const sampleProfile: ParserProfileConfig = {
  schemaVersion: 1,
  strategyType: "nested_block",
  fetch: { allowedHosts: [], timeoutMs: 5000, allowedHeaders: {} },
  metadata: {
    candidateName: {
      selectors: [{ type: "css", expr: ".name" }],
      regexGroup: 1,
    },
    rollNumber: { selectors: [{ type: "css", expr: ".roll" }], regexGroup: 1 },
    dob: { selectors: [{ type: "css", expr: ".dob" }], regexGroup: 1 },
    examDate: { selectors: [{ type: "css", expr: ".date" }], regexGroup: 1 },
    examTime: { selectors: [{ type: "css", expr: ".time" }], regexGroup: 1 },
    venue: { selectors: [{ type: "css", expr: ".venue" }], regexGroup: 1 },
    examSubject: {
      selectors: [{ type: "css", expr: ".subject" }],
      regexGroup: 1,
    },
  },
  questionBlock: {
    container: { selectors: [{ type: "css", expr: ".q" }], regexGroup: 1 },
    questionId: { selectors: [{ type: "css", expr: ".qid" }], regexGroup: 1 },
    section: { selectors: [{ type: "css", expr: ".sec" }], regexGroup: 1 },
    chosenOption: {
      selectors: [{ type: "css", expr: ".chosen" }],
      regexGroup: 1,
    },
    officialKey: { selectors: [{ type: "css", expr: ".key" }], regexGroup: 1 },
    optionTexts: { selectors: [{ type: "css", expr: ".opt" }], regexGroup: 1 },
    statusToken: {
      selectors: [{ type: "css", expr: ".status" }],
      regexGroup: 1,
    },
  },
  tokenMap: {
    right: ["Right"],
    wrong: ["Wrong"],
    unattempted: ["Unattempted"],
    bonus: ["Bonus"],
    dropped: ["Dropped"],
  },
  sectionMap: { Quant: "Subject-1" },
  defaultSubject: "Subject-1",
  optionNormalizer: {
    trim: true,
    collapseWhitespace: true,
    caseFold: true,
  },
  integrity: { requiredMarkers: [], rejectScriptTags: false },
};

function makeFixtureHtml(roll: string, name: string, questionCount: number) {
  const qs = Array.from({ length: questionCount }, (_, idx) => {
    const id = idx + 1;
    return `<div class="q">
      <span class="qid">Q${id}</span>
      <span class="sec">Quant</span>
      <span class="opt">Option A</span>
      <span class="opt">Option B</span>
      <span class="chosen">1</span>
      <span class="key">1</span>
      <span class="status">Right</span>
    </div>`;
  }).join("");

  return `<html><body>
    <div class="name">${name}</div>
    <div class="roll">${roll}</div>
    <div class="dob">2000-01-01</div>
    <div class="date">2026-09-10</div>
    <div class="time">09:00 AM</div>
    <div class="venue">Center A</div>
    <div class="subject">Tier 1</div>
    ${qs}
  </body></html>`;
}

describe("Phase 3A RBAC guards across all admin routes", () => {
  const cycleId = "00000000-0000-4000-8000-000000000101";

  it("blocks unauthenticated calls with 401 or 503 (when auth unconfigured)", async () => {
    const requests: Array<[string, RequestInit?]> = [
      ["/api/admin/exam-cycles"],
      ["/api/admin/fetch-queue/status"],
      ["/api/admin/runtime-settings"],
      ["/api/admin/runtime-settings", { method: "PATCH", body: "{}" }],
      ["/api/admin/exam-cycles", { method: "POST", body: "{}" }],
      [
        `/api/admin/exam-cycles/${cycleId}?confirmSlug=test`,
        { method: "DELETE" },
      ],
      ["/api/admin/parser/sandbox", { method: "POST", body: "{}" }],
      [`/api/admin/parser/versions/${cycleId}`],
      ["/api/admin/parser/publish", { method: "POST", body: "{}" }],
      ["/api/admin/parser/assign", { method: "POST", body: "{}" }],
      ["/api/admin/parser/global-templates", { method: "POST", body: "{}" }],
      [
        `/api/admin/parser/global-templates/${cycleId}`,
        { method: "PATCH", body: "{}" },
      ],
      [`/api/admin/parser/global-templates/${cycleId}`, { method: "DELETE" }],
      ["/api/admin/parser/rollback", { method: "POST", body: "{}" }],
      ["/api/admin/parser/failed-captures"],
      [`/api/admin/parser/failed-captures/${cycleId}/html`, { method: "GET" }],
      [`/api/admin/normalization/versions/${cycleId}`],
      ["/api/admin/normalization/global-templates"],
      ["/api/admin/normalization/publish", { method: "POST", body: "{}" }],
      [`/api/admin/final-key/releases/${cycleId}`],
      [`/api/admin/final-key/sync-status/${cycleId}`],
      [
        `/api/admin/final-key/alerts/${cycleId}/resolve`,
        { method: "POST", body: "{}" },
      ],
      [`/api/admin/final-key/sync-status/${cycleId}`],
      [
        `/api/admin/final-key/alerts/${cycleId}/resolve`,
        { method: "POST", body: "{}" },
      ],
      ["/api/admin/final-key/preview", { method: "POST", body: "{}" }],
      ["/api/admin/final-key/rescore", { method: "POST", body: "{}" }],
      ["/api/admin/final-key/rollback", { method: "POST", body: "{}" }],
      [
        `/api/admin/objections/${cycleId}/thresholds`,
        { method: "PATCH", body: "{}" },
      ],
      [`/api/admin/quarantine/${cycleId}`],
      [`/api/admin/quarantine/${cycleId}/html-preview`],
      [`/api/admin/quarantine/${cycleId}/retry-parse`, { method: "POST" }],
      ["/api/admin/quarantine/bulk-action", { method: "POST", body: "{}" }],
      [`/api/admin/attendance/${cycleId}`],
      [`/api/admin/vacancies/${cycleId}`],
      [`/api/admin/candidates?examCycleId=${cycleId}`],
      ["/api/admin/candidates/lookup?rollNumber=12345"],
      [`/api/admin/candidates/export?examCycleId=${cycleId}`],
      ["/api/admin/candidates/bulk-action", { method: "POST", body: "{}" }],
      [`/api/admin/candidates/${cycleId}/inspect`],
      [`/api/admin/candidates/${cycleId}/html-preview`],
      [`/api/admin/candidates/${cycleId}/html`],
      [
        `/api/admin/candidates/${cycleId}/reset-passcode`,
        { method: "POST", body: "{}" },
      ],
      [
        `/api/admin/candidates/${cycleId}/profile`,
        { method: "PATCH", body: "{}" },
      ],
      [
        `/api/admin/candidates/${cycleId}/quarantine-toggle`,
        { method: "POST", body: "{}" },
      ],
      [`/api/admin/candidates/${cycleId}/rescore`, { method: "POST" }],
      [`/api/admin/exam-cycles/${cycleId}/shifts`],
      [`/api/admin/broadcasts/${cycleId}`],
      ["/api/admin/audit-logs"],
      ["/api/admin/audit-logs/facets"],
      ["/api/admin/audit-logs/export"],
    ];

    for (const [idx, [path, init]] of requests.entries()) {
      const res = await app.request(path, {
        ...init,
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": `198.51.100.${idx + 1}`,
          ...(init?.headers ?? {}),
        },
      });
      expect([401, 503]).toContain(res.status);
    }
  });
});

describe("Phase 3A publish gates (pure evaluators)", () => {
  it("passes 5-fixture parser regression suite when all fixtures match", () => {
    const fixtures = Array.from({ length: 5 }, (_, i) => ({
      id: `fix-${i + 1}`,
      html: makeFixtureHtml(`R${i + 1}`, `Candidate ${i + 1}`, 2),
      expectedQuestionCount: 2,
      expectedRollNumber: `R${i + 1}`,
      expectedCandidateName: `Candidate ${i + 1}`,
    }));

    const result = runParserFixtureSuite(sampleProfile, fixtures);
    expect(result.totalCount).toBe(5);
    expect(result.passCount).toBe(5);
    expect(result.allPassed).toBe(true);
  });

  it("blocks regression suite when any fixture count or metadata mismatches", () => {
    const fixtures = Array.from({ length: 5 }, (_, i) => ({
      id: `fix-${i + 1}`,
      html: makeFixtureHtml(`R${i + 1}`, `Candidate ${i + 1}`, 2),
      expectedQuestionCount: i === 4 ? 3 : 2,
    }));

    const result = runParserFixtureSuite(sampleProfile, fixtures);
    expect(result.allPassed).toBe(false);
    expect(result.passCount).toBe(4);
    expect(result.totalCount).toBe(5);
    expect(result.results[4]?.error).toContain("Expected 3 questions");
  });

  it("blocks server-side normalization golden verification on 0.00001 diff", () => {
    const result = runGoldenDataset(
      {
        strategyType: "algebraic_ast",
        scope: "overall",
        prorateDroppedQuestions: false,
        roundingMode: "ROUND_HALF_UP",
        decimalPlaces: 5,
        zeroDivisionFallback: "raw_passthrough",
        confidenceIntervalLevel: "95",
        topCohortPct: "0.10000",
        baseShiftRule: "all_shifts_mean",
        expression: "M_ij + 1.00000",
        scoreFloor: null,
        scoreCeiling: null,
        minSampleCount: 30,
        confidenceZ: "1.96000",
      },
      [
        {
          id: "g1",
          description: "Exact 0.00001 drift must fail",
          shiftSampleCount: 100,
          variables: {
            M_ij: "100.00000",
            M_ti: "0.00000",
            M_tg: "0.00000",
            M_g: "0.00000",
            M_q: "0.00000",
            M_iq: "0.00000",
            sd_shift: "0.00000",
            sd_global: "0.00000",
            pct_shift: "0.00000",
            base_shift_mean: "0.00000",
            max_marks: "200.00000",
          },
          expectedScore: "101.00001",
        },
      ],
    );

    expect(result.passed).toBe(false);
    expect(result.failedCases).toBe(1);
    expect(result.results[0]?.absDiff).toBe("0.00001");
  });
});
