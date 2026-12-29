"use client";

import { AlertCircle, RefreshCw, WifiOff } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { extractApiError } from "@/lib/http";
import { cn } from "@/lib/utils";

export interface QueryErrorStateProps {
  error: unknown;
  onRetry?: () => void;
  isRetrying?: boolean;
  title?: string;
  variant?: "card" | "inline";
  secondaryAction?: ReactNode;
  className?: string;
}

/**
 * Reusable API error display with plain-English diagnostics and one-click Retry.
 */
export function QueryErrorState({
  error,
  onRetry,
  isRetrying = false,
  title,
  variant = "card",
  secondaryAction,
  className,
}: QueryErrorStateProps) {
  const info = extractApiError(error);
  const isNetwork = info.status === 0;
  const heading =
    title ??
    (isNetwork
      ? "Connection interrupted"
      : info.status === 403
        ? "Access denied"
        : info.status === 404
          ? "Record not found"
          : "Could not load data");

  const Icon = isNetwork ? WifiOff : AlertCircle;

  if (variant === "inline") {
    return (
      <div
        role="alert"
        className={cn(
          "flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs text-danger-foreground",
          className,
        )}
      >
        <div className="flex min-w-0 items-start gap-2">
          <Icon className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
          <div className="min-w-0">
            <span className="font-semibold">{heading}:</span>{" "}
            <span className="opacity-90">{info.message}</span>
            {info.status > 0 && (
              <span className="ml-1.5 font-mono text-[10px] opacity-75">
                (HTTP {info.status})
              </span>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {secondaryAction}
          {onRetry && (
            <Button
              size="sm"
              variant="outline"
              loading={isRetrying}
              loadingText="Retrying..."
              onClick={onRetry}
              tooltip="Re-fetch this data from the server"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-danger-border bg-surface px-5 py-8 text-center",
        className,
      )}
    >
      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-danger-soft text-danger">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="mt-3 text-sm font-semibold text-foreground">{heading}</h3>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
        {info.message}
        {info.status > 0 ? ` (HTTP ${info.status})` : ""}
      </p>
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        {onRetry && (
          <Button
            size="sm"
            loading={isRetrying}
            loadingText="Retrying..."
            onClick={onRetry}
            tooltip="Retry loading this section"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        )}
        {secondaryAction}
      </div>
    </div>
  );
}
