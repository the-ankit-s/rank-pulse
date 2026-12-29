import { createFetch, ofetch } from "ofetch";
import {
  type DnsResolver,
  SsrfBlockedError,
  validateOutboundUrl,
} from "./ssrf";

export const MAX_HTML_BYTES = 2 * 1024 * 1024; // 2 MB default limit (live-configurable via runtime_settings)
const MAX_REDIRECTS = 3;

export type UpstreamFetchErrorCode =
  "FETCH_TIMEOUT" | "UPSTREAM_CONNECTION_RESET" | "UPSTREAM_ERROR";

export function classifyUpstreamFetchError(
  err: unknown,
  timeoutMs: number,
): { code: UpstreamFetchErrorCode; message: string } {
  const name = err instanceof Error ? err.name.toLowerCase() : "";
  const rawMessage =
    err instanceof Error ? err.message : String(err ?? "Unknown fetch error");
  const lower = rawMessage.toLowerCase();
  const timeoutSec = Math.max(1, Math.round(timeoutMs / 1000));

  if (
    name === "timeouterror" ||
    name === "aborterror" ||
    lower.includes("aborted due to timeout") ||
    lower.includes("timed out") ||
    lower.includes("timeout")
  ) {
    return {
      code: "FETCH_TIMEOUT",
      message: `Upstream server did not respond within ${timeoutSec}s.`,
    };
  }

  if (
    lower.includes("socket connection was closed") ||
    lower.includes("econnreset") ||
    lower.includes("connection reset") ||
    lower.includes("socket hang up") ||
    lower.includes("epipe")
  ) {
    return {
      code: "UPSTREAM_CONNECTION_RESET",
      message:
        "Upstream server closed the connection before sending a response.",
    };
  }

  return {
    code: "UPSTREAM_ERROR",
    message: rawMessage.slice(0, 400),
  };
}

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
  /** Response text encoding decoded via TextDecoder (default: "utf-8"). */
  encoding?: string;
  /** Transient retry count on network errors or HTTP 5xx (default: 0, max: 3). */
  retryCount?: number;
  dnsResolver?: DnsResolver;
  fetchImpl?: typeof globalThis.fetch;
  /** Dev-only exact loopback host:port allowlist (never set in production). */
  devLoopbackHosts?: string[];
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
    // HTML-only Accept header; never request/prefetch question images, CSS, or JS assets.
    accept: "text/html,application/xhtml+xml;q=0.9",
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
  encoding: string,
): Promise<{ text: string; byteLength: number }> {
  const declaredLen = response.headers.get("content-length");
  if (declaredLen && Number(declaredLen) > maxBytes) {
    throw new SsrfBlockedError(
      `Response exceeds ${maxBytes} byte limit`,
      "RESPONSE_TOO_LARGE",
    );
  }

  const decoder = new TextDecoder(
    encoding as ConstructorParameters<typeof TextDecoder>[0],
  );

  if (!response.body) {
    const buffer = new Uint8Array(await response.arrayBuffer());
    const byteLength = buffer.byteLength;
    if (byteLength > maxBytes) {
      throw new SsrfBlockedError(
        `Response exceeds ${maxBytes} byte limit`,
        "RESPONSE_TOO_LARGE",
      );
    }
    return { text: decoder.decode(buffer), byteLength };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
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
  } catch (err) {
    await reader.cancel().catch(() => undefined);
    throw err;
  }

  const merged = Buffer.concat(chunks, total);
  return { text: decoder.decode(merged), byteLength: total };
}

class TransientFetchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransientFetchError";
  }
}

async function fetchOnceSafely(options: {
  initialUrl: URL;
  allowedHosts: string[];
  timeoutMs: number;
  headers: Record<string, string>;
  maxBytes: number;
  encoding: string;
  dnsResolver?: DnsResolver;
  fetcher: typeof ofetch;
  devLoopbackHosts?: string[];
}): Promise<SafeFetchResult> {
  let currentUrl = options.initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const abortController = new AbortController();
    const timer = setTimeout(() => {
      abortController.abort(
        new DOMException(
          `The operation timed out after ${options.timeoutMs}ms`,
          "TimeoutError",
        ),
      );
    }, options.timeoutMs);

    try {
      const response = await options.fetcher.raw(currentUrl.toString(), {
        method: "GET",
        headers: options.headers,
        redirect: "manual",
        signal: abortController.signal,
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
          { devLoopbackHosts: options.devLoopbackHosts },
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
        if (
          response.status === 429 ||
          (response.status >= 500 && response.status < 600)
        ) {
          throw new TransientFetchError(
            `Upstream response-sheet fetch failed with status ${response.status}`,
          );
        }
        throw new Error(
          `Upstream response-sheet fetch failed with status ${response.status}`,
        );
      }

      const contentType = response.headers.get("content-type") ?? "";
      const { text, byteLength } = await readBoundedText(
        response,
        options.maxBytes,
        options.encoding,
      );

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
    } catch (err) {
      if (abortController.signal.aborted) {
        throw (
          abortController.signal.reason ??
          new DOMException(
            `The operation timed out after ${options.timeoutMs}ms`,
            "TimeoutError",
          )
        );
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  throw new SsrfBlockedError("Redirect loop detected", "TOO_MANY_REDIRECTS");
}

/**
 * Fetches an official response-sheet URL via `ofetch` with strict allowlist SSRF checks,
 * DNS private-IP blocking, manual hop-by-hop redirect re-validation, bounded decoding,
 * optional transient retries, and a 2 MB size cap.
 */
export async function fetchResponseSheetSafely(
  options: SafeFetchOptions,
): Promise<SafeFetchResult> {
  const maxBytes = options.maxBytes ?? MAX_HTML_BYTES;
  const timeoutMs = options.timeoutMs ?? 30_000;
  const encoding = options.encoding?.trim() || "utf-8";
  const maxRetries = Math.min(Math.max(options.retryCount ?? 0, 0), 3);
  const headers = sanitizeHeaders(options.headers);
  const fetcher = options.fetchImpl
    ? createFetch({ fetch: options.fetchImpl })
    : ofetch;

  const initialUrl = await validateOutboundUrl(
    options.url,
    options.allowedHosts,
    options.dnsResolver,
    { devLoopbackHosts: options.devLoopbackHosts },
  );

  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fetchOnceSafely({
        initialUrl,
        allowedHosts: options.allowedHosts,
        timeoutMs,
        headers,
        maxBytes,
        encoding,
        dnsResolver: options.dnsResolver,
        fetcher,
        devLoopbackHosts: options.devLoopbackHosts,
      });
    } catch (err) {
      lastErr = err;
      // Never retry SSRF blocks or non-transient 4xx errors.
      if (err instanceof SsrfBlockedError) throw err;
      if (!(err instanceof TransientFetchError) && attempt >= maxRetries) {
        throw err;
      }
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
      }
    }
  }
  throw lastErr;
}
