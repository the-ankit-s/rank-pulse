import type { FieldTransform } from "@repo/shared";

function applySingleTransform(text: string, transform: FieldTransform): string {
  switch (transform) {
    case "trim":
      return text.trim();
    case "lower":
      return text.toLowerCase();
    case "upper":
      return text.toUpperCase();
    case "digits_only":
      return text.replace(/\D/g, "");
    case "remove_spaces":
      return text.replace(/\s+/g, "");
    case "normalize_unicode":
      return text.normalize("NFC");
  }
}

/**
 * Applies an ordered, declarative transform pipeline to extracted field text.
 */
export function applyFieldTransforms(
  text: string,
  transforms?: readonly FieldTransform[],
): string {
  if (!transforms || transforms.length === 0) return text;
  let result = text;
  for (const transform of transforms) {
    result = applySingleTransform(result, transform);
  }
  return result;
}
