import type { ParserProfileConfig } from "@repo/shared";
import { eq, getDb, schema } from "../../lib/infra/db";

export type ExamFamily =
  | "CPO"
  | "CGL"
  | "CHSL"
  | "MTS"
  | "GD"
  | "STENO"
  | "JE"
  | "SELECTION_POST"
  | "NTPC"
  | "GROUP_D"
  | "ALP"
  | "RPF";

export const EXAM_FAMILY_LABEL: Record<ExamFamily, string> = {
  CPO: "SSC CPO",
  CGL: "SSC CGL",
  CHSL: "SSC CHSL",
  MTS: "SSC MTS",
  GD: "SSC GD",
  STENO: "SSC Stenographer",
  JE: "Junior Engineer (JE)",
  SELECTION_POST: "SSC Selection Post",
  NTPC: "RRB NTPC",
  GROUP_D: "RRB Group D",
  ALP: "RRB ALP",
  RPF: "RPF",
};

const FAMILY_TEXT_RULES: Array<{ family: ExamFamily; pattern: RegExp }> = [
  {
    family: "CPO",
    pattern:
      /\b(sicpo|ssc[\s_-]*cpo|cpo|sub[\s-]*inspector\s+in\s+delhi\s+police|central\s+armed\s+police\s+forces)\b/i,
  },
  {
    family: "CGL",
    pattern: /\b(ssc[\s_-]*cgl|cgl|combined\s+graduate\s+level)\b/i,
  },
  {
    family: "CHSL",
    pattern: /\b(ssc[\s_-]*chsl|chsl|combined\s+higher\s+secondary\s+level)\b/i,
  },
  {
    family: "MTS",
    pattern: /\b(ssc[\s_-]*mts|mts|multi[\s-]*tasking.*staff)\b/i,
  },
  {
    family: "GD",
    pattern: /\b(ssc[\s_-]*gd|constable\s*\(gd\)|constable\s+gd)\b/i,
  },
  {
    family: "STENO",
    pattern: /\b(stenographer|steno\b)/i,
  },
  {
    family: "SELECTION_POST",
    pattern:
      /\b(selection\s+post|phase[\s-]*(?:xi|xii|xiii|xiv|11|12|13|14))\b/i,
  },
  {
    family: "NTPC",
    pattern: /\b(ntpc|non[\s-]*technical\s+popular\s+categories)\b/i,
  },
  {
    family: "GROUP_D",
    pattern: /\b(group[\s_-]*d|level[\s-]*1.*railway)\b/i,
  },
  {
    family: "ALP",
    pattern: /\b(assistant\s+loco\s+pilot|\balp\b)\b/i,
  },
  {
    family: "RPF",
    pattern: /\b(railway\s+protection\s+force|\brpf\b)\b/i,
  },
  {
    family: "JE",
    pattern: /\b(junior\s+engineer|\bssc[\s_-]*je\b|\brrb[\s_-]*je\b)\b/i,
  },
];

const FAMILY_URL_RULES: Array<{ family: ExamFamily; pattern: RegExp }> = [
  { family: "CPO", pattern: /(sicpo|ssccpo|cpo[-_]?t[12]|cpo\d{4})/i },
  { family: "CGL", pattern: /(ssccgl|cgl[-_]?t[12]|cgl\d{4})/i },
  { family: "CHSL", pattern: /(sscchsl|chsl[-_]?t[12]|chsl\d{4})/i },
  { family: "MTS", pattern: /(sscmts|mts[-_]?t[12]|mts\d{4})/i },
  { family: "GD", pattern: /(sscgd|ctgd|gd[-_]?\d{4})/i },
  { family: "STENO", pattern: /(steno|stenographer)/i },
  {
    family: "SELECTION_POST",
    pattern: /(selection[-_]?post|phase[-_]?(?:xi|xii|xiii|xiv|1[1-4]))/i,
  },
  { family: "NTPC", pattern: /(rrbntpc|ntpc[-_]?(?:cbt|ug|g|\d{4}))/i },
  { family: "GROUP_D", pattern: /(group[-_]?d|level[-_]?1)/i },
  { family: "ALP", pattern: /(rrbalp|alp[-_]?cbt)/i },
  { family: "RPF", pattern: /(rpf[-_]?(?:si|constable|\d{4}))/i },
  { family: "JE", pattern: /(sscje|rrbje|je[-_]?cbt)/i },
];

export function detectExamFamilyFromText(
  text: string | null | undefined,
): ExamFamily | null {
  if (!text) return null;
  const cleaned = text.trim();
  if (!cleaned) return null;
  for (const rule of FAMILY_TEXT_RULES) {
    if (rule.pattern.test(cleaned)) return rule.family;
  }
  return null;
}

export function detectExamFamilyFromUrl(
  rawUrl: string | null | undefined,
): ExamFamily | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    const haystack = decodeURIComponent(parsed.pathname);
    for (const rule of FAMILY_URL_RULES) {
      if (rule.pattern.test(haystack)) return rule.family;
    }
    return null;
  } catch {
    return null;
  }
}

export interface SuggestedExamCycle {
  id: string;
  slug: string;
  name: string;
}

export type ExamIdentityResult =
  | {
      ok: true;
      expectedFamily: ExamFamily | null;
      detectedFamily: ExamFamily | null;
    }
  | {
      ok: false;
      code: "EXAM_MISMATCH";
      reason: string;
      expectedFamily: ExamFamily | null;
      detectedFamily: ExamFamily | null;
    };

/**
 * Verifies declaratively (no arbitrary code) that an incoming URL path and/or
 * parsed `examSubject` belongs to the target exam cycle before storing data.
 */
export function checkExamIdentityMatch(params: {
  cycleSlug?: string | null;
  cycleName?: string | null;
  url?: string | null;
  examSubject?: string | null;
  examMatch?: NonNullable<ParserProfileConfig["integrity"]["examMatch"]>;
}): ExamIdentityResult {
  const expectedFamily =
    detectExamFamilyFromText(params.cycleName) ??
    detectExamFamilyFromText(params.cycleSlug);

  // 1. Optional declarative admin override rules in parser_profiles.profile_json.integrity.examMatch
  const rules = params.examMatch;
  if (rules) {
    if (rules.urlPathRegex && params.url) {
      try {
        const parsedUrl = new URL(params.url);
        const re = new RegExp(rules.urlPathRegex, "i");
        if (!re.test(parsedUrl.pathname)) {
          return {
            ok: false,
            code: "EXAM_MISMATCH",
            reason: `This URL path does not match ${params.cycleName ?? "this exam cycle"}.`,
            expectedFamily,
            detectedFamily: detectExamFamilyFromUrl(params.url),
          };
        }
      } catch {
        // Ignore invalid admin regex or URL here (URL validation handles bad URLs).
      }
    }

    if (params.examSubject?.trim()) {
      const lowerSubj = params.examSubject.toLowerCase();
      for (const bad of rules.forbiddenKeywords) {
        if (lowerSubj.includes(bad.toLowerCase())) {
          return {
            ok: false,
            code: "EXAM_MISMATCH",
            reason: `This answer sheet appears to be for "${params.examSubject}", which does not match ${params.cycleName ?? "this exam cycle"}.`,
            expectedFamily,
            detectedFamily: detectExamFamilyFromText(params.examSubject),
          };
        }
      }
      if (rules.examSubjectKeywords.length > 0) {
        const matchesAny = rules.examSubjectKeywords.some((kw) =>
          lowerSubj.includes(kw.toLowerCase()),
        );
        if (!matchesAny) {
          return {
            ok: false,
            code: "EXAM_MISMATCH",
            reason: `This answer sheet subject ("${params.examSubject}") does not match ${params.cycleName ?? "this exam cycle"}.`,
            expectedFamily,
            detectedFamily: detectExamFamilyFromText(params.examSubject),
          };
        }
      }
    }
  }

  // 2. Built-in canonical family guardrail (works immediately on existing cycles with zero config edits).
  const detectedFromSubject = detectExamFamilyFromText(params.examSubject);
  const detectedFromUrl = detectExamFamilyFromUrl(params.url);
  const detectedFamily = detectedFromSubject ?? detectedFromUrl;

  if (expectedFamily && detectedFamily && detectedFamily !== expectedFamily) {
    const detectedLabel = EXAM_FAMILY_LABEL[detectedFamily];
    const expectedLabel = params.cycleName ?? EXAM_FAMILY_LABEL[expectedFamily];
    return {
      ok: false,
      code: "EXAM_MISMATCH",
      reason: `This looks like a ${detectedLabel} answer key, not ${expectedLabel}. Please submit it under the right exam calculator so ranks stay accurate.`,
      expectedFamily,
      detectedFamily,
    };
  }

  return { ok: true, expectedFamily, detectedFamily };
}

/** Finds an active exam cycle matching the detected exam family for 1-click UI redirection. */
export async function findMatchingActiveCycle(
  detectedFamily: ExamFamily | null,
  excludeCycleId?: string,
): Promise<SuggestedExamCycle | null> {
  if (!detectedFamily) return null;
  const db = getDb();
  if (!db) return null;

  const cycles = await db
    .select({
      id: schema.examCycles.id,
      slug: schema.examCycles.slug,
      name: schema.examCycles.name,
    })
    .from(schema.examCycles)
    .where(eq(schema.examCycles.status, "ACTIVE"));

  const match = cycles.find(
    (c) =>
      c.id !== excludeCycleId &&
      (detectExamFamilyFromText(c.name) === detectedFamily ||
        detectExamFamilyFromText(c.slug) === detectedFamily),
  );
  return match ?? null;
}
