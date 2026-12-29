"use client";

import { AlertTriangle, Home, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function PublicError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[PublicError]", {
      message: error?.message,
      digest: error?.digest,
    });
  }, [error]);

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg items-center justify-center px-4 py-10">
      <div
        role="alert"
        className="w-full rounded-2xl border border-danger-border bg-surface p-6 text-center shadow-sm"
      >
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-danger-soft text-danger">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <h1 className="mt-3 text-base font-semibold text-foreground">
          Score page hit an unexpected error
        </h1>
        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
          Your saved scorecard and rank remain safe. Tap Try Again to reload
          this view.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button size="sm" onClick={reset} tooltip="Reload this score view">
            <RotateCcw className="h-3.5 w-3.5" />
            Try Again
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link href="/">
              <Home className="h-3.5 w-3.5" />
              Home
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
