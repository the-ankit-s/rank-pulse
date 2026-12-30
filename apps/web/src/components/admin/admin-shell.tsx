"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import type { AdminRole } from "@repo/shared";
import { APP_NAME } from "@repo/shared";
import {
  AlertTriangle,
  Bell,
  Briefcase,
  Calculator,
  CalendarCog,
  ChevronDown,
  ChevronRight,
  Code2,
  Database,
  ExternalLink,
  FileKey2,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Menu,
  MessageSquareWarning,
  ScrollText,
  Search,
  Send,
  Settings2,
  ShieldAlert,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQueryState } from "nuqs";
import {
  createContext,
  type ReactNode,
  Suspense,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { toast } from "sonner";
import {
  QuickJumpDialog,
  type QuickJumpNavItem,
} from "@/components/admin/quick-jump-dialog";
import { BrandMark } from "@/components/brand-mark";
import { ErrorBoundary } from "@/components/error-boundary";
import { ThemeToggle } from "@/components/theme-toggle";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ADMIN_POLL_INTERVALS,
  ADMIN_PREF_KEYS,
  usePersistedNumber,
} from "@/lib/admin/prefs";
import {
  type AdminSection,
  canAccessSection,
  parseAdminRole,
  ROLE_LABELS,
} from "@/lib/admin/rbac";
import {
  type AdminExamCycle,
  type AdminOverviewResponse,
  useAdminExamCycles,
  useAdminOverview,
} from "@/lib/admin-api";
import { signOut, useSession } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

interface AdminContextValue {
  user: {
    id: string;
    name: string;
    email: string;
    role: AdminRole;
  };
  examCycles: AdminExamCycle[];
  selectedCycleId: string;
  selectedCycle: AdminExamCycle | null;
  overview: AdminOverviewResponse | null;
  overviewLoading: boolean;
  overviewFetching: boolean;
  overviewPollMs: number;
  setOverviewPollMs: (ms: number) => void;
  setSelectedCycleId: (id: string) => void;
  refetchCycles: () => void;
  refetchOverview: () => void;
  openQuickJump: () => void;
}

const AdminContext = createContext<AdminContextValue | null>(null);

export function useAdminContext() {
  const ctx = useContext(AdminContext);
  if (!ctx) {
    throw new Error("useAdminContext must be used inside AdminShell");
  }
  return ctx;
}

export function RequireAdminSection({
  section,
  children,
}: {
  section: AdminSection;
  children: ReactNode;
}) {
  const { user } = useAdminContext();
  if (!canAccessSection(user.role, section)) {
    return (
      <div className="rounded-xl border border-border bg-surface p-8 text-center">
        <ShieldAlert className="mx-auto h-8 w-8 text-danger" />
        <h2 className="mt-3 text-base font-semibold">Access Restricted</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Your role ({ROLE_LABELS[user.role]}) does not have permission to view
          this section.
        </p>
      </div>
    );
  }
  return <>{children}</>;
}

interface NavItemDef {
  href: string;
  label: string;
  hint: string;
  section: AdminSection;
  icon: typeof LayoutDashboard;
  badgeKey?:
    | "queue"
    | "objections"
    | "quarantine"
    | "candidates"
    | "users"
    | "exam-cycles";
}

interface NavGroupDef {
  title: string;
  items: NavItemDef[];
}

const NAV_GROUPS: NavGroupDef[] = [
  {
    title: "Overview",
    items: [
      {
        href: "/admin",
        label: "Command Center",
        hint: "Live health, incidents, velocity, launch readiness, and quick actions",
        section: "overview",
        icon: LayoutDashboard,
      },
    ],
  },
  {
    title: "Live Moderation",
    items: [
      {
        href: "/admin/queue",
        label: "Submission Queue",
        hint: "Monitor fetch jobs, circuit breakers, retry rounds, and dead-letter queue",
        section: "queue",
        icon: ListOrdered,
        badgeKey: "queue",
      },
      {
        href: "/admin/objections",
        label: "Objections",
        hint: "Review crowdsourced wrong-question flags and pin moderator notes",
        section: "objections",
        icon: MessageSquareWarning,
        badgeKey: "objections",
      },
      {
        href: "/admin/quarantine",
        label: "Quarantine",
        hint: "Inspect failed HTML captures, duplicate rolls, and suspicious submissions",
        section: "quarantine",
        icon: AlertTriangle,
        badgeKey: "quarantine",
      },
      {
        href: "/admin/candidates",
        label: "Candidate Support",
        hint: "Browse submissions, edit tags, handle profile requests, and re-score",
        section: "candidates",
        icon: Users,
        badgeKey: "candidates",
      },
      {
        href: "/admin/users",
        label: "Users & Claims",
        hint: "Registered accounts, auth providers, claimed scorecards, and multi-roll flags",
        section: "users",
        icon: UserCheck,
        badgeKey: "users",
      },
    ],
  },
  {
    title: "Zero-Deploy Engines",
    items: [
      {
        href: "/admin/exam-cycles",
        label: "Exam Cycles",
        hint: "Create/configure cycles, marking rules, tie-breakers, and allowed hosts",
        section: "exam-cycles",
        icon: CalendarCog,
        badgeKey: "exam-cycles",
      },
      {
        href: "/admin/latest-exams",
        label: "Latest Exams",
        hint: "Auto-sync released job notices, updates, retention TTL, and RankPulse links",
        section: "latest-exams",
        icon: Briefcase,
      },
      {
        href: "/admin/parser",
        label: "Parser Sandbox",
        hint: "Test, assign, and publish declarative JSON response-sheet parsers",
        section: "parser",
        icon: Code2,
      },
      {
        href: "/admin/normalization",
        label: "Normalization",
        hint: "Configure, golden-test, dry-run, and publish versioned formulas",
        section: "normalization",
        icon: Calculator,
      },
      {
        href: "/admin/final-key",
        label: "Final Key Diff",
        hint: "Manage auto-sync quorum alerts, key revisions, and batch re-scoring",
        section: "final-key",
        icon: FileKey2,
      },
      {
        href: "/admin/data",
        label: "Attendance & Cutoffs",
        hint: "Manage expected attendance, vacancies, and cutoff simulator bands",
        section: "data",
        icon: Database,
      },
    ],
  },
  {
    title: "Comms & Governance",
    items: [
      {
        href: "/admin/broadcasts",
        label: "Broadcasts",
        hint: "Draft and publish Telegram/portal updates for students",
        section: "broadcasts",
        icon: Send,
      },
      {
        href: "/admin/telegram",
        label: "Telegram & Alerts",
        hint: "Configure bot credentials, phone alert rules, and test notifications",
        section: "broadcasts",
        icon: Bell,
      },
      {
        href: "/admin/settings",
        label: "Settings",
        hint: "Edit live concurrency, timeout, schedule, and rate-limit settings",
        section: "settings",
        icon: Settings2,
      },
      {
        href: "/admin/audit",
        label: "Audit Logs",
        hint: "Search, diff, and export immutable admin action records",
        section: "audit",
        icon: ScrollText,
      },
    ],
  },
];

function getBreadcrumbLabel(pathname: string): string {
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (
        item.href === "/admin"
          ? pathname === "/admin"
          : pathname.startsWith(item.href)
      ) {
        return item.label;
      }
    }
  }
  return "Operations";
}

function SidebarNavContent({
  visibleGroups,
  pathname,
  cycleSuffix,
  overview,
  onNavigate,
}: {
  visibleGroups: NavGroupDef[];
  pathname: string;
  cycleSuffix: string;
  overview: AdminOverviewResponse | null;
  onNavigate?: () => void;
}) {
  const badgeCount = (
    key?:
      | "queue"
      | "objections"
      | "quarantine"
      | "candidates"
      | "users"
      | "exam-cycles",
  ) => {
    if (!overview || !key) return 0;
    if (key === "queue") {
      return (
        overview.counts.queueActiveCount +
        overview.counts.queueFailedCount +
        (overview.counts.dlqOpenCount ?? 0)
      );
    }
    if (key === "candidates") {
      return overview.counts.profileChangePendingCount ?? 0;
    }
    if (key === "users") {
      return overview.counts.blockedClaims24hCount ?? 0;
    }
    if (key === "exam-cycles") {
      return (
        overview.counts.discoveryNewCount ??
        overview.counts.discoveryPendingCount ??
        0
      );
    }
    return key === "objections"
      ? overview.counts.objectionsOpenCount
      : overview.counts.quarantinePendingCount;
  };
  const isQueueAlert = Boolean(
    overview &&
      (overview.counts.queueFailedCount > 0 ||
        (overview.counts.dlqOpenCount ?? 0) > 0 ||
        overview.counts.openBreakersCount > 0),
  );

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-border px-4">
        <ActionTooltip content={`${APP_NAME} Admin Console`} side="right">
          <Link
            href={`/admin${cycleSuffix}`}
            onClick={onNavigate}
            className="flex items-center gap-2.5"
          >
            <BrandMark variant="default" size="sm" subtitle="Admin Console" />
          </Link>
        </ActionTooltip>
      </div>

      <nav
        aria-label="Admin navigation"
        className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
      >
        {visibleGroups.map((group) => (
          <div key={group.title} className="space-y-1">
            <p className="px-2.5 pb-1 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
              {group.title}
            </p>
            {group.items.map(({ href, label, hint, icon: Icon, badgeKey }) => {
              const active =
                href === "/admin"
                  ? pathname === "/admin"
                  : pathname.startsWith(href);
              const count = badgeCount(badgeKey);
              return (
                <ActionTooltip key={href} content={hint} side="right">
                  <Link
                    href={`${href}${cycleSuffix}`}
                    onClick={onNavigate}
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors",
                      active
                        ? "bg-accent text-accent-foreground shadow-xs"
                        : "text-muted-foreground hover:bg-surface-muted hover:text-foreground",
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{label}</span>
                    </span>
                    {count > 0 && (
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                          active
                            ? "bg-on-solid/20 text-accent-foreground"
                            : badgeKey === "quarantine" ||
                                (badgeKey === "queue" && isQueueAlert)
                              ? "bg-danger-soft text-danger-foreground"
                              : badgeKey === "queue" ||
                                  badgeKey === "exam-cycles"
                                ? "bg-accent-soft text-accent-text"
                                : "bg-warning-soft text-warning-foreground",
                        )}
                      >
                        {count}
                      </span>
                    )}
                  </Link>
                </ActionTooltip>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border px-4 py-3 text-[11px] text-muted-foreground">
        <ActionTooltip
          content="Open the public student scorecard portal in a new tab"
          side="right"
        >
          <Link
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-medium hover:text-foreground"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Open Public Portal
          </Link>
        </ActionTooltip>
        <div className="sm:hidden">
          <ThemeToggle />
        </div>
      </div>
    </div>
  );
}

function AdminShellInner({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isLoginRoute = pathname === "/admin/login";
  const { data: sessionData, isPending } = useSession();
  const role = parseAdminRole(sessionData?.user?.role);
  const isAuthenticatedAdmin = Boolean(sessionData?.user && role);

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [quickJumpOpen, setQuickJumpOpen] = useState(false);

  const [cycleParam, setCycleParam] = useQueryState("cycle", {
    defaultValue: "",
  });

  const { data: cyclesData, refetch: refetchCycles } = useAdminExamCycles(
    !isLoginRoute && isAuthenticatedAdmin,
  );

  const examCycles = useMemo(
    () => cyclesData?.examCycles ?? [],
    [cyclesData?.examCycles],
  );

  const selectedCycleId =
    cycleParam && examCycles.some((c) => c.id === cycleParam)
      ? cycleParam
      : (examCycles[0]?.id ?? "");

  const selectedCycle =
    examCycles.find((c) => c.id === selectedCycleId) ?? null;

  const [overviewPollMs, setOverviewPollMs] = usePersistedNumber<number>(
    ADMIN_PREF_KEYS.overviewPollMs,
    15_000,
    ADMIN_POLL_INTERVALS,
  );

  const {
    data: overviewData,
    isLoading: overviewLoading,
    isFetching: overviewFetching,
    refetch: refetchOverview,
  } = useAdminOverview(
    selectedCycleId,
    !isLoginRoute && isAuthenticatedAdmin,
    pathname === "/admin" ? overviewPollMs : 30_000,
  );

  useEffect(() => {
    if (isLoginRoute || isPending) return;
    if (!sessionData?.user) {
      router.replace("/admin/login");
    }
  }, [isLoginRoute, isPending, router, sessionData?.user]);

  if (isLoginRoute) {
    return <div className="min-h-screen bg-background">{children}</div>;
  }

  if (isPending) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4 text-sm text-muted-foreground">
        Verifying admin session...
      </div>
    );
  }

  if (!sessionData?.user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4 text-sm text-muted-foreground">
        Redirecting to admin sign-in...
      </div>
    );
  }

  if (!role) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="max-w-md rounded-2xl border border-border bg-surface p-8 text-center shadow-sm">
          <ShieldAlert className="mx-auto h-10 w-10 text-danger" />
          <h1 className="mt-3 text-lg font-semibold">Admin Role Required</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Signed in as{" "}
            <span className="font-mono">{sessionData.user.email}</span> without
            an admin role (`SUPER_ADMIN`, `KEY_MODERATOR`, or `SUPPORT`).
          </p>
          <Button
            variant="outline"
            className="mt-5"
            onClick={async () => {
              await signOut();
              router.replace("/admin/login");
            }}
          >
            Sign out
          </Button>
        </div>
      </div>
    );
  }

  const visibleGroups: NavGroupDef[] = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => canAccessSection(role, item.section)),
  })).filter((group) => group.items.length > 0);

  const quickJumpItems: QuickJumpNavItem[] = visibleGroups.flatMap((group) =>
    group.items.map((item) => ({
      href: item.href,
      label: item.label,
      group: group.title,
      icon: item.icon,
    })),
  );

  const cycleSuffix = selectedCycleId
    ? `?cycle=${encodeURIComponent(selectedCycleId)}`
    : "";

  const breadcrumb = getBreadcrumbLabel(pathname);
  const initials = (sessionData.user.name || sessionData.user.email || "AD")
    .slice(0, 2)
    .toUpperCase();

  const ctxValue: AdminContextValue = {
    user: {
      id: sessionData.user.id,
      name: sessionData.user.name,
      email: sessionData.user.email,
      role,
    },
    examCycles,
    selectedCycleId,
    selectedCycle,
    overview: overviewData ?? null,
    overviewLoading,
    overviewFetching,
    overviewPollMs,
    setOverviewPollMs,
    setSelectedCycleId: (id) => {
      void setCycleParam(id);
    },
    refetchCycles: () => {
      void refetchCycles();
    },
    refetchOverview: () => {
      void refetchOverview();
    },
    openQuickJump: () => setQuickJumpOpen(true),
  };

  return (
    <AdminContext.Provider value={ctxValue}>
      <div className="flex min-h-screen bg-background text-foreground">
        {/* Desktop fixed sidebar */}
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-border bg-surface lg:block">
          <SidebarNavContent
            visibleGroups={visibleGroups}
            pathname={pathname}
            cycleSuffix={cycleSuffix}
            overview={overviewData ?? null}
          />
        </aside>

        {/* Mobile/tablet drawer sidebar */}
        <DialogPrimitive.Root
          open={mobileNavOpen}
          onOpenChange={setMobileNavOpen}
        >
          <DialogPrimitive.Portal>
            <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-overlay backdrop-blur-xs lg:hidden" />
            <DialogPrimitive.Content
              aria-describedby={undefined}
              className="fixed inset-y-0 left-0 z-50 w-64 border-r border-border bg-surface shadow-2xl outline-none lg:hidden"
            >
              <DialogPrimitive.Title className="sr-only">
                Admin navigation menu
              </DialogPrimitive.Title>
              <DialogPrimitive.Close
                aria-label="Close navigation"
                className="absolute top-3.5 right-3 rounded-lg p-1 text-muted-foreground hover:bg-surface-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </DialogPrimitive.Close>
              <SidebarNavContent
                visibleGroups={visibleGroups}
                pathname={pathname}
                cycleSuffix={cycleSuffix}
                overview={overviewData ?? null}
                onNavigate={() => setMobileNavOpen(false)}
              />
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>

        {/* Main workspace column */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border bg-surface/95 px-4 backdrop-blur-sm sm:px-6">
            <div className="flex min-w-0 items-center gap-2.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 w-8 p-0 lg:hidden"
                aria-label="Open navigation menu"
                tooltip="Open admin menu"
                tooltipSide="bottom"
                onClick={() => setMobileNavOpen(true)}
              >
                <Menu className="h-4 w-4" />
              </Button>

              <nav
                aria-label="Breadcrumb"
                className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex"
              >
                <Link
                  href={`/admin${cycleSuffix}`}
                  className="font-medium hover:text-foreground"
                >
                  Admin
                </Link>
                <ChevronRight className="h-3.5 w-3.5" />
                <span className="truncate font-semibold text-foreground">
                  {breadcrumb}
                </span>
              </nav>
            </div>

            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
              <ActionTooltip
                content="Switch the active exam cycle across all admin pages"
                side="bottom"
              >
                <div>
                  <Select
                    value={selectedCycleId}
                    onValueChange={(value) => void setCycleParam(value)}
                    disabled={examCycles.length === 0}
                  >
                    <SelectTrigger
                      id="admin-cycle-select"
                      aria-label="Active exam cycle"
                      className="h-8 w-[120px] min-w-0 text-xs sm:w-[210px]"
                    >
                      <SelectValue
                        placeholder={
                          examCycles.length === 0
                            ? "No cycles yet"
                            : "Select exam cycle"
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {examCycles.map((cycle) => (
                        <SelectItem key={cycle.id} value={cycle.id}>
                          {cycle.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </ActionTooltip>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setQuickJumpOpen(true)}
                className="h-8 shrink-0 gap-1.5 whitespace-nowrap px-2.5 text-xs text-muted-foreground"
                aria-label="Quick jump and roll-number search"
                tooltip="Search pages, exam cycles, or roll numbers"
                shortcut="Ctrl+K"
              >
                <Search className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden md:inline">Quick Jump</span>
                <kbd className="hidden shrink-0 rounded border border-border bg-surface-muted px-1 py-0.5 font-mono text-[10px] xl:inline">
                  Ctrl K
                </kbd>
              </Button>

              <ActionTooltip
                content="Open student-facing portal in a new tab"
                side="bottom"
              >
                <Button
                  asChild
                  variant="ghost"
                  size="sm"
                  className="hidden h-8 gap-1.5 px-2 text-xs text-muted-foreground xl:inline-flex"
                >
                  <Link href="/" target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="h-3.5 w-3.5" />
                    Public Site
                  </Link>
                </Button>
              </ActionTooltip>

              <div className="hidden sm:block">
                <ThemeToggle />
              </div>

              <DropdownMenu>
                <ActionTooltip content="Account menu & sign out" side="bottom">
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label="Account menu"
                      className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-2 text-xs font-medium transition-colors hover:bg-surface-muted active:scale-[0.97]"
                    >
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-navy text-[10px] font-bold text-accent-foreground">
                        {initials}
                      </span>
                      <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                    </button>
                  </DropdownMenuTrigger>
                </ActionTooltip>
                <DropdownMenuContent className="w-60">
                  <DropdownMenuLabel className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold">
                        {sessionData.user.name}
                      </span>
                      <Badge variant={role === "SUPER_ADMIN" ? "safe" : "info"}>
                        {ROLE_LABELS[role]}
                      </Badge>
                    </div>
                    <p className="truncate text-[11px] font-normal text-muted-foreground">
                      {sessionData.user.email}
                    </p>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link href="/" target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="h-3.5 w-3.5" />
                      View Public Site
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-danger-foreground data-[highlighted]:bg-danger-soft data-[highlighted]:text-danger-foreground"
                    onClick={async () => {
                      await signOut();
                      toast.success("Signed out");
                      router.replace("/admin/login");
                    }}
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>

          <main className="min-w-0 flex-1 px-4 pb-10 sm:px-6">
            <div className="mx-auto w-full max-w-[1440px]">
              <ErrorBoundary
                scopeLabel={breadcrumb}
                resetKeys={[selectedCycleId, pathname]}
              >
                {children}
              </ErrorBoundary>
            </div>
          </main>
        </div>

        <QuickJumpDialog
          open={quickJumpOpen}
          onOpenChange={setQuickJumpOpen}
          navItems={quickJumpItems}
          examCycles={examCycles}
          selectedCycleId={selectedCycleId}
          onSelectCycle={(id) => void setCycleParam(id)}
        />
      </div>
    </AdminContext.Provider>
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background px-4 text-sm text-muted-foreground">
          Loading admin console...
        </div>
      }
    >
      <AdminShellInner>{children}</AdminShellInner>
    </Suspense>
  );
}
