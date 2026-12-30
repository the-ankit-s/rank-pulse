export const MAX_REGEX_PATTERN_LENGTH = 200;
export const MAX_REGEX_INPUT_LENGTH = 10_000;

const REGEX_CACHE = new Map<string, RegExp>();
const MAX_CACHE_SIZE = 128;

const BACKREFERENCE_RE = /\\[1-9]/;
const LOOKAROUND_RE = /\(\?(?:=|!|<=|<!)/;
const QUANTIFIER_CHARS = new Set(["+", "*", "?"]);

export class UnsafeRegexError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeRegexError";
  }
}

/**
 * Static ReDoS guard: rejects overly long patterns, backreferences, lookarounds,
 * unbounded brace repetitions, and nested quantifiers (e.g. `(a+)+`, `(.*a){2,}`).
 */
export function assertSafeRegexPattern(pattern: string): void {
  if (pattern.length === 0) {
    throw new UnsafeRegexError("Regex pattern must not be empty");
  }
  if (pattern.length > MAX_REGEX_PATTERN_LENGTH) {
    throw new UnsafeRegexError(
      `Regex pattern exceeds ${MAX_REGEX_PATTERN_LENGTH} characters`,
    );
  }
  if (BACKREFERENCE_RE.test(pattern)) {
    throw new UnsafeRegexError("Regex backreferences are not permitted");
  }
  if (LOOKAROUND_RE.test(pattern)) {
    throw new UnsafeRegexError("Regex lookarounds are not permitted");
  }

  let inCharClass = false;
  let escaped = false;
  const groupHasQuantifier: boolean[] = [];

  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i] ?? "";
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\") {
      escaped = true;
      continue;
    }
    if (inCharClass) {
      if (ch === "]") inCharClass = false;
      continue;
    }
    if (ch === "[") {
      inCharClass = true;
      continue;
    }
    if (ch === "(") {
      groupHasQuantifier.push(false);
      continue;
    }
    if (ch === ")") {
      const innerQuantified = groupHasQuantifier.pop() ?? false;
      const next = pattern[i + 1] ?? "";
      const outerQuantified =
        QUANTIFIER_CHARS.has(next) ||
        (next === "{" && /^\{\d+,?\d*\}/.test(pattern.slice(i + 1)));

      if (innerQuantified && outerQuantified) {
        throw new UnsafeRegexError(
          `Nested quantifier detected in regex pattern: "${pattern}"`,
        );
      }
      if (outerQuantified && groupHasQuantifier.length > 0) {
        groupHasQuantifier[groupHasQuantifier.length - 1] = true;
      }
      continue;
    }
    if (ch === "{") {
      const braceMatch = /^\{(\d+)(?:,(\d*))?\}/.exec(pattern.slice(i));
      if (braceMatch) {
        const min = Number(braceMatch[1]);
        const maxStr = braceMatch[2];
        const max =
          maxStr === undefined || maxStr === "" ? null : Number(maxStr);
        if (min > 50 || (max !== null && max > 50)) {
          throw new UnsafeRegexError(
            "Regex repetition bound exceeds maximum (50)",
          );
        }
        const prev = pattern[i - 1] ?? "";
        if (QUANTIFIER_CHARS.has(prev)) {
          throw new UnsafeRegexError("Adjacent quantifiers are not permitted");
        }
        if (groupHasQuantifier.length > 0) {
          groupHasQuantifier[groupHasQuantifier.length - 1] = true;
        }
        i += braceMatch[0].length - 1;
      }
      continue;
    }
    if (QUANTIFIER_CHARS.has(ch)) {
      const prev = pattern[i - 1] ?? "";
      // Allow lazy modifier `?` immediately after `+`, `*`, or `}`
      if (ch === "?" && (prev === "+" || prev === "*" || prev === "}")) {
        continue;
      }
      if (QUANTIFIER_CHARS.has(prev)) {
        throw new UnsafeRegexError("Adjacent quantifiers are not permitted");
      }
      if (groupHasQuantifier.length > 0) {
        groupHasQuantifier[groupHasQuantifier.length - 1] = true;
      }
    }
  }
}

export function compileSafeRegex(pattern: string, flags = ""): RegExp {
  const key = `${flags}::${pattern}`;
  const cached = REGEX_CACHE.get(key);
  if (cached) return cached;

  assertSafeRegexPattern(pattern);
  const compiled = new RegExp(pattern, flags);

  if (REGEX_CACHE.size >= MAX_CACHE_SIZE) {
    const firstKey = REGEX_CACHE.keys().next().value;
    if (firstKey !== undefined) REGEX_CACHE.delete(firstKey);
  }
  REGEX_CACHE.set(key, compiled);
  return compiled;
}

export function execSafeRegex(
  pattern: string,
  input: string,
  group = 1,
): string | null {
  const bounded =
    input.length > MAX_REGEX_INPUT_LENGTH
      ? input.slice(0, MAX_REGEX_INPUT_LENGTH)
      : input;
  const regex = compileSafeRegex(pattern);
  const match = regex.exec(bounded);
  if (!match) return null;
  return match[group] ?? match[0] ?? null;
}

export function replaceSafeRegex(
  pattern: string,
  input: string,
  replacement: string,
  flags = "",
): string {
  const bounded =
    input.length > MAX_REGEX_INPUT_LENGTH
      ? input.slice(0, MAX_REGEX_INPUT_LENGTH)
      : input;
  const regex = compileSafeRegex(pattern, flags);
  return bounded.replace(regex, replacement);
}
