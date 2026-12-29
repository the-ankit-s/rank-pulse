"use client";

import {
  detectApplicationMode,
  extractAdmitCardInfo,
  extractResultInfo,
  formatAdmitCardDateValue,
  formatBoardDisplayLabel,
  formatPostCount,
  formatReadableNoticeDate,
  LATEST_EXAM_STATE_LABELS,
  type LatestExamDetailDto,
  type LatestExamFeeItem,
  type LatestExamLifecycle,
  type LatestExamListItemDto,
  summarizeQualifications,
} from "@repo/shared";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  ArrowRight,
  Award,
  CalendarDays,
  Clock,
  ExternalLink,
  FileCheck2,
  FileText,
  Globe,
  IndianRupee,
  Mail,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Ticket,
  Users,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { CopyNoticeLinkButton } from "@/components/copy-notice-link-button";
import { LatestExamBreakdownTable } from "@/components/latest-exam-breakdown-table";
import { LatestExamEligibilityCheck } from "@/components/latest-exam-eligibility-check";
import { LatestExamFaq } from "@/components/latest-exam-faq";
import { LatestExamPostsSection } from "@/components/latest-exam-posts-section";
import { LatestExamTimeline } from "@/components/latest-exam-timeline";
import { PrintNoticeButton } from "@/components/print-notice-button";
import { BackLink } from "@/components/ui/back-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  fetchLatestExamDetailClient,
  LATEST_EXAM_DETAIL_GC_MS,
  LATEST_EXAM_DETAIL_STALE_MS,
  usePrefetchLatestExam,
} from "@/components/use-prefetch-latest-exam";
import { cn } from "@/lib/utils";

function lifecycleMeta(lifecycle: LatestExamLifecycle): {
  label: string;
  dot: string;
} {
  if (lifecycle === "CLOSING_SOON") {
    return { label: "Closing soon", dot: "bg-warning" };
  }
  if (lifecycle === "UPCOMING") {
    return { label: "Upcoming", dot: "bg-info" };
  }
  if (lifecycle === "CLOSED") {
    return { label: "Closed", dot: "bg-muted-foreground" };
  }
  return { label: "Open now", dot: "bg-success" };
}

function cleanAgeText(raw: string | null | undefined): string | null {
  if (!raw) return null;
  return raw
    .replace(/\bYears?\.\s*/gi, "yrs ")
    .replace(/\bYears?\b/gi, "yrs")
    .replace(/\.\s*$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function formatCompactMoney(raw: string): string {
  const formatted = raw
    .replace(/^\s*(\d+)\s*\/-/, "₹$1")
    .replace(/\s*\.\s*$/, "")
    .trim();
  return formatted === "₹0" ? "Free (₹0)" : formatted;
}

function groupFeeRows(fees: LatestExamFeeItem[]): {
  main: LatestExamFeeItem[];
  refund: LatestExamFeeItem[];
  paymentNote: string | null;
} {
  const main: LatestExamFeeItem[] = [];
  const refund: LatestExamFeeItem[] = [];
  let paymentNote: string | null = null;
  let inRefund = false;

  for (const row of fees) {
    const label = row.label.trim();
    const value = row.value.trim();
    if (/^refund\s*:?$/i.test(label) && !value) {
      inRefund = true;
      continue;
    }
    if (
      /pay\s+the\s+exam|through\s+upi|debit\s+card|net\s+banking/i.test(
        label,
      ) &&
      !value
    ) {
      paymentNote = label.replace(/\s*\.\s*$/, "");
      continue;
    }
    if (!label && !value) continue;
    const formatted = {
      label: label.replace(/\s*:\s*$/, ""),
      value: formatCompactMoney(value),
    };
    if (inRefund || /after\s+appear/i.test(value)) {
      refund.push(formatted);
    } else {
      main.push(formatted);
    }
  }
  return { main, refund, paymentNote };
}

function cleanSummaryCopy(raw: string | null | undefined): string | null {
  if (!raw) return null;
  return raw
    .replace(
      /\s*those\s+candidates\s+are\s+interested\s+to\s+the\s+following\b[^.]*\./gi,
      "",
    )
    .replace(/\s*read\s+the\s+(?:full\s+)?notification\s+for\b[^.]*\./gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function computeCountdownLabel(item: LatestExamDetailDto): string | null {
  const istToday = new Date(Date.now() + 5.5 * 3_600_000)
    .toISOString()
    .slice(0, 10);
  const todayMs = Date.parse(`${istToday}T00:00:00Z`);

  if (item.lifecycle === "UPCOMING" && item.applicationBeginAt) {
    const days = Math.round(
      (Date.parse(`${item.applicationBeginAt}T00:00:00Z`) - todayMs) /
        86_400_000,
    );
    if (days > 0) return `Opens in ${days}d`;
  }
  if (
    (item.lifecycle === "OPEN" || item.lifecycle === "CLOSING_SOON") &&
    item.lastDateApply
  ) {
    const days = Math.round(
      (Date.parse(`${item.lastDateApply}T00:00:00Z`) - todayMs) / 86_400_000,
    );
    if (days === 0) return "Closes today";
    if (days > 0) return `${days}d left`;
  }
  if (item.examDateIso) {
    const days = Math.round(
      (Date.parse(`${item.examDateIso}T00:00:00Z`) - todayMs) / 86_400_000,
    );
    if (days > 0) return `Exam in ${days}d`;
  }
  return null;
}

export function LatestExamDetailClient({
  slug,
  initialItem,
  initialRelated,
}: {
  slug: string;
  initialItem: LatestExamDetailDto;
  initialRelated: LatestExamListItemDto[];
}) {
  const prefetch = usePrefetchLatestExam();
  const prefersReducedMotion = useReducedMotion();

  const query = useQuery({
    queryKey: ["public", "latest-exam-detail", slug],
    queryFn: () => fetchLatestExamDetailClient(slug),
    initialData: { item: initialItem, related: initialRelated },
    staleTime: LATEST_EXAM_DETAIL_STALE_MS,
    gcTime: LATEST_EXAM_DETAIL_GC_MS,
  });

  const item = query.data.item;
  const related = query.data.related ?? [];
  const lc = lifecycleMeta(item.lifecycle);
  const admitCard =
    item.admitCard ??
    extractAdmitCardInfo({
      importantDates: item.importantDates,
      officialLinks: item.officialLinks,
    });
  const resultInfo =
    item.resultInfo ??
    extractResultInfo({
      importantDates: item.importantDates,
      officialLinks: item.officialLinks,
    });
  const countdown = computeCountdownLabel(item);
  const postedTimestamp = item.lastSourceUpdateAt ?? item.publishedAtSource;
  const applicationMode = detectApplicationMode(item);
  const modeLabel =
    applicationMode === "OFFLINE"
      ? "Offline · Hard Copy"
      : applicationMode === "ONLINE_AND_OFFLINE"
        ? "Online & Offline"
        : "Online";
  const boardLabel = formatBoardDisplayLabel(
    item.examBody,
    item.stateTags,
    item.title,
  );
  const qualSummary = summarizeQualifications(item.qualifications);
  const feeGroups = groupFeeRows(item.applicationFees);
  const cleanMinAge = cleanAgeText(item.ageLimit.minAge);
  const cleanMaxAge = cleanAgeText(item.ageLimit.maxAge);
  const displaySummary = cleanSummaryCopy(item.shortSummary);

  const locationLabel =
    item.stateTags.length === 0
      ? "Check Notice"
      : item.stateTags.includes("ALL_INDIA") || item.stateTags.length >= 6
        ? "All India"
        : item.stateTags
            .slice(0, 2)
            .map((s) => LATEST_EXAM_STATE_LABELS[s] ?? s)
            .join(", ");

  const feeFactLabel = item.hasZeroFee
    ? "Free (₹0)"
    : item.feeGeneralInr !== null
      ? `₹${item.feeGeneralInr.toLocaleString("en-IN")}`
      : (feeGroups.main[0]?.value ?? "See PDF");

  const ageFactLabel =
    cleanMinAge && cleanMaxAge
      ? `${cleanMinAge} – ${cleanMaxAge}`
      : (cleanMinAge ?? cleanMaxAge ?? "See PDF");

  const fallbackCategoryTable =
    item.extraTables.length === 0 && item.categoryVacancies.length > 0
      ? [
          {
            heading: "Category Wise Vacancy",
            headers: ["Post / Zone", "UR", "OBC", "EWS", "SC", "ST", "Total"],
            rows: item.categoryVacancies.map((r) => [
              r.postName,
              r.ur,
              r.obc,
              r.ews,
              r.sc,
              r.st,
              r.total,
            ]),
          },
        ]
      : [];
  const breakdownTables =
    item.extraTables.length > 0 ? item.extraTables : fallbackCategoryTable;

  const showPublicUpdateNote =
    item.isRecentlyUpdated &&
    item.updateNote &&
    !/breakdown\s+tables\s+added|refreshed\s+from\s+source/i.test(
      item.updateNote,
    );

  return (
    <main className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6 sm:py-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <BackLink href="/exams">Latest Exams</BackLink>
        <div className="flex flex-wrap items-center gap-2">
          {item.linkedExamCycleSlug && (
            <Button size="sm" variant="outline" className="h-8 text-xs" asChild>
              <Link
                href={`/exam/${encodeURIComponent(item.linkedExamCycleSlug)}`}
              >
                <Sparkles className="h-3.5 w-3.5 text-accent-text" />
                Rank Calculator
              </Link>
            </Button>
          )}
          <PrintNoticeButton />
          <CopyNoticeLinkButton title={item.title} />
        </div>
      </div>

      {/* RankPulse Signature Hero Banner */}
      <motion.section
        initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="relative overflow-hidden rounded-3xl border border-on-solid/15 bg-gradient-to-br from-brand-bar via-navy to-accent p-6 text-on-solid shadow-lg sm:p-7"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-gradient-to-r from-transparent via-success/75 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.12]"
          style={{
            backgroundImage:
              "radial-gradient(var(--on-solid) 0.9px, transparent 0.9px)",
            backgroundSize: "20px 20px",
            maskImage:
              "radial-gradient(ellipse 75% 80% at 82% 30%, black 20%, transparent 100%)",
            WebkitMaskImage:
              "radial-gradient(ellipse 75% 80% at 82% 30%, black 20%, transparent 100%)",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-12 h-60 w-60 rounded-full bg-success/20 blur-3xl"
        />

        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 max-w-3xl space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-on-solid/20 bg-on-solid/10 px-2.5 py-0.5 text-on-solid backdrop-blur-xs">
                <span className={cn("h-1.5 w-1.5 rounded-full", lc.dot)} />
                {lc.label}
              </span>
              <span className="rounded-full border border-on-solid/15 bg-on-solid/10 px-2.5 py-0.5 text-on-solid/95">
                {boardLabel}
              </span>
              {applicationMode === "OFFLINE" && (
                <span className="inline-flex items-center gap-1 rounded-full border border-on-solid/20 bg-on-solid/12 px-2.5 py-0.5 text-on-solid">
                  <Mail className="h-3 w-3" />
                  Offline Form
                </span>
              )}
              {item.advertisementNo && (
                <span className="rounded-full border border-on-solid/15 bg-on-solid/10 px-2.5 py-0.5 font-mono text-[10.5px] text-on-solid/90">
                  {item.advertisementNo}
                </span>
              )}
              {item.hasZeroFee && (
                <span className="rounded-full border border-success/40 bg-success/20 px-2.5 py-0.5 text-on-solid">
                  Zero Fee
                </span>
              )}
              {resultInfo.status === "LIVE_LINK" && (
                <span className="inline-flex items-center gap-1 rounded-full border border-success/40 bg-success/25 px-2.5 py-0.5 text-on-solid">
                  <Award className="h-3 w-3" />
                  {resultInfo.label} Live
                </span>
              )}
              {resultInfo.status !== "LIVE_LINK" &&
                admitCard.status === "LIVE_LINK" && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-success/40 bg-success/25 px-2.5 py-0.5 text-on-solid">
                    <Ticket className="h-3 w-3" />
                    Admit Card Live
                  </span>
                )}
              {resultInfo.status !== "LIVE_LINK" &&
                admitCard.status === "DATED" &&
                admitCard.displayDate && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-on-solid/25 bg-on-solid/14 px-2.5 py-0.5 text-on-solid">
                    <Ticket className="h-3 w-3" />
                    Admit Card · {admitCard.displayDate}
                  </span>
                )}
              {(!item.totalVacancies || item.totalVacancies <= 0) &&
                countdown && (
                  <span className="rounded-full bg-success/25 px-2.5 py-0.5 text-[10.5px] font-bold text-on-solid ring-1 ring-success/40">
                    {countdown}
                  </span>
                )}
            </div>

            <h1 className="text-xl font-extrabold leading-snug tracking-[-0.025em] text-on-solid sm:text-2xl lg:text-[1.75rem]">
              {item.title}
            </h1>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-on-solid/80">
              {postedTimestamp && (
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Clock className="h-3.5 w-3.5 text-on-solid/70" />
                  Updated{" "}
                  {format(new Date(postedTimestamp), "dd MMM yyyy, h:mm a")}
                </span>
              )}
              {qualSummary && (
                <span className="rounded-md bg-on-solid/12 px-2 py-0.5 text-[10.5px] font-semibold text-on-solid/95">
                  {qualSummary}
                </span>
              )}
            </div>
          </div>

          {item.totalVacancies !== null && item.totalVacancies > 0 && (
            <div className="flex shrink-0 items-center justify-between gap-4 rounded-2xl border border-on-solid/20 bg-on-solid/10 px-5 py-4 backdrop-blur-sm lg:min-w-[190px] lg:flex-col lg:items-start lg:gap-1">
              <div>
                <p className="text-[10.5px] font-semibold tracking-wider text-on-solid/75 uppercase">
                  Total Vacancies
                </p>
                <p className="mt-0.5 font-mono text-2xl font-extrabold text-on-solid tabular-nums sm:text-3xl">
                  {item.totalVacancies.toLocaleString("en-IN")}
                </p>
              </div>
              {countdown && (
                <span className="rounded-full bg-success/25 px-2.5 py-0.5 text-[11px] font-bold text-on-solid ring-1 ring-success/40">
                  {countdown}
                </span>
              )}
            </div>
          )}
        </div>
      </motion.section>

      {!item.detailLoaded && (
        <div className="rounded-2xl border border-warning-border/80 bg-warning-soft px-4 py-3 text-xs text-warning-foreground print:hidden">
          Full notification details are still syncing — showing the summary
          card. Refresh in a moment for complete dates, fees, and eligibility.
        </div>
      )}

      {showPublicUpdateNote && (
        <div className="flex items-center gap-2 rounded-2xl border border-info-border/80 bg-info-soft px-4 py-2.5 text-xs font-medium text-info-foreground">
          <RefreshCw className="h-3.5 w-3.5 shrink-0" />
          <span>Latest update: {item.updateNote}</span>
        </div>
      )}

      {item.linkedExamCycleSlug && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent-border bg-accent-soft/65 px-5 py-3.5">
          <div className="flex items-center gap-2.5 text-xs font-semibold text-foreground">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
              <Sparkles className="h-4 w-4" />
            </span>
            <span>
              Answer Key &amp; Normalized Rank Predictor is live for this exam.
            </span>
          </div>
          <Button size="sm" asChild>
            <Link
              href={`/exam/${encodeURIComponent(item.linkedExamCycleSlug)}`}
            >
              Check Score &amp; Rank
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      )}

      {/* Balanced 8 / 4 Content Grid */}
      <div className="grid items-start gap-5 lg:grid-cols-12">
        {/* Left Main Column */}
        <div className="min-w-0 space-y-5 lg:col-span-8">
          {/* Overview + 4-Tile Quick Facts + Chronological Connected Timeline */}
          <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs sm:p-6">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: "Mode", value: modeLabel, icon: Mail },
                { label: "Location", value: locationLabel, icon: MapPin },
                { label: "Fee (Gen)", value: feeFactLabel, icon: IndianRupee },
                { label: "Age Limit", value: ageFactLabel, icon: Users },
              ].map((fact) => {
                const Icon = fact.icon;
                return (
                  <div
                    key={fact.label}
                    className="rounded-xl border border-border/70 bg-background/55 px-3 py-2.5"
                  >
                    <p className="inline-flex items-center gap-1 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                      <Icon className="h-3 w-3" />
                      {fact.label}
                    </p>
                    <p className="mt-1 truncate text-xs font-bold text-foreground tabular-nums">
                      {fact.value}
                    </p>
                  </div>
                );
              })}
            </div>

            {displaySummary && (
              <p className="mt-4 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
                {displaySummary}
              </p>
            )}

            {/* Animated Chronological Application Timeline */}
            <LatestExamTimeline
              applicationBeginAt={item.applicationBeginAt}
              lastDateApply={item.lastDateApply}
              examDateIso={item.examDateIso}
              importantDates={item.importantDates}
              officialLinks={item.officialLinks}
              lifecycle={item.lifecycle}
              applicationMode={applicationMode}
            />
          </section>

          {/* Compact Posts & Eligibility Section (defaults to Table view) */}
          <LatestExamPostsSection rows={item.vacancyRows} />

          {/* Breakdown Tables */}
          {breakdownTables.map((tbl) => (
            <LatestExamBreakdownTable
              key={`${tbl.heading}::${tbl.headers.join("|")}`}
              table={tbl}
            />
          ))}

          {/* Mode-Aware Quick Answers Accordion */}
          <LatestExamFaq faqs={item.faqs} applicationMode={applicationMode} />
        </div>

        {/* Right Calm Sticky Sidebar */}
        <aside className="min-w-0 space-y-4 lg:sticky lg:top-20 lg:col-span-4">
          {/* Official Links */}
          <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-foreground">
                Official Links
              </h2>
              {applicationMode === "OFFLINE" && (
                <Badge variant="neutral" className="text-[10px]">
                  Offline
                </Badge>
              )}
            </div>
            {item.officialLinks.length === 0 ? (
              <p className="mt-2 text-xs text-muted-foreground">
                Official links will appear once published by the board.
              </p>
            ) : (
              <div className="mt-3.5 space-y-2.5">
                {item.officialLinks.map((lnk) =>
                  lnk.url ? (
                    <a
                      key={`${lnk.kind}::${lnk.label}::${lnk.url}`}
                      href={lnk.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={cn(
                        "group flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-colors",
                        lnk.kind === "SCORE_CARD" ||
                          lnk.kind === "RESULT" ||
                          lnk.kind === "ADMIT_CARD"
                          ? "border-success bg-success text-on-solid shadow-xs hover:opacity-95"
                          : lnk.kind === "APPLY"
                            ? "border-accent bg-accent text-accent-foreground shadow-xs hover:opacity-95"
                            : "border-border bg-background/60 text-foreground hover:border-accent-border hover:bg-accent-soft/40",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {lnk.kind === "SCORE_CARD" ? (
                          <FileCheck2 className="h-3.5 w-3.5 shrink-0" />
                        ) : lnk.kind === "RESULT" ? (
                          <Award className="h-3.5 w-3.5 shrink-0" />
                        ) : lnk.kind === "ADMIT_CARD" ? (
                          <Ticket className="h-3.5 w-3.5 shrink-0" />
                        ) : lnk.kind === "NOTIFICATION" ? (
                          <FileText className="h-3.5 w-3.5 shrink-0 text-accent-text" />
                        ) : lnk.kind === "WEBSITE" ? (
                          <Globe className="h-3.5 w-3.5 shrink-0 text-accent-text" />
                        ) : (
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span className="truncate">
                          {lnk.label}
                          {lnk.host && lnk.kind === "WEBSITE"
                            ? ` · ${lnk.host}`
                            : ""}
                        </span>
                      </span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-75 transition-transform group-hover:translate-x-0.5" />
                    </a>
                  ) : (
                    <div
                      key={`${lnk.kind}::${lnk.label}::pending`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-border bg-surface-muted/35 px-3.5 py-2.5 text-xs"
                    >
                      <span className="font-medium text-muted-foreground">
                        {lnk.label}
                      </span>
                      <span className="rounded-full bg-info-soft px-2 py-0.5 text-[10.5px] font-semibold text-info-foreground">
                        {lnk.statusText ?? "Coming soon"}
                      </span>
                    </div>
                  ),
                )}
              </div>
            )}
            <p className="mt-3 text-[10.5px] text-muted-foreground">
              {applicationMode === "OFFLINE"
                ? "Download the offline form / instructions from the official portal before posting."
                : "Verify final details directly on the official portal."}
            </p>
          </section>

          {/* Standardized Important Dates */}
          {item.importantDates.length > 0 && (
            <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs">
              <div className="mb-3 flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-accent-text" />
                <h2 className="text-sm font-bold text-foreground">
                  Important Dates
                </h2>
              </div>
              <dl className="divide-y divide-border/60 text-xs">
                {item.importantDates.map((d) => {
                  const isDeadline = /last\s+date/i.test(d.label);
                  const isAdmit = /admit\s*card|hall\s*ticket/i.test(d.label);
                  return (
                    <div
                      key={`${d.label}::${d.value}`}
                      className="flex items-baseline justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <dt className="text-muted-foreground">{d.label}</dt>
                      <dd
                        className={cn(
                          "shrink-0 text-right font-semibold tabular-nums",
                          isDeadline
                            ? "text-danger-foreground"
                            : "text-foreground",
                        )}
                      >
                        {isAdmit
                          ? formatAdmitCardDateValue(d.value)
                          : formatReadableNoticeDate(d.value)}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </section>
          )}

          {/* Application Fee */}
          {item.applicationFees.length > 0 && (
            <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs">
              <div className="mb-3 flex items-center gap-2">
                <IndianRupee className="h-4 w-4 text-accent-text" />
                <h2 className="text-sm font-bold text-foreground">
                  Application Fee
                </h2>
              </div>

              {feeGroups.main.length > 0 && (
                <dl className="divide-y divide-border/60 text-xs">
                  {feeGroups.main.map((f) => {
                    const isZero = /free|nil/i.test(f.value);
                    return (
                      <div
                        key={`main::${f.label}::${f.value}`}
                        className="flex items-baseline justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                      >
                        <dt className="text-muted-foreground">{f.label}</dt>
                        <dd
                          className={cn(
                            "shrink-0 text-right font-semibold tabular-nums",
                            isZero
                              ? "text-success-foreground"
                              : "text-foreground",
                          )}
                        >
                          {f.value || "—"}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              )}

              {feeGroups.refund.length > 0 && (
                <div className="mt-3.5 rounded-xl border border-success-border/70 bg-success-soft/55 p-3 text-xs">
                  <p className="text-[10.5px] font-semibold tracking-wider text-success-foreground uppercase">
                    CBT Fee Refund
                  </p>
                  <dl className="mt-1.5 space-y-1">
                    {feeGroups.refund.map((r) => (
                      <div
                        key={`ref::${r.label}::${r.value}`}
                        className="flex items-baseline justify-between gap-2 text-[11.5px]"
                      >
                        <dt className="text-success-foreground/85">
                          {r.label}
                        </dt>
                        <dd className="text-right font-semibold text-success-foreground tabular-nums">
                          {r.value.replace(
                            /\s*After\s+Appear\s+CBT\s+Exam/i,
                            "",
                          )}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}

              {feeGroups.paymentNote && (
                <p className="mt-3 border-t border-border/60 pt-2.5 text-[11px] leading-relaxed text-muted-foreground">
                  {feeGroups.paymentNote}
                </p>
              )}
            </section>
          )}

          {/* Age Limit + Private Quick Eligibility Check */}
          {(cleanMinAge || cleanMaxAge || item.ageLimit.notes.length > 0) && (
            <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-accent-text" />
                  <h2 className="text-sm font-bold text-foreground">
                    Age Limit
                  </h2>
                </div>
                {item.ageLimit.asOnDate && (
                  <span className="text-[10.5px] font-medium text-muted-foreground tabular-nums">
                    as on {formatReadableNoticeDate(item.ageLimit.asOnDate)}
                  </span>
                )}
              </div>

              {(cleanMinAge || cleanMaxAge) && (
                <div className="mb-3 flex items-baseline gap-2">
                  <span className="text-lg font-extrabold text-foreground tabular-nums">
                    {cleanMinAge ?? "—"} – {cleanMaxAge ?? "—"}
                  </span>
                </div>
              )}

              {item.ageLimit.notes.length > 0 && (
                <p className="mb-3 text-[11.5px] leading-relaxed text-muted-foreground">
                  {item.ageLimit.notes.join(" ")}
                </p>
              )}

              <LatestExamEligibilityCheck ageLimit={item.ageLimit} />
            </section>
          )}
        </aside>
      </div>

      {/* Related Open Exams Strip */}
      {related.length > 0 && (
        <section className="space-y-3 pt-2 print:hidden">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-bold text-foreground">
              Related Open Exams
            </h2>
            <Link
              href="/exams"
              className="text-xs font-semibold text-accent-text hover:underline"
            >
              View all →
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((rel) => (
              <Link
                key={rel.id}
                href={`/exams/${encodeURIComponent(rel.slug)}`}
                onMouseEnter={() => prefetch(rel.slug)}
                onFocus={() => prefetch(rel.slug)}
                className="group flex flex-col justify-between rounded-2xl border border-border bg-surface p-4 shadow-2xs transition-colors hover:border-accent-border hover:bg-surface-muted/30"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="neutral" className="text-[10px]">
                      {formatBoardDisplayLabel(
                        rel.examBody,
                        rel.stateTags,
                        rel.title,
                      )}
                    </Badge>
                    {rel.hasZeroFee && (
                      <Badge variant="safe" className="text-[10px]">
                        Free
                      </Badge>
                    )}
                  </div>
                  <p className="line-clamp-2 text-xs font-bold leading-snug text-foreground group-hover:text-accent-text">
                    {rel.title}
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                  <span>
                    {rel.totalVacancies
                      ? formatPostCount(rel.totalVacancies)
                      : rel.lastDateApply
                        ? `Last ${formatReadableNoticeDate(rel.lastDateApply)}`
                        : "View notice"}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:text-accent-text" />
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Quiet Disclaimer */}
      <footer className="flex items-start gap-2 border-t border-border/60 pt-4 text-[11px] text-muted-foreground">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground/80" />
        <p>
          RankPulse is not affiliated with any government board. Always verify
          dates, fees, and eligibility on the official notification before
          applying.
        </p>
      </footer>
    </main>
  );
}
