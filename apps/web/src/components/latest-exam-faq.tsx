"use client";

import type {
  LatestExamApplicationMode,
  LatestExamFaqItem,
} from "@repo/shared";
import { ChevronDown } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { cn } from "@/lib/utils";

function shortenFaqQuestion(
  raw: string,
  applicationMode: LatestExamApplicationMode,
): string {
  const q = raw.trim();
  const isOffline = applicationMode === "OFFLINE";
  if (
    /when\s+does\s+the\s+(?:online|offline)\s+application\s+process\s+start/i.test(
      q,
    )
  ) {
    return isOffline
      ? "When does offline application open?"
      : "When does online registration open?";
  }
  if (/what\s+is\s+the\s+last\s+date\s+to\s+apply/i.test(q)) {
    return isOffline
      ? "What is the last date for offline submission?"
      : "What is the last date to apply?";
  }
  if (/what\s+is\s+the\s+exam\s+date/i.test(q)) {
    return "When is the exam scheduled?";
  }
  if (/how\s+many\s+total\s+vacancies/i.test(q)) {
    return "How many total posts are announced?";
  }
  if (/what\s+is\s+the\s+age\s+limit/i.test(q)) {
    return "What is the age limit?";
  }
  if (/what\s+is\s+the\s+application\s+fee/i.test(q)) {
    return "What is the application fee?";
  }
  if (/where\s+can\s+i\s+read\s+the\s+official\s+notification/i.test(q)) {
    return "Where can I find the official notification?";
  }
  return q;
}

function fixFaqAnswerMode(
  answer: string,
  applicationMode: LatestExamApplicationMode,
): string {
  if (applicationMode !== "OFFLINE") return answer;
  return answer
    .replace(/^Online applications begin on/i, "Offline applications open on")
    .replace(
      /submit the application form is/i,
      "submit the offline / hard-copy form is",
    )
    .replace(/last-minute portal traffic/i, "postal delivery delays");
}

export function LatestExamFaq({
  faqs,
  applicationMode = "ONLINE",
}: {
  faqs: LatestExamFaqItem[];
  applicationMode?: LatestExamApplicationMode;
}) {
  const [openIndex, setOpenIndex] = useState<number>(0);
  const prefersReducedMotion = useReducedMotion();
  if (faqs.length === 0) return null;

  return (
    <section
      id="faqs"
      className="scroll-mt-20 rounded-2xl border border-border bg-surface p-5 shadow-xs sm:p-6"
    >
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-bold text-foreground">Quick answers</h2>
        <span className="text-[11px] text-muted-foreground">
          {faqs.length} FAQs
        </span>
      </div>

      <div className="divide-y divide-border/70">
        {faqs.map((faq, idx) => {
          const isOpen = openIndex === idx;
          return (
            <div key={faq.question} className="first:pt-0 last:pb-0">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenIndex(isOpen ? -1 : idx)}
                className="flex w-full cursor-pointer items-center justify-between gap-4 py-3 text-left text-[13px] font-semibold text-foreground transition-colors hover:text-accent-text"
              >
                <span>{shortenFaqQuestion(faq.question, applicationMode)}</span>
                <ChevronDown
                  className={cn(
                    "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200",
                    isOpen && "rotate-180 text-accent-text",
                  )}
                />
              </button>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div
                    initial={
                      prefersReducedMotion ? false : { height: 0, opacity: 0 }
                    }
                    animate={{ height: "auto", opacity: 1 }}
                    exit={
                      prefersReducedMotion
                        ? undefined
                        : { height: 0, opacity: 0 }
                    }
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                    className="overflow-hidden"
                  >
                    <p className="pb-3.5 text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
                      {fixFaqAnswerMode(faq.answer, applicationMode)}
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
    </section>
  );
}
