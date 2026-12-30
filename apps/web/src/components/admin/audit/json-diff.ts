import type { AuditLogCategory } from "@repo/shared";

export type DiffKind = "added" | "removed" | "changed" | "unchanged";

export interface FieldDiffRow {
  path: string;
  kind: DiffKind;
  before: string;
  after: string;
  isNoisy: boolean;
}

export interface JsonDiffLine {
  kind: "added" | "removed" | "unchanged";
  text: string;
}

export const NOISY_DIFF_KEYS = new Set([
  "updatedAt",
  "updatedBy",
  "createdAt",
  "id",
  "reason",
]);

export const AUDIT_CATEGORY_LABELS: Record<AuditLogCategory, string> = {
  ALL: "All",
  CONFIG: "Settings & Config",
  DESTRUCTIVE: "Destructive / Rollbacks",
  MODERATION: "Moderation",
  SECURITY: "Claims & Security",
  EXPORTS: "Exports",
};

function isNoisyPath(path: string): boolean {
  const leaf = path.split(".").pop() ?? path;
  return NOISY_DIFF_KEYS.has(leaf);
}

function formatDiffValue(value: unknown): string {
  if (value === undefined) return "—";
  if (value === null) return "null";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value);
}

function formatCompactValue(key: string, value: string): string {
  if (key.endsWith("Ms") && /^\d+$/.test(value)) {
    const ms = Number(value);
    if (ms >= 60_000 && ms % 60_000 === 0) return `${ms / 60_000}m`;
    if (ms >= 1_000 && ms % 1_000 === 0) return `${ms / 1_000}s`;
    return `${ms}ms`;
  }
  if (key.endsWith("Bytes") && /^\d+$/.test(value)) {
    const mb = Math.round((Number(value) / (1024 * 1024)) * 10) / 10;
    return `${mb} MB`;
  }
  return value.length > 28 ? `${value.slice(0, 26)}…` : value;
}

function flattenObject(
  input: unknown,
  prefix = "",
  out = new Map<string, string>(),
): Map<string, string> {
  if (input === null || input === undefined) {
    if (prefix) out.set(prefix, formatDiffValue(input));
    return out;
  }
  if (Array.isArray(input)) {
    if (prefix) out.set(prefix, JSON.stringify(input));
    return out;
  }
  if (typeof input === "object") {
    const entries = Object.entries(input as Record<string, unknown>);
    if (entries.length === 0 && prefix) {
      out.set(prefix, "{}");
      return out;
    }
    for (const [k, v] of entries) {
      const nextKey = prefix ? `${prefix}.${k}` : k;
      if (
        v !== null &&
        typeof v === "object" &&
        !Array.isArray(v) &&
        Object.keys(v as Record<string, unknown>).length > 0
      ) {
        flattenObject(v, nextKey, out);
      } else {
        out.set(nextKey, formatDiffValue(v));
      }
    }
    return out;
  }
  if (prefix) out.set(prefix, formatDiffValue(input));
  return out;
}

export function computeJsonDiff(
  beforeJson: Record<string, unknown> | null | undefined,
  afterJson: Record<string, unknown> | null | undefined,
): FieldDiffRow[] {
  const beforeMap = flattenObject(beforeJson ?? null);
  const afterMap = flattenObject(afterJson ?? null);
  const allKeys = [...new Set([...beforeMap.keys(), ...afterMap.keys()])].sort(
    (a, b) => a.localeCompare(b),
  );

  return allKeys.map((path) => {
    const hasBefore = beforeMap.has(path);
    const hasAfter = afterMap.has(path);
    const before = beforeMap.get(path) ?? "—";
    const after = afterMap.get(path) ?? "—";
    const isNoisy = isNoisyPath(path);

    if (!hasBefore && hasAfter) {
      return { path, kind: "added", before: "—", after, isNoisy };
    }
    if (hasBefore && !hasAfter) {
      return { path, kind: "removed", before, after: "—", isNoisy };
    }
    if (before !== after) {
      return { path, kind: "changed", before, after, isNoisy };
    }
    return { path, kind: "unchanged", before, after, isNoisy };
  });
}

/**
 * Produces a unified key-aligned line-by-line JSON diff for quick visual scanning.
 * Filters noisy metadata keys when `hideNoisy` is true.
 */
export function computeLineDiff(
  beforeJson: Record<string, unknown> | null | undefined,
  afterJson: Record<string, unknown> | null | undefined,
  hideNoisy = true,
): JsonDiffLine[] {
  const filterObj = (
    obj: Record<string, unknown> | null | undefined,
  ): Record<string, unknown> => {
    if (!obj) return {};
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(obj).sort((a, b) => a.localeCompare(b))) {
      if (hideNoisy && NOISY_DIFF_KEYS.has(k)) continue;
      out[k] = obj[k];
    }
    return out;
  };

  const b = filterObj(beforeJson);
  const a = filterObj(afterJson);
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])].sort(
    (x, y) => x.localeCompare(y),
  );

  const lines: JsonDiffLine[] = [{ kind: "unchanged", text: "{" }];
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (!key) continue;
    const comma = i < keys.length - 1 ? "," : "";
    const hasB = Object.hasOwn(b, key);
    const hasA = Object.hasOwn(a, key);
    const bVal = hasB ? JSON.stringify(b[key]) : "";
    const aVal = hasA ? JSON.stringify(a[key]) : "";

    if (hasB && hasA && bVal === aVal) {
      lines.push({
        kind: "unchanged",
        text: `  "${key}": ${aVal}${comma}`,
      });
    } else {
      if (hasB) {
        lines.push({
          kind: "removed",
          text: `  "${key}": ${bVal}${comma}`,
        });
      }
      if (hasA) {
        lines.push({
          kind: "added",
          text: `  "${key}": ${aVal}${comma}`,
        });
      }
    }
  }
  lines.push({ kind: "unchanged", text: "}" });
  return lines;
}

export function classifyAuditCategory(
  action: string,
): Exclude<AuditLogCategory, "ALL"> {
  const upper = action.toUpperCase();
  if (upper.includes("EXPORT")) return "EXPORTS";
  if (
    upper.includes("CLAIM") ||
    upper.includes("PASSCODE") ||
    upper.includes("UNCLAIM") ||
    upper.includes("AUTH")
  ) {
    return "SECURITY";
  }
  if (
    upper.includes("DELETE") ||
    upper.includes("ROLLBACK") ||
    upper.includes("PURGE") ||
    upper.includes("DISCARD") ||
    upper.includes("CANCEL") ||
    upper.includes("RESET") ||
    upper.includes("FREEZE") ||
    upper.includes("DEDUPE")
  ) {
    return "DESTRUCTIVE";
  }
  if (
    upper.includes("QUARANTINE") ||
    upper.includes("CANDIDATE") ||
    upper.includes("OBJECTION") ||
    upper.includes("PROFILE_CHANGE") ||
    upper.includes("DLQ_") ||
    upper.includes("FETCH_JOB") ||
    upper.includes("BROADCAST") ||
    upper.includes("RESCORE")
  ) {
    return "MODERATION";
  }
  return "CONFIG";
}

export function extractAuditReason(
  afterJson: Record<string, unknown> | null | undefined,
): string | null {
  if (!afterJson) return null;
  for (const key of ["reason", "resolutionNote", "note"]) {
    const val = afterJson[key];
    if (typeof val === "string" && val.trim().length > 0) {
      return val.trim();
    }
  }
  return null;
}

export function summarizeAuditChange(
  action: string,
  beforeJson: Record<string, unknown> | null | undefined,
  afterJson: Record<string, unknown> | null | undefined,
): string {
  const upperAction = action.toUpperCase();
  if (upperAction === "USER_CLAIM_BLOCKED_SUSPICIOUS" && afterJson) {
    const score =
      typeof afterJson.riskScore === "number"
        ? `risk ${afterJson.riskScore}`
        : null;
    const signals = Array.isArray(afterJson.riskSignals)
      ? afterJson.riskSignals
          .filter((s): s is string => typeof s === "string")
          .slice(0, 2)
          .join(", ")
      : null;
    return ["Blocked", score, signals].filter(Boolean).join(" · ");
  }
  if (
    (upperAction === "USER_CLAIMED_SUBMISSION" ||
      upperAction === "USER_AUTO_CLAIMED_SUBMISSION") &&
    afterJson
  ) {
    const method =
      typeof afterJson.claimMethod === "string"
        ? `via ${afterJson.claimMethod}`
        : typeof afterJson.source === "string"
          ? `via ${afterJson.source}`
          : "linked";
    return upperAction === "USER_AUTO_CLAIMED_SUBMISSION"
      ? `Auto-linked ${method}`
      : `Claimed ${method}`;
  }
  if (upperAction === "ADMIN_UNCLAIMED_SUBMISSION") {
    const reason = extractAuditReason(afterJson);
    return reason ? `Unclaimed · ${reason}` : "Owner unlinked";
  }
  if (!beforeJson && afterJson && typeof afterJson.exportedRows === "number") {
    return `Exported ${afterJson.exportedRows.toLocaleString()} row(s)`;
  }

  const diffs = computeJsonDiff(beforeJson, afterJson).filter(
    (d) => d.kind !== "unchanged" && !d.isNoisy,
  );
  if (diffs.length === 0) {
    const reason = extractAuditReason(afterJson);
    return reason ? "Note recorded" : "No config field delta";
  }

  const changedOnly = diffs.filter((d) => d.kind === "changed");
  const primary = changedOnly[0] ?? diffs[0];
  if (!primary) return "Updated";

  const leaf = primary.path.split(".").pop() ?? primary.path;
  if (primary.kind === "changed") {
    const snippet = `${leaf}: ${formatCompactValue(leaf, primary.before)} → ${formatCompactValue(leaf, primary.after)}`;
    return diffs.length > 1
      ? `${snippet} (+${diffs.length - 1} more)`
      : snippet;
  }
  if (primary.kind === "added") {
    const snippet = `+ ${leaf}: ${formatCompactValue(leaf, primary.after)}`;
    return diffs.length > 1
      ? `${snippet} (+${diffs.length - 1} more)`
      : snippet;
  }
  const snippet = `- ${leaf}`;
  return diffs.length > 1 ? `${snippet} (+${diffs.length - 1} more)` : snippet;
}

export function formatActorDisplay(actor: {
  actorUserId: string;
  actorEmail?: string | null;
  actorName?: string | null;
}): { label: string; isSystem: boolean } {
  if (actor.actorEmail) {
    return { label: actor.actorEmail, isSystem: false };
  }
  if (actor.actorName) {
    return { label: actor.actorName, isSystem: false };
  }
  const raw = actor.actorUserId;
  if (
    raw.startsWith("system:") ||
    raw.startsWith("system-") ||
    raw.startsWith("seed-")
  ) {
    const clean = raw
      .replace(/^system[:-]/i, "")
      .replace(/^seed[:-]/i, "Seed ")
      .replace(/[-_]+/g, " ")
      .trim()
      .split(" ")
      .filter(Boolean)
      .map((w) => w[0]?.toUpperCase() + w.slice(1).toLowerCase())
      .join(" ");
    return {
      label: clean ? `System · ${clean}` : "System",
      isSystem: true,
    };
  }
  return {
    label: raw.length > 16 ? `${raw.slice(0, 12)}…` : raw,
    isSystem: false,
  };
}

export function formatActionTitle(action: string): string {
  return action
    .split("_")
    .filter(Boolean)
    .map((p) => p[0] + p.slice(1).toLowerCase())
    .join(" ");
}

export function getActionBadgeVariant(
  action: string,
): "safe" | "reach" | "info" | "warning" | "neutral" {
  const upper = action.toUpperCase();
  if (
    upper.includes("PUBLISH") ||
    upper.includes("APPROVE") ||
    upper.includes("CREATE") ||
    upper.includes("RESTORE")
  ) {
    return "safe";
  }
  if (
    upper.includes("BLOCKED") ||
    upper.includes("ROLLBACK") ||
    upper.includes("DELETE") ||
    upper.includes("REJECT") ||
    upper.includes("PURGE") ||
    upper.includes("DISCARD") ||
    upper.includes("CANCEL")
  ) {
    return "reach";
  }
  if (upper.includes("UNCLAIM")) {
    return "warning";
  }
  if (upper.includes("AUTO_CLAIMED") || upper.includes("CLAIMED")) {
    return "safe";
  }
  if (
    upper.includes("QUARANTINE") ||
    upper.includes("DISMISS") ||
    upper.includes("ESCALATE") ||
    upper.includes("FREEZE")
  ) {
    return "warning";
  }
  if (
    upper.includes("UPDATE") ||
    upper.includes("UPSERT") ||
    upper.includes("EXPORT") ||
    upper.includes("RESCORE") ||
    upper.includes("ASSIGN")
  ) {
    return "info";
  }
  return "neutral";
}

export function resolveTargetHref(
  targetType: string,
  targetId: string,
  action?: string,
): string | null {
  const t = targetType.toLowerCase();
  const a = (action ?? "").toUpperCase();

  if (t === "runtime_settings") {
    return a.includes("TELEGRAM") ? "/admin/telegram" : "/admin/settings";
  }
  if (t === "exam_cycle") {
    return `/admin/exam-cycles?cycle=${encodeURIComponent(targetId)}`;
  }
  if (t === "parser_profile" || t === "exam_cycle_parser_variant") {
    return "/admin/parser";
  }
  if (t === "normalization_formula") {
    return "/admin/normalization";
  }
  if (t === "answer_key_release") {
    return "/admin/final-key";
  }
  if (t === "quarantine") {
    return "/admin/quarantine";
  }
  if (t === "fetch_job") {
    return "/admin/queue";
  }
  if (t === "dead_letter_job") {
    return "/admin/queue?qtab=dlq";
  }
  if (t === "submission" || t === "candidate") {
    return `/admin/candidates?q=${encodeURIComponent(targetId)}`;
  }
  if (t === "profile_change_request" || t === "submissions") {
    return "/admin/candidates";
  }
  if (t === "broadcast_note") {
    return "/admin/broadcasts";
  }
  return null;
}
