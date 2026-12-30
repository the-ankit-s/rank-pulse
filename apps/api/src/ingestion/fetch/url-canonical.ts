import { sha256Hex } from "../../lib/storage/capture-storage";

export interface CanonicalSheetUrl {
  canonicalUrl: string;
  canonicalUrlHash: string;
  targetHost: string;
}

/**
 * Produces a deterministic canonical URL and SHA-256 deduplication key so repeated
 * pastes/clicks (or Eduquity sibling parts sharing the same `enckey`) map to one
 * single upstream fetch job. Query parameter values remain case-sensitive.
 */
export function canonicalizeSheetUrl(rawUrl: string): CanonicalSheetUrl {
  const parsed = new URL(rawUrl.trim());
  parsed.hash = "";
  parsed.protocol = parsed.protocol.toLowerCase();
  parsed.hostname = parsed.hostname.toLowerCase();

  // Drop explicit default ports.
  if (
    (parsed.protocol === "https:" && parsed.port === "443") ||
    (parsed.protocol === "http:" && parsed.port === "80")
  ) {
    parsed.port = "";
  }

  // Sort query params deterministically while preserving exact value case (e.g. enckey).
  const entries = [...parsed.searchParams.entries()].sort(
    ([ak, av], [bk, bv]) => {
      const keyCmp = ak.localeCompare(bk);
      if (keyCmp !== 0) return keyCmp;
      return av.localeCompare(bv);
    },
  );
  parsed.search = "";
  for (const [k, v] of entries) {
    parsed.searchParams.append(k, v);
  }

  const hasEncKey = [...parsed.searchParams.keys()].some(
    (k) => k.toLowerCase() === "enckey",
  );
  // Collapse Eduquity sibling parts (ViewCandResponse2..4.aspx?enckey=X) onto the primary part URL.
  if (hasEncKey) {
    parsed.pathname = parsed.pathname.replace(
      /\/ViewCandResponse[2-4]?\.aspx$/i,
      "/ViewCandResponse.aspx",
    );
  }

  const canonicalUrl = parsed.toString();
  return {
    canonicalUrl,
    canonicalUrlHash: sha256Hex(canonicalUrl),
    targetHost: parsed.host.toLowerCase(),
  };
}
