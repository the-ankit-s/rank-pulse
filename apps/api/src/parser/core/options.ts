import { createHash } from "node:crypto";
import type {
  ParsedOption,
  ParsedQuestion,
  ParserProfileConfig,
} from "@repo/shared";
import { normalizeOptionText } from "../transforms/normalizers";

export function resolveOptionKey(
  value: string,
  options: ParsedOption[],
  normalizer: ParserProfileConfig["optionNormalizer"],
): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  if (/^[1-9]\d*$/.test(trimmed)) {
    const byIndex = options.find((opt) => opt.index === Number(trimmed));
    if (byIndex) return byIndex.canonicalOptionKey;
  }
  if (/^[a-d]$/i.test(trimmed)) {
    const idx = trimmed.toUpperCase().charCodeAt(0) - 64;
    const byLetter = options.find((opt) => opt.index === idx);
    if (byLetter) return byLetter.canonicalOptionKey;
  }

  const normalized = normalizeOptionText(trimmed, normalizer);
  const byText = options.find((opt) => opt.normalizedText === normalized);
  return byText?.canonicalOptionKey ?? null;
}

export function computeAnswerDigest(questions: ParsedQuestion[]): string {
  const canonical = [...questions]
    .sort((a, b) => a.questionId.localeCompare(b.questionId))
    .map(
      (q) =>
        `${q.questionId}:${q.chosenCanonicalOptionKey ?? q.chosenOption}:${q.status}`,
    )
    .join("|");
  return createHash("sha256").update(canonical).digest("hex");
}
