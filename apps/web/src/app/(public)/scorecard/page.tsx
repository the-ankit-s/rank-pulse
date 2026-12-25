import { Suspense } from "react";
import { ScorecardView } from "@/components/scorecard/scorecard-view";

export default function ScorecardPage() {
  return (
    <main>
      <Suspense
        fallback={
          <div className="mx-auto max-w-3xl px-4 py-12 text-center text-sm text-muted-foreground">
            Loading scorecard...
          </div>
        }
      >
        <ScorecardView />
      </Suspense>
    </main>
  );
}
