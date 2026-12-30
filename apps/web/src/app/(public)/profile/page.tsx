"use client";

import { ADMIN_ROLES } from "@repo/shared";
import { useQueryClient } from "@tanstack/react-query";
import {
  ClipboardList,
  FileCheck2,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { Suspense, useEffect, useMemo, useState } from "react";
import { ClaimScorecardDialog } from "@/components/auth/claim-scorecard-dialog";
import { ProfileHero } from "@/components/profile/profile-hero";
import { ProfileRequestsTab } from "@/components/profile/profile-requests-tab";
import { ProfileScorecardsTab } from "@/components/profile/profile-scorecards-tab";
import { ProfileSecurityTab } from "@/components/profile/profile-security-tab";
import { BackLink } from "@/components/ui/back-link";
import { Button } from "@/components/ui/button";
import {
  accountApi,
  useMeChangeRequests,
  useMeProfile,
  useMeSubmissions,
} from "@/lib/account-api";
import { signOut, useSession } from "@/lib/auth-client";
import { clearLocalScorecardPointers } from "@/lib/local-scorecard-storage";
import { usePublicExamCycles } from "@/lib/public-api";
import { cn } from "@/lib/utils";

const PROFILE_TABS = ["exams", "requests", "account"] as const;
type ProfileTab = (typeof PROFILE_TABS)[number];

interface LocalUnclaimedEntry {
  cycleId: string;
  cycleName: string;
  submissionId: string;
  rollNumber?: string;
}

function ProfileSkeleton() {
  return (
    <main className="mx-auto max-w-5xl space-y-5 px-3 py-6 sm:px-6">
      <div className="h-7 w-20 animate-pulse rounded-full bg-surface-muted" />
      <div className="h-[88px] animate-pulse rounded-2xl bg-surface-muted" />
      <div className="h-10 w-72 animate-pulse rounded-xl bg-surface-muted" />
      <div className="grid gap-3.5 lg:grid-cols-12">
        <div className="h-52 animate-pulse rounded-2xl bg-surface-muted lg:col-span-7" />
        <div className="grid gap-3.5 lg:col-span-5">
          <div className="h-24 animate-pulse rounded-2xl bg-surface-muted" />
          <div className="h-24 animate-pulse rounded-2xl bg-surface-muted" />
        </div>
      </div>
    </main>
  );
}

function ProfileContent() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: sessionData, isPending: sessionLoading } = useSession();
  const signedIn = Boolean(sessionData?.user);

  const [rawTab, setRawTab] = useQueryState(
    "tab",
    parseAsStringLiteral([
      "exams",
      "requests",
      "account",
      "scorecards",
      "claim",
      "security",
    ] as const).withDefault("exams"),
  );

  // Normalize legacy tab query params and auto-open inline Claim modal for ?tab=claim / #claim.
  const [claimOpen, setClaimOpen] = useState(false);
  const [claimTarget, setClaimTarget] = useState<LocalUnclaimedEntry | null>(
    null,
  );
  const [localUnclaimed, setLocalUnclaimed] = useState<LocalUnclaimedEntry[]>(
    [],
  );

  useEffect(() => {
    if (
      rawTab === "claim" ||
      (typeof window !== "undefined" && window.location.hash === "#claim")
    ) {
      setClaimTarget(null);
      setClaimOpen(true);
      void setRawTab("exams", { shallow: true });
    } else if (rawTab === "scorecards") {
      void setRawTab("exams", { shallow: true });
    } else if (rawTab === "security") {
      void setRawTab("account", { shallow: true });
    }
  }, [rawTab, setRawTab]);

  const tab: ProfileTab =
    rawTab === "requests"
      ? "requests"
      : rawTab === "account" || rawTab === "security"
        ? "account"
        : "exams";

  useEffect(() => {
    if (!sessionLoading && !signedIn) {
      router.replace("/login?next=/profile");
    }
  }, [sessionLoading, signedIn, router]);

  const profileQuery = useMeProfile(signedIn);
  const submissionsQuery = useMeSubmissions(signedIn);
  const requestsQuery = useMeChangeRequests(signedIn);
  const cyclesQuery = usePublicExamCycles();

  const submissions = submissionsQuery.data?.submissions ?? [];
  const requests = requestsQuery.data?.requests ?? [];
  const examCycles = cyclesQuery.data?.examCycles ?? [];

  const pendingCount = useMemo(
    () => requests.filter((r) => r.status === "PENDING").length,
    [requests],
  );

  // Check if this browser has any genuinely unclaimed scorecards for exams the user doesn't already own.
  useEffect(() => {
    if (!signedIn || examCycles.length === 0) return;
    let cancelled = false;
    const ownedIds = new Set(submissions.map((s) => s.id));
    const ownedCycles = new Set(
      submissions
        .filter((s) => s.isVerified && !s.isQuarantined)
        .map((s) => s.examCycleId),
    );
    const candidates: LocalUnclaimedEntry[] = [];
    try {
      for (const ec of examCycles) {
        if (ownedCycles.has(ec.id)) continue;
        const raw = window.localStorage.getItem(`rm-last-result:${ec.id}`);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as {
          submissionId?: string;
          rollNumber?: string;
        };
        if (parsed?.submissionId && !ownedIds.has(parsed.submissionId)) {
          candidates.push({
            cycleId: ec.id,
            cycleName: ec.name,
            submissionId: parsed.submissionId,
            rollNumber: parsed.rollNumber,
          });
        }
      }
    } catch {
      // Ignore storage access issues.
    }

    if (candidates.length === 0) {
      setLocalUnclaimed([]);
      return;
    }

    void accountApi
      .checkLocalUnclaimed(candidates.map((c) => c.submissionId))
      .then((res) => {
        if (cancelled) return;
        const allowed = new Set(res.unclaimedIds);
        setLocalUnclaimed(
          candidates.filter((c) => allowed.has(c.submissionId)),
        );
      })
      .catch(() => {
        if (!cancelled) setLocalUnclaimed([]);
      });

    return () => {
      cancelled = true;
    };
  }, [signedIn, examCycles, submissions]);

  const dismissLocal = (entry: LocalUnclaimedEntry) => {
    try {
      window.localStorage.removeItem(`rm-last-result:${entry.cycleId}`);
      window.localStorage.removeItem(`rm-last-share-token:${entry.cycleId}`);
    } catch {
      // Ignore storage errors.
    }
    setLocalUnclaimed((prev) =>
      prev.filter((item) => item.submissionId !== entry.submissionId),
    );
  };

  if (sessionLoading || !signedIn) {
    return <ProfileSkeleton />;
  }

  const profile = profileQuery.data;
  const userRole = profile?.role ?? sessionData?.user?.role ?? "USER";
  const isAdmin = (ADMIN_ROLES as readonly string[]).includes(userRole);

  const handleSignOut = async () => {
    await signOut();
    clearLocalScorecardPointers();
    await queryClient.clear();
    router.replace("/");
  };

  const tabItems: Array<{
    key: ProfileTab;
    label: string;
    icon: typeof FileCheck2;
    badge?: number;
    pending?: boolean;
  }> = [
    {
      key: "exams",
      label: "My Exams",
      icon: FileCheck2,
      badge: submissions.length > 0 ? submissions.length : undefined,
    },
    {
      key: "requests",
      label: "Requests",
      icon: ClipboardList,
      badge: pendingCount > 0 ? pendingCount : undefined,
      pending: pendingCount > 0,
    },
    { key: "account", label: "Account", icon: ShieldCheck },
  ];

  const firstUnclaimed = localUnclaimed[0] ?? null;

  return (
    <MotionConfig reducedMotion="user">
      <main className="mx-auto max-w-5xl space-y-4 px-3 py-5 sm:space-y-5 sm:px-6 sm:py-6">
        <div className="flex items-center justify-between">
          <BackLink href="/">Home</BackLink>
        </div>

        <ProfileHero
          profile={profile}
          fallbackName={sessionData?.user?.name}
          fallbackEmail={sessionData?.user?.email}
          fallbackImage={sessionData?.user?.image}
          isAdmin={isAdmin}
          onOpenClaim={() => {
            setClaimTarget(null);
            setClaimOpen(true);
          }}
          onSignOut={handleSignOut}
        />

        {/* Quiet Unclaimed Browser Prompt (My Exams tab only, and only for unowned exam cycles) */}
        <AnimatePresence initial={false}>
          {tab === "exams" && firstUnclaimed && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-accent-border bg-accent-soft/50 px-4 py-2.5 text-xs"
            >
              <div className="flex min-w-0 items-center gap-2 text-accent-text">
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  Unclaimed sheet found on this browser:{" "}
                  <strong className="font-semibold">
                    {firstUnclaimed.cycleName}
                  </strong>
                  {firstUnclaimed.rollNumber
                    ? ` · Roll ${firstUnclaimed.rollNumber}`
                    : ""}
                  {localUnclaimed.length > 1
                    ? ` (+${localUnclaimed.length - 1} more)`
                    : ""}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  className="h-7 px-3 text-[11px]"
                  onClick={() => {
                    setClaimTarget(firstUnclaimed);
                    setClaimOpen(true);
                  }}
                >
                  Claim
                </Button>
                <button
                  type="button"
                  aria-label="Dismiss unclaimed reminder"
                  onClick={() => dismissLocal(firstUnclaimed)}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-accent-text/70 transition-colors hover:bg-surface/60 hover:text-accent-text"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Crisp Segmented Tabs: muted track + elevated white active pill */}
        <div
          role="tablist"
          aria-label="Profile sections"
          className="inline-flex w-full items-center gap-1 rounded-xl border border-border/70 bg-surface-muted/85 p-1 sm:w-auto"
        >
          {tabItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => void setRawTab(item.key, { shallow: true })}
                className={cn(
                  "relative flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors sm:flex-none sm:px-4",
                  active
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {active && (
                  <motion.span
                    layoutId="profile-tab-pill"
                    transition={{ type: "spring", stiffness: 460, damping: 34 }}
                    className="absolute inset-0 rounded-lg bg-surface shadow-xs ring-1 ring-border/60"
                  />
                )}
                <Icon
                  className={cn(
                    "relative z-10 h-3.5 w-3.5 shrink-0",
                    active ? "text-accent" : "text-muted-foreground",
                  )}
                />
                <span className="relative z-10">{item.label}</span>
                {item.badge !== undefined && (
                  <span
                    className={cn(
                      "relative z-10 inline-flex rounded-full px-1.5 py-0.5 font-mono text-[10px] leading-none font-bold tabular-nums",
                      item.pending
                        ? "bg-warning text-on-solid"
                        : active
                          ? "bg-surface-muted text-foreground"
                          : "bg-surface/75 text-muted-foreground",
                    )}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Active Panel */}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          >
            {tab === "exams" && (
              <ProfileScorecardsTab
                submissions={submissions}
                loading={submissionsQuery.isLoading}
                onOpenClaim={() => {
                  setClaimTarget(null);
                  setClaimOpen(true);
                }}
              />
            )}
            {tab === "requests" && (
              <ProfileRequestsTab
                requests={requests}
                loading={requestsQuery.isLoading}
                onGoToExams={() => void setRawTab("exams", { shallow: true })}
              />
            )}
            {tab === "account" && (
              <ProfileSecurityTab profile={profile} onSignOut={handleSignOut} />
            )}
          </motion.div>
        </AnimatePresence>

        <ClaimScorecardDialog
          open={claimOpen}
          onOpenChange={(open) => {
            setClaimOpen(open);
            if (!open) setClaimTarget(null);
          }}
          examCycleId={claimTarget?.cycleId}
          examName={claimTarget?.cycleName}
          rollNumber={claimTarget?.rollNumber}
          lockExamCycle={Boolean(claimTarget?.cycleId)}
          onClaimed={() => {
            setClaimOpen(false);
            setClaimTarget(null);
            void setRawTab("exams", { shallow: true });
          }}
        />
      </main>
    </MotionConfig>
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<ProfileSkeleton />}>
      <ProfileContent />
    </Suspense>
  );
}
