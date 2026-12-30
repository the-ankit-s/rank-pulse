import { describe, expect, it } from "bun:test";
import type { ProfileDetailsSnapshot } from "@repo/shared";
import {
  AUTO_CORRECT_GRACE_MS,
  evaluateProfileChangeAutoApproval,
  profileDetailsDiffer,
} from "../domain/histogram-shift";
import {
  computeSubmissionOwnerToken,
  verifySubmissionOwnerToken,
} from "../security/candidate-key";

const baseDetails: ProfileDetailsSnapshot = {
  verticalCategory: "UR",
  horizontalCategory: "NONE",
  gender: "NONE",
  regionCode: "DL",
  paperLanguage: "EN",
  extraFields: {},
};

describe("Submission owner token helper", () => {
  it("verifies matching HMAC owner token and rejects wrong or tampered tokens", () => {
    const id = "00000000-0000-4000-8000-000000000123";
    const token = computeSubmissionOwnerToken(id, "test-secret-key-123456");
    expect(
      verifySubmissionOwnerToken(id, token, "test-secret-key-123456"),
    ).toBe(true);
    expect(
      verifySubmissionOwnerToken(id, token, "different-secret-123456"),
    ).toBe(false);
    expect(
      verifySubmissionOwnerToken(
        id,
        "0".repeat(token.length),
        "test-secret-key-123456",
      ),
    ).toBe(false);
    expect(
      verifySubmissionOwnerToken(id, undefined, "test-secret-key-123456"),
    ).toBe(false);
  });
});

describe("Profile change auto-approval risk engine", () => {
  const now = new Date("2026-12-26T12:00:00Z");
  const within1h = new Date(now.getTime() - 60 * 60 * 1000);
  const after30h = new Date(
    now.getTime() - (AUTO_CORRECT_GRACE_MS + 6 * 3600_000),
  );

  it("detects profile differences accurately", () => {
    expect(profileDetailsDiffer(baseDetails, { ...baseDetails })).toBe(false);
    expect(
      profileDetailsDiffer(baseDetails, {
        ...baseDetails,
        verticalCategory: "OBC",
      }),
    ).toBe(true);
  });

  it("auto-approves first owner-verified category correction within 24h", () => {
    const res = evaluateProfileChangeAutoApproval({
      isVerified: true,
      isQuarantined: false,
      isPartial: false,
      createdAt: within1h,
      now,
      priorAutoOrApprovedCount: 0,
      hasPasscode: false,
      passcodeVerified: false,
      ownerTokenVerified: true,
      current: baseDetails,
      requested: { ...baseDetails, verticalCategory: "OBC", gender: "MALE" },
    });
    expect(res.autoApprove).toBe(true);
  });

  it("routes 2nd+ change attempt to admin review", () => {
    const res = evaluateProfileChangeAutoApproval({
      isVerified: true,
      isQuarantined: false,
      isPartial: false,
      createdAt: within1h,
      now,
      priorAutoOrApprovedCount: 1,
      hasPasscode: false,
      passcodeVerified: false,
      ownerTokenVerified: true,
      current: baseDetails,
      requested: { ...baseDetails, verticalCategory: "SC" },
    });
    expect(res.autoApprove).toBe(false);
    expect(res.reason).toMatch(/already used/i);
  });

  it("routes category change after 24h to admin review, but auto-approves blank gender/region fill", () => {
    const catChange = evaluateProfileChangeAutoApproval({
      isVerified: true,
      isQuarantined: false,
      isPartial: false,
      createdAt: after30h,
      now,
      priorAutoOrApprovedCount: 0,
      hasPasscode: false,
      passcodeVerified: false,
      ownerTokenVerified: true,
      current: baseDetails,
      requested: { ...baseDetails, verticalCategory: "EWS" },
    });
    expect(catChange.autoApprove).toBe(false);

    const lowRisk = evaluateProfileChangeAutoApproval({
      isVerified: true,
      isQuarantined: false,
      isPartial: false,
      createdAt: after30h,
      now,
      priorAutoOrApprovedCount: 0,
      hasPasscode: false,
      passcodeVerified: false,
      ownerTokenVerified: true,
      current: baseDetails,
      requested: { ...baseDetails, gender: "FEMALE", regionCode: "UP" },
    });
    expect(lowRisk.autoApprove).toBe(true);
  });

  it("requires passcode when submission has a passcode, and blocks unknown devices", () => {
    const missingPass = evaluateProfileChangeAutoApproval({
      isVerified: true,
      isQuarantined: false,
      isPartial: false,
      createdAt: within1h,
      now,
      priorAutoOrApprovedCount: 0,
      hasPasscode: true,
      passcodeVerified: false,
      ownerTokenVerified: true,
      current: baseDetails,
      requested: { ...baseDetails, verticalCategory: "OBC" },
    });
    expect(missingPass.autoApprove).toBe(false);

    const unknownDevice = evaluateProfileChangeAutoApproval({
      isVerified: true,
      isQuarantined: false,
      isPartial: false,
      createdAt: within1h,
      now,
      priorAutoOrApprovedCount: 0,
      hasPasscode: false,
      passcodeVerified: false,
      ownerTokenVerified: false,
      current: baseDetails,
      requested: { ...baseDetails, verticalCategory: "OBC" },
    });
    expect(unknownDevice.autoApprove).toBe(false);
  });
});
