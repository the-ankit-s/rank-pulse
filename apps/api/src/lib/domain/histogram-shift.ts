import type {
  Gender,
  ProfileDetailsSnapshot,
  VerticalCategory,
} from "@repo/shared";
import { and, desc, eq, schema, sql } from "../infra/db";

type DbTx = Parameters<
  Parameters<
    NonNullable<ReturnType<typeof import("../infra/db").getDb>>["transaction"]
  >[0]
>[0];

export const AUTO_CORRECT_GRACE_MS = 24 * 60 * 60 * 1000;

export function profileDetailsDiffer(
  current: ProfileDetailsSnapshot,
  requested: ProfileDetailsSnapshot,
): boolean {
  if (current.verticalCategory !== requested.verticalCategory) return true;
  if (current.horizontalCategory !== requested.horizontalCategory) return true;
  if (current.gender !== requested.gender) return true;
  if ((current.regionCode ?? null) !== (requested.regionCode ?? null)) {
    return true;
  }
  if (current.paperLanguage !== requested.paperLanguage) return true;
  return (
    JSON.stringify(current.extraFields ?? {}) !==
    JSON.stringify(requested.extraFields ?? {})
  );
}

/**
 * Pure risk-gated auto-approval engine for candidate profile-change requests.
 * Approves automatically ONLY when all safety checks pass; otherwise routes
 * the request to the admin Change Requests queue.
 */
export function evaluateProfileChangeAutoApproval(params: {
  isVerified: boolean;
  isQuarantined: boolean;
  isPartial: boolean;
  createdAt: Date;
  now?: Date;
  priorAutoOrApprovedCount: number;
  hasPasscode: boolean;
  passcodeVerified: boolean;
  ownerTokenVerified: boolean;
  current: ProfileDetailsSnapshot;
  requested: ProfileDetailsSnapshot;
}): { autoApprove: boolean; reason: string } {
  if (!params.isVerified || params.isQuarantined || params.isPartial) {
    return {
      autoApprove: false,
      reason:
        "Submission is not in a verified active state; admin review required.",
    };
  }
  if (params.priorAutoOrApprovedCount >= 1) {
    return {
      autoApprove: false,
      reason:
        "One-time automatic self-correction already used; admin review required.",
    };
  }
  if (params.hasPasscode && !params.passcodeVerified) {
    return {
      autoApprove: false,
      reason:
        "Passcode verification required for automatic update; routed to admin.",
    };
  }
  if (!params.ownerTokenVerified && !params.passcodeVerified) {
    return {
      autoApprove: false,
      reason:
        "Submitted from a different device without passcode verification; routed to admin.",
    };
  }

  const now = params.now ?? new Date();
  const ageMs = now.getTime() - params.createdAt.getTime();
  const withinGrace = ageMs <= AUTO_CORRECT_GRACE_MS;

  const onlyLowRiskFields =
    params.current.verticalCategory === params.requested.verticalCategory &&
    params.current.horizontalCategory === params.requested.horizontalCategory &&
    (params.current.gender === params.requested.gender ||
      params.current.gender === "NONE");

  if (onlyLowRiskFields) {
    return {
      autoApprove: true,
      reason:
        "Auto-approved: owner-verified low-risk update (blank gender fill, region, or language).",
    };
  }

  if (withinGrace) {
    return {
      autoApprove: true,
      reason:
        "Auto-approved: first owner-verified correction within 24-hour grace window.",
    };
  }

  return {
    autoApprove: false,
    reason:
      "Outside the 24-hour self-correction grace window for category/gender change; routed to admin.",
  };
}

/**
 * Atomically shifts histogram counts (-1 old bucket, +1 new bucket) inside a Drizzle
 * transaction whenever a verified, non-quarantined, non-partial submission changes
 * verticalCategory or gender. Keeps sum(histograms.count) === verifiedCleanCount exact.
 */
export async function shiftSubmissionHistogramBucket(
  tx: DbTx,
  params: {
    submissionId: string;
    examCycleId: string;
    shiftKey: string;
    isVerified: boolean;
    isQuarantined: boolean;
    isPartial: boolean;
    oldVertical: VerticalCategory;
    oldGender: Gender;
    newVertical: VerticalCategory;
    newGender: Gender;
  },
): Promise<boolean> {
  if (!params.isVerified || params.isQuarantined || params.isPartial) {
    return false;
  }
  if (
    params.oldVertical === params.newVertical &&
    params.oldGender === params.newGender
  ) {
    return false;
  }

  const [latestSnap] = await tx
    .select({ rawScore: schema.scoreSnapshots.rawScore })
    .from(schema.scoreSnapshots)
    .where(
      and(
        eq(schema.scoreSnapshots.examCycleId, params.examCycleId),
        eq(schema.scoreSnapshots.submissionId, params.submissionId),
      ),
    )
    .orderBy(desc(schema.scoreSnapshots.version))
    .limit(1);

  if (!latestSnap) return false;

  // Decrement old bucket (never drops below zero).
  await tx
    .update(schema.histograms)
    .set({
      count: sql`GREATEST(${schema.histograms.count} - 1, 0)`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.histograms.examCycleId, params.examCycleId),
        eq(schema.histograms.keyVersion, 1),
        eq(schema.histograms.shiftKey, params.shiftKey),
        eq(schema.histograms.verticalCategory, params.oldVertical),
        eq(schema.histograms.gender, params.oldGender),
        eq(schema.histograms.scoreBucket, latestSnap.rawScore),
      ),
    );

  // Upsert & increment new bucket.
  await tx
    .insert(schema.histograms)
    .values({
      examCycleId: params.examCycleId,
      keyVersion: 1,
      shiftKey: params.shiftKey,
      verticalCategory: params.newVertical,
      gender: params.newGender,
      scoreBucket: latestSnap.rawScore,
      count: 1,
    })
    .onConflictDoUpdate({
      target: [
        schema.histograms.examCycleId,
        schema.histograms.keyVersion,
        schema.histograms.shiftKey,
        schema.histograms.verticalCategory,
        schema.histograms.gender,
        schema.histograms.scoreBucket,
      ],
      set: {
        count: sql`${schema.histograms.count} + 1`,
        updatedAt: new Date(),
      },
    });

  return true;
}
