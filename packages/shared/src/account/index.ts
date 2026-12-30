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
    enckey: z.string().trim().min(6).max(256).optional(),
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
    const hasEncKey = Boolean(data.enckey);
    const hasPasscodeById = Boolean(data.submissionId && data.password);
    const hasPasscodeByRoll = Boolean(
      data.examCycleId && data.rollNumber && data.password,
    );
    const hasRollDob = Boolean(data.examCycleId && data.rollNumber && data.dob);
    if (
      !hasUrl &&
      !hasEncKey &&
      !hasPasscodeById &&
      !hasPasscodeByRoll &&
      !hasRollDob
    ) {
      ctx.addIssue({
        code: "custom",
        message:
          "Provide your official answer-key URL, enckey token, or Exam + Roll No. + passcode.",
      });
    }
  });
export type ClaimSubmissionInput = z.infer<typeof claimSubmissionInputSchema>;

export const meProfileDtoSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string().email(),
  image: z.string().nullable().default(null),
  role: z.string(),
  emailVerified: z.boolean(),
  providers: z.array(z.string()).default([]),
  hasPasswordAccount: z.boolean().default(false),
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
  accuracyPct: z.string().nullable().default(null),
  rightCount: z.number().int().nonnegative().default(0),
  wrongCount: z.number().int().nonnegative().default(0),
  unattemptedCount: z.number().int().nonnegative().default(0),
  overallAvgRaw: z.string().nullable().default(null),
  shiftAvgRaw: z.string().nullable().default(null),
  deltaVsOverallAvg: z.string().nullable().default(null),
  strongestSubject: z
    .object({ label: z.string(), delta: z.string() })
    .nullable()
    .default(null),
  weakestSubject: z
    .object({ label: z.string(), delta: z.string() })
    .nullable()
    .default(null),
  overallRank: z.number().int().positive().nullable(),
  overallTotal: z.number().int().nonnegative(),
  overallPercentile: z.string().nullable().default(null),
  shiftRank: z.number().int().positive().nullable(),
  shiftTotal: z.number().int().nonnegative(),
  categoryRank: z.number().int().positive().nullable(),
  categoryTotal: z.number().int().nonnegative(),
  isVerified: z.boolean(),
  isQuarantined: z.boolean(),
  isPartial: z.boolean(),
  sourceType: z.string(),
  hasSourceUrl: z.boolean().default(false),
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
