import { z } from "zod";
import { adminRoleSchema } from "../core/enums";

export const broadcastStatusSchema = z.enum([
  "DRAFT",
  "SCHEDULED",
  "PUBLISHED",
]);

export const broadcastNoteInputSchema = z.object({
  channel: z.string().trim().min(1).max(64).default("@Rankmitra"),
  title: z.string().trim().min(2).max(200),
  body: z.string().trim().min(2).max(4000),
  categoryTag: z.string().trim().min(1).max(64).default("CUTOFF_UPDATE"),
  status: broadcastStatusSchema.default("DRAFT"),
  scheduledAt: z.iso.datetime().nullable().optional(),
});
export type BroadcastNoteInput = z.infer<typeof broadcastNoteInputSchema>;

export const broadcastNoteUpdateSchema = broadcastNoteInputSchema.partial();
export type BroadcastNoteUpdateInput = z.infer<
  typeof broadcastNoteUpdateSchema
>;

export const AUDIT_LOG_CATEGORIES = [
  "ALL",
  "CONFIG",
  "DESTRUCTIVE",
  "MODERATION",
  "SECURITY",
  "EXPORTS",
] as const;
export const auditLogCategorySchema = z.enum(AUDIT_LOG_CATEGORIES);
export type AuditLogCategory = z.infer<typeof auditLogCategorySchema>;

export const auditLogQuerySchema = z.object({
  q: z.string().trim().min(1).max(200).optional(),
  actorRole: adminRoleSchema.optional(),
  actorUserId: z.string().trim().min(1).max(200).optional(),
  action: z.string().trim().min(1).max(120).optional(),
  category: auditLogCategorySchema.optional(),
  targetType: z.string().trim().min(1).max(120).optional(),
  targetId: z.string().trim().min(1).max(200).optional(),
  requestId: z.string().trim().min(1).max(200).optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type AuditLogQuery = z.infer<typeof auditLogQuerySchema>;

export interface AuditLogActorFacet {
  id: string;
  email: string | null;
  name: string | null;
  role: z.infer<typeof adminRoleSchema>;
  isSystem: boolean;
  count: number;
}

export interface AuditLogFacetsResponse {
  actions: string[];
  targetTypes: string[];
  actors: AuditLogActorFacet[];
  last24hCount: number;
  destructive24hCount: number;
  exports24hCount: number;
  blockedClaims24hCount: number;
  activeActors24hCount: number;
  categoryCounts: Record<AuditLogCategory, number>;
}

export interface CycleShiftSummary {
  shiftKey: string;
  candidateCount: number;
}
