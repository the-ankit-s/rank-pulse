import { describe, expect, it } from "bun:test";
import {
  evaluateClaimRisk,
  namesShareMeaningfulToken,
} from "../security/claim-risk";

describe("smart fake-claim risk engine", () => {
  it("matches Indian name variations and rejects unrelated names", () => {
    expect(namesShareMeaningfulToken("Ankit Singh", "ANKIT KUMAR SINGH")).toBe(
      true,
    );
    expect(namesShareMeaningfulToken("Mr. Rahul Verma", "VERMA RAHUL")).toBe(
      true,
    );
    expect(namesShareMeaningfulToken("Ankit", "ANKITH SINGH")).toBe(true);
    expect(namesShareMeaningfulToken("Ankit Singh", "PRIYA SHARMA")).toBe(
      false,
    );
  });

  it("blocks a second roll number inside the same exam cycle for regular users", () => {
    const res = evaluateClaimRisk({
      accountName: "Ankit Singh",
      target: {
        examCycleId: "c1",
        candidateKey: "roll-2",
        candidateName: "ANKIT SINGH",
        dobIso: null,
        gender: "MALE",
        verticalCategory: "SC",
        hasExistingPasscode: false,
      },
      pastOwned: [
        {
          examCycleId: "c1",
          candidateKey: "roll-1",
          candidateName: "ANKIT SINGH",
          dobIso: null,
          gender: "MALE",
          verticalCategory: "SC",
        },
      ],
      recentFailedAttempts: 0,
      recentSuccessfulClaims: 0,
    });
    expect(res.verdict).toBe("BLOCK");
    expect(res.signals).toContain("MULTI_ROLL_SAME_CYCLE");
  });

  it("blocks cross-exam impersonation using legal name + self-reported gender/category", () => {
    const res = evaluateClaimRisk({
      accountName: "Ankit Singh",
      target: {
        examCycleId: "c2",
        candidateKey: "roll-2",
        candidateName: "PRIYA SHARMA",
        dobIso: null,
        gender: "FEMALE",
        verticalCategory: "UR",
        hasExistingPasscode: false,
      },
      pastOwned: [
        {
          examCycleId: "c1",
          candidateKey: "roll-1",
          candidateName: "ANKIT SINGH",
          dobIso: null,
          gender: "MALE",
          verticalCategory: "SC",
        },
      ],
      recentFailedAttempts: 0,
      recentSuccessfulClaims: 0,
    });
    expect(res.verdict).toBe("BLOCK");
    expect(res.signals).toContain("PAST_NAME_MISMATCH");
    expect(res.signals).toContain("PAST_GENDER_MISMATCH");
    expect(res.signals).toContain("PAST_CATEGORY_MISMATCH");
  });

  it("avoids false blocks on a single self-reported gender typo when legal name matches", () => {
    const res = evaluateClaimRisk({
      accountName: "Ankit Singh",
      target: {
        examCycleId: "c2",
        candidateKey: "roll-2",
        candidateName: "ANKIT KUMAR SINGH",
        dobIso: null,
        gender: "FEMALE",
        verticalCategory: "SC",
        hasExistingPasscode: false,
      },
      pastOwned: [
        {
          examCycleId: "c1",
          candidateKey: "roll-1",
          candidateName: "ANKIT SINGH",
          dobIso: null,
          gender: "MALE",
          verticalCategory: "SC",
        },
      ],
      recentFailedAttempts: 0,
      recentSuccessfulClaims: 0,
    });
    expect(res.verdict).toBe("ALLOW");
    expect(res.signals).toContain("PAST_IDENTITY_MATCH");
  });

  it("blocks DOB mismatch only when both official sheets include DOB", () => {
    const blocked = evaluateClaimRisk({
      accountName: "Ankit Singh",
      target: {
        examCycleId: "c2",
        candidateKey: "roll-2",
        candidateName: "ANKIT SINGH",
        dobIso: "1998-05-10",
        gender: "MALE",
        verticalCategory: "SC",
        hasExistingPasscode: false,
      },
      pastOwned: [
        {
          examCycleId: "c1",
          candidateKey: "roll-1",
          candidateName: "ANKIT SINGH",
          dobIso: "2001-04-12",
          gender: "MALE",
          verticalCategory: "SC",
        },
      ],
      recentFailedAttempts: 0,
      recentSuccessfulClaims: 0,
    });
    expect(blocked.verdict).toBe("BLOCK");
    expect(blocked.signals).toContain("PAST_DOB_MISMATCH");
  });

  it("exempts SUPER_ADMIN for QA testing while still blocking passcode bypass", () => {
    const adminMulti = evaluateClaimRisk({
      isAdminBypass: true,
      accountName: "Super Admin",
      target: {
        examCycleId: "c1",
        candidateKey: "roll-2",
        candidateName: "TEST USER",
        dobIso: null,
        gender: "MALE",
        verticalCategory: "UR",
        hasExistingPasscode: false,
      },
      pastOwned: [
        {
          examCycleId: "c1",
          candidateKey: "roll-1",
          candidateName: "OTHER USER",
          dobIso: null,
          gender: "FEMALE",
          verticalCategory: "SC",
        },
      ],
      recentFailedAttempts: 5,
      recentSuccessfulClaims: 10,
    });
    expect(adminMulti.verdict).toBe("ALLOW");

    const adminPasscode = evaluateClaimRisk({
      isAdminBypass: true,
      accountName: "Super Admin",
      target: {
        examCycleId: "c1",
        candidateKey: "roll-2",
        candidateName: "TEST USER",
        dobIso: null,
        gender: "MALE",
        verticalCategory: "UR",
        hasExistingPasscode: true,
      },
      providedPasscodeVerified: false,
      pastOwned: [],
      recentFailedAttempts: 0,
      recentSuccessfulClaims: 0,
    });
    expect(adminPasscode.verdict).toBe("BLOCK");
    expect(adminPasscode.signals).toContain("EXISTING_PASSCODE_SET");
  });
});
