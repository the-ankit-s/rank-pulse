"use client";

import type { MeProfileDto } from "@repo/shared";
import { useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import {
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  Monitor,
  Smartphone,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { accountApi } from "@/lib/account-api";
import { authClient, useSession } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

interface SessionItem {
  id: string;
  userAgent?: string | null;
  ipAddress?: string | null;
  createdAt?: string | Date;
}

function summarizeDevice(ua: string | null | undefined): {
  label: string;
  isMobile: boolean;
} {
  if (!ua) return { label: "Browser session", isMobile: false };
  const isMobile = /android|iphone|ipad|mobile/i.test(ua);
  const browser = /edg/i.test(ua)
    ? "Edge"
    : /chrome|crios/i.test(ua)
      ? "Chrome"
      : /firefox|fxios/i.test(ua)
        ? "Firefox"
        : /safari/i.test(ua)
          ? "Safari"
          : "Browser";
  const os = /windows/i.test(ua)
    ? "Windows"
    : /mac os|macintosh/i.test(ua)
      ? "macOS"
      : /android/i.test(ua)
        ? "Android"
        : /iphone|ipad|ios/i.test(ua)
          ? "iOS"
          : /linux/i.test(ua)
            ? "Linux"
            : "";
  return { label: os ? `${browser} · ${os}` : browser, isMobile };
}

function formatSessionAge(val: string | Date | undefined): string {
  if (!val) return "";
  try {
    return formatDistanceToNow(new Date(val), { addSuffix: true });
  } catch {
    return "";
  }
}

function SettingsRow({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="grid gap-3 py-6 first:pt-1 lg:grid-cols-12 lg:gap-8">
      <div className="space-y-0.5 lg:col-span-4">
        <h2 className="text-sm font-bold text-foreground">{title}</h2>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {description}
        </p>
      </div>
      <div className="lg:col-span-8">{children}</div>
    </section>
  );
}

export function ProfileSecurityTab({
  profile,
  onSignOut,
}: {
  profile: MeProfileDto | undefined;
  onSignOut?: () => void;
}) {
  const queryClient = useQueryClient();
  const { data: activeSessionData } = useSession();
  const currentSessionId = activeSessionData?.session?.id ?? null;

  const [displayName, setDisplayName] = useState(profile?.name ?? "");
  const [savingName, setSavingName] = useState(false);

  const [pwOpen, setPwOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [changingPw, setChangingPw] = useState(false);

  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [revokingOther, setRevokingOther] = useState(false);

  useEffect(() => {
    if (profile?.name) setDisplayName(profile.name);
  }, [profile?.name]);

  useEffect(() => {
    authClient
      .listSessions()
      .then((res) => {
        if (Array.isArray(res?.data)) {
          setSessions(res.data as SessionItem[]);
        }
      })
      .catch(() => setSessions([]));
  }, []);

  const hasGoogle = Boolean(profile?.providers.includes("google"));
  const hasPassword = Boolean(profile?.hasPasswordAccount);
  const nameUnchanged =
    displayName.trim().length === 0 ||
    displayName.trim() === (profile?.name ?? "").trim();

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
      toast.success("Name updated");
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
      setPwOpen(false);
      toast.success("Password updated");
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
      toast.success("Signed out of other devices");
      const refreshed = await authClient.listSessions();
      if (Array.isArray(refreshed?.data)) {
        setSessions(refreshed.data as SessionItem[]);
      }
    } finally {
      setRevokingOther(false);
    }
  };

  return (
    <div className="divide-y divide-border/80">
      {/* 1. Profile */}
      <SettingsRow
        title="Profile"
        description="Your display name and verified contact email used across RankPulse."
      >
        <div className="divide-y divide-border rounded-2xl border border-border bg-surface shadow-xs">
          <form
            onSubmit={handleSaveName}
            className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
          >
            <Label htmlFor="profile-name" className="text-xs font-semibold">
              Display Name
            </Label>
            <div className="flex flex-1 gap-2 sm:max-w-sm">
              <Input
                id="profile-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="h-9 text-xs"
              />
              <Button
                type="submit"
                size="sm"
                variant={nameUnchanged ? "outline" : "default"}
                disabled={savingName || nameUnchanged}
              >
                {savingName && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save
              </Button>
            </div>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2 p-4 text-xs sm:px-5">
            <span className="font-semibold text-foreground">Email</span>
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">
                {profile?.email ?? "—"}
              </span>
              {profile?.emailVerified && (
                <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-[10.5px] font-semibold text-success-foreground">
                  <CheckCircle2 className="h-3 w-3" />
                  Verified
                </span>
              )}
            </div>
          </div>
        </div>
      </SettingsRow>

      {/* 2. Sign-In & Security */}
      <SettingsRow
        title="Sign-In & Security"
        description="Connected login providers and password protection for your account."
      >
        <div className="divide-y divide-border rounded-2xl border border-border bg-surface shadow-xs">
          <div className="flex items-center justify-between gap-3 p-4 text-xs sm:px-5">
            <div>
              <p className="font-semibold text-foreground">Google Sign-In</p>
              <p className="text-[11px] text-muted-foreground">
                1-click OAuth authentication
              </p>
            </div>
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                hasGoogle
                  ? "bg-success-soft text-success-foreground"
                  : "bg-surface-muted text-muted-foreground",
              )}
            >
              {hasGoogle ? "Connected" : "Not linked"}
            </span>
          </div>

          <div className="space-y-3 p-4 text-xs sm:px-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-foreground">Password</p>
                <p className="text-[11px] text-muted-foreground">
                  {hasPassword
                    ? "Email & password login enabled"
                    : "Managed securely by Google"}
                </p>
              </div>
              {hasPassword ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setPwOpen((v) => !v)}
                >
                  {pwOpen ? "Cancel" : "Change"}
                </Button>
              ) : (
                <span className="text-[11px] text-muted-foreground">
                  Google OAuth
                </span>
              )}
            </div>

            {hasPassword && pwOpen && (
              <form
                onSubmit={handleChangePassword}
                className="space-y-2.5 rounded-xl bg-surface-muted/45 p-3.5"
              >
                <div className="relative">
                  <Input
                    type={showCurrentPw ? "text" : "password"}
                    placeholder="Current password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="h-9 bg-surface pr-9 text-xs"
                  />
                  <button
                    type="button"
                    aria-label={
                      showCurrentPw
                        ? "Hide current password"
                        : "Show current password"
                    }
                    onClick={() => setShowCurrentPw((v) => !v)}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showCurrentPw ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
                <div className="relative">
                  <Input
                    type={showNewPw ? "text" : "password"}
                    placeholder="New password (min 8 chars)"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="h-9 bg-surface pr-9 text-xs"
                  />
                  <button
                    type="button"
                    aria-label={
                      showNewPw ? "Hide new password" : "Show new password"
                    }
                    onClick={() => setShowNewPw((v) => !v)}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showNewPw ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      "text-[11px]",
                      newPassword.length >= 8
                        ? "text-success-foreground"
                        : "text-muted-foreground",
                    )}
                  >
                    Minimum 8 characters
                  </span>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={
                      changingPw || !currentPassword || newPassword.length < 8
                    }
                  >
                    {changingPw && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    Update Password
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      </SettingsRow>

      {/* 3. Active Devices */}
      <SettingsRow
        title="Active Devices"
        description="Browsers and phones currently signed in to your account."
      >
        <div className="space-y-2.5">
          <div className="divide-y divide-border rounded-2xl border border-border bg-surface shadow-xs">
            {sessions.length === 0 ? (
              <div className="p-4 text-xs text-muted-foreground sm:px-5">
                Active on this browser.
              </div>
            ) : (
              sessions.slice(0, 6).map((sess) => {
                const info = summarizeDevice(sess.userAgent);
                const DeviceIcon = info.isMobile ? Smartphone : Monitor;
                const isCurrent = Boolean(
                  currentSessionId && sess.id === currentSessionId,
                );
                const age = formatSessionAge(sess.createdAt);
                return (
                  <div
                    key={sess.id}
                    className="flex items-center gap-3 p-4 text-xs sm:px-5"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-muted-foreground">
                      <DeviceIcon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-semibold text-foreground">
                          {info.label}
                        </span>
                        {isCurrent && (
                          <span className="shrink-0 rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-semibold text-success-foreground">
                            This device
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        {sess.ipAddress || "Active session"}
                        {age ? ` · ${age}` : ""}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          {sessions.length > 1 && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={revokingOther}
                onClick={() => void handleRevokeOthers()}
                className="text-xs font-semibold text-accent-text hover:underline disabled:opacity-50"
              >
                {revokingOther ? "Signing out..." : "Sign out other devices"}
              </button>
            </div>
          )}
        </div>
      </SettingsRow>

      {/* 4. Data & Session */}
      <SettingsRow
        title="Data & Session"
        description="Download a copy of your account data or sign out of this browser."
      >
        <div className="divide-y divide-border rounded-2xl border border-border bg-surface shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs sm:px-5">
            <div>
              <p className="font-semibold text-foreground">Export Your Data</p>
              <p className="text-[11px] text-muted-foreground">
                Raw response sheets stay encrypted and private.
              </p>
            </div>
            <Button variant="outline" size="sm" asChild>
              <a href={accountApi.getExportUrl()} download>
                <Download className="h-3.5 w-3.5" />
                Download JSON
              </a>
            </Button>
          </div>
          {onSignOut && (
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs sm:px-5">
              <div>
                <p className="font-semibold text-foreground">Sign Out</p>
                <p className="text-[11px] text-muted-foreground">
                  Ends this browser session cleanly.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onSignOut}
                className="hover:border-danger-border hover:bg-danger-soft/60 hover:text-danger-foreground"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </Button>
            </div>
          )}
        </div>
      </SettingsRow>
    </div>
  );
}
