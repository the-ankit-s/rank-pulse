import { describe, expect, it } from "bun:test";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ParserProfileConfig } from "@repo/shared";
import {
  readUnstrippedCapture,
  storeUnstrippedCapture,
} from "../../lib/storage/capture-storage";
import {
  recordParseAttempt,
  resetMemoryFailureWindows,
} from "../scoring/failure-tracker";
import { evaluateQuarantine } from "../scoring/quarantine";
import { calculateGenericScore } from "../scoring/scoring";

const MIN_PROFILE: ParserProfileConfig = {
  schemaVersion: 1,
  strategyType: "nested_block",
  fetch: { allowedHosts: [], timeoutMs: 5000, allowedHeaders: {} },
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
    questionId: { selectors: [{ type: "css", expr: ".id" }], regexGroup: 1 },
    section: { selectors: [{ type: "css", expr: ".sec" }], regexGroup: 1 },
    chosenOption: { selectors: [{ type: "css", expr: ".c" }], regexGroup: 1 },
    officialKey: { selectors: [{ type: "css", expr: ".k" }], regexGroup: 1 },
    optionTexts: { selectors: [{ type: "css", expr: ".o" }], regexGroup: 1 },
  },
  tokenMap: {
    right: ["Right"],
    wrong: ["Wrong"],
    unattempted: ["--"],
    bonus: [],
    dropped: [],
  },
  sectionMap: { Math: "Subject-1" },
  optionNormalizer: { trim: true, collapseWhitespace: true, caseFold: true },
  integrity: {
    requiredMarkers: ["official-sheet-marker"],
    rejectScriptTags: true,
  },
  expectedQuestionCount: 2,
};

describe("Failure tracking, unstripped private capture, and quarantine", () => {
  it("triggers unstripped capture when 5-minute failure rate exceeds 2%", async () => {
    resetMemoryFailureWindows();
    const cycleId = "cycle-fail-window";
    const baseTime = 1_700_000_000_000;

    // 49 successes + 1 failure = 2.00000% (not strictly > 2%)
    for (let i = 0; i < 49; i++) {
      await recordParseAttempt({
        examCycleId: cycleId,
        failed: false,
        nowMs: baseTime + i * 1000,
      });
    }
    const atThreshold = await recordParseAttempt({
      examCycleId: cycleId,
      failed: true,
      nowMs: baseTime + 50_000,
    });
    expect(atThreshold.failureRatePct).toBe("2.00000");
    expect(atThreshold.shouldCapture).toBe(false);

    // 1 more failure pushes rate over 2%
    const overThreshold = await recordParseAttempt({
      examCycleId: cycleId,
      failed: true,
      nowMs: baseTime + 51_000,
    });
    expect(overThreshold.shouldCapture).toBe(true);
  });

  it("retains complete unstripped HTML privately with optional AES-256-GCM encryption", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "rank-mitra-cap-"));
    const keyBase64 = randomBytes(32).toString("base64");
    const fullHtml =
      "<html><body><div>Name: Aarav Verma</div><div>Roll: 3301001122</div><div>DOB: 2000-01-01</div><div>Venue: Jaipur Center</div></body></html>";

    try {
      const stored = await storeUnstrippedCapture({
        examCycleId: "cycle-1",
        html: fullHtml,
        reasonTag: "parse-failure",
        encryptionKeyBase64: keyBase64,
        rootDir: tempDir,
      });
      expect(stored.encrypted).toBe(true);
      expect(stored.storageKey.endsWith(".html.enc")).toBe(true);

      const roundTripped = await readUnstrippedCapture({
        storageKey: stored.storageKey,
        encryptionKeyBase64: keyBase64,
        rootDir: tempDir,
      });
      expect(roundTripped).toBe(fullHtml);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("quarantines tampered HTML, impossible score bounds, and conflicting duplicate rolls", () => {
    const baseParsed = {
      metadata: {
        candidateName: "Aarav Verma",
        rollNumber: "3301001122",
        dob: "2000-01-01",
        examDate: "2026-09-12",
        examTime: "09:00 AM",
        venue: "Jaipur Center",
        examSubject: "SSC CGL",
      },
      questions: [
        {
          questionId: "1",
          rawSection: "Math",
          normalizedSubject: "Subject-1" as const,
          chosenOption: "1",
          officialKey: "1",
          rawStatusToken: "Right",
          status: "RIGHT" as const,
          options: [],
          chosenCanonicalOptionKey: null,
          officialCanonicalOptionKey: null,
        },
      ],
      declaredChecksum: null,
      answerDigestSha256: "digest-new",
    };

    const impossibleScore = calculateGenericScore({
      rightMarks: "2.00000",
      wrongMarks: "0.50000",
      rightCount: 5,
      wrongCount: 0,
      unattemptedCount: 0,
      bonusMarks: "0.00000",
      bonusIncludedInTotal: false,
    });

    const evalResult = evaluateQuarantine({
      html: "<html><script>alert(1)</script></html>",
      parsed: baseParsed,
      profile: MIN_PROFILE,
      markingScheme: {
        rightMarks: "2.00000",
        wrongMarks: "0.50000",
        maxMarks: "4.00000",
        bonusPolicy: "EXCLUDE_FROM_TOTAL",
      },
      score: impossibleScore,
      existingAnswerDigest: "digest-original",
    });

    expect(evalResult.quarantined).toBe(true);
    expect(evalResult.reasons).toContain("TAMPERED_HTML_CHECKSUM");
    expect(evalResult.reasons).toContain("IMPOSSIBLE_SCORE_BOUNDS");
    expect(evalResult.reasons).toContain("CONFLICTING_DUPLICATE_ROLL");
  });
});
