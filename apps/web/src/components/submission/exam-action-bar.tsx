"use client";

import { Calculator, Check, ChevronDown } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { BackLink } from "@/components/ui/back-link";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { type PublicExamCycle, usePublicExamCycles } from "@/lib/public-api";

export function ExamActionBar({
  exam,
  isUniversal = false,
}: {
  exam?: PublicExamCycle;
  isUniversal?: boolean;
}) {
  const { data: cyclesData } = usePublicExamCycles();
  const examCycles = cyclesData?.examCycles ?? [];
  const activeTitle = isUniversal
    ? "Universal Score Calculator"
    : (exam?.name ?? "Exam Calculator");

  return (
    <motion.div
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-border bg-surface px-3.5 py-2.5 shadow-xs"
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="group inline-flex max-w-full min-w-0 items-center gap-2 overflow-hidden rounded-lg px-2 py-1 text-left transition-colors hover:bg-surface-muted"
            >
              {isUniversal && (
                <Calculator className="h-4 w-4 shrink-0 text-accent" />
              )}
              <span className="truncate text-sm font-extrabold tracking-tight text-foreground">
                {activeTitle}
              </span>
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-border bg-background px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground transition-colors group-hover:border-accent-border group-hover:text-accent-text">
                Switch
                <ChevronDown className="h-3 w-3" />
              </span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-72">
            <DropdownMenuLabel className="text-[10px] text-muted-foreground uppercase">
              Active Exam Cycles
            </DropdownMenuLabel>
            <DropdownMenuItem asChild>
              <Link
                href="/exam/universal"
                className="flex items-center justify-between gap-2 text-xs font-semibold text-accent-text"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Calculator className="h-3.5 w-3.5" />
                  Universal Score Calculator
                </span>
                {isUniversal && <Check className="h-3.5 w-3.5 text-success" />}
              </Link>
            </DropdownMenuItem>
            {examCycles.length > 0 && <DropdownMenuSeparator />}
            {examCycles.map((cycle) => {
              const isCurrent = !isUniversal && cycle.slug === exam?.slug;
              return (
                <DropdownMenuItem key={cycle.id} asChild>
                  <Link
                    href={`/exam/${cycle.slug}`}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">
                        {cycle.name}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {cycle.examBody}
                      </p>
                    </div>
                    {isCurrent && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-success" />
                    )}
                  </Link>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>

        {!isUniversal && exam && (
          <Badge variant="neutral" className="text-[10px]">
            {exam.examBody}
          </Badge>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {isUniversal && (
          <Badge variant="info" className="text-[10px]">
            Exact BigInt Engine
          </Badge>
        )}

        <BackLink href="/">
          <span className="hidden sm:inline">All Exams</span>
          <span className="sm:hidden">Back</span>
        </BackLink>
      </div>
    </motion.div>
  );
}
