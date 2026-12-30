/**
 * Deterministic display-time masking for the public Top Rankers leaderboard.
 * Raw unstripped student records stay untouched in Postgres and visible to admins.
 */
export function maskPublicCandidateName(fullName: string): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "****";
  return words
    .map((word) => {
      if (word.length <= 2) return `${word[0] ?? "*"}*`;
      if (word.length <= 4)
        return `${word.slice(0, 1)}${"*".repeat(word.length - 2)}${word.slice(-1)}`;
      return `${word.slice(0, 2)}${"*".repeat(Math.min(4, word.length - 3))}${word.slice(-2)}`;
    })
    .join(" ");
}

export function maskPublicRollNumber(roll: string): string {
  const trimmed = roll.trim();
  if (trimmed.length <= 4) return "****";
  return `${"*".repeat(Math.min(8, trimmed.length - 4))}${trimmed.slice(-4)}`;
}
