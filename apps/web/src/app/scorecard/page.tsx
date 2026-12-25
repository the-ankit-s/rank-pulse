import { Suspense } from "react";
import { ScorecardView } from "@/components/scorecard/scorecard-view";

export default function ScorecardPage() {
  return (
    <main>
      <Suspense
        fallback={
          <div className="rounded-xl border border-border bg-surface p-8 text-sm text-muted-foreground">
            Loading scorecard diagnostics...
          </div>
        }
      >
        <ScorecardView />
      </Suspense>
    </main>
  );
}
