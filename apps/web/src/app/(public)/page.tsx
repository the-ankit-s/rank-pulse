import {
  Calculator,
  CheckCircle2,
  ChevronRight,
  Send,
  Sparkles,
  TrendingUp,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { VideoGuideCard } from "@/components/video-guide-card";
import { env } from "@/env";
import type { PublicExamCycle } from "@/lib/public-api";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

async function fetchPublicExamCycles(): Promise<{
  cycles: PublicExamCycle[];
  apiOnline: boolean;
}> {
  try {
    const res = await fetch(
      `${env.NEXT_PUBLIC_API_URL}/api/public/exam-cycles`,
      {
        cache: "no-store",
      },
    );
    if (!res.ok) return { cycles: [], apiOnline: false };
    const body = (await res.json()) as { examCycles: PublicExamCycle[] };
    return { cycles: body.examCycles ?? [], apiOnline: true };
  } catch {
    return { cycles: [], apiOnline: false };
  }
}

function formatMarkingLabel(rightMarks: string, wrongMarks: string): string {
  const right = Number(rightMarks);
  const wrong = Math.abs(Number(wrongMarks));
  return `+${Number.isFinite(right) ? right : rightMarks} / -${Number.isFinite(wrong) ? wrong : wrongMarks}`;
}

export default async function HomePage() {
  const { cycles, apiOnline } = await fetchPublicExamCycles();

  return (
    <main className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
      {/* Universal Score Calculator Royal-Blue Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-blue-600 via-blue-600 to-indigo-700 p-6 text-white shadow-sm sm:p-8">
        <div className="pointer-events-none absolute -top-20 -right-20 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
        <div className="relative max-w-xl space-y-3">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-blue-100 uppercase">
            <Calculator className="h-3.5 w-3.5" />
            Universal Score Calculator
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
            Can&apos;t find your exam below?
          </h1>
          <p className="text-sm text-blue-100">
            Use our Universal Marks Calculator for any TCS iON or Eduquity
            response sheet with customizable marking scheme.
          </p>
          <div className="pt-1">
            <Link
              href="/exam/universal"
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--brand-yellow-soft)] px-4 py-2.5 text-xs font-bold text-slate-900 shadow-sm transition-transform hover:scale-[1.01] hover:bg-[var(--brand-yellow)]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Universal Marks Calculator &amp; Rank Predictor
            </Link>
          </div>
        </div>
      </section>

      {/* Live Normalization Status Bar */}
      <div
        className={cn(
          "flex flex-wrap items-center gap-2 rounded-xl border px-4 py-2.5 text-xs",
          apiOnline
            ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200"
            : "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200",
        )}
      >
        <CheckCircle2
          className={cn(
            "h-4 w-4 shrink-0",
            apiOnline
              ? "text-emerald-600 dark:text-emerald-400"
              : "text-amber-600",
          )}
        />
        <span className="font-bold">
          {apiOnline
            ? "Live Database Connected:"
            : "API Temporarily Unavailable:"}
        </span>
        <span>
          {apiOnline
            ? `${cycles.length} active exam cycle${cycles.length === 1 ? "" : "s"} loaded directly from PostgreSQL.`
            : "Start the Hono API server to load active exam cycles."}
        </span>
      </div>

      {/* 8 / 4 Desktop Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <section className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs">
            <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-4">
              <div className="flex items-center gap-2">
                <Zap className="h-4 w-4 text-amber-500" />
                <h2 className="text-sm font-bold text-foreground">
                  Active Exam Marks Calculators &amp; Rank Predictors
                </h2>
              </div>
              <span className="rounded-full border border-border bg-surface-muted px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground tabular-nums">
                {cycles.length} Live
              </span>
            </div>

            {cycles.length === 0 ? (
              <div className="px-5 py-10 text-center text-xs text-muted-foreground">
                <p>No active exam cycles in the database yet.</p>
                <Link
                  href="/admin/exam-cycles"
                  className="mt-2 inline-block font-semibold text-blue-600 hover:underline"
                >
                  Create an exam cycle in Admin Console
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {cycles.map((exam) => (
                  <Link
                    key={exam.id}
                    href={`/exam/${exam.slug}`}
                    className="group flex items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-surface-muted/60"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600" />
                        <span className="text-xs font-bold text-foreground group-hover:text-blue-600 dark:group-hover:text-blue-400 sm:text-sm">
                          {exam.name}
                        </span>
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[10px] font-bold",
                            exam.examBody.toUpperCase().includes("RRB")
                              ? "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300"
                              : "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300",
                          )}
                        >
                          {exam.examBody}
                        </span>
                        <span className="rounded-full border border-border bg-surface-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                          {exam.status}
                        </span>
                      </div>
                      <p className="pl-3.5 text-[11px] text-muted-foreground tabular-nums">
                        Marking:{" "}
                        {formatMarkingLabel(
                          exam.markingScheme.rightMarks,
                          exam.markingScheme.wrongMarks,
                        )}{" "}
                        &bull; {exam.candidateCount.toLocaleString()} Candidate
                        {exam.candidateCount === 1 ? "" : "s"} Evaluated
                      </p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600" />
                  </Link>
                ))}
              </div>
            )}
          </section>

          <VideoGuideCard id="video-guide" />
        </div>

        <aside className="space-y-5 lg:col-span-4">
          <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-blue-600" />
              <h2 className="text-sm font-bold text-foreground">
                Platform Features
              </h2>
            </div>
            <ul className="mt-4 space-y-3 text-xs text-muted-foreground">
              {[
                "Instant parsing of TCS iON & Eduquity response sheets.",
                "Real-time Overall, Shift & Category Rank calculation.",
                "Exact fixed-point BigInt scoring & normalization engine.",
                "Downloadable scorecard summary and shareable URLs.",
                "Interactive mark distribution histogram with category filter.",
              ].map((feature) => (
                <li key={feature} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs">
            <div className="flex items-center gap-2">
              <Send className="h-4 w-4 text-sky-500" />
              <h2 className="text-sm font-bold text-foreground">
                RankMitra Community
              </h2>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              Join our Telegram channel for answer key analysis, shift
              difficulty ranks, and expected cutoff updates.
            </p>
            <a
              href="https://t.me/Rankmitra"
              target="_blank"
              rel="noreferrer"
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-sky-500 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-sky-600"
            >
              <Send className="h-3.5 w-3.5" />
              Join RankMitra on Telegram
            </a>
          </section>
        </aside>
      </div>
    </main>
  );
}
