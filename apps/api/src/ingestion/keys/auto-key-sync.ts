import type {
  FinalKeyEntry,
  KeySyncCandidateVoteDto,
  ParsedQuestion,
} from "@repo/shared";
import {
  buildStatsSnapshot,
  rebuildCycleHistograms,
} from "../../analytics/aggregator/snapshot-builder";
import { and, eq, getDb, inArray, schema, sql } from "../../lib/infra/db";
import { getRuntimeSettings } from "../../lib/settings/runtime-settings";
import { logger } from "../../logger";
import { runChunkedFinalKeyRescore } from "./rescore";

export interface StoredResponseKeyRow {
  questionId: string;
  chosenOption: string;
  officialKey: string;
  status: string;
}

export interface KeyDiffItem {
  questionId: string;
  previousOfficialKey: string;
  officialKey: string;
  transition: "RIGHT" | "BONUS" | "DROPPED";
}

export interface ObservationVoteRow {
  questionId: string;
  officialKey: string;
  transition: "RIGHT" | "BONUS" | "DROPPED";
  candidateKey: string;
}

export interface ConsensusEvaluation {
  decision:
    | "NO_CHANGE"
    | "COLLECTING_QUORUM"
    | "AUTO_APPLY"
    | "CONFLICT"
    | "MASS_FLIP_HOLD";
  readyEntries: FinalKeyEntry[];
  conflicts: Array<{
    questionId: string;
    votes: KeySyncCandidateVoteDto[];
  }>;
  collecting: Array<{
    questionId: string;
    officialKey: string;
    transition: "RIGHT" | "BONUS" | "DROPPED";
    voteCount: number;
  }>;
  flipPct: number;
}

export function deriveKeyTransition(
  officialKey: string,
  status: string,
): "RIGHT" | "BONUS" | "DROPPED" {
  const normStatus = status.trim().toUpperCase();
  const normKey = officialKey.trim().toUpperCase();
  if (normStatus === "BONUS" || normKey === "BONUS") return "BONUS";
  if (normStatus === "DROPPED" || normKey === "DROPPED" || normKey === "DROP") {
    return "DROPPED";
  }
  return "RIGHT";
}

function normToken(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * Pure diff between a candidate's previously saved compact responses and a newly fetched
 * official response sheet. Strictly rejects voting if the candidate's chosenOption changed.
 */
export function diffQuestionKeys(
  stored: StoredResponseKeyRow[],
  incoming: ParsedQuestion[],
): {
  tampered: boolean;
  diffs: KeyDiffItem[];
  totalQuestions: number;
} {
  if (stored.length === 0 || incoming.length === 0) {
    return { tampered: false, diffs: [], totalQuestions: incoming.length };
  }

  const storedMap = new Map(stored.map((r) => [r.questionId, r]));
  const diffs: KeyDiffItem[] = [];

  for (const q of incoming) {
    const prev = storedMap.get(q.questionId);
    if (!prev) continue;

    // Anti-spoofing invariant: a student's chosen option must not mutate on key refresh.
    if (normToken(prev.chosenOption) !== normToken(q.chosenOption)) {
      return { tampered: true, diffs: [], totalQuestions: stored.length };
    }

    const prevTrans = deriveKeyTransition(prev.officialKey, prev.status);
    const nextTrans = deriveKeyTransition(q.officialKey, q.status);
    const prevKey = prev.officialKey.trim();
    const nextKey = q.officialKey.trim();

    if (prevTrans !== nextTrans || normToken(prevKey) !== normToken(nextKey)) {
      diffs.push({
        questionId: q.questionId,
        previousOfficialKey: prevKey,
        officialKey: nextKey || nextTrans,
        transition: nextTrans,
      });
    }
  }

  return { tampered: false, diffs, totalQuestions: stored.length };
}

/**
 * Pure consensus evaluator enforcing quorum, conflict halt, and mass-flip safety cap.
 * Deduplicates by distinct candidateKey so one student can only vote once per question.
 */
export function evaluateShiftKeyConsensus(params: {
  shiftKey: string;
  observations: ObservationVoteRow[];
  totalShiftQuestions: number;
  minQuorum: number;
  maxFlipPct: number;
}): ConsensusEvaluation {
  if (params.observations.length === 0) {
    return {
      decision: "NO_CHANGE",
      readyEntries: [],
      conflicts: [],
      collecting: [],
      flipPct: 0,
    };
  }

  const byQuestion = new Map<
    string,
    Map<
      string,
      {
        officialKey: string;
        transition: "RIGHT" | "BONUS" | "DROPPED";
        voters: Set<string>;
      }
    >
  >();

  for (const obs of params.observations) {
    let options = byQuestion.get(obs.questionId);
    if (!options) {
      options = new Map();
      byQuestion.set(obs.questionId, options);
    }
    const optKey = `${normToken(obs.officialKey)}||${obs.transition}`;
    let bucket = options.get(optKey);
    if (!bucket) {
      bucket = {
        officialKey: obs.officialKey,
        transition: obs.transition,
        voters: new Set<string>(),
      };
      options.set(optKey, bucket);
    }
    bucket.voters.add(obs.candidateKey);
  }

  const readyEntries: FinalKeyEntry[] = [];
  const conflicts: ConsensusEvaluation["conflicts"] = [];
  const collecting: ConsensusEvaluation["collecting"] = [];

  for (const [questionId, options] of byQuestion.entries()) {
    if (options.size > 1) {
      const votes: KeySyncCandidateVoteDto[] = [...options.values()]
        .map((opt) => ({
          officialKey: opt.officialKey,
          transition: opt.transition,
          voteCount: opt.voters.size,
        }))
        .sort((a, b) => b.voteCount - a.voteCount);
      conflicts.push({ questionId, votes });
      continue;
    }

    const only = [...options.values()][0];
    if (!only) continue;
    const count = only.voters.size;
    if (count >= params.minQuorum) {
      readyEntries.push({
        shiftKey: params.shiftKey,
        questionId,
        officialKey: only.officialKey,
        transition: only.transition,
      });
    } else {
      collecting.push({
        questionId,
        officialKey: only.officialKey,
        transition: only.transition,
        voteCount: count,
      });
    }
  }

  const totalChanged = byQuestion.size;
  const flipPct =
    params.totalShiftQuestions > 0
      ? Math.round((totalChanged / params.totalShiftQuestions) * 10_000) / 100
      : 0;

  if (params.totalShiftQuestions > 0 && flipPct > params.maxFlipPct) {
    return {
      decision: "MASS_FLIP_HOLD",
      readyEntries,
      conflicts,
      collecting,
      flipPct,
    };
  }

  if (conflicts.length > 0) {
    return {
      decision: "CONFLICT",
      readyEntries,
      conflicts,
      collecting,
      flipPct,
    };
  }

  if (readyEntries.length > 0) {
    return {
      decision: "AUTO_APPLY",
      readyEntries,
      conflicts,
      collecting,
      flipPct,
    };
  }

  return {
    decision: "COLLECTING_QUORUM",
    readyEntries,
    conflicts,
    collecting,
    flipPct,
  };
}

/**
 * Records verified key-change observations from a server-fetched URL submission and
 * automatically triggers chunked re-scoring once quorum & safety invariants pass.
 */
export async function recordVerifiedKeyObservationsAndMaybeRescore(params: {
  examCycleId: string;
  shiftKey: string;
  candidateKey: string;
  submissionId: string;
  sourceType: "URL" | "HTML_UPLOAD";
  isVerified: boolean;
  isQuarantined: boolean;
  sourceUrlHash: string;
  incomingQuestions: ParsedQuestion[];
}): Promise<{
  status:
    | "skipped"
    | "unchanged"
    | "tampered_rejected"
    | "collecting"
    | "conflict_alert"
    | "mass_flip_alert"
    | "auto_applied";
  appliedReleaseId?: string;
}> {
  // Strictly allow ONLY verified server-fetched URLs (never manual HTML uploads or quarantined rows).
  if (
    params.sourceType !== "URL" ||
    !params.isVerified ||
    params.isQuarantined
  ) {
    return { status: "skipped" };
  }

  const rt = await getRuntimeSettings();
  if (!rt.autoRescoreEnabled) {
    return { status: "skipped" };
  }

  const db = getDb();
  if (!db) return { status: "skipped" };

  const stored = await db
    .select({
      questionId: schema.responses.questionId,
      chosenOption: schema.responses.chosenOption,
      officialKey: schema.responses.officialKey,
      status: schema.responses.status,
    })
    .from(schema.responses)
    .where(eq(schema.responses.submissionId, params.submissionId));

  if (stored.length === 0) {
    return { status: "unchanged" };
  }

  const diffCheck = diffQuestionKeys(stored, params.incomingQuestions);
  if (diffCheck.tampered) {
    logger.warn(
      {
        examCycleId: params.examCycleId,
        shiftKey: params.shiftKey,
        submissionId: params.submissionId,
      },
      "Rejected key-sync vote: chosenOption differed from saved submission",
    );
    return { status: "tampered_rejected" };
  }

  if (diffCheck.diffs.length === 0) {
    return { status: "unchanged" };
  }

  // Record 1 vote per distinct candidateKey per question (idempotent).
  await db
    .insert(schema.answerKeyObservations)
    .values(
      diffCheck.diffs.map((d) => ({
        examCycleId: params.examCycleId,
        shiftKey: params.shiftKey,
        questionId: d.questionId,
        officialKey: d.officialKey,
        transition: d.transition,
        candidateKey: params.candidateKey,
        submissionId: params.submissionId,
        sourceUrlHash: params.sourceUrlHash,
      })),
    )
    .onConflictDoNothing();

  // Check if any already-active release already covers these exact keys so we don't re-apply.
  const [cycle] = await db
    .select({
      activeAnswerKeyReleaseId: schema.examCycles.activeAnswerKeyReleaseId,
    })
    .from(schema.examCycles)
    .where(eq(schema.examCycles.id, params.examCycleId))
    .limit(1);

  const alreadyAppliedKeys = new Set<string>();
  if (cycle?.activeAnswerKeyReleaseId) {
    const [activeRel] = await db
      .select({ keyPayload: schema.answerKeyReleases.keyPayload })
      .from(schema.answerKeyReleases)
      .where(eq(schema.answerKeyReleases.id, cycle.activeAnswerKeyReleaseId))
      .limit(1);
    for (const entry of activeRel?.keyPayload ?? []) {
      if (entry.shiftKey === params.shiftKey) {
        alreadyAppliedKeys.add(
          `${entry.questionId}||${normToken(entry.officialKey)}||${entry.transition}`,
        );
      }
    }
  }

  const rawObs = await db
    .select({
      questionId: schema.answerKeyObservations.questionId,
      officialKey: schema.answerKeyObservations.officialKey,
      transition: schema.answerKeyObservations.transition,
      candidateKey: schema.answerKeyObservations.candidateKey,
    })
    .from(schema.answerKeyObservations)
    .where(
      and(
        eq(schema.answerKeyObservations.examCycleId, params.examCycleId),
        eq(schema.answerKeyObservations.shiftKey, params.shiftKey),
      ),
    );

  const pendingObs: ObservationVoteRow[] = rawObs
    .filter((o) => {
      const trans = deriveKeyTransition(o.officialKey, o.transition);
      return !alreadyAppliedKeys.has(
        `${o.questionId}||${normToken(o.officialKey)}||${trans}`,
      );
    })
    .map((o) => ({
      questionId: o.questionId,
      officialKey: o.officialKey,
      transition: deriveKeyTransition(o.officialKey, o.transition),
      candidateKey: o.candidateKey,
    }));

  const evaluation = evaluateShiftKeyConsensus({
    shiftKey: params.shiftKey,
    observations: pendingObs,
    totalShiftQuestions: stored.length,
    minQuorum: rt.autoRescoreMinQuorum,
    maxFlipPct: rt.autoRescoreMaxFlipPct,
  });

  if (evaluation.decision === "NO_CHANGE") {
    return { status: "unchanged" };
  }

  if (evaluation.decision === "MASS_FLIP_HOLD") {
    await db
      .delete(schema.answerKeySyncAlerts)
      .where(
        and(
          eq(schema.answerKeySyncAlerts.examCycleId, params.examCycleId),
          eq(schema.answerKeySyncAlerts.shiftKey, params.shiftKey),
          eq(schema.answerKeySyncAlerts.alertType, "MASS_FLIP_HOLD"),
          eq(schema.answerKeySyncAlerts.status, "OPEN"),
        ),
      );
    await db.insert(schema.answerKeySyncAlerts).values({
      examCycleId: params.examCycleId,
      shiftKey: params.shiftKey,
      questionId: null,
      alertType: "MASS_FLIP_HOLD",
      status: "OPEN",
      candidatesJson: [],
      detailsJson: {
        flipPct: evaluation.flipPct,
        maxFlipPct: rt.autoRescoreMaxFlipPct,
        changedQuestionCount:
          evaluation.readyEntries.length +
          evaluation.conflicts.length +
          evaluation.collecting.length,
        totalShiftQuestions: stored.length,
      },
    });
    logger.warn(
      {
        examCycleId: params.examCycleId,
        shiftKey: params.shiftKey,
        flipPct: evaluation.flipPct,
        maxFlipPct: rt.autoRescoreMaxFlipPct,
      },
      "Auto final-key rescore held: mass-flip threshold exceeded",
    );
    return { status: "mass_flip_alert" };
  }

  if (evaluation.decision === "CONFLICT") {
    if (evaluation.conflicts.length > 0) {
      const conflictQuestionIds = evaluation.conflicts.map((c) => c.questionId);
      await db
        .delete(schema.answerKeySyncAlerts)
        .where(
          and(
            eq(schema.answerKeySyncAlerts.examCycleId, params.examCycleId),
            eq(schema.answerKeySyncAlerts.shiftKey, params.shiftKey),
            inArray(schema.answerKeySyncAlerts.questionId, conflictQuestionIds),
            eq(schema.answerKeySyncAlerts.alertType, "CONFLICT"),
            eq(schema.answerKeySyncAlerts.status, "OPEN"),
          ),
        );
      await db.insert(schema.answerKeySyncAlerts).values(
        evaluation.conflicts.map((conflict) => ({
          examCycleId: params.examCycleId,
          shiftKey: params.shiftKey,
          questionId: conflict.questionId,
          alertType: "CONFLICT" as const,
          status: "OPEN" as const,
          candidatesJson: conflict.votes,
          detailsJson: { requiredQuorum: rt.autoRescoreMinQuorum },
        })),
      );
    }
    return { status: "conflict_alert" };
  }

  if (evaluation.decision === "COLLECTING_QUORUM") {
    return { status: "collecting" };
  }

  // Acquire transaction-scoped advisory lock so concurrent workers never double-rescore this shift.
  const acquiredLock = await db.transaction(async (tx) => {
    const rows = await tx.execute(
      sql`SELECT pg_try_advisory_xact_lock(hashtext(${`auto-rescore:${params.examCycleId}:${params.shiftKey}`})) AS acquired`,
    );
    return Boolean(
      (Array.from(rows)[0] as { acquired?: boolean } | undefined)?.acquired,
    );
  });
  if (!acquiredLock) {
    return { status: "collecting" };
  }

  const rescoreResult = await runChunkedFinalKeyRescore({
    examCycleId: params.examCycleId,
    stage: "FINAL",
    entries: evaluation.readyEntries,
    chunkSize: 200,
    triggerSource: "AUTO_STUDENT_SYNC",
    notes: `Auto-synced ${evaluation.readyEntries.length} question(s) on ${params.shiftKey} from verified student fetches (quorum ${rt.autoRescoreMinQuorum}).`,
    actorUserId: "system-auto-rescore",
    actorRole: "SUPER_ADMIN",
    requestId: null,
  });

  if (!rescoreResult) {
    return { status: "skipped" };
  }

  // Keep compact responses table aligned with newly applied official keys in 1 batched CASE UPDATE.
  if (evaluation.readyEntries.length > 0) {
    const entryIds = evaluation.readyEntries.map((e) => e.questionId);
    const whenClauses = evaluation.readyEntries.map(
      (entry) => sql`WHEN ${entry.questionId} THEN ${entry.officialKey}`,
    );
    await db
      .update(schema.responses)
      .set({
        officialKey: sql`CASE ${schema.responses.questionId} ${sql.join(whenClauses, sql` `)} ELSE ${schema.responses.officialKey} END`,
      })
      .where(
        and(
          eq(schema.responses.examCycleId, params.examCycleId),
          inArray(schema.responses.questionId, entryIds),
        ),
      );
  }

  // Refresh histogram counts and in-memory rank snapshot so scorecards & ranks stay in sync.
  await rebuildCycleHistograms(params.examCycleId, 1);
  await buildStatsSnapshot(params.examCycleId, {
    forceRebuildHistograms: true,
  });

  await db.insert(schema.answerKeySyncAlerts).values({
    examCycleId: params.examCycleId,
    shiftKey: params.shiftKey,
    questionId: null,
    alertType: "AUTO_APPLIED",
    status: "AUTO_APPLIED",
    candidatesJson: evaluation.readyEntries.map((e) => ({
      officialKey: `${e.questionId}:${e.officialKey}`,
      transition: e.transition,
      voteCount: rt.autoRescoreMinQuorum,
    })),
    detailsJson: {
      changedCount: evaluation.readyEntries.length,
      processedSubmissions: rescoreResult.processedSubmissions,
      impactedSubmissions: rescoreResult.impactedSubmissions,
      version: rescoreResult.version,
    },
    appliedReleaseId: rescoreResult.releaseId,
  });

  logger.info(
    {
      examCycleId: params.examCycleId,
      shiftKey: params.shiftKey,
      releaseId: rescoreResult.releaseId,
      version: rescoreResult.version,
      changedQuestions: evaluation.readyEntries.length,
      impactedSubmissions: rescoreResult.impactedSubmissions,
    },
    "Auto final-key consensus rescore completed",
  );

  return { status: "auto_applied", appliedReleaseId: rescoreResult.releaseId };
}
