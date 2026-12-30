import { describe, expect, it } from "bun:test";
import {
  classifyAuditCategory,
  getActionBadgeVariant,
  summarizeAuditChange,
} from "./json-diff";

describe("admin audit SECURITY classification & summaries", () => {
  it("classifies claim, passcode, and unclaim actions into SECURITY", () => {
    expect(classifyAuditCategory("USER_CLAIMED_SUBMISSION")).toBe("SECURITY");
    expect(classifyAuditCategory("USER_AUTO_CLAIMED_SUBMISSION")).toBe(
      "SECURITY",
    );
    expect(classifyAuditCategory("USER_CLAIM_BLOCKED_SUSPICIOUS")).toBe(
      "SECURITY",
    );
    expect(classifyAuditCategory("ADMIN_UNCLAIMED_SUBMISSION")).toBe(
      "SECURITY",
    );
    expect(classifyAuditCategory("CANDIDATE_PASSCODE_RESET")).toBe("SECURITY");
    expect(classifyAuditCategory("RUNTIME_SETTINGS_UPDATE")).toBe("CONFIG");
  });

  it("maps claim security actions to semantic badge variants", () => {
    expect(getActionBadgeVariant("USER_CLAIM_BLOCKED_SUSPICIOUS")).toBe(
      "reach",
    );
    expect(getActionBadgeVariant("ADMIN_UNCLAIMED_SUBMISSION")).toBe("warning");
    expect(getActionBadgeVariant("USER_CLAIMED_SUBMISSION")).toBe("safe");
    expect(getActionBadgeVariant("USER_AUTO_CLAIMED_SUBMISSION")).toBe("safe");
  });

  it("formats readable one-line summaries for blocked, claimed, and unclaimed events", () => {
    expect(
      summarizeAuditChange("USER_CLAIM_BLOCKED_SUSPICIOUS", null, {
        riskScore: 120,
        riskSignals: ["MULTI_ROLL_SAME_CYCLE", "PAST_NAME_MISMATCH"],
      }),
    ).toBe("Blocked · risk 120 · MULTI_ROLL_SAME_CYCLE, PAST_NAME_MISMATCH");

    expect(
      summarizeAuditChange("USER_CLAIMED_SUBMISSION", null, {
        claimMethod: "ROLL_PASSCODE",
      }),
    ).toBe("Claimed via ROLL_PASSCODE");

    expect(
      summarizeAuditChange("USER_AUTO_CLAIMED_SUBMISSION", null, {
        source: "auto-link",
      }),
    ).toBe("Auto-linked via auto-link");

    expect(
      summarizeAuditChange("ADMIN_UNCLAIMED_SUBMISSION", null, {
        reason: "QA cleanup",
      }),
    ).toBe("Unclaimed · QA cleanup");
  });
});
