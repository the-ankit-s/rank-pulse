import type { AdminRole } from "@repo/shared";

export type AdminSection =
  | "overview"
  | "exam-cycles"
  | "latest-exams"
  | "parser"
  | "normalization"
  | "final-key"
  | "queue"
  | "objections"
  | "quarantine"
  | "candidates"
  | "users"
  | "data"
  | "broadcasts"
  | "settings"
  | "audit";

export const ROLE_LABELS: Record<AdminRole, string> = {
  SUPER_ADMIN: "Super Admin",
  KEY_MODERATOR: "Key Moderator",
  SUPPORT: "Support",
};

export const SECTION_ROLES: Record<AdminSection, readonly AdminRole[]> = {
  overview: ["SUPER_ADMIN", "KEY_MODERATOR", "SUPPORT"],
  "exam-cycles": ["SUPER_ADMIN", "KEY_MODERATOR"],
  "latest-exams": ["SUPER_ADMIN", "KEY_MODERATOR"],
  parser: ["SUPER_ADMIN", "KEY_MODERATOR"],
  normalization: ["SUPER_ADMIN", "KEY_MODERATOR"],
  "final-key": ["SUPER_ADMIN", "KEY_MODERATOR"],
  queue: ["SUPER_ADMIN", "KEY_MODERATOR"],
  objections: ["SUPER_ADMIN", "KEY_MODERATOR"],
  quarantine: ["SUPER_ADMIN", "KEY_MODERATOR"],
  candidates: ["SUPER_ADMIN", "KEY_MODERATOR", "SUPPORT"],
  users: ["SUPER_ADMIN", "KEY_MODERATOR", "SUPPORT"],
  data: ["SUPER_ADMIN"],
  broadcasts: ["SUPER_ADMIN"],
  settings: ["SUPER_ADMIN"],
  audit: ["SUPER_ADMIN", "KEY_MODERATOR", "SUPPORT"],
};

export function parseAdminRole(raw?: string | null): AdminRole | null {
  if (raw === "SUPER_ADMIN" || raw === "KEY_MODERATOR" || raw === "SUPPORT") {
    return raw;
  }
  return null;
}

export function canAccessSection(
  role: AdminRole | null,
  section: AdminSection,
): boolean {
  if (!role) return false;
  return SECTION_ROLES[section].includes(role);
}

export function isSuperAdmin(role: AdminRole | null): boolean {
  return role === "SUPER_ADMIN";
}

export function canManageCandidates(role: AdminRole | null): boolean {
  return role === "SUPER_ADMIN" || role === "SUPPORT";
}

export function canModerateCandidates(role: AdminRole | null): boolean {
  return role === "SUPER_ADMIN" || role === "KEY_MODERATOR";
}
