import { describe, expect, it } from "bun:test";
import {
  claimSubmissionInputSchema,
  finalKeyRefreshRequestSchema,
  meProfileDtoSchema,
  resetPasscodeByUrlSchema,
  rollNumberLoginSchema,
} from "@repo/shared";
import { app } from "../../app";
import { computeCandidateKey } from "../../lib/security/candidate-key";
import { storage } from "../../lib/storage/cache";
import { extractUrlEncKey, normalizeEncKeyInput } from "../me";
import {
  getRemainingRefreshCooldownMs,
  REFRESH_COOLDOWN_MS,
  setRefreshCooldown,
} from "../submissions/helpers";

describe("account-gated refresh-final-key, claiming, and recovery contracts", () => {
  it("validates refresh, claim, roll+dob login, and passcode reset schemas", () => {
    expect(finalKeyRefreshRequestSchema.safeParse({}).success).toBe(true);
    expect(
      finalKeyRefreshRequestSchema.safeParse({
        url: "https://ssc.gov.in/key/1",
      }).success,
    ).toBe(true);
    expect(
      finalKeyRefreshRequestSchema.safeParse({
        url: "not-a-url",
      }).success,
    ).toBe(false);

    expect(
      claimSubmissionInputSchema.safeParse({
        sourceUrl: "https://sscexams.cbexams.com/sheet.aspx?enckey=abc",
      }).success,
    ).toBe(true);
    expect(
      claimSubmissionInputSchema.safeParse({
        enckey: "1NkhnqSVJ4Pzudrwqas",
      }).success,
    ).toBe(true);
    expect(
      claimSubmissionInputSchema.safeParse({
        examCycleId: "00000000-0000-4000-8000-000000000001",
        rollNumber: "226130049110",
        password: "MyPassword1",
      }).success,
    ).toBe(true);
    expect(
      claimSubmissionInputSchema.safeParse({
        examCycleId: "00000000-0000-4000-8000-000000000001",
        rollNumber: "226130049110",
        dob: "2000-01-15",
      }).success,
    ).toBe(true);
    expect(claimSubmissionInputSchema.safeParse({}).success).toBe(false);

    expect(
      extractUrlEncKey(
        "https://sscexams.cbexams.com/ViewCandResponse.aspx?enckey=1NkhnqSVJ4Pzudrwqas",
      ),
    ).toBe("1NkhnqSVJ4Pzudrwqas");
    expect(normalizeEncKeyInput("enckey=1NkhnqSVJ4Pzudrwqas")).toBe(
      "1NkhnqSVJ4Pzudrwqas",
    );
    expect(
      extractUrlEncKey("https://ssc.digialm.com/sheet.html?foo=bar"),
    ).toBeNull();

    expect(
      meProfileDtoSchema.safeParse({
        id: "u1",
        name: "Ankit",
        email: "ankit@example.com",
        image: "https://lh3.googleusercontent.com/photo.jpg",
        role: "USER",
        emailVerified: true,
        providers: ["google"],
        hasPasswordAccount: false,
        createdAt: "2026-12-30T00:00:00.000Z",
        stats: {
          submissionsCount: 1,
          verifiedCount: 1,
          pendingChangesCount: 0,
        },
      }).success,
    ).toBe(true);

    expect(
      rollNumberLoginSchema.safeParse({
        examCycleId: "00000000-0000-4000-8000-000000000001",
        rollNumber: "226130049110",
        dob: "2000-01-15",
      }).success,
    ).toBe(true);
    expect(
      rollNumberLoginSchema.safeParse({
        examCycleId: "00000000-0000-4000-8000-000000000001",
        rollNumber: "226130049110",
        dob: "15-01-2000",
      }).success,
    ).toBe(false);

    expect(
      resetPasscodeByUrlSchema.safeParse({
        examCycleId: "00000000-0000-4000-8000-000000000001",
        sourceUrl: "https://sscexams.cbexams.com/sheet.aspx?enckey=abc",
        newPassword: "NewPassword1",
      }).success,
    ).toBe(true);
  });

  it("tracks refresh cooldown in unstorage and expires cleanly after 15 minutes", async () => {
    const subId = "00000000-0000-4000-8000-00000000cafe";
    const key = `refresh-final-key:cooldown:${subId}`;
    const baseNow = 1_700_000_000_000;
    try {
      expect(await getRemainingRefreshCooldownMs(subId, baseNow)).toBe(0);
      await setRefreshCooldown(subId, baseNow);
      const remaining = await getRemainingRefreshCooldownMs(
        subId,
        baseNow + 60_000,
      );
      expect(remaining).toBe(REFRESH_COOLDOWN_MS - 60_000);
      expect(
        await getRemainingRefreshCooldownMs(
          subId,
          baseNow + REFRESH_COOLDOWN_MS,
        ),
      ).toBe(0);
    } finally {
      await storage.removeItem(key);
    }
  });

  it("computes deterministic candidateKey for normalized roll numbers", () => {
    expect(computeCandidateKey("226130049110", "s")).toBe(
      computeCandidateKey(" 226130049110 ", "s"),
    );
    expect(computeCandidateKey("226130049110", "s")).not.toBe(
      computeCandidateKey("999999999999", "s"),
    );
  });

  it("protects /api/me/*, refresh-final-key, and request-profile-change when unauthenticated", async () => {
    for (const req of [
      app.request("/api/me/profile"),
      app.request("/api/me/submissions"),
      app.request("/api/me/profile-change-requests"),
      app.request("/api/me/export"),
      app.request("/api/me/claim-submission", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          sourceUrl: "https://sscexams.cbexams.com/sheet.aspx?enckey=abc",
        }),
      }),
      app.request(
        "/api/submissions/00000000-0000-4000-8000-000000000001/refresh-final-key",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({}),
        },
      ),
      app.request(
        "/api/submissions/00000000-0000-4000-8000-000000000001/request-profile-change",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({}),
        },
      ),
      app.request("/api/submissions/reset-passcode", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          examCycleId: "00000000-0000-4000-8000-000000000001",
          sourceUrl: "https://sscexams.cbexams.com/sheet.aspx?enckey=abc",
        }),
      }),
    ]) {
      const res = await req;
      expect([401, 503]).toContain(res.status);
    }
  });
});
