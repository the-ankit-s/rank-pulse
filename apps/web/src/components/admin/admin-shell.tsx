"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import type { AdminRole } from "@repo/shared";
import { APP_NAME } from "@repo/shared";
import {
  AlertTriangle,
  Calculator,
  CalendarCog,
  ChevronDown,
  ChevronRight,
  Code2,
  Database,
  ExternalLink,
  FileKey2,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareWarning,
  ScrollText,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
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
import { ThemeToggle } from "@/components/theme-toggle";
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
  type AdminExamCycle,
  type AdminOverviewResponse,
  useAdminExamCycles,
  useAdminOverview,
} from "@/lib/admin-api";
import {
  type AdminSection,
  canAccessSection,
  parseAdminRole,
  ROLE_LABELS,
} from "@/lib/admin-rbac";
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
        <ShieldAlert className="mx-auto h-8 w-8 text-rose-500" />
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
  section: AdminSection;
  icon: typeof LayoutDashboard;
  badgeKey?: "objections" | "quarantine";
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
        section: "overview",
        icon: LayoutDashboard,
      },
    ],
  },
  {
    title: "Live Moderation",
    items: [
      {
        href: "/admin/objections",
        label: "Objections",
        section: "objections",
        icon: MessageSquareWarning,
        badgeKey: "objections",
      },
      {
        href: "/admin/quarantine",
        label: "Quarantine",
        section: "quarantine",
        icon: AlertTriangle,
        badgeKey: "quarantine",
      },
      {
        href: "/admin/candidates",
        label: "Candidate Support",
        section: "candidates",
        icon: Users,
      },
    ],
  },
  {
    title: "Zero-Deploy Engines",
    items: [
      {
        href: "/admin/exam-cycles",
        label: "Exam Cycles",
        section: "exam-cycles",
        icon: CalendarCog,
      },
      {
        href: "/admin/parser",
        label: "Parser Sandbox",
        section: "parser",
        icon: Code2,
      },
      {
        href: "/admin/normalization",
        label: "Normalization",
        section: "normalization",
        icon: Calculator,
      },
      {
        href: "/admin/final-key",
        label: "Final Key Diff",
        section: "final-key",
        icon: FileKey2,
      },
      {
        href: "/admin/data",
        label: "Attendance & Cutoffs",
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
        section: "broadcasts",
        icon: Send,
      },
      {
        href: "/admin/audit",
        label: "Audit Logs",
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
  const badgeCount = (key?: "objections" | "quarantine") => {
    if (!overview || !key) return 0;
    return key === "objections"
      ? overview.counts.objectionsOpenCount
      : overview.counts.quarantinePendingCount;
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-border px-4">
        <Link
          href={`/admin${cycleSuffix}`}
          onClick={onNavigate}
          className="flex items-center gap-2.5"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1E3A8A] text-white shadow-xs dark:bg-blue-600">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <div className="leading-tight">
            <p className="text-xs font-bold tracking-tight text-foreground">
              {APP_NAME}
            </p>
            <p className="text-[10px] font-medium text-muted-foreground">
              Admin Console
            </p>
          </div>
        </Link>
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
            {group.items.map(({ href, label, icon: Icon, badgeKey }) => {
              const active =
                href === "/admin"
                  ? pathname === "/admin"
                  : pathname.startsWith(href);
              const count = badgeCount(badgeKey);
              return (
                <Link
                  key={href}
                  href={`${href}${cycleSuffix}`}
                  onClick={onNavigate}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors",
                    active
                      ? "bg-[#2563EB] text-white shadow-xs dark:bg-blue-600"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white",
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
                          ? "bg-white/20 text-white"
                          : badgeKey === "quarantine"
                            ? "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300"
                            : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
                      )}
                    >
                      {count}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-border px-4 py-3 text-[11px] text-muted-foreground">
        <Link
          href="/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 font-medium hover:text-foreground"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          Open Public Portal
        </Link>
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

  const {
    data: overviewData,
    isLoading: overviewLoading,
    refetch: refetchOverview,
  } = useAdminOverview(selectedCycleId, !isLoginRoute && isAuthenticatedAdmin);

  useEffect(() => {
    if (isLoginRoute || isPending) return;
    if (!sessionData?.user) {
      router.replace("/admin/login");
    }
  }, [isLoginRoute, isPending, router, sessionData?.user]);

  if (isLoginRoute) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
        {children}
      </div>
    );
  }

  if (isPending) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-sm text-muted-foreground dark:bg-slate-950">
        Verifying admin session...
      </div>
    );
  }

  if (!sessionData?.user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-sm text-muted-foreground dark:bg-slate-950">
        Redirecting to admin sign-in...
      </div>
    );
  }

  if (!role) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-slate-950">
        <div className="max-w-md rounded-2xl border border-border bg-surface p-8 text-center shadow-sm">
          <ShieldAlert className="mx-auto h-10 w-10 text-rose-500" />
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
      <div className="flex min-h-screen bg-slate-50 text-foreground dark:bg-slate-950">
        {/* Desktop fixed sidebar */}
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-border bg-white lg:block dark:bg-slate-900">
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
            <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs lg:hidden" />
            <DialogPrimitive.Content
              aria-describedby={undefined}
              className="fixed inset-y-0 left-0 z-50 w-64 border-r border-border bg-white shadow-2xl outline-none lg:hidden dark:bg-slate-900"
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
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border bg-white/95 px-4 backdrop-blur-sm sm:px-6 dark:bg-slate-900/95">
            <div className="flex min-w-0 items-center gap-2.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 w-8 p-0 lg:hidden"
                aria-label="Open navigation menu"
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

            <div className="flex items-center gap-2">
              <Select
                value={selectedCycleId}
                onValueChange={(value) => void setCycleParam(value)}
                disabled={examCycles.length === 0}
              >
                <SelectTrigger
                  id="admin-cycle-select"
                  aria-label="Active exam cycle"
                  className="h-8 w-[150px] text-xs sm:w-[210px]"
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

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setQuickJumpOpen(true)}
                className="h-8 shrink-0 gap-1.5 whitespace-nowrap px-2.5 text-xs text-muted-foreground"
                aria-label="Quick jump and roll-number search"
              >
                <Search className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden md:inline">Quick Jump</span>
                <kbd className="hidden shrink-0 rounded border border-border bg-surface-muted px-1 py-0.5 font-mono text-[10px] xl:inline">
                  Ctrl K
                </kbd>
              </Button>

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

              <ThemeToggle />

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Account menu"
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2 text-xs font-medium transition-colors hover:bg-surface-muted"
                  >
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#1E3A8A] text-[10px] font-bold text-white dark:bg-blue-600">
                      {initials}
                    </span>
                    <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                  </button>
                </DropdownMenuTrigger>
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
                    className="text-rose-600 data-[highlighted]:bg-rose-50 data-[highlighted]:text-rose-700 dark:text-rose-400 dark:data-[highlighted]:bg-rose-950/60"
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
            <div className="mx-auto w-full max-w-[1440px]">{children}</div>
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
        <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-sm text-muted-foreground dark:bg-slate-950">
          Loading admin console...
        </div>
      }
    >
      <AdminShellInner>{children}</AdminShellInner>
    </Suspense>
  );
}
