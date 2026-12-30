import type { AdminRole } from "@repo/shared";
import { z } from "zod";

/** Canonical UUID route/query parameter validator shared across all API routes. */
export const uuidParamSchema = z.uuid();

/** Narrow Better Auth role string to a strict AdminRole (defaults least-privileged). */
export function toAdminRole(role: string): AdminRole {
  if (
    role === "SUPER_ADMIN" ||
    role === "KEY_MODERATOR" ||
    role === "SUPPORT"
  ) {
    return role;
  }
  return "SUPPORT";
}

/** Escapes a CSV cell and neutralizes spreadsheet formula injection (CWE-1236). */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Escapes SQL LIKE/ILIKE wildcard metacharacters using backslash escaping. */
export function escapeLikePattern(raw: string): string {
  return raw.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}
