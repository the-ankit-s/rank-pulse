import type { LatestExamListItemDto } from "@repo/shared";
import { Briefcase } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { LatestExamsDirectory } from "@/components/latest-exams-directory";
import { BackLink } from "@/components/ui/back-link";
import { apiHttp } from "@/lib/http";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Latest Exams & Notifications",
  description:
    "Track newly released SSC, RRB, Banking, and State exam notifications with important dates, fees, age limits, vacancies, and official portal links.",
};

async function fetchInitialExams(): Promise<LatestExamListItemDto[]> {
  try {
    const res = await apiHttp<{ items: LatestExamListItemDto[] }>(
      "/api/public/latest-exams",
      {
        query: { limit: "100" },
        cache: "no-store",
        timeout: 5_000,
        credentials: undefined,
      },
    );
    return res.items ?? [];
  } catch {
    return [];
  }
}

export default async function LatestExamsPage() {
  const initialItems = await fetchInitialExams();

  return (
    <main className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6 sm:py-7">
      <div>
        <BackLink href="/">All Exams</BackLink>
      </div>
      <section className="rounded-2xl border border-border bg-surface p-6 shadow-xs">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-info-border bg-info-soft text-info-foreground">
            <Briefcase className="h-5 w-5" />
          </span>
          <div className="space-y-1">
            <h1 className="text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
              Latest Released Exams &amp; Jobs
            </h1>
            <p className="max-w-2xl text-sm text-muted-foreground">
              Clean, factual recruitment notices showing important dates,
              application fees, age limits, vacancy counts, eligibility, and
              direct official board links. Always verify details on the official
              notification before applying.
            </p>
          </div>
        </div>
      </section>

      <Suspense
        fallback={
          <div className="rounded-2xl border border-border bg-surface p-8 text-center text-sm text-muted-foreground">
            Loading exams...
          </div>
        }
      >
        <LatestExamsDirectory initialItems={initialItems} />
      </Suspense>
    </main>
  );
}
