"use client";

import { format } from "date-fns";
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CalendarCog,
  Code2,
  Database,
  FileKey2,
  MessageSquareWarning,
  ScrollText,
  Send,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useAdminContext } from "@/components/admin/admin-shell";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  type AdminSection,
  canAccessSection,
  ROLE_LABELS,
} from "@/lib/admin-rbac";

const QUICK_CARDS: {
  section: AdminSection;
  href: string;
  title: string;
  description: string;
  icon: typeof Code2;
}[] = [
  {
    section: "exam-cycles",
    href: "/admin/exam-cycles",
    title: "Exam Cycle Builder",
    description:
      "Manage shifts, 15 languages, States/UTs vs RRB Zones, marking rules, and tie-breakers.",
    icon: CalendarCog,
  },
  {
    section: "parser",
    href: "/admin/parser",
    title: "Visual HTML Parser Sandbox",
    description:
      "Test CSS/XPath chains & token maps live, run 5–10 fixtures, publish/rollback, download failed HTML.",
    icon: Code2,
  },
  {
    section: "normalization",
    href: "/admin/normalization",
    title: "Normalization Formula Studio",
    description:
      "Clone presets, edit whitelisted AST, verify 5-decimal golden cases, run shadow dry-run diff.",
    icon: Calculator,
  },
  {
    section: "final-key",
    href: "/admin/final-key",
    title: "Final Key Diff & Re-Scorer",
    description:
      "Preview flip transitions, freeze tentative snapshots, run chunked idempotent re-score.",
    icon: FileKey2,
  },
  {
    section: "objections",
    href: "/admin/objections",
    title: "Wrong-Question Review Queue",
    description:
      "Tune cohort/share/lead thresholds, verify objections, pin notes, dismiss false alarms.",
    icon: MessageSquareWarning,
  },
  {
    section: "quarantine",
    href: "/admin/quarantine",
    title: "Quarantine Review Queue",
    description:
      "Inspect tampered, duplicate, or out-of-bounds submissions and approve/reject.",
    icon: AlertTriangle,
  },
  {
    section: "candidates",
    href: "/admin/candidates",
    title: "Candidate Support",
    description:
      "Lookup by roll number, fix category/region tags, or handle audited deletion requests.",
    icon: Users,
  },
  {
    section: "data",
    href: "/admin/data",
    title: "Attendance & Vacancies",
    description:
      "Maintain expected shift attendance and post/zone vacancy cutoff bands.",
    icon: Database,
  },
  {
    section: "broadcasts",
    href: "/admin/broadcasts",
    title: "@Rankmitra Broadcasts",
    description: "Draft, schedule, and publish cutoff updates for candidates.",
    icon: Send,
  },
  {
    section: "audit",
    href: "/admin/audit",
    title: "Audit Log Explorer",
    description:
      "Read-only paginated trail of every transactional admin mutation and JSON diff.",
    icon: ScrollText,
  },
];

export default function AdminOverviewPage() {
  const { user, examCycles, selectedCycle, selectedCycleId } =
    useAdminContext();
  const suffix = selectedCycleId
    ? `?cycle=${encodeURIComponent(selectedCycleId)}`
    : "";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            Admin Console
          </h1>
          <p className="text-xs text-muted-foreground">
            Signed in as {user.email} · Role: {ROLE_LABELS[user.role]} ·{" "}
            {examCycles.length} exam cycle{examCycles.length === 1 ? "" : "s"}
          </p>
        </div>
        {selectedCycle && (
          <Badge
            variant={selectedCycle.status === "ACTIVE" ? "safe" : "neutral"}
          >
            {selectedCycle.status}: {selectedCycle.name}
          </Badge>
        )}
      </div>

      {selectedCycle && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-4">
            <p className="text-[11px] font-medium text-muted-foreground">
              Region Scope
            </p>
            <p className="mt-1 text-sm font-semibold">
              {selectedCycle.regionType === "RRB_ZONES_21"
                ? "21 RRB Zones"
                : "36 States / UTs"}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {selectedCycle.supportedLanguages.length} languages
            </p>
          </Card>

          <Card className="p-4">
            <p className="text-[11px] font-medium text-muted-foreground">
              Active Parser Pointer
            </p>
            <p className="mt-1 font-mono text-xs font-medium">
              {selectedCycle.activeParserProfileId
                ? `${selectedCycle.activeParserProfileId.slice(0, 8)}…`
                : "Unset"}
            </p>
          </Card>

          <Card className="p-4">
            <p className="text-[11px] font-medium text-muted-foreground">
              Active Formula Pointer
            </p>
            <p className="mt-1 font-mono text-xs font-medium">
              {selectedCycle.activeNormalizationFormulaId
                ? `${selectedCycle.activeNormalizationFormulaId.slice(0, 8)}…`
                : "Unset"}
            </p>
          </Card>

          <Card className="p-4">
            <p className="text-[11px] font-medium text-muted-foreground">
              Last Rank Refresh
            </p>
            <p className="mt-1 text-xs font-medium">
              {selectedCycle.rankRefreshAt
                ? format(
                    new Date(selectedCycle.rankRefreshAt),
                    "dd MMM yyyy, HH:mm",
                  )
                : "Not refreshed yet"}
            </p>
          </Card>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {QUICK_CARDS.filter((card) =>
          canAccessSection(user.role, card.section),
        ).map(({ href, title, description, icon: Icon }) => (
          <Link key={href} href={`${href}${suffix}`} className="group block">
            <Card className="h-full p-4 transition-colors group-hover:border-accent/50 group-hover:bg-surface-muted/40">
              <div className="flex items-start justify-between gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface-muted text-foreground">
                  <Icon className="h-4 w-4" />
                </div>
                <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
              </div>
              <h2 className="mt-3 text-sm font-semibold">{title}</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {description}
              </p>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
