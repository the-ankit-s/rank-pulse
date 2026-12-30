import {
  divBigIntRoundHalfUp,
  formatDecimal,
  type ObjectionItem,
  type ObjectionSummary,
  type ObjectionThresholds,
  parseDecimal,
  SCALE_FACTOR,
} from "@repo/shared";
import { cacheKeys, storage } from "../../lib/storage/cache";

export interface ObjectionQuestionAttempt {
  questionId: string;
  /** Canonicalized option key matching shuffled paper variants. */
  chosenCanonicalOptionKey: string | null;
  officialCanonicalOptionKey: string | null;
  attempted: boolean;
}

export interface ObjectionSubmissionInput {
  id: string;
  shiftKey: string;
  rawScore: string;
  isQuarantined?: boolean;
  attempts: ObjectionQuestionAttempt[];
}

export const DEFAULT_OBJECTION_THRESHOLDS: ObjectionThresholds = {
  cohortTopPct: 10,
  minCohortAttempts: 30,
  minRivalSharePct: 60,
  minLeadMultiple: 3,
};

/**
 * Crowdsourced wrong-question detector:
 * - Strictly excludes quarantined submissions.
 * - Isolates shift-wise top `cohortTopPct` (default 10%) cohort by raw score.
 * - Skips any question with `< minCohortAttempts` (default 30) top-cohort attempts.
 * - Aggregates shuffled variants by `canonicalOptionKey`.
 * - Flags `HIGH_OBJECTION_PRIORITY` ONLY when the leading non-official option captures
 *   `>= 60%` share AND beats the tentative official key by `>= 3x` (exact integer math).
 * - Suppresses split-vote tricky questions.
 */
export function detectWrongQuestions(options: {
  examCycleId: string;
  shiftKey: string;
  submissions: ObjectionSubmissionInput[];
  challengeFeeInr: number | null;
  thresholds?: Partial<ObjectionThresholds>;
}): ObjectionSummary {
  const thresholds: ObjectionThresholds = {
    ...DEFAULT_OBJECTION_THRESHOLDS,
    ...options.thresholds,
  };

  // Isolate clean submissions in the requested shift
  const shiftClean = options.submissions.filter(
    (s) => !s.isQuarantined && s.shiftKey === options.shiftKey,
  );

  // Select shift-wise top N% cohort (e.g. top 10%)
  const sortedDesc = [...shiftClean].sort((a, b) => {
    const sa = parseDecimal(a.rawScore);
    const sb = parseDecimal(b.rawScore);
    return sa > sb ? -1 : sa < sb ? 1 : a.id.localeCompare(b.id);
  });
  const cohortSize =
    sortedDesc.length === 0
      ? 0
      : Math.max(
          1,
          Math.ceil((sortedDesc.length * thresholds.cohortTopPct) / 100),
        );
  const topCohort = sortedDesc.slice(0, cohortSize);

  const byQuestion = new Map<
    string,
    {
      officialKey: string | null;
      totalAttempts: number;
      counts: Map<string, number>;
    }
  >();

  for (const sub of topCohort) {
    for (const att of sub.attempts) {
      if (!att.attempted || !att.chosenCanonicalOptionKey) continue;
      let bucket = byQuestion.get(att.questionId);
      if (!bucket) {
        bucket = {
          officialKey: att.officialCanonicalOptionKey,
          totalAttempts: 0,
          counts: new Map<string, number>(),
        };
        byQuestion.set(att.questionId, bucket);
      }
      if (!bucket.officialKey && att.officialCanonicalOptionKey) {
        bucket.officialKey = att.officialCanonicalOptionKey;
      }
      bucket.totalAttempts++;
      bucket.counts.set(
        att.chosenCanonicalOptionKey,
        (bucket.counts.get(att.chosenCanonicalOptionKey) ?? 0) + 1,
      );
    }
  }

  let skippedLowAttemptsCount = 0;
  const items: ObjectionItem[] = [];

  for (const [questionId, bucket] of byQuestion) {
    if (bucket.totalAttempts < thresholds.minCohortAttempts) {
      skippedLowAttemptsCount++;
      continue;
    }

    const total = bucket.totalAttempts;
    const officialKey = bucket.officialKey;
    const officialCount = officialKey
      ? (bucket.counts.get(officialKey) ?? 0)
      : 0;

    let leadingRivalKey: string | null = null;
    let leadingRivalCount = 0;
    for (const [optKey, count] of bucket.counts) {
      if (optKey === officialKey) continue;
      if (count > leadingRivalCount) {
        leadingRivalCount = count;
        leadingRivalKey = optKey;
      }
    }

    const rivalSharePct5 = divBigIntRoundHalfUp(
      BigInt(leadingRivalCount) * 100n * SCALE_FACTOR,
      BigInt(total),
    );
    const hasMinShare =
      BigInt(leadingRivalCount) * 100n >=
      BigInt(total) * BigInt(thresholds.minRivalSharePct);
    const hasMinLead =
      leadingRivalCount > 0 &&
      (officialCount === 0 ||
        leadingRivalCount >= officialCount * thresholds.minLeadMultiple);

    let priority: ObjectionItem["priority"] = "NO_OBJECTION";
    if (hasMinShare && hasMinLead) {
      priority = "HIGH_OBJECTION_PRIORITY";
    } else if (
      leadingRivalCount > officialCount &&
      leadingRivalCount * 100 >= total * 35
    ) {
      // Suppress split-vote tricky questions rather than firing false-positive objection alerts
      priority = "SUPPRESSED_SPLIT_VOTE";
    }

    const leadMultiple =
      officialCount > 0
        ? formatDecimal(
            divBigIntRoundHalfUp(
              BigInt(leadingRivalCount) * SCALE_FACTOR,
              BigInt(officialCount),
            ),
          )
        : leadingRivalCount > 0
          ? null
          : "0.00000";

    const optionRows = [...bucket.counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([canonicalOptionKey, count]) => ({
        canonicalOptionKey,
        count,
        sharePct: formatDecimal(
          divBigIntRoundHalfUp(
            BigInt(count) * 100n * SCALE_FACTOR,
            BigInt(total),
          ),
        ),
        isOfficialKey: canonicalOptionKey === officialKey,
      }));

    items.push({
      shiftKey: options.shiftKey,
      questionId,
      topCohortAttempts: total,
      officialKey,
      officialCount,
      leadingRivalKey,
      leadingRivalCount,
      leadingRivalSharePct: formatDecimal(rivalSharePct5),
      leadMultiple,
      priority,
      challengeFeeInr: options.challengeFeeInr,
      options: optionRows,
    });
  }

  // Sort high-priority objections first, then by rival share descending
  items.sort((a, b) => {
    const order = {
      HIGH_OBJECTION_PRIORITY: 0,
      SUPPRESSED_SPLIT_VOTE: 1,
      NO_OBJECTION: 2,
    };
    if (order[a.priority] !== order[b.priority]) {
      return order[a.priority] - order[b.priority];
    }
    return b.leadingRivalCount - a.leadingRivalCount;
  });

  return {
    examCycleId: options.examCycleId,
    shiftKey: options.shiftKey,
    challengeFeeInr: options.challengeFeeInr,
    thresholds,
    items,
    skippedLowAttemptsCount,
  };
}

export async function getCachedObjectionSummary(
  examCycleId: string,
  shiftKey: string,
): Promise<ObjectionSummary | null> {
  return storage.getItem<ObjectionSummary>(
    cacheKeys.objections(examCycleId, shiftKey),
  );
}

export async function cacheObjectionSummary(
  summary: ObjectionSummary,
): Promise<void> {
  await storage.setItem(
    cacheKeys.objections(summary.examCycleId, summary.shiftKey),
    summary,
  );
}
