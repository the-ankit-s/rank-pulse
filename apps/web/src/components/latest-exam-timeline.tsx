"use client";

import {
  formatReadableNoticeDate,
  type LatestExamDateItem,
  type LatestExamLifecycle,
} from "@repo/shared";
import {
  CalendarCheck2,
  CheckCircle2,
  Clock,
  GraduationCap,
  IndianRupee,
  Mail,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

type TimelineIconKind = "opens" | "closes" | "hardCopy" | "fee" | "exam";

interface TimelineStep {
  key: string;
  label: string;
  date: string;
  subLabel: string;
  icon: TimelineIconKind;
  status: "done" | "active" | "urgent" | "upcoming" | "tba";
}

function daysBetweenIso(fromIso: string, toIso: string): number {
  return Math.round(
    (Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) /
      86_400_000,
  );
}

function renderStepIcon(step: TimelineStep) {
  if (step.status === "done") {
    return <CheckCircle2 className="h-3.5 w-3.5" />;
  }
  switch (step.icon) {
    case "opens":
      return <CalendarCheck2 className="h-3.5 w-3.5" />;
    case "closes":
      return <Clock className="h-3.5 w-3.5" />;
    case "hardCopy":
      return <Mail className="h-3.5 w-3.5" />;
    case "fee":
      return <IndianRupee className="h-3.5 w-3.5" />;
    case "exam":
      return <GraduationCap className="h-3.5 w-3.5" />;
  }
}

export interface LatestExamTimelineProps {
  applicationBeginAt: string | null;
  lastDateApply: string | null;
  examDateIso: string | null;
  importantDates: LatestExamDateItem[];
  lifecycle: LatestExamLifecycle;
  applicationMode: "ONLINE" | "OFFLINE" | "ONLINE_AND_OFFLINE";
}

export function LatestExamTimeline({
  applicationBeginAt,
  lastDateApply,
  examDateIso,
  importantDates,
  lifecycle,
  applicationMode,
}: LatestExamTimelineProps) {
  const prefersReducedMotion = useReducedMotion();
  const istToday = new Date(Date.now() + 5.5 * 3_600_000)
    .toISOString()
    .slice(0, 10);

  const hardCopyOrFeeItem = importantDates.find((d) =>
    /hard\s*copy|pay\s*(?:exam\s*)?fee/i.test(d.label),
  );
  const isHardCopy = Boolean(
    hardCopyOrFeeItem && /hard\s*copy/i.test(hardCopyOrFeeItem.label),
  );

  const hasOpened = Boolean(
    applicationBeginAt && istToday >= applicationBeginAt,
  );
  const isClosed = Boolean(
    lifecycle === "CLOSED" || (lastDateApply && istToday > lastDateApply),
  );
  const isExamDone = Boolean(examDateIso && istToday > examDateIso);

  const openSubLabel = !applicationBeginAt
    ? "Check notice"
    : hasOpened
      ? "Started"
      : `In ${Math.max(1, daysBetweenIso(istToday, applicationBeginAt))}d`;

  const closeSubLabel = !lastDateApply
    ? "Check notice"
    : isClosed
      ? "Closed"
      : (() => {
          const left = daysBetweenIso(istToday, lastDateApply);
          if (left === 0) return "Closes today";
          if (left === 1) return "1 day left";
          return `${left} days left`;
        })();

  const examSubLabel = !examDateIso
    ? "To be announced"
    : isExamDone
      ? "Completed"
      : (() => {
          const left = daysBetweenIso(istToday, examDateIso);
          if (left === 0) return "Exam today";
          if (left > 0) return `In ${left}d`;
          return "Scheduled";
        })();

  const steps: TimelineStep[] = [
    {
      key: "opens",
      label: "Opens",
      date: formatReadableNoticeDate(applicationBeginAt),
      subLabel: openSubLabel,
      icon: "opens",
      status: hasOpened
        ? "done"
        : lifecycle === "UPCOMING" && applicationBeginAt
          ? "active"
          : applicationBeginAt
            ? "upcoming"
            : "tba",
    },
    {
      key: "closes",
      label: applicationMode === "OFFLINE" ? "Last Date" : "Apply Closes",
      date: formatReadableNoticeDate(lastDateApply),
      subLabel: closeSubLabel,
      icon: "closes",
      status: isClosed
        ? "done"
        : lifecycle === "CLOSING_SOON"
          ? "urgent"
          : hasOpened
            ? "active"
            : lastDateApply
              ? "upcoming"
              : "tba",
    },
    ...(hardCopyOrFeeItem
      ? [
          {
            key: "extra",
            label: isHardCopy ? "Hard Copy" : "Fee Deadline",
            date: formatReadableNoticeDate(hardCopyOrFeeItem.value),
            subLabel: isClosed
              ? "Deadline passed"
              : isHardCopy
                ? "Reach office by"
                : "Pay online by",
            icon: (isHardCopy ? "hardCopy" : "fee") as TimelineIconKind,
            status: (isClosed ? "done" : "upcoming") as TimelineStep["status"],
          },
        ]
      : []),
    {
      key: "exam",
      label: "Exam Date",
      date: examDateIso ? formatReadableNoticeDate(examDateIso) : "TBA",
      subLabel: examSubLabel,
      icon: "exam",
      status: isExamDone
        ? "done"
        : isClosed && examDateIso
          ? "active"
          : examDateIso
            ? "upcoming"
            : "tba",
    },
  ];

  // Progress ratio across segments (0 to 1) for the animated connecting rail.
  const totalSegments = Math.max(1, steps.length - 1);
  let completedUnits = 0;
  for (let i = 0; i < steps.length - 1; i++) {
    const cur = steps[i];
    const next = steps[i + 1];
    if (cur?.status === "done" && next?.status === "done") {
      completedUnits += 1;
    } else if (
      cur?.status === "done" &&
      (next?.status === "active" || next?.status === "urgent")
    ) {
      completedUnits += 0.55;
      break;
    } else if (cur?.status === "done") {
      completedUnits += 0.35;
      break;
    } else if (cur?.status === "active") {
      completedUnits += 0.15;
      break;
    }
  }
  const progressRatio = Math.min(
    1,
    Math.max(0, completedUnits / totalSegments),
  );

  const statusPill =
    lifecycle === "CLOSING_SOON"
      ? {
          text: closeSubLabel,
          cls: "border-warning-border/90 bg-warning-soft text-warning-foreground",
          dot: "bg-warning",
        }
      : lifecycle === "CLOSED"
        ? {
            text:
              examDateIso && !isExamDone
                ? `Exam ${examSubLabel.toLowerCase()}`
                : "Window closed",
            cls: "border-border bg-surface-muted text-muted-foreground",
            dot: "bg-muted-foreground",
          }
        : lifecycle === "UPCOMING"
          ? {
              text: applicationBeginAt
                ? `Opens ${openSubLabel.toLowerCase()}`
                : "Opening soon",
              cls: "border-info-border/90 bg-info-soft text-info-foreground",
              dot: "bg-info",
            }
          : {
              text: lastDateApply
                ? `Open · ${closeSubLabel}`
                : "Applications open",
              cls: "border-success-border/90 bg-success-soft text-success-foreground",
              dot: "bg-success",
            };

  return (
    <div className="mt-5 border-t border-border/70 pt-5">
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-bold tracking-wider text-muted-foreground uppercase">
          Key Schedule
        </p>
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold tabular-nums",
            statusPill.cls,
          )}
        >
          <span className="relative flex h-1.5 w-1.5">
            {lifecycle !== "CLOSED" && !prefersReducedMotion && (
              <motion.span
                aria-hidden="true"
                className={cn("absolute inset-0 rounded-full", statusPill.dot)}
                animate={{ scale: [1, 2.2], opacity: [0.65, 0] }}
                transition={{
                  duration: 1.8,
                  repeat: Number.POSITIVE_INFINITY,
                  ease: "easeOut",
                }}
              />
            )}
            <span
              className={cn(
                "relative inline-flex h-1.5 w-1.5 rounded-full",
                statusPill.dot,
              )}
            />
          </span>
          {statusPill.text}
        </span>
      </div>

      {/* Horizontal stepper on sm+; stacked vertical rail on narrow mobile */}
      <div className="relative">
        {/* Shared desktop connecting track */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-[22px] right-[12%] left-[12%] hidden h-[3px] overflow-hidden rounded-full bg-border/80 sm:block"
        >
          <motion.div
            initial={
              prefersReducedMotion ? { scaleX: progressRatio } : { scaleX: 0 }
            }
            animate={{ scaleX: progressRatio }}
            transition={{
              duration: 0.75,
              delay: 0.15,
              ease: [0.22, 1, 0.36, 1],
            }}
            style={{ transformOrigin: "left center" }}
            className={cn(
              "h-full w-full rounded-full bg-gradient-to-r",
              lifecycle === "CLOSING_SOON"
                ? "from-success via-accent to-warning"
                : "from-success via-accent to-accent",
            )}
          />
        </div>

        {/* Mobile vertical track */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-4 bottom-4 left-[17px] w-[2px] overflow-hidden rounded-full bg-border/80 sm:hidden"
        >
          <motion.div
            initial={
              prefersReducedMotion ? { scaleY: progressRatio } : { scaleY: 0 }
            }
            animate={{ scaleY: progressRatio }}
            transition={{
              duration: 0.7,
              delay: 0.15,
              ease: [0.22, 1, 0.36, 1],
            }}
            style={{ transformOrigin: "top center" }}
            className="h-full w-full rounded-full bg-gradient-to-b from-success to-accent"
          />
        </div>

        <ol
          className={cn(
            "relative grid gap-2 sm:gap-2.5",
            steps.length === 4 ? "sm:grid-cols-4" : "sm:grid-cols-3",
          )}
        >
          {steps.map((step, i) => {
            const isPulsing =
              step.status === "active" || step.status === "urgent";
            const nodeClasses =
              step.status === "done"
                ? "border-success-border bg-success-soft text-success-foreground shadow-2xs"
                : step.status === "urgent"
                  ? "border-warning-border bg-warning text-on-solid shadow-xs"
                  : step.status === "active"
                    ? "border-accent bg-accent text-accent-foreground shadow-xs"
                    : "border-border bg-surface text-muted-foreground";

            const subClasses =
              step.status === "urgent"
                ? "text-warning-foreground"
                : step.status === "active"
                  ? "text-accent-text"
                  : step.status === "done"
                    ? "text-success-foreground"
                    : "text-muted-foreground";

            return (
              <motion.li
                key={step.key}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                whileHover={prefersReducedMotion ? undefined : { y: -2 }}
                transition={{
                  duration: 0.3,
                  delay: prefersReducedMotion ? 0 : 0.08 + i * 0.07,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className={cn(
                  "group relative flex items-start gap-3 rounded-xl px-2 py-2 transition-colors duration-150 sm:flex-col sm:items-center sm:gap-2 sm:px-2.5 sm:py-2.5 sm:text-center",
                  step.status === "urgent"
                    ? "bg-warning-soft/45 ring-1 ring-warning-border/60 hover:bg-warning-soft/65"
                    : step.status === "active"
                      ? "bg-accent-soft/45 ring-1 ring-accent-border/60 hover:bg-accent-soft/65"
                      : "hover:bg-surface-muted/50",
                )}
              >
                <div className="relative flex shrink-0 items-center justify-center">
                  {isPulsing && !prefersReducedMotion && (
                    <motion.span
                      aria-hidden="true"
                      className={cn(
                        "absolute inset-0 rounded-full",
                        step.status === "urgent"
                          ? "bg-warning/40"
                          : "bg-accent/35",
                      )}
                      animate={{ scale: [1, 1.55], opacity: [0.65, 0] }}
                      transition={{
                        duration: 2,
                        repeat: Number.POSITIVE_INFINITY,
                        ease: "easeOut",
                      }}
                    />
                  )}
                  <motion.span
                    initial={prefersReducedMotion ? false : { scale: 0.72 }}
                    animate={{ scale: 1 }}
                    transition={{
                      type: "spring",
                      stiffness: 380,
                      damping: 22,
                      delay: prefersReducedMotion ? 0 : 0.1 + i * 0.07,
                    }}
                    className={cn(
                      "relative z-10 flex h-8 w-8 items-center justify-center rounded-full border-2 transition-transform duration-150 group-hover:scale-105",
                      nodeClasses,
                    )}
                  >
                    {renderStepIcon(step)}
                  </motion.span>
                </div>

                <div className="min-w-0 flex-1 space-y-0.5 pt-0.5 sm:pt-0">
                  <p className="text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
                    {step.label}
                  </p>
                  <p
                    className={cn(
                      "text-xs font-extrabold tabular-nums sm:text-[12.5px]",
                      step.status === "tba"
                        ? "text-muted-foreground"
                        : "text-foreground",
                    )}
                  >
                    {step.date}
                  </p>
                  <p
                    className={cn(
                      "text-[10.5px] font-semibold tabular-nums",
                      subClasses,
                    )}
                  >
                    {step.subLabel}
                  </p>
                </div>
              </motion.li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
