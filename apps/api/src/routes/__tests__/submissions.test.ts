import { describe, expect, it } from "bun:test";
import type { ParserProfileConfig } from "@repo/shared";
import { app } from "../../app";
import { MAX_HTML_BYTES } from "../../ingestion/fetch/fetcher";
import {
  hashPasswordArgon2id,
  verifyPasswordArgon2id,
} from "../../lib/security/password";
import {
  clearCycleContextOverrides,
  invalidateParserProfileCache,
  registerCycleContextForTesting,
} from "../../parser/profile-cache";

const TEST_CYCLE_ID = "00000000-0000-4000-8000-000000000901";

const TEST_PROFILE: ParserProfileConfig = {
  schemaVersion: 1,
  strategyType: "nested_block",
  fetch: {
    allowedHosts: ["ssc.digialm.com"],
    timeoutMs: 5000,
    allowedHeaders: {},
  },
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
    examSubject: { selectors: [{ type: "css", expr: ".subj" }], regexGroup: 1 },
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
    unattempted: ["--"],
    bonus: ["Bonus"],
    dropped: ["Dropped"],
  },
  sectionMap: { Reasoning: "Subject-1" },
  optionNormalizer: { trim: true, collapseWhitespace: true, caseFold: true },
  integrity: { requiredMarkers: [], rejectScriptTags: false },
  expectedQuestionCount: 2,
};

const VALID_UPLOAD_HTML = `
<html><body>
  <div class="name">Rohan Verma</div>
  <div class="roll">4401009988</div>
  <div class="dob">1998-11-22</div>
  <div class="date">2026-09-14</div>
  <div class="time">02:00 PM</div>
  <div class="venue">Lucknow Digital Center</div>
  <div class="subj">SSC CHSL</div>
  <div class="q">
    <div class="qid">101</div>
    <div class="sec">Reasoning</div>
    <div class="opt">A. Alpha</div>
    <div class="opt">B. Beta</div>
    <div class="chosen">1</div>
    <div class="key">1</div>
    <div class="status">Right</div>
  </div>
  <div class="q">
    <div class="qid">102</div>
    <div class="sec">Reasoning</div>
    <div class="opt">A. One</div>
    <div class="opt">B. Two</div>
    <div class="chosen">2</div>
    <div class="key">1</div>
    <div class="status">Wrong</div>
  </div>
</body></html>
`;

describe("Submission routes", () => {
  it("POST /api/submissions/generic-calculate uses exact fixed-point BigInt math", async () => {
    const res = await app.request("/api/submissions/generic-calculate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        rightMarks: "1.00000",
        wrongMarks: "0.33333",
        rightCount: 10,
        wrongCount: 3,
        unattemptedCount: 2,
        bonusMarks: "1.00000",
        bonusIncludedInTotal: true,
      }),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      rawScore: "10.00001",
      bonusMarks: "1.00000",
      bonusIncludedInTotal: true,
      totalScore: "10.00001",
      accuracyPct: "76.92308",
      attemptedCount: 13,
      unattemptedCount: 2,
      rightCount: 10,
      wrongCount: 3,
    });
  });

  it("POST /api/submissions/fetch-url blocks disallowed SSRF hosts", async () => {
    registerCycleContextForTesting({
      examCycleId: TEST_CYCLE_ID,
      parserProfileId: "00000000-0000-4000-8000-000000000902",
      parserProfileVersion: 1,
      profile: TEST_PROFILE,
      markingScheme: {
        rightMarks: "2.00000",
        wrongMarks: "0.50000",
        maxMarks: "4.00000",
        bonusPolicy: "EXCLUDE_FROM_TOTAL",
      },
      allowedHosts: ["ssc.digialm.com"],
      parseFailureThresholdPct: "2.00000",
    });

    try {
      const res = await app.request("/api/submissions/fetch-url", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          examCycleId: TEST_CYCLE_ID,
          url: "http://169.254.169.254/latest/meta-data/",
          verticalCategory: "UR",
          regionCode: "DL",
        }),
      });
      expect(res.status).toBe(403);

      const missingRegionRes = await app.request("/api/submissions/fetch-url", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          examCycleId: TEST_CYCLE_ID,
          url: "https://ssc.digialm.com/sheet.html",
          verticalCategory: "UR",
        }),
      });
      expect(missingRegionRes.status).toBe(400);
    } finally {
      await invalidateParserProfileCache(TEST_CYCLE_ID);
      clearCycleContextOverrides();
    }
  });

  it("POST /api/submissions/upload parses valid HTML and retains full metadata", async () => {
    registerCycleContextForTesting({
      examCycleId: TEST_CYCLE_ID,
      regionType: "STATES_36",
      parserProfileId: "00000000-0000-4000-8000-000000000902",
      parserProfileVersion: 1,
      profile: TEST_PROFILE,
      markingScheme: {
        rightMarks: "2.00000",
        wrongMarks: "0.50000",
        maxMarks: "4.00000",
        bonusPolicy: "EXCLUDE_FROM_TOTAL",
      },
      allowedHosts: ["ssc.digialm.com"],
      parseFailureThresholdPct: "2.00000",
    });

    try {
      const form = new FormData();
      form.append("examCycleId", TEST_CYCLE_ID);
      form.append("verticalCategory", "OBC");
      form.append("regionCode", "UP");
      form.append(
        "file",
        new File([VALID_UPLOAD_HTML], "sheet.html", { type: "text/html" }),
      );

      const res = await app.request("/api/submissions/upload", {
        method: "POST",
        body: form,
      });
      expect(res.status).toBe(201);
      const body = (await res.json()) as {
        metadata: { candidateName: string; rollNumber: string; venue: string };
        score: { totalScore: string };
        isQuarantined: boolean;
      };
      expect(body.isQuarantined).toBe(false);
      expect(body.metadata.candidateName).toBe("Rohan Verma");
      expect(body.metadata.rollNumber).toBe("4401009988");
      expect(body.metadata.venue).toBe("Lucknow Digital Center");
      expect(body.score.totalScore).toBe("1.50000");

      // Mismatched RRB zone on a STATES_36 exam must be rejected with 400.
      const badRegionForm = new FormData();
      badRegionForm.append("examCycleId", TEST_CYCLE_ID);
      badRegionForm.append("verticalCategory", "OBC");
      badRegionForm.append("regionCode", "RRB_PATNA");
      badRegionForm.append(
        "file",
        new File([VALID_UPLOAD_HTML], "sheet.html", { type: "text/html" }),
      );
      const badRegionRes = await app.request("/api/submissions/upload", {
        method: "POST",
        body: badRegionForm,
      });
      expect(badRegionRes.status).toBe(400);
    } finally {
      await invalidateParserProfileCache(TEST_CYCLE_ID);
      clearCycleContextOverrides();
    }
  });

  it("POST /api/submissions/upload rejects non-HTML files and >2 MB payloads", async () => {
    const badExt = new FormData();
    badExt.append("examCycleId", TEST_CYCLE_ID);
    badExt.append("verticalCategory", "UR");
    badExt.append(
      "file",
      new File(["hi"], "notes.txt", { type: "text/plain" }),
    );

    const badExtRes = await app.request("/api/submissions/upload", {
      method: "POST",
      body: badExt,
    });
    expect(badExtRes.status).toBe(400);

    const bigForm = new FormData();
    bigForm.append("examCycleId", TEST_CYCLE_ID);
    bigForm.append("verticalCategory", "UR");
    bigForm.append(
      "file",
      new File(["x".repeat(MAX_HTML_BYTES + 1024)], "big.html", {
        type: "text/html",
      }),
    );

    const bigRes = await app.request("/api/submissions/upload", {
      method: "POST",
      body: bigForm,
    });
    expect(bigRes.status).toBe(413);
  });

  it("hashes and verifies roll-number passwords with Argon2id via Bun.password", async () => {
    const hash = await hashPasswordArgon2id("candidate-secret-123");
    expect(hash.startsWith("$argon2id$")).toBe(true);
    expect(await verifyPasswordArgon2id("candidate-secret-123", hash)).toBe(
      true,
    );
    expect(await verifyPasswordArgon2id("wrong-password", hash)).toBe(false);
  });
});
