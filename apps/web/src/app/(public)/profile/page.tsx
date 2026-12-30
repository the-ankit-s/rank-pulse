"use client";

import { ADMIN_ROLES } from "@repo/shared";
import { useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ClipboardCopy,
  Download,
  ExternalLink,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  Monitor,
  Shield,
  ShieldAlert,
  User,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BackLink } from "@/components/ui/back-link";
import {
  accountApi,
  useClaimSubmissionMutation,
  useMeChangeRequests,
  useMeProfile,
  useMeSubmissions,
} from "@/lib/account-api";
import { authClient, signOut, useSession } from "@/lib/auth-client";
import { extractApiError } from "@/lib/http";
import { usePublicExamCycles } from "@/lib/public-api";
import { cn } from "@/lib/utils";

interface SessionItem {
  id: string;
  userAgent?: string | null;
  ipAddress?: string | null;
  createdAt?: string | Date;
  expiresAt?: string | Date;
}

export default function ProfilePage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: sessionData, isPending: sessionLoading } = useSession();
  const signedIn = Boolean(sessionData?.user);

  const profileQuery = useMeProfile(signedIn);
  const submissionsQuery = useMeSubmissions(signedIn);
  const requestsQuery = useMeChangeRequests(signedIn);
  const cyclesQuery = usePublicExamCycles();
  const claimMutation = useClaimSubmissionMutation();

  const [displayName, setDisplayName] = useState("");
  const [savingName, setSavingName] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [changingPw, setChangingPw] = useState(false);

  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [sessionsLoaded, setSessionsLoaded] = useState(false);
  const [revokingOther, setRevokingOther] = useState(false);

  const [claimMode, setClaimMode] = useState<"url" | "roll_dob" | "passcode">(
    "url",
  );
  const [claimUrl, setClaimUrl] = useState("");
  const [claimCycleId, setClaimCycleId] = useState("");
  const [claimRoll, setClaimRoll] = useState("");
  const [claimDob, setClaimDob] = useState("");
  const [claimSubId, setClaimSubId] = useState("");
  const [claimPasscode, setClaimPasscode] = useState("");

  useEffect(() => {
    if (!sessionLoading && !signedIn) {
      router.replace("/login?next=/profile");
    }
  }, [sessionLoading, signedIn, router]);

  useEffect(() => {
    if (profileQuery.data?.name) {
      setDisplayName(profileQuery.data.name);
    }
  }, [profileQuery.data?.name]);

  useEffect(() => {
    const first = cyclesQuery.data?.examCycles?.[0];
    if (first && !claimCycleId) {
      setClaimCycleId(first.id);
    }
  }, [cyclesQuery.data?.examCycles, claimCycleId]);

  useEffect(() => {
    if (!signedIn || sessionsLoaded) return;
    setSessionsLoaded(true);
    authClient
      .listSessions()
      .then((res) => {
        if (Array.isArray(res?.data)) {
          setSessions(res.data as SessionItem[]);
        }
      })
      .catch(() => {
        setSessions([]);
      });
  }, [signedIn, sessionsLoaded]);

  if (sessionLoading || !signedIn) {
    return (
      <main className="mx-auto flex max-w-5xl items-center justify-center gap-2 px-4 py-20 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading your profile...
      </main>
    );
  }

  const profile = profileQuery.data;
  const userRole = profile?.role ?? sessionData?.user?.role ?? "USER";
  const isAdmin = (ADMIN_ROLES as readonly string[]).includes(userRole);
  const submissions = submissionsQuery.data?.submissions ?? [];
  const requests = requestsQuery.data?.requests ?? [];

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = displayName.trim();
    if (!trimmed) return;
    setSavingName(true);
    try {
      const res = await authClient.updateUser({ name: trimmed });
      if (res?.error) {
        toast.error(res.error.message || "Could not update name.");
        return;
      }
      toast.success("Display name updated");
      await queryClient.invalidateQueries({ queryKey: ["me", "profile"] });
    } catch {
      toast.error("Could not update name.");
    } finally {
      setSavingName(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error("New password must be at least 8 characters.");
      return;
    }
    setChangingPw(true);
    try {
      const res = await authClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: false,
      });
      if (res?.error) {
        toast.error(res.error.message || "Could not change password.");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      toast.success("Password updated successfully");
    } catch {
      toast.error("Could not change password.");
    } finally {
      setChangingPw(false);
    }
  };

  const handleRevokeOthers = async () => {
    setRevokingOther(true);
    try {
      const res = await authClient.revokeOtherSessions();
      if (res?.error) {
        toast.error(res.error.message || "Could not revoke other sessions.");
        return;
      }
      toast.success("Signed out of all other devices.");
      const refreshed = await authClient.listSessions();
      if (Array.isArray(refreshed?.data)) {
        setSessions(refreshed.data as SessionItem[]);
      }
    } finally {
      setRevokingOther(false);
    }
  };

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (claimMode === "url") {
        if (!claimUrl.trim()) return;
        const res = await claimMutation.mutateAsync({
          sourceUrl: claimUrl.trim(),
        });
        toast.success(
          res.alreadyOwned
            ? "Already linked to your account."
            : "Scorecard claimed and saved to your profile!",
        );
        setClaimUrl("");
      } else if (claimMode === "roll_dob") {
        if (!claimCycleId || !claimRoll.trim() || !claimDob) return;
        const res = await claimMutation.mutateAsync({
          examCycleId: claimCycleId,
          rollNumber: claimRoll.trim(),
          dob: claimDob,
        });
        toast.success(
          res.alreadyOwned
            ? "Already linked to your account."
            : "Scorecard claimed and saved to your profile!",
        );
        setClaimRoll("");
        setClaimDob("");
      } else {
        if (!claimSubId.trim() || !claimPasscode) return;
        const res = await claimMutation.mutateAsync({
          submissionId: claimSubId.trim(),
          password: claimPasscode,
        });
        toast.success(
          res.alreadyOwned
            ? "Already linked to your account."
            : "Scorecard claimed and saved to your profile!",
        );
        setClaimSubId("");
        setClaimPasscode("");
      }
    } catch (err) {
      toast.error(extractApiError(err).message);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    await queryClient.clear();
    router.replace("/");
  };

  const copyShareUrl = async (token: string) => {
    const full = `${window.location.origin}/s/${token}`;
    try {
      await navigator.clipboard.writeText(full);
      toast.success("Privacy-safe share link copied!");
    } catch {
      toast.error("Could not copy link.");
    }
  };

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-3 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <BackLink href="/">Home</BackLink>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <a href={accountApi.getExportUrl()} download>
              <Download className="h-3.5 w-3.5" />
              Export My Data
            </a>
          </Button>
          {isAdmin && (
            <Button variant="outline" size="sm" asChild>
              <Link href="/admin">
                <Shield className="h-3.5 w-3.5" />
                Admin Console
              </Link>
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={handleSignOut}>
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </Button>
        </div>
      </div>

      {/* Hero summary */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent-text">
              <User className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-lg font-extrabold tracking-tight text-foreground sm:text-xl">
                  {profile?.name ?? sessionData?.user?.name}
                </h1>
                <Badge variant="neutral" className="text-[11px]">
                  {isAdmin ? userRole : "Student"}
                </Badge>
              </div>
              <p className="truncate text-xs text-muted-foreground">
                {profile?.email ?? sessionData?.user?.email}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <div className="rounded-xl border border-border bg-surface-muted/50 px-3 py-2 text-center">
              <div className="text-base font-extrabold text-foreground">
                {profile?.stats.submissionsCount ?? 0}
              </div>
              <div className="text-[11px] text-muted-foreground">
                Scorecards
              </div>
            </div>
            <div className="rounded-xl border border-border bg-surface-muted/50 px-3 py-2 text-center">
              <div className="text-base font-extrabold text-success-text">
                {profile?.stats.verifiedCount ?? 0}
              </div>
              <div className="text-[11px] text-muted-foreground">Verified</div>
            </div>
            <div className="rounded-xl border border-border bg-surface-muted/50 px-3 py-2 text-center">
              <div className="text-base font-extrabold text-accent-text">
                {profile?.stats.pendingChangesCount ?? 0}
              </div>
              <div className="text-[11px] text-muted-foreground">Pending</div>
            </div>
          </div>
        </div>
      </section>

      {/* My Scorecards */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-foreground">
              My Scorecards
            </h2>
            <p className="text-xs text-muted-foreground">
              All response sheets saved to your account across exams and
              devices.
            </p>
          </div>
          <Button variant="outline" size="sm" asChild>
            <Link href="/">Check Another Exam</Link>
          </Button>
        </div>

        {submissionsQuery.isLoading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading scorecards...
          </div>
        ) : submissions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-surface-muted/30 px-4 py-8 text-center text-xs text-muted-foreground">
            No scorecards saved yet. Submit an official exam link while signed
            in, or claim an existing scorecard below.
          </div>
        ) : (
          <div className="space-y-3">
            {submissions.map((s) => (
              <div
                key={s.id}
                className="flex flex-col gap-3 rounded-xl border border-border bg-surface-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/scorecard/${s.id}`}
                      className="truncate text-sm font-bold text-foreground hover:text-accent-text hover:underline"
                    >
                      {s.examCycleName}
                    </Link>
                    {s.isQuarantined ? (
                      <Badge variant="reach">Quarantined</Badge>
                    ) : s.isPartial ? (
                      <Badge variant="warning">Loading Parts</Badge>
                    ) : s.isVerified ? (
                      <Badge variant="safe">Verified</Badge>
                    ) : (
                      <Badge variant="neutral">Unverified</Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {s.candidateName} · Roll {s.rollNumber} ·{" "}
                    {s.verticalCategory} · {s.shiftKey.replace("|", " ")}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-0.5 text-xs">
                    <span className="font-semibold text-foreground">
                      Raw:{" "}
                      {s.rawScore
                        ? Number(s.rawScore).toFixed(2).replace(/\.00$/, "")
                        : "—"}
                    </span>
                    {s.normalizedScore && (
                      <span className="font-semibold text-accent-text">
                        Norm: {Number(s.normalizedScore).toFixed(2)}
                      </span>
                    )}
                    {s.overallRank && (
                      <span className="text-muted-foreground">
                        Overall #{s.overallRank}/{s.overallTotal}
                      </span>
                    )}
                    {s.shiftRank && (
                      <span className="text-muted-foreground">
                        Shift #{s.shiftRank}/{s.shiftTotal}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                  {s.shareToken && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => copyShareUrl(s.shareToken as string)}
                    >
                      <ClipboardCopy className="h-3.5 w-3.5" />
                      Share Link
                    </Button>
                  )}
                  <Button size="sm" asChild>
                    <Link href={`/scorecard/${s.id}`}>
                      Open
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Claim Existing Pre-Login Scorecard */}
      <section
        id="claim"
        className="rounded-2xl border border-border bg-surface p-5 shadow-xs sm:p-6"
      >
        <div className="mb-4 flex items-start gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-text">
            <Link2 className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-bold text-foreground">
              Claim an Existing Scorecard
            </h2>
            <p className="text-xs text-muted-foreground">
              Submitted a scorecard earlier as a guest? Link it to your account
              to unlock final key updates and profile edits across devices.
            </p>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap gap-1.5">
          {[
            { id: "url" as const, label: "Official Link (Recommended)" },
            { id: "roll_dob" as const, label: "Roll No. + DOB (No Passcode)" },
            { id: "passcode" as const, label: "Scorecard ID + Passcode" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setClaimMode(tab.id)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                claimMode === tab.id
                  ? "border-accent-border bg-accent-soft text-accent-text"
                  : "border-border bg-surface-muted/40 text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleClaim} className="space-y-3">
          {claimMode === "url" && (
            <div className="space-y-1">
              <Label htmlFor="claim-url" className="text-xs">
                Exact Official Response-Sheet URL
              </Label>
              <Input
                id="claim-url"
                type="url"
                required
                placeholder="https://sscexams.cbexams.com/.../ViewCandResponse.aspx?enckey=..."
                value={claimUrl}
                onChange={(e) => setClaimUrl(e.target.value)}
              />
            </div>
          )}

          {claimMode === "roll_dob" && (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="claim-cycle" className="text-xs">
                  Exam
                </Label>
                <select
                  id="claim-cycle"
                  className="flex h-9 w-full rounded-md border border-border bg-surface px-3 text-xs text-foreground"
                  value={claimCycleId}
                  onChange={(e) => setClaimCycleId(e.target.value)}
                >
                  {(cyclesQuery.data?.examCycles ?? []).map((ec) => (
                    <option key={ec.id} value={ec.id}>
                      {ec.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="claim-roll" className="text-xs">
                  Roll Number
                </Label>
                <Input
                  id="claim-roll"
                  required
                  placeholder="e.g. 226130049110"
                  value={claimRoll}
                  onChange={(e) => setClaimRoll(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="claim-dob" className="text-xs">
                  Date of Birth
                </Label>
                <Input
                  id="claim-dob"
                  type="date"
                  required
                  value={claimDob}
                  onChange={(e) => setClaimDob(e.target.value)}
                />
              </div>
            </div>
          )}

          {claimMode === "passcode" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="claim-sub-id" className="text-xs">
                  Scorecard ID (UUID)
                </Label>
                <Input
                  id="claim-sub-id"
                  required
                  placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                  value={claimSubId}
                  onChange={(e) => setClaimSubId(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="claim-passcode" className="text-xs">
                  Legacy Scorecard Passcode
                </Label>
                <Input
                  id="claim-passcode"
                  type="password"
                  required
                  placeholder="Passcode set during submission"
                  value={claimPasscode}
                  onChange={(e) => setClaimPasscode(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={claimMutation.isPending}>
              {claimMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              Claim Scorecard
            </Button>
          </div>
        </form>
      </section>

      {/* Change Request History */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs sm:p-6">
        <h2 className="mb-1 text-base font-bold text-foreground">
          Profile Change Requests
        </h2>
        <p className="mb-4 text-xs text-muted-foreground">
          History of category, gender, region, and language corrections on your
          scorecards.
        </p>

        {requests.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No profile change requests yet.
          </p>
        ) : (
          <div className="space-y-2.5">
            {requests.map((r) => (
              <div
                key={r.id}
                className="flex flex-col gap-1.5 rounded-xl border border-border bg-surface-muted/30 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-0.5">
                  <div className="font-semibold text-foreground">
                    {r.examCycleName} · Roll {r.rollNumber}
                  </div>
                  <div className="text-muted-foreground">
                    {r.currentDetails.verticalCategory} →{" "}
                    {r.requestedDetails.verticalCategory} ·{" "}
                    {r.requestedDetails.regionCode ?? "—"} ·{" "}
                    {r.requestedDetails.paperLanguage}
                  </div>
                  {r.resolutionNote && (
                    <div className="text-muted-foreground">
                      Note: {r.resolutionNote}
                    </div>
                  )}
                </div>
                <Badge
                  variant={
                    r.status === "APPROVED" || r.status === "AUTO_APPROVED"
                      ? "safe"
                      : r.status === "REJECTED"
                        ? "reach"
                        : "warning"
                  }
                  className="w-fit shrink-0"
                >
                  {r.status}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Account Settings & Active Sessions */}
      <div className="grid gap-4 md:grid-cols-2">
        <section className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-xs">
          <h2 className="text-base font-bold text-foreground">
            Account Settings
          </h2>
          <form onSubmit={handleSaveName} className="space-y-2">
            <Label htmlFor="profile-name" className="text-xs">
              Display Name
            </Label>
            <div className="flex gap-2">
              <Input
                id="profile-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
              <Button type="submit" size="sm" disabled={savingName}>
                {savingName && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save
              </Button>
            </div>
          </form>

          <form
            onSubmit={handleChangePassword}
            className="space-y-2 border-t border-border pt-4"
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <KeyRound className="h-3.5 w-3.5 text-muted-foreground" />
              Change Password
            </div>
            <Input
              type="password"
              placeholder="Current password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
            <Input
              type="password"
              placeholder="New password (min 8 chars)"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <Button
              type="submit"
              size="sm"
              variant="outline"
              disabled={changingPw}
            >
              {changingPw && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Update Password
            </Button>
          </form>
        </section>

        <section className="space-y-3 rounded-2xl border border-border bg-surface p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-foreground">
              Active Sessions
            </h2>
            {sessions.length > 1 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={revokingOther}
                onClick={handleRevokeOthers}
              >
                {revokingOther && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                Revoke Others
              </Button>
            )}
          </div>
          {sessions.length === 0 ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <ShieldAlert className="h-4 w-4" />
              Current session active on this browser.
            </div>
          ) : (
            <div className="space-y-2">
              {sessions.slice(0, 6).map((sess) => (
                <div
                  key={sess.id}
                  className="flex items-center gap-2.5 rounded-lg border border-border bg-surface-muted/30 px-3 py-2 text-xs"
                >
                  <Monitor className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-foreground">
                      {sess.userAgent || "Browser session"}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {sess.ipAddress || "Active"}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
