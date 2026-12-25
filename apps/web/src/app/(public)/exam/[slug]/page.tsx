import { notFound } from "next/navigation";
import { ExamSubmissionCard } from "@/components/submission/exam-submission-card";
import { GenericCalculatorForm } from "@/components/submission/generic-calculator-form";
import { VideoGuideCard } from "@/components/video-guide-card";
import { env } from "@/env";
import type { PublicExamCycle } from "@/lib/public-api";

export const dynamic = "force-dynamic";

async function fetchExamCycle(slug: string): Promise<PublicExamCycle | null> {
  try {
    const res = await fetch(
      `${env.NEXT_PUBLIC_API_URL}/api/public/exam-cycles/${encodeURIComponent(slug)}`,
      { cache: "no-store" },
    );
    if (!res.ok) return null;
    const body = (await res.json()) as { examCycle: PublicExamCycle };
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
      <main className="mx-auto max-w-2xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <section className="overflow-hidden rounded-2xl border border-border bg-surface p-6 shadow-xs">
          <h1 className="text-base font-bold text-foreground">
            Universal Score Calculator
          </h1>
          <p className="mt-1 mb-5 text-xs text-muted-foreground">
            Compute exact fixed-point scores for any exam with custom positive,
            negative, and bonus marks.
          </p>
          <GenericCalculatorForm />
        </section>
        <VideoGuideCard id="exam-video-guide" />
      </main>
    );
  }

  const exam = await fetchExamCycle(slug);
  if (!exam) notFound();

  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <ExamSubmissionCard exam={exam} />
      <VideoGuideCard
        id="exam-video-guide"
        title="How To Check Marks & Rank On RankMitra?"
        subtitle="RankMitra पर Marks और Rank कैसे देखें?"
        overlayTitle="Watch Step-by-Step Video Guide"
        overlaySubtitle="How to inspect and copy TCS iON / Eduquity response sheet link"
      />
    </main>
  );
}
