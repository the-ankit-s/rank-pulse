"use client";

import type { AdminRole } from "@repo/shared";
import {
  AlertTriangle,
  Calculator,
  CalendarCog,
  Code2,
  Database,
  FileKey2,
  LayoutDashboard,
  LogOut,
  MessageSquareWarning,
  ScrollText,
  Send,
  ShieldAlert,
  Users,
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
} from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { type AdminExamCycle, useAdminExamCycles } from "@/lib/admin-api";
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
  setSelectedCycleId: (id: string) => void;
  refetchCycles: () => void;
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

const NAV_ITEMS: {
  href: string;
  label: string;
  section: AdminSection;
  icon: typeof LayoutDashboard;
}[] = [
  {
    href: "/admin",
    label: "Overview",
    section: "overview",
    icon: LayoutDashboard,
  },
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
    href: "/admin/objections",
    label: "Objections",
    section: "objections",
    icon: MessageSquareWarning,
  },
  {
    href: "/admin/quarantine",
    label: "Quarantine",
    section: "quarantine",
    icon: AlertTriangle,
  },
  {
    href: "/admin/candidates",
    label: "Candidates",
    section: "candidates",
    icon: Users,
  },
  {
    href: "/admin/data",
    label: "Attendance & Posts",
    section: "data",
    icon: Database,
  },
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
];

function AdminShellInner({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isLoginRoute = pathname === "/admin/login";
  const { data: sessionData, isPending } = useSession();
  const role = parseAdminRole(sessionData?.user?.role);
  const isAuthenticatedAdmin = Boolean(sessionData?.user && role);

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

  useEffect(() => {
    if (isLoginRoute || isPending) return;
    if (!sessionData?.user) {
      router.replace("/admin/login");
    }
  }, [isLoginRoute, isPending, router, sessionData?.user]);

  const selectedCycleId =
    cycleParam && examCycles.some((c) => c.id === cycleParam)
      ? cycleParam
      : (examCycles[0]?.id ?? "");

  const selectedCycle =
    examCycles.find((c) => c.id === selectedCycleId) ?? null;

  if (isLoginRoute) {
    return <>{children}</>;
  }

  if (isPending) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-16 text-center text-sm text-muted-foreground">
        Verifying admin session...
      </div>
    );
  }

  if (!sessionData?.user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <p className="text-sm text-muted-foreground">
          Redirecting to admin sign-in...
        </p>
      </div>
    );
  }

  if (!role) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <ShieldAlert className="mx-auto h-10 w-10 text-rose-500" />
        <h1 className="mt-3 text-lg font-semibold">Admin Role Required</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Signed in as{" "}
          <span className="font-mono">{sessionData.user.email}</span> without an
          admin role (`SUPER_ADMIN`, `KEY_MODERATOR`, or `SUPPORT`).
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
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) =>
    canAccessSection(role, item.section),
  );

  const cycleSuffix = selectedCycleId
    ? `?cycle=${encodeURIComponent(selectedCycleId)}`
    : "";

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
    setSelectedCycleId: (id) => {
      void setCycleParam(id);
    },
    refetchCycles: () => {
      void refetchCycles();
    },
  };

  return (
    <AdminContext.Provider value={ctxValue}>
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[232px_minmax(0,1fr)]">
        <aside className="space-y-4">
          <div className="rounded-xl border border-border bg-surface p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs font-semibold">
                {sessionData.user.name}
              </span>
              <Badge variant={role === "SUPER_ADMIN" ? "safe" : "info"}>
                {ROLE_LABELS[role]}
              </Badge>
            </div>
            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
              {sessionData.user.email}
            </p>
            <div className="mt-3">
              <label
                htmlFor="admin-cycle-select"
                className="mb-1 block text-[11px] font-medium text-muted-foreground"
              >
                Active Exam Cycle
              </label>
              <Select
                value={selectedCycleId}
                onValueChange={(value) => void setCycleParam(value)}
                disabled={examCycles.length === 0}
              >
                <SelectTrigger id="admin-cycle-select" className="h-8 text-xs">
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
          </div>

          <nav
            aria-label="Admin sections"
            className="flex flex-wrap gap-1 rounded-xl border border-border bg-surface p-2 lg:flex-col"
          >
            {visibleNav.map(({ href, label, icon: Icon }) => {
              const active =
                href === "/admin"
                  ? pathname === "/admin"
                  : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={`${href}${cycleSuffix}`}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors",
                    active
                      ? "bg-accent text-accent-foreground"
                      : "text-muted-foreground hover:bg-surface-muted hover:text-foreground",
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{label}</span>
                </Link>
              );
            })}

            <button
              type="button"
              onClick={async () => {
                await signOut();
                toast.success("Signed out");
                router.replace("/admin/login");
              }}
              className="mt-1 inline-flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-muted hover:text-rose-600 lg:mt-2 lg:border-t lg:border-border lg:pt-3"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" />
              Sign out
            </button>
          </nav>
        </aside>

        <div className="min-w-0 space-y-5">{children}</div>
      </div>
    </AdminContext.Provider>
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-16 text-center text-sm text-muted-foreground">
          Loading admin console...
        </div>
      }
    >
      <AdminShellInner>{children}</AdminShellInner>
    </Suspense>
  );
}
