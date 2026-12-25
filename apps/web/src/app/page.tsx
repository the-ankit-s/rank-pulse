import {
  APP_NAME,
  type HealthResponse,
  healthResponseSchema,
} from "@repo/shared";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { SubmissionHub } from "@/components/submission/submission-hub";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

export const dynamic = "force-dynamic";

async function fetchHealth(): Promise<HealthResponse | null> {
  try {
    const response = await api.health.$get(undefined, {
      init: { cache: "no-store" },
    });
    if (!response.ok) return null;
    const parsed = healthResponseSchema.safeParse(await response.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export default async function HomePage() {
  const health = await fetchHealth();

  return (
    <main className="mx-auto max-w-4xl space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Badge variant={health ? "safe" : "borderline"}>
              {health ? `API online (${health.runtime})` : "API offline"}
            </Badge>
            <span className="text-xs text-muted-foreground">
              SSC &bull; RRB &bull; State Exams
            </span>
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">{APP_NAME}</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Submit your official response-sheet URL or saved 2 MB{" "}
            <code className="rounded bg-surface-muted px-1 py-0.5 text-foreground">
              .html
            </code>{" "}
            file for exact fixed-point scoring, shift normalization, and
            non-destructive rank diagnostics.
          </p>
        </div>

        <Button asChild variant="outline" size="sm">
          <Link href="/scorecard">
            Explore Sample Scorecard
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Button>
      </section>

      <SubmissionHub />
    </main>
  );
}
