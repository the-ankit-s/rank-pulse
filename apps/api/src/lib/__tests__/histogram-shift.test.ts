import { describe, expect, it } from "bun:test";
import type { ProfileDetailsSnapshot } from "@repo/shared";
import {
  AUTO_CORRECT_GRACE_MS,
  evaluateProfileChangeAutoApproval,
  profileDetailsDiffer,
} from "../domain/histogram-shift";

const baseDetails: ProfileDetailsSnapshot = {
  verticalCategory: "UR",
  horizontalCategory: "NONE",
  gender: "NONE",
  regionCode: "DL",
  paperLanguage: "EN",
  extraFields: {},
};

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

  it("auto-approves first authenticated owner category correction within 24h", () => {
    const res = evaluateProfileChangeAutoApproval({
      isVerified: true,
      isQuarantined: false,
      isPartial: false,
      createdAt: within1h,
      now,
      priorAutoOrApprovedCount: 0,
      ownerUserVerified: true,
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
      ownerUserVerified: true,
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
      ownerUserVerified: true,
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
      ownerUserVerified: true,
      current: baseDetails,
      requested: { ...baseDetails, gender: "FEMALE", regionCode: "UP" },
    });
    expect(lowRisk.autoApprove).toBe(true);
  });

  it("blocks unverified / non-owner requests from auto-approval", () => {
    const unowned = evaluateProfileChangeAutoApproval({
      isVerified: true,
      isQuarantined: false,
      isPartial: false,
      createdAt: within1h,
      now,
      priorAutoOrApprovedCount: 0,
      ownerUserVerified: false,
      current: baseDetails,
      requested: { ...baseDetails, verticalCategory: "OBC" },
    });
    expect(unowned.autoApprove).toBe(false);
  });
});
