"use client";

import { PAPER_LANGUAGES } from "@repo/shared";
import {
  CalendarDays,
  CheckCircle2,
  Languages,
  Lock,
  Scale,
  ShieldCheck,
  Sparkles,
  Target,
} from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { VideoGuideCard } from "@/components/video-guide-card";
import type { PublicExamCycle } from "@/lib/public-api";
import { cn } from "@/lib/utils";
import {
  formatExamDateRange,
  formatMarkingLabel,
  trimDecimalZeroes,
} from "./exam-submission-helpers";

type GuidePortal = "EDUQUITY" | "TCS_ION";

const GUIDE_STEPS: Record<
  GuidePortal,
  Array<{ title: string; detail: string; hi: string }>
> = {
  EDUQUITY: [
    {
      title: "Log in on the official SSC portal",
      detail: "Open your Candidate Response Sheet (ViewCandResponse.aspx).",
      hi: "SSC पोर्टल पर लॉग इन करके अपनी रिस्पॉन्स शीट खोलें।",
    },
    {
      title: "Copy the full URL from address bar",
      detail: "Any one part link (PART-A..D) is enough — we fetch the rest.",
      hi: "किसी भी एक भाग (PART-A..D) का पूरा लिंक कॉपी करें।",
    },
    {
      title: "Paste, choose Category & submit",
      detail: "Exact marks and shift ranks calculate automatically.",
      hi: "लिंक पेस्ट करें, कैटेगरी चुनें और तुरंत रैंक देखें।",
    },
  ],
  TCS_ION: [
    {
      title: "Open your TCS iON response sheet",
      detail: "Click 'Click Here' inside your exam login dashboard.",
      hi: "डैशबोर्ड से अपनी TCS iON रिस्पॉन्स शीट खोलें।",
    },
    {
      title: "Copy the digialm.com URL",
      detail: "Tap Paste on the left, or save the page as .html if slow.",
      hi: "digialm.com लिंक कॉपी करें या HTML फाइल सेव करें।",
    },
    {
      title: "Select your Category & check rank",
      detail: "We compare your sheet cleanly against verified shifts.",
      hi: "कैटेगरी चुनें और सबमिट करके स्कोरकार्ड देखें।",
    },
  ],
};

export function ExamSidebar({ exam }: { exam: PublicExamCycle }) {
  const [guidePortal, setGuidePortal] = useState<GuidePortal>("EDUQUITY");

  const markingLabel = formatMarkingLabel(exam.markingScheme);
  const maxMarks = trimDecimalZeroes(exam.markingScheme.maxMarks);
  const dateRange = formatExamDateRange(exam.examStartAt, exam.examEndAt);
  const langLabels = exam.supportedLanguages.map((code) => {
    const found = PAPER_LANGUAGES.find((l) => l.code === code);
    return found ? found.label : code;
  });
  const langSummary =
    langLabels.length <= 2
      ? langLabels.join(", ") || "English"
      : `${langLabels.slice(0, 2).join(", ")} +${langLabels.length - 2}`;

  return (
    <aside className="space-y-4 lg:sticky lg:top-20">
      {/* Exam Facts Card */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
        className="rounded-2xl border border-border bg-surface p-4 shadow-xs sm:p-5"
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-xs font-bold tracking-wide text-foreground uppercase">
            Exam Snapshot
          </h2>
          <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-success-foreground">
            <Sparkles className="h-3 w-3 text-success" />
            Live Ranking
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-xl border border-border/80 bg-background/70 p-3">
            <div className="flex items-center gap-1.5 text-[10.5px] font-medium text-muted-foreground">
              <Scale className="h-3.5 w-3.5 text-accent" />
              Marking Scheme
            </div>
            <p className="mt-1 font-mono text-sm font-extrabold text-foreground tabular-nums">
              {markingLabel}
            </p>
            <p className="text-[10px] text-muted-foreground tabular-nums">
              Max {maxMarks} marks
            </p>
          </div>

          <div className="rounded-xl border border-border/80 bg-background/70 p-3">
            <div className="flex items-center gap-1.5 text-[10.5px] font-medium text-muted-foreground">
              <Target className="h-3.5 w-3.5 text-success" />
              Max Marks
            </div>
            <p className="mt-1 font-mono text-sm font-extrabold text-foreground tabular-nums">
              {maxMarks}
            </p>
            <p className="text-[10px] text-muted-foreground">
              Fixed-point scoring
            </p>
          </div>

          <div className="rounded-xl border border-border/80 bg-background/70 p-3">
            <div className="flex items-center gap-1.5 text-[10.5px] font-medium text-muted-foreground">
              <CalendarDays className="h-3.5 w-3.5 text-warning" />
              {exam.challengeFeeInr !== null ? "Challenge Fee" : "Regions"}
            </div>
            <p className="mt-1 font-mono text-sm font-extrabold text-foreground tabular-nums">
              {exam.challengeFeeInr !== null
                ? `₹${exam.challengeFeeInr}`
                : exam.regionType === "RRB_ZONES_21"
                  ? "21 RRB Zones"
                  : "36 States/UTs"}
            </p>
            <p className="truncate text-[10px] text-muted-foreground">
              {dateRange ?? "Active cycle"}
            </p>
          </div>

          <ActionTooltip content={langLabels.join(", ") || "English"}>
            <div className="cursor-help rounded-xl border border-border/80 bg-background/70 p-3">
              <div className="flex items-center gap-1.5 text-[10.5px] font-medium text-muted-foreground">
                <Languages className="h-3.5 w-3.5 text-info" />
                Languages
              </div>
              <p className="mt-1 truncate text-xs font-extrabold text-foreground">
                {exam.supportedLanguages.length} Supported
              </p>
              <p className="truncate text-[10px] text-muted-foreground">
                {langSummary}
              </p>
            </div>
          </ActionTooltip>
        </div>
      </motion.section>

      {/* Interactive 3-Step Guide */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
        className="rounded-2xl border border-border bg-surface p-4 shadow-xs sm:p-5"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-bold text-foreground">
            How to get your answer-key link
          </h2>
          <div className="inline-flex rounded-full border border-border bg-background p-0.5 text-[10.5px] font-semibold">
            {(
              [
                { key: "EDUQUITY", label: "Eduquity" },
                { key: "TCS_ION", label: "TCS iON" },
              ] as const
            ).map((opt) => {
              const active = guidePortal === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setGuidePortal(opt.key)}
                  className={cn(
                    "relative rounded-full px-2.5 py-0.5 transition-colors",
                    active
                      ? "text-accent-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="guide-portal-pill"
                      transition={{
                        type: "spring",
                        stiffness: 380,
                        damping: 30,
                      }}
                      className="absolute inset-0 rounded-full bg-accent shadow-2xs"
                    />
                  )}
                  <span className="relative z-10">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <ol className="space-y-2.5">
          {GUIDE_STEPS[guidePortal].map((step, idx) => (
            <motion.li
              key={`${guidePortal}-${step.title}`}
              initial={{ opacity: 0, x: 6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.2, delay: idx * 0.04 }}
              className="flex items-start gap-2.5 rounded-xl border border-border/70 bg-background/60 p-2.5 text-xs"
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent-soft font-mono text-[10.5px] font-extrabold text-accent-text ring-1 ring-accent-border">
                {idx + 1}
              </span>
              <div className="min-w-0 space-y-0.5">
                <p className="font-bold text-foreground">{step.title}</p>
                <p className="text-[11px] text-muted-foreground">
                  {step.detail}
                </p>
                <p className="text-[10.5px] text-muted-foreground/85">
                  {step.hi}
                </p>
              </div>
            </motion.li>
          ))}
        </ol>
      </motion.section>

      {/* Compact Video Guide */}
      <VideoGuideCard
        id="exam-video-guide"
        compact
        title="How To Check Marks & Rank?"
        subtitle="RankPulse पर Marks और Rank कैसे देखें?"
        overlayTitle="Watch Step-by-Step Guide"
        overlaySubtitle="Copy TCS iON / Eduquity link safely"
      />

      {/* Compact Privacy Pledge */}
      <section className="rounded-2xl border border-success-border/70 bg-success-soft/45 p-4 text-[11px] text-success-foreground">
        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold">
          <ShieldCheck className="h-4 w-4 text-success" />
          Privacy &amp; Accuracy Pledge
        </div>
        <ul className="space-y-1 text-success-foreground/90">
          <li className="flex items-start gap-1.5">
            <Lock className="mt-0.5 h-3 w-3 shrink-0 text-success" />
            <span>
              Raw response sheets stay in encrypted private storage — never sold
              or shared.
            </span>
          </li>
          <li className="flex items-start gap-1.5">
            <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-success" />
            <span>
              Other students&apos; names and roll numbers are masked on public
              leaderboards.
            </span>
          </li>
        </ul>
        <Link
          href="/privacy"
          className="mt-2 inline-block font-bold underline underline-offset-2 hover:opacity-80"
        >
          Read full Privacy Policy →
        </Link>
      </section>
    </aside>
  );
}
