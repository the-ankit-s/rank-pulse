import { Calculator } from "lucide-react";
import { notFound } from "next/navigation";
import { ExamActionBar } from "@/components/submission/exam-action-bar";
import { ExamSidebar } from "@/components/submission/exam-sidebar";
import { ExamSubmissionCard } from "@/components/submission/exam-submission-card";
import {
  GenericCalculatorForm,
  UniversalCalculatorSidebar,
} from "@/components/submission/generic-calculator-form";
import { VideoGuideCard } from "@/components/video-guide-card";
import { apiHttp } from "@/lib/http";
import type { PublicExamCycle } from "@/lib/public-api";

export const dynamic = "force-dynamic";

async function fetchExamCycle(slug: string): Promise<PublicExamCycle | null> {
  try {
    const body = await apiHttp<{ examCycle: PublicExamCycle }>(
      `/api/public/exam-cycles/${encodeURIComponent(slug)}`,
      {
        cache: "no-store",
        timeout: 5_000,
        credentials: undefined,
      },
    );
    return body.examCycle ?? null;
  } catch {
    return null;
  }
}

export default async function ExamSubmissionPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  if (slug === "universal") {
    return (
      <main className="mx-auto max-w-6xl space-y-4 px-4 py-5 sm:px-6 sm:py-6">
        <ExamActionBar isUniversal />
        <div className="grid items-start gap-5 lg:grid-cols-12">
          <div className="min-w-0 space-y-4 lg:col-span-7">
            <section className="overflow-hidden rounded-2xl border border-border bg-surface p-5 shadow-xs sm:p-6">
              <div className="mb-5 flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent ring-1 ring-accent-border">
                  <Calculator className="h-5 w-5" />
                </span>
                <div>
                  <h1 className="text-base font-extrabold tracking-tight text-foreground sm:text-lg">
                    Universal Score Calculator
                  </h1>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Compute exact fixed-point scores for any competitive exam
                    with custom positive, negative, and bonus marks.
                  </p>
                </div>
              </div>
              <GenericCalculatorForm />
            </section>
            <VideoGuideCard id="exam-video-guide" compact />
          </div>
          <div className="min-w-0 lg:col-span-5">
            <UniversalCalculatorSidebar />
          </div>
        </div>
      </main>
    );
  }

  const exam = await fetchExamCycle(slug);
  if (!exam) notFound();

  return (
    <main className="mx-auto max-w-6xl space-y-4 px-4 py-5 sm:px-6 sm:py-6">
      <ExamActionBar exam={exam} />
      <div className="grid items-start gap-5 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-7">
          <ExamSubmissionCard exam={exam} />
        </div>
        <div className="min-w-0 lg:col-span-5">
          <ExamSidebar exam={exam} />
        </div>
      </div>
    </main>
  );
}
