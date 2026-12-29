"use client";

import { AlertTriangle, RefreshCw, RotateCcw } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

interface ErrorBoundaryProps {
  children: ReactNode;
  /** Plain-English label identifying the isolated section or widget. */
  scopeLabel?: string;
  /** Compact layout for dashboard widgets/cards inside a larger page. */
  compact?: boolean;
  /** Automatically resets error state when any key changes (e.g., examCycleId, pathname). */
  resetKeys?: unknown[];
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

function keysChanged(a?: unknown[], b?: unknown[]): boolean {
  if (a === b) return false;
  if (!a || !b || a.length !== b.length) return true;
  return a.some((val, i) => !Object.is(val, b[i]));
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || "Unexpected rendering error",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Log strictly non-PII diagnostic context; never dump student HTML or form inputs.
    console.error("[ErrorBoundary]", {
      scope: this.props.scopeLabel ?? "unknown",
      message: error?.message,
      componentStack: info.componentStack?.slice(0, 500),
    });
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (
      this.state.hasError &&
      keysChanged(prevProps.resetKeys, this.props.resetKeys)
    ) {
      this.setState({ hasError: false, message: "" });
    }
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: "" });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const scope = this.props.scopeLabel ?? "this section";

    if (this.props.compact) {
      return (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger-border bg-danger-soft px-4 py-3 text-xs text-danger-foreground"
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
            <div className="min-w-0">
              <p className="font-semibold">Could not render {scope}</p>
              <p className="mt-0.5 truncate opacity-85">
                Other sections continue working normally.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={this.handleReset}
            tooltip="Retry rendering this widget without reloading the page"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Retry
          </Button>
        </div>
      );
    }

    return (
      <div
        role="alert"
        className="mx-auto my-6 max-w-lg rounded-2xl border border-danger-border bg-surface p-6 text-center shadow-sm"
      >
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-danger-soft text-danger">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <h2 className="mt-3 text-base font-semibold text-foreground">
          Something went wrong in {scope}
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
          This error is isolated so the rest of RankPulse stays unaffected. Try
          rendering again or reload the page.
        </p>
        {this.state.message && (
          <details className="mt-3 rounded-lg border border-border bg-surface-muted/60 px-3 py-2 text-left text-[11px] text-muted-foreground">
            <summary className="cursor-pointer font-medium text-foreground">
              Technical detail
            </summary>
            <p className="mt-1.5 break-words font-mono">{this.state.message}</p>
          </details>
        )}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button
            size="sm"
            onClick={this.handleReset}
            tooltip="Attempt to re-render this section"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Try Again
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => window.location.reload()}
            tooltip="Perform a full page reload"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reload Page
          </Button>
        </div>
      </div>
    );
  }
}
