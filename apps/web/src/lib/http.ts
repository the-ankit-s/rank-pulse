import { FetchError, ofetch } from "ofetch";
import { env } from "@/env";

/**
 * Resolves the API base URL safely for LAN / multi-device access:
 * when `NEXT_PUBLIC_API_URL` points to localhost/127.0.0.1 and the browser is opened
 * via a LAN IP (e.g. http://192.168.31.235:3000), swaps the host to match the browser.
 */
export function resolveApiBaseUrl(): string {
  const configured = env.NEXT_PUBLIC_API_URL;
  if (typeof window === "undefined") return configured;
  try {
    const apiUrl = new URL(configured);
    const browserHost = window.location.hostname;
    const isLocalConfig =
      apiUrl.hostname === "localhost" || apiUrl.hostname === "127.0.0.1";
    const isRemoteBrowser =
      browserHost && browserHost !== "localhost" && browserHost !== "127.0.0.1";
    if (isLocalConfig && isRemoteBrowser) {
      apiUrl.hostname = browserHost;
      return apiUrl.origin;
    }
  } catch {
    // ignore malformed URL
  }
  return configured;
}

export const apiHttp = ofetch.create({
  baseURL: resolveApiBaseUrl(),
  credentials: "include",
  retry: 0,
  timeout: 15_000,
});

export interface ApiErrorInfo {
  status: number;
  message: string;
  code?: string;
}

export function extractApiError(err: unknown): ApiErrorInfo {
  if (err instanceof FetchError) {
    const data = err.data as
      | {
          error?: string;
          code?: string;
          issues?: (
            | { message?: string; path?: string }
            | { slot?: string; issues?: { message?: string; path?: string }[] }
          )[];
        }
      | undefined;

    if (data?.issues && Array.isArray(data.issues) && data.issues.length > 0) {
      const messages = data.issues.flatMap((entry) => {
        if ("issues" in entry && Array.isArray(entry.issues)) {
          return entry.issues
            .map((inner) => inner.message)
            .filter((m): m is string => Boolean(m));
        }
        return "message" in entry && entry.message ? [entry.message] : [];
      });
      if (messages.length > 0) {
        return {
          status: err.status ?? 400,
          message: messages.join(", "),
          code: data.code,
        };
      }
    }

    return {
      status: err.status ?? 500,
      message: data?.error ?? err.message ?? "API request failed",
      code: data?.code,
    };
  }

  return {
    status: 0,
    message:
      err instanceof Error ? err.message : "Could not reach the API server.",
  };
}
