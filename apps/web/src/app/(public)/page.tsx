import {
  DEFAULT_PUBLIC_SITE_CONFIG,
  type LatestExamListItemDto,
  type PublicSiteConfigDto,
} from "@repo/shared";
import {
  ArrowRight,
  Calculator,
  CheckCircle2,
  GitCompareArrows,
  Send,
  Shield,
  Wrench,
} from "lucide-react";
import Link from "next/link";
import { HomeExamDirectory } from "@/components/home/home-exam-directory";
import { summarizeCycles } from "@/components/home/home-helpers";
import { HomeHero } from "@/components/home/home-hero";
import { HomeHowItWorks } from "@/components/home/home-how-it-works";
import { HomeLatestExams } from "@/components/home/home-latest-exams";
import { HomeRecentScorecard } from "@/components/home/home-recent-scorecard";
import { VideoGuideCard } from "@/components/video-guide-card";
import { apiHttp } from "@/lib/http";
import type { PublicExamCycle } from "@/lib/public-api";

export const dynamic = "force-dynamic";

async function fetchPublicExamCycles(): Promise<{
  cycles: PublicExamCycle[];
  apiOnline: boolean;
}> {
  try {
    const body = await apiHttp<{ examCycles: PublicExamCycle[] }>(
      "/api/public/exam-cycles",
      {
        cache: "no-store",
        timeout: 5_000,
        credentials: undefined,
      },
    );
    return { cycles: body.examCycles ?? [], apiOnline: true };
  } catch {
    return { cycles: [], apiOnline: false };
  }
}

async function fetchPublicSiteConfig(): Promise<PublicSiteConfigDto> {
  try {
    return await apiHttp<PublicSiteConfigDto>("/api/public/site-config", {
      cache: "no-store",
      timeout: 3_000,
      credentials: undefined,
    });
  } catch {
    return DEFAULT_PUBLIC_SITE_CONFIG;
  }
}

const SUPPORTED_PORTALS = [
  "TCS iON",
  "Eduquity",
  "Railway RRB",
  "State PSC",
] as const;

const PRIVACY_CHECKS = [
  "Tampered or duplicate sheets are quarantined before ranks",
  "Revised official keys rescore affected shifts automatically",
  "Raw HTML stays encrypted privately — never shared",
] as const;

async function fetchLatestExamsPreview(
  recentlyUpdated = false,
): Promise<LatestExamListItemDto[]> {
  try {
    const body = await apiHttp<{ items: LatestExamListItemDto[] }>(
      "/api/public/latest-exams",
      {
        query: recentlyUpdated
          ? { recentlyUpdated: "1", sort: "RECENTLY_UPDATED", limit: "5" }
          : { sort: "NEWEST_PUBLISHED", limit: "5" },
        cache: "no-store",
        timeout: 4_000,
        credentials: undefined,
      },
    );
    return body.items ?? [];
  } catch {
    return [];
  }
}

export default async function HomePage() {
  const [{ cycles, apiOnline }, siteConfig, latestExams, updatedExams] =
    await Promise.all([
      fetchPublicExamCycles(),
      fetchPublicSiteConfig(),
      fetchLatestExamsPreview(false),
      fetchLatestExamsPreview(true),
    ]);

  const summary = summarizeCycles(cycles);
  const referenceNowMs = Date.now();

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <HomeHero
        totalCycles={summary.totalCycles}
        totalEvaluated={summary.totalEvaluated}
      />

      {cycles.length > 0 && <HomeRecentScorecard cycles={cycles} />}

      {/* Balanced 8 / 4 Directory + Sidebar Band */}
      <div className="grid items-start gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-6 lg:col-span-8">
          <HomeExamDirectory
            cycles={cycles}
            apiOnline={apiOnline}
            referenceNowMs={referenceNowMs}
          />
          <HomeLatestExams items={latestExams} updatedItems={updatedExams} />
        </div>

        <aside className="min-w-0 space-y-5 lg:col-span-4">
          {/* Quick Tools */}
          <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs">
            <div className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-accent" />
              <h2 className="text-sm font-bold text-foreground">Quick Tools</h2>
            </div>

            <div className="mt-3.5 space-y-2.5">
              <Link
                href="/exam/universal"
                className="group flex items-center justify-between gap-3 rounded-xl border border-border bg-background/60 px-3.5 py-3 transition-colors hover:border-accent-border hover:bg-accent-soft/35"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-accent-border bg-accent-soft text-accent-text transition-transform duration-200 group-hover:scale-105">
                    <Calculator className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-foreground">
                      Universal Calculator
                    </p>
                    <p className="truncate text-[10.5px] text-muted-foreground">
                      Custom right/wrong marking scheme
                    </p>
                  </div>
                </div>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-accent-text" />
              </Link>

              <Link
                href="/compare"
                className="group flex items-center justify-between gap-3 rounded-xl border border-border bg-background/60 px-3.5 py-3 transition-colors hover:border-success-border hover:bg-success-soft/40"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-success-border bg-success-soft text-success-foreground transition-transform duration-200 group-hover:scale-105">
                    <GitCompareArrows className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-foreground">
                      Compare with Friends
                    </p>
                    <p className="truncate text-[10.5px] text-muted-foreground">
                      Side-by-side via privacy-safe links
                    </p>
                  </div>
                </div>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-success-foreground" />
              </Link>
            </div>
          </section>

          {/* Supported Portals & Privacy (non-duplicative trust card) */}
          <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-success" />
              <h2 className="text-sm font-bold text-foreground">
                Supported Portals &amp; Trust
              </h2>
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {SUPPORTED_PORTALS.map((portal) => (
                <span
                  key={portal}
                  className="rounded-full border border-border bg-background px-2.5 py-0.5 text-[10.5px] font-semibold text-foreground/85"
                >
                  {portal}
                </span>
              ))}
            </div>

            <ul className="mt-3.5 space-y-2 border-t border-dashed border-border pt-3 text-[11.5px] leading-relaxed text-muted-foreground">
              {PRIVACY_CHECKS.map((line) => (
                <li key={line} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Telegram Community */}
          <section className="relative overflow-hidden rounded-2xl border border-on-solid/12 bg-gradient-to-br from-brand-bar via-navy to-accent p-5 text-on-solid shadow-md">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-10 -right-10 h-32 w-32 rounded-full bg-success/20 blur-2xl"
            />
            <div className="relative space-y-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-on-solid/15 ring-1 ring-on-solid/20">
                  <Send className="h-4 w-4 text-success" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-on-solid">
                    RankPulse Community
                  </h2>
                  <p className="text-[10.5px] text-on-solid/75">
                    Official Telegram channel
                  </p>
                </div>
              </div>
              <p className="text-xs leading-relaxed text-on-solid/82">
                Get shift difficulty rankings, answer key revisions, and
                expected cutoff updates as soon as they drop.
              </p>
              <div className="flex flex-wrap gap-1.5 text-[10px] font-semibold text-on-solid/90">
                {["Shift PDFs", "Key Revisions", "Expected Cutoffs"].map(
                  (tag) => (
                    <span
                      key={tag}
                      className="rounded-full border border-on-solid/15 bg-on-solid/10 px-2 py-0.5"
                    >
                      {tag}
                    </span>
                  ),
                )}
              </div>
              <a
                href={siteConfig.telegramUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-on-solid px-4 py-2.5 text-xs font-bold text-navy shadow-sm transition-all hover:opacity-95 active:scale-[0.98]"
              >
                <Send className="h-3.5 w-3.5 text-accent" />
                Join {siteConfig.telegramHandle}
              </a>
            </div>
          </section>
        </aside>
      </div>

      {/* Full-Width Balanced Guide Band (eliminates empty bottom-right gutter) */}
      <div className="grid items-stretch gap-6 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-7">
          <VideoGuideCard
            id="video-guide"
            subtitle="Step-by-step guide to copying your TCS iON / Eduquity link or uploading your saved HTML."
          />
        </div>
        <div className="min-w-0 lg:col-span-5">
          <HomeHowItWorks layout="vertical" />
        </div>
      </div>
    </main>
  );
}
