"use client";

import {
  ArrowDown,
  Award,
  Calculator,
  CheckCircle2,
  Lock,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { cn, interactivePressClass } from "@/lib/utils";

const PREVIEW_BARS = [
  { label: "Reasoning", score: "21.5", pct: 86, tone: "bg-success" },
  { label: "Gen. Awareness", score: "13.0", pct: 52, tone: "bg-warning" },
  { label: "Quant", score: "19.8", pct: 79, tone: "bg-accent" },
  { label: "English", score: "18.5", pct: 74, tone: "bg-info" },
] as const;

export function HomeHero({
  totalCycles,
  totalEvaluated,
}: {
  totalCycles: number;
  totalEvaluated: number;
}) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <section className="relative overflow-hidden rounded-3xl border border-on-solid/15 bg-gradient-to-br from-brand-bar via-navy to-accent p-5 text-on-solid shadow-lg sm:p-8 lg:px-10 lg:py-9">
      {/* Crisp bottom accent hairline */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-gradient-to-r from-transparent via-success/75 to-transparent"
      />
      {/* Subtle token-based dot-grid texture for depth without image assets */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.16]"
        style={{
          backgroundImage:
            "radial-gradient(var(--on-solid) 0.95px, transparent 0.95px)",
          backgroundSize: "20px 20px",
          maskImage:
            "radial-gradient(ellipse 80% 80% at 72% 35%, black 22%, transparent 100%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 80% 80% at 72% 35%, black 22%, transparent 100%)",
        }}
      />
      {/* Decorative soft ambient glows (pure CSS tokens) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-14 h-72 w-72 rounded-full bg-success/25 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 left-10 h-64 w-64 rounded-full bg-accent/40 blur-3xl"
      />

      <div className="relative grid items-center gap-8 lg:grid-cols-12">
        {/* Left copy + CTAs + KPI Rail */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="min-w-0 space-y-4.5 lg:col-span-7"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-on-solid/20 bg-on-solid/10 px-3 py-1 text-[11px] font-semibold tracking-wide text-on-solid/95 backdrop-blur-xs">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-success" />
            Live Answer Keys · SSC, RRB &amp; State Exams
          </div>

          <h1 className="max-w-xl text-2xl font-extrabold tracking-[-0.03em] text-on-solid sm:text-3xl lg:text-[2.3rem] lg:leading-[1.12]">
            Check your exact score, shift difficulty &amp;{" "}
            <span className="text-success">real-time rank</span>
          </h1>

          <p className="max-w-lg text-sm leading-relaxed text-on-solid/85">
            Paste your TCS iON or Eduquity response-sheet link — or upload saved
            HTML — to unlock subject-wise ranks, shift difficulty curves, and
            category standing.
          </p>

          <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
            <a
              href="#exam-directory"
              className={cn(
                "group relative inline-flex h-10 items-center gap-2 overflow-hidden rounded-xl bg-success px-5 text-xs font-bold text-on-solid shadow-md ring-1 ring-on-solid/20 hover:opacity-95",
                interactivePressClass,
              )}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-on-solid/25 to-transparent transition-transform duration-500 ease-out group-hover:translate-x-full"
              />
              <span className="relative z-10">Choose Your Exam</span>
              <ArrowDown className="relative z-10 h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-y-0.5" />
            </a>

            <Link
              href="/exam/universal"
              className={cn(
                "group inline-flex h-10 items-center gap-2 rounded-xl border border-on-solid/25 bg-on-solid/10 px-4 text-xs font-semibold text-on-solid backdrop-blur-xs hover:border-on-solid/45 hover:bg-on-solid/18",
                interactivePressClass,
              )}
            >
              <Calculator className="h-3.5 w-3.5 text-success transition-transform duration-200 group-hover:scale-110" />
              <span>Universal Calculator</span>
            </Link>
          </div>

          {/* Elevated mini KPI & trust rail */}
          <div className="grid max-w-xl grid-cols-2 gap-2 pt-2 sm:grid-cols-4">
            {[
              {
                icon: Sparkles,
                value: `${totalCycles}`,
                label: totalCycles === 1 ? "Live Exam" : "Live Exams",
              },
              {
                icon: TrendingUp,
                value: totalEvaluated.toLocaleString(),
                label: "Checked",
              },
              {
                icon: ShieldCheck,
                value: "0-Drift",
                label: "Exact Math",
              },
              {
                icon: Lock,
                value: "Private",
                label: "Encrypted HTML",
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="flex items-center gap-2 rounded-xl border border-on-solid/15 bg-on-solid/[0.08] px-2.5 py-2 backdrop-blur-xs"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-success/20 text-success">
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0 leading-tight tabular-nums">
                    <p className="truncate text-xs font-extrabold text-on-solid">
                      {item.value}
                    </p>
                    <p className="truncate text-[10px] text-on-solid/75">
                      {item.label}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </motion.div>

        {/* Right illustrative sample scorecard preview (pure static JSX, zero API calls) */}
        <motion.div
          initial={
            prefersReducedMotion ? false : { opacity: 0, y: 16, scale: 0.97 }
          }
          animate={{ opacity: 1, y: 0, scale: 1 }}
          whileHover={prefersReducedMotion ? undefined : { y: -3 }}
          transition={{ duration: 0.4, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
          className="relative hidden min-w-0 lg:col-span-5 lg:block"
        >
          {/* Layered translucent frame halo */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-2.5 rounded-[26px] border border-on-solid/15 bg-on-solid/[0.06] backdrop-blur-xs"
          />

          <div className="relative overflow-hidden rounded-2xl border border-border/80 bg-surface text-foreground shadow-2xl">
            {/* Subtle window header bar */}
            <div className="flex items-center justify-between gap-2 border-b border-border/70 bg-surface-muted/60 px-4 py-2.5">
              <div className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-danger/70" />
                <span className="h-2 w-2 rounded-full bg-warning/75" />
                <span className="h-2 w-2 rounded-full bg-success/80" />
                <span className="ml-2 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                  Sample Preview
                </span>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-success-border bg-success-soft px-2 py-0.5 text-[10px] font-bold text-success-foreground">
                <CheckCircle2 className="h-3 w-3 text-success" />
                Top 12%
              </span>
            </div>

            <div className="p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-extrabold text-foreground">
                    SSC Exam Scorecard
                  </p>
                  <p className="text-[10.5px] text-muted-foreground">
                    Shift #3 hardest · Normalized live
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-lg border border-accent-border bg-accent-soft px-2 py-1 font-mono text-[10.5px] font-bold text-accent-text tabular-nums">
                  <Award className="h-3 w-3" />
                  Rank 124
                </span>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 text-center tabular-nums">
                <div className="rounded-xl border border-border/70 bg-background px-2 py-2.5">
                  <p className="text-[10px] text-muted-foreground">Raw Score</p>
                  <p className="mt-0.5 font-mono text-base font-extrabold text-foreground">
                    72.75
                  </p>
                </div>
                <div className="rounded-xl border border-success-border/80 bg-success-soft/75 px-2 py-2.5">
                  <p className="text-[10px] text-success-foreground">vs Avg</p>
                  <p className="mt-0.5 font-mono text-base font-extrabold text-success-foreground">
                    +6.40
                  </p>
                </div>
                <div className="rounded-xl border border-accent-border/80 bg-accent-soft/75 px-2 py-2.5">
                  <p className="text-[10px] text-accent-text">Accuracy</p>
                  <p className="mt-0.5 font-mono text-base font-extrabold text-accent-text">
                    86.2%
                  </p>
                </div>
              </div>

              <div className="mt-3.5 space-y-2">
                {PREVIEW_BARS.map((bar, idx) => (
                  <div key={bar.label} className="space-y-1">
                    <div className="flex items-center justify-between text-[10.5px]">
                      <span className="font-medium text-muted-foreground">
                        {bar.label}
                      </span>
                      <span className="font-mono font-bold text-foreground tabular-nums">
                        {bar.score} / 25
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-surface-muted">
                      <motion.div
                        initial={prefersReducedMotion ? false : { width: 0 }}
                        animate={{ width: `${bar.pct}%` }}
                        transition={{
                          duration: 0.65,
                          delay: prefersReducedMotion ? 0 : 0.25 + idx * 0.08,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                        className={`h-full rounded-full ${bar.tone}`}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
