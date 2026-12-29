"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";
import { useEffect } from "react";
import { BackLink } from "@/components/ui/back-link";
import { Button } from "@/components/ui/button";

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[RootError]", {
      message: error?.message,
      digest: error?.digest,
    });
  }, [error]);

  return (
    <div className="flex min-h-[70vh] items-center justify-center p-6">
      <div
        role="alert"
        className="w-full max-w-md rounded-2xl border border-danger-border bg-surface p-6 text-center shadow-sm"
      >
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-danger-soft text-danger">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <h1 className="mt-3 text-base font-semibold text-foreground">
          Unable to load this page
        </h1>
        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
          An unexpected error interrupted this screen. Retry below or return to
          the home page.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button size="sm" onClick={reset} tooltip="Retry rendering this page">
            <RotateCcw className="h-3.5 w-3.5" />
            Try Again
          </Button>
          <BackLink href="/">Back to Home</BackLink>
        </div>
      </div>
    </div>
  );
}
