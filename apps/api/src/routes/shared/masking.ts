/**
 * Deterministic display-time masking for public views (Top Rankers leaderboard,
 * shared preview links, and unauthenticated guest previews).
 * Reveals at most the first character of up to two words followed by a fixed-length
 * mask so suffixes, inner letters, word lengths, and extra name parts cannot be guessed.
 * Raw unstripped student records stay untouched in Postgres and visible to admins and owners.
 */
export function maskPublicCandidateName(fullName: string): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "****";
  return words
    .slice(0, 2)
    .map((word) => {
      const clean = word.replace(/^[^A-Za-z0-9]+/, "");
      const first = clean[0]?.toUpperCase();
      if (!first) return "****";
      if (words.length === 1 && clean.length <= 1) return "****";
      return `${first}****`;
    })
    .join(" ");
}

export function maskPublicRollNumber(roll: string): string {
  const trimmed = roll.trim();
  if (trimmed.length <= 4) return "****";
  return `${"*".repeat(Math.min(8, trimmed.length - 4))}${trimmed.slice(-4)}`;
}
