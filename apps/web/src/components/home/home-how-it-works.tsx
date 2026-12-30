"use client";

import { BarChart3, ChevronRight, FileUp, Sparkles } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";

const STEPS = [
  {
    num: "01",
    title: "Paste Official Answer-Key URL",
    desc: "Works seamlessly with TCS iON and Eduquity response sheets — even slow multi-part links.",
    icon: FileUp,
    tone: "bg-accent-soft text-accent-text border-accent-border",
  },
  {
    num: "02",
    title: "Instant Raw & Shift Rank",
    desc: "Exact zero-drift scoring, subject-wise ranks, and shift difficulty averages.",
    icon: BarChart3,
    tone: "bg-success-soft text-success-foreground border-success-border",
  },
  {
    num: "03",
    title: "Simulate, Compare & Share",
    desc: "Test What-If accuracy flips, compare with friends side-by-side, and export crisp PNG cards.",
    icon: Sparkles,
    tone: "bg-info-soft text-info-foreground border-info-border",
  },
] as const;

export function HomeHowItWorks({
  layout = "vertical",
}: {
  layout?: "horizontal" | "vertical";
}) {
  const prefersReducedMotion = useReducedMotion();

  if (layout === "vertical") {
    return (
      <section
        aria-labelledby="how-it-works-title"
        className="flex h-full flex-col justify-between rounded-2xl border border-border bg-surface p-5 shadow-xs"
      >
        <div>
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h2
              id="how-it-works-title"
              className="text-sm font-bold text-foreground"
            >
              How RankPulse works
            </h2>
            <span className="text-[11px] text-muted-foreground">
              Under 15 seconds
            </span>
          </div>

          <ol className="relative space-y-5">
            {/* Subtle vertical timeline spine connecting step icons */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-5 bottom-5 left-[18px] w-px bg-border"
            />
            {STEPS.map((step, i) => {
              const Icon = step.icon;
              return (
                <motion.li
                  key={step.num}
                  initial={prefersReducedMotion ? false : { opacity: 0, x: -6 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{
                    duration: 0.28,
                    delay: prefersReducedMotion ? 0 : i * 0.06,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="group relative flex items-start gap-3.5"
                >
                  <span
                    className={`relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-transform duration-200 group-hover:scale-105 ${step.tone}`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-1 pt-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-bold text-foreground">
                        {step.title}
                      </h3>
                      <span className="font-mono text-[10.5px] font-bold text-muted-foreground/70 tabular-nums">
                        {step.num}
                      </span>
                    </div>
                    <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                      {step.desc}
                    </p>
                  </div>
                </motion.li>
              );
            })}
          </ol>
        </div>

        <div className="mt-5 flex items-center justify-between gap-2 border-t border-dashed border-border pt-3.5 text-[11px] text-muted-foreground">
          <span>Works on mobile &amp; desktop</span>
          <span className="font-semibold text-foreground/85">
            No login needed
          </span>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="how-it-works-title"
      className="rounded-2xl border border-border bg-surface p-5 shadow-xs"
    >
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="how-it-works-title"
          className="text-sm font-bold text-foreground"
        >
          How RankPulse works
        </h2>
        <span className="text-[11px] text-muted-foreground">
          Under 15 seconds · Zero login required
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {STEPS.map((step, i) => {
          const Icon = step.icon;
          return (
            <motion.div
              key={step.num}
              initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{
                duration: 0.3,
                delay: prefersReducedMotion ? 0 : i * 0.06,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="group relative flex flex-col gap-2.5 rounded-xl border border-border/80 bg-background/60 p-3.5 transition-colors hover:border-accent-border/80 hover:bg-surface"
            >
              {i < STEPS.length - 1 && (
                <ChevronRight
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 -right-3.5 z-10 hidden h-4 w-4 -translate-y-1/2 rounded-full border border-border bg-surface p-0.5 text-muted-foreground sm:block"
                />
              )}
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-transform duration-200 group-hover:scale-105 ${step.tone}`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="font-mono text-[11px] font-bold text-muted-foreground/75 tabular-nums">
                  {step.num}
                </span>
              </div>
              <div className="space-y-1">
                <h3 className="text-xs font-bold text-foreground">
                  {step.title}
                </h3>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  {step.desc}
                </p>
              </div>
            </motion.div>
          );
        })}
      </div>
    </section>
  );
}
