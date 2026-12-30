import { z } from "zod";
import type { adminRoleSchema } from "../core/enums";

export const adminUsersQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  role: z.enum(["USER", "SUPER_ADMIN", "KEY_MODERATOR", "SUPPORT"]).optional(),
  provider: z.enum(["google", "credential"]).optional(),
  hasMultiRoll: z
    .union([z.boolean(), z.enum(["true", "false"])])
    .transform((v) => v === true || v === "true")
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type AdminUsersQuery = z.infer<typeof adminUsersQuerySchema>;

export interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: string;
  emailVerified: boolean;
  providers: string[];
  claimedCount: number;
  multiRollCycleCount: number;
  blockedClaimsCount: number;
  activeSessionsCount: number;
  lastActiveAt: string | null;
  createdAt: string;
}

export interface AdminUsersSummary {
  totalUsers: number;
  googleUsers: number;
  emailUsers: number;
  multiRollAccounts: number;
  totalClaimedScorecards: number;
}

export interface AdminUsersListResponse {
  items: AdminUserRow[];
  total: number;
  summary: AdminUsersSummary;
}

export interface AdminUserClaimedSubmission {
  id: string;
  examCycleId: string;
  examCycleName: string;
  examCycleSlug: string;
  rollNumber: string;
  candidateName: string;
  shiftKey: string;
  verticalCategory: string;
  rawScore: string | null;
  isVerified: boolean;
  isQuarantined: boolean;
  hasPasscode: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUserAuditEvent {
  id: string;
  action: string;
  targetType: string;
  targetId: string;
  afterJson: Record<string, unknown> | null;
  createdAt: string;
}

export interface AdminUserDetailResponse {
  user: Omit<AdminUserRow, "multiRollCycleCount" | "blockedClaimsCount"> & {
    multiRollCycleCount: number;
    blockedClaimsCount: number;
  };
  submissions: AdminUserClaimedSubmission[];
  recentSecurityEvents: AdminUserAuditEvent[];
}

export interface AdminSecurityPostureDto {
  googleOAuthConfigured: boolean;
  googleCallbackUrl: string;
  publicHtmlUploadEnabled: boolean;
  claimRateLimit: string;
  localClaimCheckRateLimit: string;
  riskThresholds: {
    warn: number;
    block: number;
  };
  adminMultiRollExempt: boolean;
  adminRoleValues: readonly z.infer<typeof adminRoleSchema>[];
}
