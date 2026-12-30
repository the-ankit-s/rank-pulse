import { createHash } from "node:crypto";
import type {
  NormalizedSubject,
  ParserProfileConfig,
  QuestionStatus,
} from "@repo/shared";
import { replaceSafeRegex } from "../selectors/safe-regex";

export function tryNormalizeSection(
  rawSection: string,
  sectionMap: Record<string, NormalizedSubject>,
  defaultSubject?: NormalizedSubject,
): NormalizedSubject | null {
  const cleaned = rawSection.replace(/\s+/g, " ").trim();
  const exact = sectionMap[cleaned];
  if (exact) return exact;

  const lowered = cleaned.toLowerCase();
  for (const [key, subject] of Object.entries(sectionMap)) {
    const normKey = key.replace(/\s+/g, " ").trim().toLowerCase();
    if (normKey === lowered || lowered.includes(normKey)) {
      return subject;
    }
  }

  return defaultSubject ?? null;
}

export function normalizeSection(
  rawSection: string,
  sectionMap: Record<string, NormalizedSubject>,
  defaultSubject?: NormalizedSubject,
): NormalizedSubject {
  const resolved = tryNormalizeSection(rawSection, sectionMap, defaultSubject);
  if (resolved) return resolved;
  throw new Error(`Unmapped section header: "${rawSection}"`);
}

export function normalizeOptionText(
  rawText: string,
  normalizer: ParserProfileConfig["optionNormalizer"],
): string {
  let result = rawText.normalize("NFC");
  if (normalizer.trim) {
    result = result.trim();
  }
  if (normalizer.collapseWhitespace) {
    result = result.replace(/\s+/g, " ");
  }
  if (normalizer.stripPrefixRegex) {
    result = replaceSafeRegex(normalizer.stripPrefixRegex, result, "", "i");
    if (normalizer.trim) {
      result = result.trim();
    }
  }
  if (normalizer.caseFold) {
    result = result.toLowerCase();
  }
  return result;
}

export function buildCanonicalOptionKey(normalizedText: string): string {
  const digest = createHash("sha256")
    .update(normalizedText)
    .digest("hex")
    .slice(0, 16);
  return `opt_${digest}`;
}

const BUILTIN_UNATTEMPTED_TOKENS = [
  "unattempted",
  "not attempted",
  "not answered",
  "skipped",
  "--",
  "-",
  "na",
  "n/a",
];

function tokenMatches(value: string, tokens: string[]): boolean {
  const lowered = value.trim().toLowerCase();
  return tokens.some((token) => lowered === token.trim().toLowerCase());
}

export function classifyStatusToken(
  rawStatusToken: string,
  chosenOption: string,
  officialKey: string,
  tokenMap: ParserProfileConfig["tokenMap"],
): QuestionStatus {
  const token = rawStatusToken.trim();
  if (token.length > 0) {
    if (tokenMatches(token, tokenMap.bonus)) return "BONUS";
    if (tokenMatches(token, tokenMap.dropped)) return "DROPPED";
    if (
      tokenMatches(token, tokenMap.unattempted) ||
      tokenMatches(token, BUILTIN_UNATTEMPTED_TOKENS)
    ) {
      return "UNATTEMPTED";
    }
    if (tokenMatches(token, tokenMap.right)) return "RIGHT";
    if (tokenMatches(token, tokenMap.wrong)) return "WRONG";
  }

  const chosen = chosenOption.trim();
  if (
    !chosen ||
    tokenMatches(chosen, tokenMap.unattempted) ||
    tokenMatches(chosen, BUILTIN_UNATTEMPTED_TOKENS)
  ) {
    return "UNATTEMPTED";
  }

  const key = officialKey.trim();
  if (key && tokenMatches(key, tokenMap.bonus)) return "BONUS";
  if (key && tokenMatches(key, tokenMap.dropped)) return "DROPPED";

  if (chosen && key && chosen.toLowerCase() === key.toLowerCase()) {
    return "RIGHT";
  }
  return "WRONG";
}
