import { z } from "zod";
import {
  profileChangeStatusSchema,
  profileDetailsSnapshotSchema,
} from "../contracts";

/**
 * Toggle to temporarily hide public HTML response-sheet upload from student UI
 * until server-side legitimacy verification is introduced.
 */
export const PUBLIC_HTML_UPLOAD_ENABLED = false;

export const claimSubmissionInputSchema = z
  .object({
    sourceUrl: z.url().optional(),
    submissionId: z.uuid().optional(),
    password: z.string().min(1).max(200).optional(),
    examCycleId: z.uuid().optional(),
    rollNumber: z.string().trim().min(1).max(64).optional(),
    dob: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format")
      .optional(),
  })
  .superRefine((data, ctx) => {
    const hasUrl = Boolean(data.sourceUrl);
    const hasPasscode = Boolean(data.submissionId && data.password);
    const hasRollDob = Boolean(data.examCycleId && data.rollNumber && data.dob);
    if (!hasUrl && !hasPasscode && !hasRollDob) {
      ctx.addIssue({
        code: "custom",
        message:
          "Provide your official response-sheet URL, Scorecard ID + passcode, or Exam + Roll No. + Date of Birth.",
      });
    }
  });
export type ClaimSubmissionInput = z.infer<typeof claimSubmissionInputSchema>;

export const meProfileDtoSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string().email(),
  role: z.string(),
  emailVerified: z.boolean(),
  createdAt: z.string(),
  stats: z.object({
    submissionsCount: z.number().int().nonnegative(),
    verifiedCount: z.number().int().nonnegative(),
    pendingChangesCount: z.number().int().nonnegative(),
  }),
});
export type MeProfileDto = z.infer<typeof meProfileDtoSchema>;

export const meSubmissionSummaryDtoSchema = z.object({
  id: z.uuid(),
  examCycleId: z.uuid(),
  examCycleName: z.string(),
  examCycleSlug: z.string(),
  rollNumber: z.string(),
  candidateName: z.string(),
  shiftKey: z.string(),
  verticalCategory: z.string(),
  rawScore: z.string().nullable(),
  normalizedScore: z.string().nullable(),
  overallRank: z.number().int().positive().nullable(),
  overallTotal: z.number().int().nonnegative(),
  shiftRank: z.number().int().positive().nullable(),
  shiftTotal: z.number().int().nonnegative(),
  categoryRank: z.number().int().positive().nullable(),
  categoryTotal: z.number().int().nonnegative(),
  isVerified: z.boolean(),
  isQuarantined: z.boolean(),
  isPartial: z.boolean(),
  sourceType: z.string(),
  hasPasscode: z.boolean(),
  shareToken: z.string().nullable(),
  createdAt: z.string(),
});
export type MeSubmissionSummaryDto = z.infer<
  typeof meSubmissionSummaryDtoSchema
>;

export const meProfileChangeRequestDtoSchema = z.object({
  id: z.uuid(),
  submissionId: z.uuid(),
  examCycleName: z.string(),
  rollNumber: z.string(),
  status: profileChangeStatusSchema,
  currentDetails: profileDetailsSnapshotSchema,
  requestedDetails: profileDetailsSnapshotSchema,
  reasonNote: z.string().nullable(),
  resolutionNote: z.string().nullable(),
  createdAt: z.string(),
  reviewedAt: z.string().nullable(),
});
export type MeProfileChangeRequestDto = z.infer<
  typeof meProfileChangeRequestDtoSchema
>;
