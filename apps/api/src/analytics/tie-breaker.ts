import {
  parseDecimal,
  type TieBreakerCandidate,
  type TieBreakerPreviewRow,
  type TieBreakerRule,
} from "@repo/shared";
import { compareAsc, isValid, parseISO } from "date-fns";

function compareByRule(
  a: TieBreakerCandidate,
  b: TieBreakerCandidate,
  rule: TieBreakerRule,
): { cmp: number; label: string } {
  switch (rule.rule) {
    case "SECTION_SCORE": {
      const subject = rule.subject;
      if (!subject) return { cmp: 0, label: "SECTION_SCORE" };
      const scoreA = parseDecimal(a.sectionScores[subject] ?? "0.00000");
      const scoreB = parseDecimal(b.sectionScores[subject] ?? "0.00000");
      const cmp = scoreA > scoreB ? -1 : scoreA < scoreB ? 1 : 0;
      return { cmp, label: `SECTION_SCORE:${subject}` };
    }
    case "NEGATIVE_MARKS": {
      // Fewer negative marks (closer to 0) ranks higher.
      const negA = parseDecimal(a.negativeMarks);
      const negB = parseDecimal(b.negativeMarks);
      const absA = negA < 0n ? -negA : negA;
      const absB = negB < 0n ? -negB : negB;
      const cmp = absA < absB ? -1 : absA > absB ? 1 : 0;
      return { cmp, label: "NEGATIVE_MARKS" };
    }
    case "DOB_OLDER_FIRST": {
      const dateA = parseISO(a.dob);
      const dateB = parseISO(b.dob);
      if (isValid(dateA) && isValid(dateB)) {
        // Earlier DOB (older candidate) sorts first via date-fns compareAsc
        return { cmp: compareAsc(dateA, dateB), label: "DOB_OLDER_FIRST" };
      }
      return { cmp: 0, label: "DOB_OLDER_FIRST" };
    }
    case "ALPHABETICAL_NAME": {
      const nameA = a.candidateName.trim().toLowerCase();
      const nameB = b.candidateName.trim().toLowerCase();
      const cmp = nameA < nameB ? -1 : nameA > nameB ? 1 : 0;
      return { cmp, label: "ALPHABETICAL_NAME" };
    }
  }
}

/**
 * Computes deterministic shared-score and tie-broken ranks using `date-fns` for DOB
 * comparisons and fixed-point BigInt comparisons for scores/sections.
 */
export function computeTieBreakerPreview(
  candidates: TieBreakerCandidate[],
  sequence: TieBreakerRule[],
): TieBreakerPreviewRow[] {
  if (candidates.length === 0) return [];
  const orderedRules = [...sequence].sort((a, b) => a.order - b.order);

  // First compute shared-score rank (pure score descending)
  const byScoreDesc = [...candidates].sort((a, b) => {
    const sa = parseDecimal(a.score);
    const sb = parseDecimal(b.score);
    return sa > sb ? -1 : sa < sb ? 1 : 0;
  });

  const sharedRankByScore = new Map<string, number>();
  let currentSharedRank = 1;
  for (let i = 0; i < byScoreDesc.length; i++) {
    const cur = byScoreDesc[i] as TieBreakerCandidate;
    const prev = byScoreDesc[i - 1];
    if (prev && parseDecimal(cur.score) < parseDecimal(prev.score)) {
      currentSharedRank = i + 1;
    }
    sharedRankByScore.set(cur.score, currentSharedRank);
  }

  // Track deciding rule against immediate neighbor on same score
  const sorted = [...candidates].sort((a, b) => {
    const sa = parseDecimal(a.score);
    const sb = parseDecimal(b.score);
    if (sa !== sb) return sa > sb ? -1 : 1;

    for (const rule of orderedRules) {
      const { cmp } = compareByRule(a, b, rule);
      if (cmp !== 0) return cmp;
    }
    return a.rollNumber.localeCompare(b.rollNumber);
  });

  return sorted.map((c, idx) => {
    let decidingRule = "SCORE_ONLY";
    const prev = sorted[idx - 1];
    const next = sorted[idx + 1];
    const peer =
      prev && parseDecimal(prev.score) === parseDecimal(c.score)
        ? prev
        : next && parseDecimal(next.score) === parseDecimal(c.score)
          ? next
          : null;

    if (peer) {
      decidingRule = "EXACT_TIE";
      for (const rule of orderedRules) {
        const { cmp, label } = compareByRule(c, peer, rule);
        if (cmp !== 0) {
          decidingRule = label;
          break;
        }
      }
    }

    return {
      rollNumber: c.rollNumber,
      candidateName: c.candidateName,
      score: c.score,
      sharedScoreRank: sharedRankByScore.get(c.score) ?? idx + 1,
      tieBrokenRank: idx + 1,
      decidingRule,
    };
  });
}
