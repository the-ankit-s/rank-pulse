import { FetchError, ofetch } from "ofetch";
import { env } from "@/env";

export const apiHttp = ofetch.create({
  baseURL: env.NEXT_PUBLIC_API_URL,
  credentials: "include",
  retry: 0,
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
