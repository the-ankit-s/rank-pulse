import { createFetch, ofetch } from "ofetch";
import {
  type DnsResolver,
  SsrfBlockedError,
  validateOutboundUrl,
} from "./ssrf";

export const MAX_HTML_BYTES = 2 * 1024 * 1024; // 2 MB strict limit
const MAX_REDIRECTS = 3;

const ALLOWED_REQUEST_HEADERS = new Set([
  "accept",
  "accept-language",
  "user-agent",
  "cache-control",
]);

export interface SafeFetchOptions {
  url: string;
  allowedHosts: string[];
  timeoutMs?: number;
  headers?: Record<string, string>;
  maxBytes?: number;
  dnsResolver?: DnsResolver;
  fetchImpl?: typeof globalThis.fetch;
}

export interface SafeFetchResult {
  finalUrl: string;
  html: string;
  byteLength: number;
  contentType: string;
}

function sanitizeHeaders(
  rawHeaders: Record<string, string> | undefined,
): Record<string, string> {
  const safe: Record<string, string> = {
    accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
  };
  if (!rawHeaders) return safe;

  for (const [key, value] of Object.entries(rawHeaders)) {
    if (ALLOWED_REQUEST_HEADERS.has(key.toLowerCase())) {
      safe[key.toLowerCase()] = value;
    }
  }
  return safe;
}

async function readBoundedText(
  response: Response,
  maxBytes: number,
): Promise<{ text: string; byteLength: number }> {
  const declaredLen = response.headers.get("content-length");
  if (declaredLen && Number(declaredLen) > maxBytes) {
    throw new SsrfBlockedError(
      `Response exceeds ${maxBytes} byte limit`,
      "RESPONSE_TOO_LARGE",
    );
  }

  if (!response.body) {
    const text = await response.text();
    const byteLength = Buffer.byteLength(text, "utf8");
    if (byteLength > maxBytes) {
      throw new SsrfBlockedError(
        `Response exceeds ${maxBytes} byte limit`,
        "RESPONSE_TOO_LARGE",
      );
    }
    return { text, byteLength };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new SsrfBlockedError(
        `Response exceeds ${maxBytes} byte limit`,
        "RESPONSE_TOO_LARGE",
      );
    }
    chunks.push(value);
  }

  const merged = Buffer.concat(chunks, total);
  return { text: merged.toString("utf8"), byteLength: total };
}

/**
 * Fetches an official response-sheet URL via `ofetch` with strict allowlist SSRF checks,
 * DNS private-IP blocking, manual hop-by-hop redirect re-validation, and a 2 MB size cap.
 */
export async function fetchResponseSheetSafely(
  options: SafeFetchOptions,
): Promise<SafeFetchResult> {
  const maxBytes = options.maxBytes ?? MAX_HTML_BYTES;
  const timeoutMs = options.timeoutMs ?? 10_000;
  const headers = sanitizeHeaders(options.headers);
  const fetcher = options.fetchImpl
    ? createFetch({ fetch: options.fetchImpl })
    : ofetch;

  let currentUrl = await validateOutboundUrl(
    options.url,
    options.allowedHosts,
    options.dnsResolver,
  );

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await fetcher.raw(currentUrl.toString(), {
      method: "GET",
      headers,
      redirect: "manual",
      timeout: timeoutMs,
      ignoreResponseError: true,
      responseType: "stream",
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) {
        throw new SsrfBlockedError(
          "Redirect response missing Location header",
          "INVALID_REDIRECT",
        );
      }
      if (hop === MAX_REDIRECTS) {
        throw new SsrfBlockedError(
          `Exceeded maximum redirect hops (${MAX_REDIRECTS})`,
          "TOO_MANY_REDIRECTS",
        );
      }
      const nextUrl = new URL(location, currentUrl).toString();
      const validatedNext = await validateOutboundUrl(
        nextUrl,
        options.allowedHosts,
        options.dnsResolver,
      );
      if (
        currentUrl.protocol === "https:" &&
        validatedNext.protocol === "http:"
      ) {
        throw new SsrfBlockedError(
          "HTTPS to HTTP protocol downgrade across redirect is blocked",
          "PROTOCOL_DOWNGRADE_BLOCKED",
        );
      }
      currentUrl = validatedNext;
      continue;
    }

    if (!response.ok) {
      throw new Error(
        `Upstream response-sheet fetch failed with status ${response.status}`,
      );
    }

    const contentType = response.headers.get("content-type") ?? "";
    const { text, byteLength } = await readBoundedText(response, maxBytes);

    if (
      contentType &&
      !contentType.toLowerCase().includes("html") &&
      !contentType.toLowerCase().includes("text/plain")
    ) {
      throw new SsrfBlockedError(
        `Unexpected content-type: "${contentType}"`,
        "INVALID_CONTENT_TYPE",
      );
    }

    return {
      finalUrl: currentUrl.toString(),
      html: text,
      byteLength,
      contentType,
    };
  }

  throw new SsrfBlockedError("Redirect loop detected", "TOO_MANY_REDIRECTS");
}
