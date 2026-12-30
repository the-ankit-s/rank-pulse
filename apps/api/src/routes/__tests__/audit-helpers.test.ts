import { describe, expect, it } from "bun:test";
import {
  classifyAuditCategory,
  computeJsonDiff,
  computeLineDiff,
  extractAuditReason,
  formatActorDisplay,
  resolveTargetHref,
  summarizeAuditChange,
} from "../../../../web/src/components/admin/audit/json-diff";

describe("Audit Log Explorer helpers", () => {
  it("classifies real actions accurately with DESTRUCTIVE/EXPORTS precedence", () => {
    expect(classifyAuditCategory("AUDIT_LOGS_EXPORT")).toBe("EXPORTS");
    expect(classifyAuditCategory("CANDIDATE_RECORD_DELETE")).toBe(
      "DESTRUCTIVE",
    );
    expect(classifyAuditCategory("NORMALIZATION_FORMULA_ROLLBACK")).toBe(
      "DESTRUCTIVE",
    );
    expect(classifyAuditCategory("ANSWER_KEY_RELEASE_FREEZE")).toBe(
      "DESTRUCTIVE",
    );
    expect(classifyAuditCategory("QUARANTINE_DISMISS")).toBe("MODERATION");
    expect(classifyAuditCategory("CANDIDATE_PROFILE_CHANGE_APPROVED")).toBe(
      "MODERATION",
    );
    expect(classifyAuditCategory("DLQ_JOB_ACKNOWLEDGE")).toBe("MODERATION");
    expect(classifyAuditCategory("RUNTIME_SETTINGS_UPDATE")).toBe("CONFIG");
    expect(classifyAuditCategory("TELEGRAM_SETTINGS_UPDATE")).toBe("CONFIG");
    expect(classifyAuditCategory("PARSER_PROFILE_PUBLISH")).toBe("CONFIG");
  });

  it("summarizes real runtime_settings diffs while ignoring noisy metadata", () => {
    const before = {
      updatedAt: "2026-12-27T10:00:00.000Z",
      updatedBy: "admin-1",
      fetchTimeoutMs: 30000,
      hostConcurrency: 5,
    };
    const after = {
      updatedAt: "2026-12-27T12:00:00.000Z",
      updatedBy: "admin-2",
      fetchTimeoutMs: 45000,
      hostConcurrency: 5,
      reason: "SSC server is slow",
    };

    expect(extractAuditReason(after)).toBe("SSC server is slow");
    expect(summarizeAuditChange("RUNTIME_SETTINGS_UPDATE", before, after)).toBe(
      "fetchTimeoutMs: 30s → 45s",
    );

    const rows = computeJsonDiff(before, after).filter((r) => !r.isNoisy);
    expect(rows.some((r) => r.path === "updatedAt")).toBe(false);
    expect(rows.some((r) => r.path === "reason")).toBe(false);
  });

  it("renders friendly system actor names and preserves human emails", () => {
    expect(
      formatActorDisplay({
        actorUserId: "08aae1e2",
        actorEmail: "admin@rankmitra.local",
        actorName: "Super Admin",
      }),
    ).toEqual({ label: "admin@rankmitra.local", isSystem: false });

    expect(
      formatActorDisplay({
        actorUserId: "system:auto-profile-correct",
        actorEmail: null,
        actorName: null,
      }),
    ).toEqual({ label: "System · Auto Profile Correct", isSystem: true });

    expect(
      formatActorDisplay({
        actorUserId: "seed-ssc-cpo",
        actorEmail: null,
        actorName: null,
      }),
    ).toEqual({ label: "System · Seed Ssc Cpo", isSystem: true });
  });

  it("resolves accurate deep links for all target types and Telegram settings", () => {
    expect(
      resolveTargetHref("runtime_settings", "1", "TELEGRAM_SETTINGS_UPDATE"),
    ).toBe("/admin/telegram");
    expect(
      resolveTargetHref("runtime_settings", "1", "RUNTIME_SETTINGS_UPDATE"),
    ).toBe("/admin/settings");
    expect(resolveTargetHref("dead_letter_job", "dlq-1")).toBe(
      "/admin/queue?qtab=dlq",
    );
    expect(resolveTargetHref("fetch_job", "job-1")).toBe("/admin/queue");
    expect(resolveTargetHref("submission", "sub-1")).toBe(
      "/admin/candidates?q=sub-1",
    );
    expect(resolveTargetHref("exam_cycle_parser_variant", "v-1")).toBe(
      "/admin/parser",
    );
    expect(resolveTargetHref("audit_logs", "export")).toBeNull();
  });

  it("computes line-by-line JSON diff excluding noisy metadata by default", () => {
    const lines = computeLineDiff(
      { updatedAt: "old", timeoutMs: 30000 },
      { updatedAt: "new", timeoutMs: 45000, enabled: true },
      true,
    );
    expect(lines.some((l) => l.text.includes("updatedAt"))).toBe(false);
    expect(
      lines.some((l) => l.kind === "removed" && l.text.includes("30000")),
    ).toBe(true);
    expect(
      lines.some((l) => l.kind === "added" && l.text.includes("45000")),
    ).toBe(true);
    expect(
      lines.some((l) => l.kind === "added" && l.text.includes("enabled")),
    ).toBe(true);
  });
});
