const SCORECARD_LOCAL_PREFIXES = [
  "rm-last-result:",
  "rm-last-share-token:",
] as const;

const SCORECARD_SESSION_PREFIXES = ["rm-change-draft:"] as const;

/**
 * Clears browser-saved scorecard pointers on sign-out so the next account
 * signing in on the same device never sees the previous user's cards.
 */
export function clearLocalScorecardPointers(): void {
  if (typeof window === "undefined") return;
  try {
    const localToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (
        key &&
        SCORECARD_LOCAL_PREFIXES.some((prefix) => key.startsWith(prefix))
      ) {
        localToRemove.push(key);
      }
    }
    for (const key of localToRemove) {
      window.localStorage.removeItem(key);
    }

    const sessionToRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const key = window.sessionStorage.key(i);
      if (
        key &&
        SCORECARD_SESSION_PREFIXES.some((prefix) => key.startsWith(prefix))
      ) {
        sessionToRemove.push(key);
      }
    }
    for (const key of sessionToRemove) {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors in private browsing.
  }
}
