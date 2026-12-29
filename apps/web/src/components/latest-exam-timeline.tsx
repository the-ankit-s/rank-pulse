"use client";

import {
  extractAdmitCardInfo,
  extractExamScheduleInfo,
  extractResultInfo,
  formatReadableNoticeDate,
  type LatestExamActionLink,
  type LatestExamDateItem,
  type LatestExamLifecycle,
} from "@repo/shared";
import {
  Award,
  CalendarCheck2,
  Check,
  Clock,
  GraduationCap,
  IndianRupee,
  Mail,
  Ticket,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

type TimelineIconKind =
  "opens" | "closes" | "hardCopy" | "fee" | "admit" | "exam" | "result";

interface TimelineStep {
  key: string;
  label: string;
  dateMain: string;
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

function splitDateAndTime(formatted: string): {
  date: string;
  time: string | null;
} {
  const parts = formatted.split(" · ");
  if (parts.length >= 2) {
    return { date: parts[0] ?? formatted, time: parts.slice(1).join(" · ") };
  }
  return { date: formatted, time: null };
}

function renderStepIcon(step: TimelineStep) {
  if (step.status === "done") {
    return <Check className="h-3.5 w-3.5" strokeWidth={2.5} />;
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
    case "admit":
      return <Ticket className="h-3.5 w-3.5" />;
    case "exam":
      return <GraduationCap className="h-3.5 w-3.5" />;
    case "result":
      return <Award className="h-3.5 w-3.5" />;
  }
}

export interface LatestExamTimelineProps {
  applicationBeginAt: string | null;
  lastDateApply: string | null;
  examDateIso: string | null;
  importantDates: LatestExamDateItem[];
  officialLinks?: LatestExamActionLink[];
  lifecycle: LatestExamLifecycle;
  applicationMode: "ONLINE" | "OFFLINE" | "ONLINE_AND_OFFLINE";
}

export function LatestExamTimeline({
  applicationBeginAt,
  lastDateApply,
  examDateIso,
  importantDates,
  officialLinks = [],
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
  const admitCard = extractAdmitCardInfo({ importantDates, officialLinks });
  const examSchedule = extractExamScheduleInfo({
    importantDates,
    examDateIso,
  });
  const resultInfo = extractResultInfo({ importantDates, officialLinks });
  const isAdmitReleased = Boolean(
    admitCard.status === "LIVE_LINK" ||
      (admitCard.isoDate && istToday >= admitCard.isoDate),
  );
  const hasPublishedResult =
    resultInfo.status === "LIVE_LINK" ||
    (resultInfo.status === "DATED" &&
      Boolean(resultInfo.isoDate && istToday >= resultInfo.isoDate));

  const hasOpened = Boolean(
    applicationBeginAt && istToday >= applicationBeginAt,
  );
  const isClosed = Boolean(
    lifecycle === "CLOSED" || (lastDateApply && istToday > lastDateApply),
  );
  const examEndIso = examSchedule.endIsoDate ?? examSchedule.isoDate;
  const isExamDone = Boolean(
    hasPublishedResult || (examEndIso && istToday > examEndIso),
  );

  const daysToClose = lastDateApply
    ? daysBetweenIso(istToday, lastDateApply)
    : null;
  const daysToOpen = applicationBeginAt
    ? daysBetweenIso(istToday, applicationBeginAt)
    : null;
  const daysToExam = examSchedule.isoDate
    ? daysBetweenIso(istToday, examSchedule.isoDate)
    : null;

  const extraSplit = hardCopyOrFeeItem
    ? splitDateAndTime(formatReadableNoticeDate(hardCopyOrFeeItem.value))
    : null;
  const openSplit = splitDateAndTime(
    formatReadableNoticeDate(applicationBeginAt),
  );
  const closeSplit = splitDateAndTime(formatReadableNoticeDate(lastDateApply));
  const examSplit = { date: examSchedule.displayDate, time: null };

  const statusPill = (() => {
    if (resultInfo.status === "LIVE_LINK") {
      return {
        text: `${resultInfo.label} Live`,
        cls: "border-success-border bg-success-soft/85 text-success-foreground",
        dot: "bg-success",
      };
    }
    if (lifecycle === "CLOSING_SOON" && daysToClose !== null) {
      return {
        text:
          daysToClose === 0
            ? "Closes today"
            : daysToClose === 1
              ? "1 day left"
              : `${daysToClose} days left`,
        cls: "border-warning-border bg-warning-soft/80 text-warning-foreground",
        dot: "bg-warning",
      };
    }
    if (lifecycle === "CLOSED") {
      return {
        text: hasPublishedResult
          ? `${resultInfo.label} Published`
          : daysToExam !== null && daysToExam > 0
            ? `Exam in ${daysToExam}d`
            : examSchedule.mainsDisplayDate
              ? `Mains: ${examSchedule.mainsDisplayDate}`
              : "Window closed",
        cls: hasPublishedResult
          ? "border-success-border bg-success-soft/80 text-success-foreground"
          : "border-border bg-surface-muted/80 text-muted-foreground",
        dot: hasPublishedResult ? "bg-success" : "bg-muted-foreground",
      };
    }
    if (lifecycle === "UPCOMING") {
      return {
        text:
          daysToOpen !== null && daysToOpen > 0
            ? `Opens in ${daysToOpen}d`
            : "Opening soon",
        cls: "border-info-border bg-info-soft/80 text-info-foreground",
        dot: "bg-info",
      };
    }
    return {
      text:
        daysToClose !== null && daysToClose >= 0
          ? daysToClose === 0
            ? "Open · Closes today"
            : `Open · ${daysToClose}d left`
          : "Applications open",
      cls: "border-success-border bg-success-soft/80 text-success-foreground",
      dot: "bg-success",
    };
  })();

  const hasResultStep =
    resultInfo.status === "LIVE_LINK" || resultInfo.status === "DATED";
  // Once closed, drop the redundant Fee Deadline step when Result / Score Card or Admit Card is present so the rail stays crisp at 5 steps.
  const showExtraStep = Boolean(
    hardCopyOrFeeItem &&
      extraSplit &&
      !(
        isClosed &&
        !isHardCopy &&
        (hasResultStep || admitCard.status !== "NONE")
      ),
  );

  const admitStep: TimelineStep[] =
    admitCard.status !== "NONE"
      ? [
          {
            key: "admit",
            label: "Admit Card",
            dateMain:
              admitCard.status === "LIVE_LINK"
                ? (admitCard.displayDate ?? "Live Now")
                : admitCard.status === "DATED"
                  ? (admitCard.displayDate ?? "Scheduled")
                  : admitCard.status === "RELATIVE"
                    ? (admitCard.rawText ?? "Before Exam")
                    : "Soon",
            subLabel:
              admitCard.status === "LIVE_LINK"
                ? "Available to download"
                : admitCard.status === "DATED"
                  ? isAdmitReleased
                    ? "Released"
                    : "Expected date"
                  : admitCard.status === "RELATIVE"
                    ? "Will update date"
                    : "Will be updated",
            icon: "admit" as TimelineIconKind,
            status: (admitCard.status === "LIVE_LINK" && !hasPublishedResult
              ? "active"
              : (admitCard.status === "DATED" ||
                    admitCard.status === "LIVE_LINK") &&
                  (isAdmitReleased || hasPublishedResult)
                ? "done"
                : admitCard.status === "PLACEHOLDER"
                  ? "tba"
                  : "upcoming") as TimelineStep["status"],
          },
        ]
      : [];

  const examStep: TimelineStep = {
    key: "exam",
    label: examSchedule.label,
    dateMain: examSplit.date,
    subLabel: !examSchedule.hasConcreteDate
      ? "To be announced"
      : isExamDone
        ? examSchedule.mainsDisplayDate
          ? `Mains: ${examSchedule.mainsDisplayDate}`
          : "Completed"
        : examSchedule.mainsDisplayDate
          ? `Mains: ${examSchedule.mainsDisplayDate}`
          : "Scheduled",
    icon: "exam",
    status: isExamDone
      ? "done"
      : isClosed && examSchedule.hasConcreteDate
        ? "active"
        : examSchedule.hasConcreteDate
          ? "upcoming"
          : "tba",
  };

  const resultStep: TimelineStep[] = hasResultStep
    ? [
        {
          key: "result",
          label: resultInfo.label,
          dateMain: resultInfo.displayDate ?? "Live Now",
          subLabel:
            resultInfo.status === "LIVE_LINK"
              ? "Available to check"
              : hasPublishedResult
                ? "Published"
                : "Expected date",
          icon: "result" as TimelineIconKind,
          status:
            resultInfo.status === "LIVE_LINK"
              ? "active"
              : hasPublishedResult
                ? "done"
                : "upcoming",
        },
      ]
    : [];

  const steps: TimelineStep[] = [
    {
      key: "opens",
      label: "Opens",
      dateMain: openSplit.date,
      subLabel: !applicationBeginAt
        ? "Check notice"
        : hasOpened
          ? "Started"
          : openSplit.time
            ? `At ${openSplit.time}`
            : "Upcoming",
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
      dateMain: closeSplit.date,
      subLabel: !lastDateApply
        ? "Check notice"
        : isClosed
          ? "Ended"
          : closeSplit.time
            ? `By ${closeSplit.time}`
            : lifecycle === "CLOSING_SOON"
              ? "Closing soon"
              : "Deadline",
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
    ...(showExtraStep && hardCopyOrFeeItem && extraSplit
      ? [
          {
            key: "extra",
            label: isHardCopy ? "Hard Copy" : "Fee Deadline",
            dateMain: extraSplit.date,
            subLabel: isClosed
              ? "Passed"
              : extraSplit.time
                ? isHardCopy
                  ? `By ${extraSplit.time}`
                  : `Until ${extraSplit.time}`
                : isHardCopy
                  ? "Postal cutoff"
                  : "Pay online",
            icon: (isHardCopy ? "hardCopy" : "fee") as TimelineIconKind,
            status: (isClosed ? "done" : "upcoming") as TimelineStep["status"],
          },
        ]
      : []),
    ...(hasResultStep
      ? [examStep, ...admitStep, ...resultStep]
      : [...admitStep, examStep]),
  ];

  // Each segment between step i and step i+1 fills cleanly node-to-node (no awkward mid-air stop).
  const segmentTone = (
    left: TimelineStep,
    right: TimelineStep,
  ): "done" | "active" | "urgent" | "idle" => {
    if (left.status === "done" && right.status === "done") return "done";
    if (left.status === "done" && right.status === "urgent") return "urgent";
    if (left.status === "done" && right.status === "active") return "active";
    return "idle";
  };

  const nodeClass = (status: TimelineStep["status"]) => {
    if (status === "done") {
      return "border-success/55 bg-success-soft text-success-foreground";
    }
    if (status === "urgent") {
      return "border-warning bg-warning-soft text-warning-foreground ring-4 ring-warning-soft/75";
    }
    if (status === "active") {
      return "border-accent bg-accent-soft text-accent-text ring-4 ring-accent-soft/75";
    }
    return "border-border bg-surface text-muted-foreground/80";
  };

  const subClass = (status: TimelineStep["status"]) => {
    if (status === "done") return "text-success-foreground/90";
    if (status === "urgent") return "text-warning-foreground";
    if (status === "active") return "text-accent-text";
    return "text-muted-foreground";
  };

  return (
    <div className="mt-5 border-t border-border/70 pt-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <p className="text-[10.5px] font-bold tracking-wider text-muted-foreground uppercase">
          Key Schedule
        </p>
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular-nums",
            statusPill.cls,
          )}
        >
          <span className="relative flex h-1.5 w-1.5">
            {lifecycle !== "CLOSED" && !prefersReducedMotion && (
              <motion.span
                aria-hidden="true"
                className={cn("absolute inset-0 rounded-full", statusPill.dot)}
                animate={{ scale: [1, 2.2], opacity: [0.6, 0] }}
                transition={{
                  duration: 1.9,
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

      {/* Desktop & tablet: pixel-aligned horizontal milestone rail (no boxes cutting lines) */}
      <ol
        className={cn(
          "hidden sm:grid",
          steps.length >= 6
            ? "sm:grid-cols-6"
            : steps.length === 5
              ? "sm:grid-cols-5"
              : steps.length === 4
                ? "sm:grid-cols-4"
                : "sm:grid-cols-3",
        )}
      >
        {steps.map((step, i) => {
          const prev = i > 0 ? steps[i - 1] : null;
          const next = i < steps.length - 1 ? steps[i + 1] : null;
          const leftSeg = prev ? segmentTone(prev, step) : null;
          const rightSeg = next ? segmentTone(step, next) : null;
          const isPulsing =
            step.status === "active" || step.status === "urgent";

          return (
            <motion.li
              key={step.key}
              initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.28,
                delay: prefersReducedMotion ? 0 : i * 0.06,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="group flex flex-col items-center text-center"
            >
              {/* Track row: left rail — node — right rail, vertically dead-center */}
              <div className="flex w-full items-center">
                <div className="h-[2px] flex-1 overflow-hidden bg-transparent">
                  {leftSeg && (
                    <div className="relative h-full w-full bg-border">
                      {leftSeg !== "idle" && (
                        <motion.div
                          initial={
                            prefersReducedMotion ? { scaleX: 1 } : { scaleX: 0 }
                          }
                          animate={{ scaleX: 1 }}
                          transition={{
                            duration: 0.22,
                            delay: prefersReducedMotion
                              ? 0
                              : 0.08 + (i - 1) * 0.34 + 0.2,
                            ease: "easeOut",
                          }}
                          style={{ transformOrigin: "left center" }}
                          className={cn(
                            "h-full w-full",
                            leftSeg === "done"
                              ? "bg-success"
                              : leftSeg === "urgent"
                                ? "bg-warning/80"
                                : "bg-accent",
                          )}
                        />
                      )}
                    </div>
                  )}
                </div>

                <div className="relative mx-2 flex shrink-0 items-center justify-center">
                  {isPulsing && !prefersReducedMotion && (
                    <motion.span
                      aria-hidden="true"
                      className={cn(
                        "absolute -inset-1 rounded-full",
                        step.status === "urgent"
                          ? "bg-warning/25"
                          : "bg-accent/25",
                      )}
                      animate={{ scale: [1, 1.38], opacity: [0.55, 0] }}
                      transition={{
                        duration: 2.1,
                        repeat: Number.POSITIVE_INFINITY,
                        ease: "easeOut",
                      }}
                    />
                  )}
                  <motion.span
                    initial={prefersReducedMotion ? false : { scale: 0.8 }}
                    animate={{ scale: 1 }}
                    transition={{
                      type: "spring",
                      stiffness: 400,
                      damping: 24,
                      delay: prefersReducedMotion ? 0 : 0.05 + i * 0.07,
                    }}
                    className={cn(
                      "relative z-10 flex h-8 w-8 items-center justify-center rounded-full border-[1.5px] transition-transform duration-150 group-hover:scale-105",
                      nodeClass(step.status),
                    )}
                  >
                    {renderStepIcon(step)}
                  </motion.span>
                </div>

                <div className="h-[2px] flex-1 overflow-hidden bg-transparent">
                  {rightSeg && (
                    <div className="relative h-full w-full bg-border">
                      {rightSeg !== "idle" && (
                        <motion.div
                          initial={
                            prefersReducedMotion ? { scaleX: 1 } : { scaleX: 0 }
                          }
                          animate={{ scaleX: 1 }}
                          transition={{
                            duration: 0.22,
                            delay: prefersReducedMotion ? 0 : 0.08 + i * 0.34,
                            ease: "easeIn",
                          }}
                          style={{ transformOrigin: "left center" }}
                          className={cn(
                            "h-full w-full",
                            rightSeg === "done"
                              ? "bg-success"
                              : rightSeg === "urgent"
                                ? "bg-warning/80"
                                : "bg-accent",
                          )}
                        />
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Clean, consistently aligned labels */}
              <div className="mt-2.5 space-y-0.5 px-1.5">
                <p className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                  {step.label}
                </p>
                <p
                  className={cn(
                    "text-[13px] font-bold tabular-nums",
                    step.status === "tba"
                      ? "text-muted-foreground"
                      : "text-foreground",
                  )}
                >
                  {step.dateMain}
                </p>
                <p
                  className={cn(
                    "text-[11px] font-medium tabular-nums",
                    subClass(step.status),
                  )}
                >
                  {step.subLabel}
                </p>
              </div>
            </motion.li>
          );
        })}
      </ol>

      {/* Mobile: clean vertical node-to-node rail */}
      <ol className="space-y-0 sm:hidden">
        {steps.map((step, i) => {
          const next = i < steps.length - 1 ? steps[i + 1] : null;
          const downSeg = next ? segmentTone(step, next) : null;
          return (
            <motion.li
              key={step.key}
              initial={prefersReducedMotion ? false : { opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{
                duration: 0.24,
                delay: prefersReducedMotion ? 0 : i * 0.05,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="flex gap-3"
            >
              <div className="flex flex-col items-center">
                <span
                  className={cn(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-[1.5px]",
                    nodeClass(step.status),
                  )}
                >
                  {renderStepIcon(step)}
                </span>
                {downSeg && (
                  <div className="my-1 min-h-[22px] w-[2px] flex-1 overflow-hidden rounded-full bg-border">
                    {downSeg !== "idle" && (
                      <div
                        className={cn(
                          "h-full w-full",
                          downSeg === "done"
                            ? "bg-success"
                            : downSeg === "urgent"
                              ? "bg-warning/80"
                              : "bg-accent",
                        )}
                      />
                    )}
                  </div>
                )}
              </div>
              <div className={cn("min-w-0 flex-1 pb-4", !next && "pb-0")}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-[10.5px] font-semibold tracking-wider text-muted-foreground uppercase">
                    {step.label}
                  </p>
                  <p
                    className={cn(
                      "text-[11px] font-medium tabular-nums",
                      subClass(step.status),
                    )}
                  >
                    {step.subLabel}
                  </p>
                </div>
                <p
                  className={cn(
                    "mt-0.5 text-xs font-bold tabular-nums",
                    step.status === "tba"
                      ? "text-muted-foreground"
                      : "text-foreground",
                  )}
                >
                  {step.dateMain}
                </p>
              </div>
            </motion.li>
          );
        })}
      </ol>
    </div>
  );
}
