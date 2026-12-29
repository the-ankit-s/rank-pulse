"use client";

import { ArrowRight, Copy, GitCompareArrows, Users } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const STEPS = [
  {
    num: "01",
    title: "Open your scorecard",
    desc: "Submit your response sheet or reopen a saved RankPulse result.",
    icon: Users,
  },
  {
    num: "02",
    title: "Copy private share link",
    desc: "Roll numbers, DOB, and venue details stay automatically hidden.",
    icon: Copy,
  },
  {
    num: "03",
    title: "Paste up to 4 friends",
    desc: "Compare raw/normalised scores, accuracy, ranks, and radar balance.",
    icon: GitCompareArrows,
  },
] as const;

export function CompareEmptyState() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* 3-Step Guide */}
      <Card className="flex min-w-0 flex-col justify-between gap-5 p-6 lg:col-span-7">
        <div className="space-y-1.5">
          <Badge variant="info" className="text-[10px]">
            Zero Login Required
          </Badge>
          <h2 className="text-base font-extrabold tracking-tight text-foreground sm:text-lg">
            Start a head-to-head comparison
          </h2>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Paste two or more privacy-safe share links from the same exam cycle
            above to unlock live podium standings, section radar, and rank gaps.
          </p>
        </div>

        <ol className="space-y-3">
          {STEPS.map((step, i) => {
            const Icon = step.icon;
            return (
              <motion.li
                key={step.num}
                initial={prefersReducedMotion ? false : { opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{
                  duration: 0.28,
                  delay: prefersReducedMotion ? 0 : 0.06 * i,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="flex items-start gap-3 rounded-xl border border-border/75 bg-background/55 p-3"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-text">
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-foreground">
                    <span className="mr-1.5 font-mono text-[10.5px] text-muted-foreground">
                      {step.num}
                    </span>
                    {step.title}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {step.desc}
                  </p>
                </div>
              </motion.li>
            );
          })}
        </ol>

        <div>
          <Button asChild size="sm">
            <Link href="/">
              Browse Active Exams
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      </Card>

      {/* Clearly Labeled Static Sample Preview */}
      <Card className="flex min-w-0 flex-col justify-between gap-4 bg-gradient-to-br from-surface via-surface to-accent-soft/30 p-6 lg:col-span-5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-bold text-foreground">
            What you&apos;ll unlock
          </p>
          <Badge variant="neutral" className="text-[10px]">
            Sample Preview
          </Badge>
        </div>

        <div className="space-y-3 rounded-2xl border border-border/80 bg-surface p-4 shadow-xs">
          {[
            { label: "Reasoning", a: 84, b: 74 },
            { label: "Gen. Awareness", a: 58, b: 68 },
            { label: "Quant", a: 88, b: 79 },
            { label: "English", a: 76, b: 82 },
          ].map((row, i) => (
            <div key={row.label} className="space-y-1.5">
              <div className="flex items-center justify-between text-[10.5px] font-semibold text-muted-foreground">
                <span>{row.label}</span>
                <span className="font-mono tabular-nums">
                  {row.a > row.b ? "Friend A" : "Friend B"} leads
                </span>
              </div>
              <div className="space-y-1">
                <div className="h-2 overflow-hidden rounded-full bg-surface-muted">
                  <motion.div
                    initial={prefersReducedMotion ? false : { width: 0 }}
                    animate={{ width: `${row.a}%` }}
                    transition={{
                      duration: 0.65,
                      delay: 0.1 + i * 0.08,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    className="h-full rounded-full bg-accent"
                  />
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-surface-muted">
                  <motion.div
                    initial={prefersReducedMotion ? false : { width: 0 }}
                    animate={{ width: `${row.b}%` }}
                    transition={{
                      duration: 0.65,
                      delay: 0.18 + i * 0.08,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    className="h-full rounded-full bg-success"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>

        <p className="text-[11px] text-muted-foreground">
          Illustrative layout preview only. Add real RankPulse share links above
          to see live scores, radar balance, and exam-average deltas.
        </p>
      </Card>
    </div>
  );
}

export function CompareLoadingSkeleton() {
  return (
    <div className="space-y-5">
      <div className="grid gap-3 md:grid-cols-3">
        {["p1", "p2", "p3"].map((k) => (
          <div
            key={k}
            className="h-36 animate-pulse rounded-2xl border border-border bg-surface-muted/70"
          />
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="h-72 min-w-0 animate-pulse rounded-2xl border border-border bg-surface-muted/70 lg:col-span-7" />
        <div className="h-72 min-w-0 animate-pulse rounded-2xl border border-border bg-surface-muted/70 lg:col-span-5" />
      </div>
      <div className="h-64 animate-pulse rounded-2xl border border-border bg-surface-muted/70" />
    </div>
  );
}
