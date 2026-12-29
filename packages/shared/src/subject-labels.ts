import { NORMALIZED_SUBJECTS } from "./enums";

/**
 * Resolves human-readable section titles (e.g. "PART-A (General Intelligence and Reasoning)")
 * from a parser profile's declarative `sectionMap`, while keeping canonical keys
 * ("Subject-1".."Subject-4") immutable across DB rows, normalization ASTs, and diffs.
 */
export function resolveSubjectDisplayLabels(
  sectionMap: Record<string, string> | null | undefined,
): Record<string, string> {
  const result: Record<string, string> = {};
  const partTokens = new Map<string, string[]>();
  const descNames = new Map<string, string[]>();

  if (sectionMap && typeof sectionMap === "object") {
    for (const [rawKey, canonical] of Object.entries(sectionMap)) {
      const key = rawKey.trim();
      if (!key || !canonical) continue;
      if (/^PART[-\s]?[A-Z0-9]+$/i.test(key)) {
        const list = partTokens.get(canonical) ?? [];
        if (!list.includes(key.toUpperCase())) list.push(key.toUpperCase());
        partTokens.set(canonical, list);
      } else {
        const list = descNames.get(canonical) ?? [];
        if (!list.includes(key)) list.push(key);
        descNames.set(canonical, list);
      }
    }
  }

  for (const subject of NORMALIZED_SUBJECTS) {
    const parts = partTokens.get(subject) ?? [];
    const descs = descNames.get(subject) ?? [];
    // Prefer the longest descriptive label (e.g. "General Intelligence and Reasoning" over "General Intelligence").
    const bestDesc =
      descs.length > 0
        ? [...descs].sort((a, b) => b.length - a.length)[0]
        : undefined;
    const part = parts[0];

    if (part && bestDesc) {
      result[subject] = `${part} (${bestDesc})`;
    } else if (bestDesc) {
      result[subject] = bestDesc;
    } else if (part) {
      result[subject] = part;
    } else {
      result[subject] = subject;
    }
  }

  return result;
}

/**
 * Produces a concise chart-friendly axis label from a full display name while
 * preserving the part code when present (e.g. "PART-A · Intelligence").
 */
export function formatCompactSubjectLabel(displayName: string): string {
  const trimmed = displayName.trim();
  const partMatch = /^(PART-[A-Z0-9]+)\s*\(([^)]+)\)$/i.exec(trimmed);
  const part = partMatch?.[1]?.toUpperCase();
  const inner = (partMatch?.[2] ?? trimmed).trim();

  const shortened = inner
    .replace(/General Intelligence and Reasoning/i, "Reasoning")
    .replace(/General Intelligence/i, "Reasoning")
    .replace(/General Knowledge and General Awareness/i, "Gen. Knowledge")
    .replace(/General Knowledge/i, "Gen. Knowledge")
    .replace(/General Awareness/i, "Gen. Awareness")
    .replace(/Quantitative Aptitude/i, "Quant")
    .replace(/English Comprehension/i, "English")
    .replace(/English Language/i, "English")
    .slice(0, 18)
    .trim();

  if (part) return `${part} · ${shortened}`;
  return shortened || trimmed;
}
