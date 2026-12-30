import { z } from "zod";
import {
  quarantineActionSchema,
  quarantineDecisionReasonCodeSchema,
  quarantineDuplicateResolutionSchema,
  quarantineStatusSchema,
} from "../core/enums";

export const quarantineDecisionReasonSchema = z.object({
  code: quarantineDecisionReasonCodeSchema,
  note: z.string().trim().max(1000).optional(),
});
export type QuarantineDecisionReason = z.infer<
  typeof quarantineDecisionReasonSchema
>;

export const quarantineReviewSchema = z
  .object({
    status: quarantineStatusSchema.exclude(["PENDING"]).optional(),
    action: quarantineActionSchema.optional(),
    decisionReason: quarantineDecisionReasonSchema.optional(),
    duplicateResolution: quarantineDuplicateResolutionSchema.optional(),
    resolutionNote: z.string().trim().max(1000).optional(),
  })
  .refine(
    (data) => Boolean(data.status || data.action || data.duplicateResolution),
    {
      message: "Provide status, action, or duplicateResolution",
    },
  )
  .refine(
    (data) =>
      Boolean(
        (data.resolutionNote && data.resolutionNote.trim().length > 0) ||
          data.decisionReason ||
          data.duplicateResolution,
      ),
    {
      message: "Provide resolutionNote or a structured decisionReason",
    },
  );
export type QuarantineReviewInput = z.infer<typeof quarantineReviewSchema>;

export const quarantineBulkActionSchema = z.object({
  ids: z.array(z.uuid()).min(1).max(50),
  action: z.enum(["DISMISS", "REJECT", "RETRY_PARSE"]),
  decisionReason: quarantineDecisionReasonSchema.optional(),
  resolutionNote: z.string().trim().max(1000).optional(),
});
export type QuarantineBulkActionInput = z.infer<
  typeof quarantineBulkActionSchema
>;

export interface QuarantineExistingSubmissionSummary {
  id: string;
  candidateName: string;
  rollNumber: string;
  shiftKey: string;
  verticalCategory: string;
  horizontalCategory: string;
  gender: string;
  regionCode: string | null;
  paperLanguage: string;
  sourceType: string;
  sourceUrl: string | null;
  rawScore: string | null;
  bonusMarks: string | null;
  accuracyPct: string | null;
  rightCount: number | null;
  wrongCount: number | null;
  unattemptedCount: number | null;
  createdAt: string;
}

export interface QuarantineCounts {
  total: number;
  pending: number;
  escalated: number;
  resolved: number;
  byReason: {
    PARSE_FAILURE_CAPTURE: number;
    CONFLICTING_DUPLICATE_ROLL: number;
    IMPOSSIBLE_SCORE_BOUNDS: number;
    TAMPERED_HTML_CHECKSUM: number;
  };
}

export interface QuarantineHtmlPreviewResponse {
  id: string;
  fileName: string | null;
  byteLength: number;
  sanitized: true;
  html: string;
}

export interface QuarantineRetryParseResult {
  ok: true;
  quarantineId: string;
  submissionId: string | null;
  quarantineStatus:
    | "PENDING"
    | "ESCALATED"
    | "APPROVED"
    | "REJECTED"
    | "DISMISSED";
  isQuarantined: boolean;
  quarantineReasons: string[];
  candidateName: string;
  rollNumber: string;
  questionCount: number;
  rawScore: string;
  parserProfileVersion: number;
}

export interface QuarantineBulkActionResult {
  action: "DISMISS" | "REJECT" | "RETRY_PARSE";
  succeeded: string[];
  failed: Array<{
    id: string;
    error: string;
    code?: string;
    failedFields?: string[];
  }>;
}
