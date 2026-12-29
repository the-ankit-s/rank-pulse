"use client";

import { AlertTriangle, LayoutDashboard, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function AdminRouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[AdminRouteError]", {
      message: error?.message,
      digest: error?.digest,
    });
  }, [error]);

  return (
    <div className="flex min-h-[55vh] items-center justify-center p-4">
      <div
        role="alert"
        className="w-full max-w-lg rounded-2xl border border-danger-border bg-surface p-6 text-center shadow-sm"
      >
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-danger-soft text-danger">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <h1 className="mt-3 text-base font-semibold text-foreground">
          Admin section crashed unexpectedly
        </h1>
        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
          Sidebar navigation stays usable. Retry this page or jump back to the
          Command Center.
        </p>
        {error?.message && (
          <details className="mt-3 rounded-lg border border-border bg-surface-muted/60 px-3 py-2 text-left text-[11px] text-muted-foreground">
            <summary className="cursor-pointer font-medium text-foreground">
              Technical detail
            </summary>
            <p className="mt-1 break-words font-mono">{error.message}</p>
          </details>
        )}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button
            size="sm"
            onClick={reset}
            tooltip="Retry rendering this admin view"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Try Again
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link href="/admin">
              <LayoutDashboard className="h-3.5 w-3.5" />
              Command Center
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
