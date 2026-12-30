"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Loader2, LogIn, Mail, UserPlus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient, signIn, signUp } from "@/lib/auth-client";
import { usePublicSiteConfig } from "@/lib/public-api";
import { cn } from "@/lib/utils";

/** Prevents open-redirect URLs like //evil.com or https://evil.com. */
export function sanitizeNextPath(raw: string | null | undefined): string {
  if (!raw?.startsWith("/") || raw.startsWith("//")) {
    return "/profile";
  }
  return raw;
}

export interface AuthFormProps {
  defaultMode?: "signin" | "signup";
  nextPath?: string;
  onSuccess?: (targetPath: string) => void;
  compact?: boolean;
}

export function AuthForm({
  defaultMode = "signin",
  nextPath,
  onSuccess,
  compact = false,
}: AuthFormProps) {
  const queryClient = useQueryClient();
  const siteConfig = usePublicSiteConfig();
  const googleEnabled = Boolean(
    (siteConfig.data as { googleAuthEnabled?: boolean } | undefined)
      ?.googleAuthEnabled,
  );
  const [mode, setMode] = useState<"signin" | "signup">(defaultMode);
  const [emailOpen, setEmailOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const safeTarget = sanitizeNextPath(nextPath);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      setErrorMsg("Enter your email and password.");
      return;
    }
    if (mode === "signup" && password.length < 8) {
      setErrorMsg("Password must be at least 8 characters.");
      return;
    }

    setSubmitting(true);
    try {
      if (mode === "signin") {
        const res = await signIn.email({
          email: trimmedEmail,
          password,
        });
        if (res.error) {
          setErrorMsg(res.error.message || "Invalid email or password.");
          return;
        }
        toast.success("Signed in successfully");
      } else {
        const fallbackName =
          trimmedEmail.split("@")[0]?.slice(0, 40) || "Student";
        const res = await signUp.email({
          name: name.trim() || fallbackName,
          email: trimmedEmail,
          password,
        });
        if (res.error) {
          setErrorMsg(res.error.message || "Could not create account.");
          return;
        }
        toast.success("Account created! Welcome to RankPulse.");
      }

      await queryClient.invalidateQueries({ queryKey: ["me"] });
      await queryClient.invalidateQueries({
        queryKey: ["public", "scorecard"],
      });
      onSuccess?.(safeTarget);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Authentication failed.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setGoogleBusy(true);
    try {
      const callbackURL =
        typeof window !== "undefined"
          ? `${window.location.origin}${safeTarget}`
          : safeTarget;
      const res = await authClient.signIn.social({
        provider: "google",
        callbackURL,
      });
      if (res?.error) {
        setErrorMsg(res.error.message || "Google sign-in failed.");
        setGoogleBusy(false);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Google sign-in failed.",
      );
      setGoogleBusy(false);
    }
  };

  return (
    <div className={cn("space-y-4", compact ? "pt-1" : "pt-2")}>
      {/* Primary 1-click Google sign-in / auto-signup */}
      <div className="space-y-2">
        <Button
          type="button"
          className={cn(
            "h-11 w-full justify-center gap-2.5 rounded-xl text-sm font-bold shadow-xs",
            googleEnabled
              ? "bg-accent text-accent-foreground hover:bg-accent/90"
              : "border border-border bg-surface-muted text-muted-foreground hover:bg-surface-muted",
          )}
          disabled={!googleEnabled || googleBusy || submitting}
          onClick={handleGoogleSignIn}
        >
          {googleBusy ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <span
              className={cn(
                "inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-black",
                googleEnabled
                  ? "bg-surface text-accent-text"
                  : "border border-border bg-surface text-muted-foreground",
              )}
            >
              G
            </span>
          )}
          <span>Continue with Google</span>
        </Button>

        {googleEnabled ? (
          <p className="text-center text-[11px] text-muted-foreground">
            One click creates your account or signs you in across devices.
          </p>
        ) : (
          <p className="rounded-lg border border-warning-border bg-warning-soft/60 px-3 py-2 text-[11px] leading-snug text-warning-foreground">
            Google Sign-In is not configured yet on this server. Add{" "}
            <code className="font-mono font-semibold">GOOGLE_CLIENT_ID</code>{" "}
            and{" "}
            <code className="font-mono font-semibold">
              GOOGLE_CLIENT_SECRET
            </code>{" "}
            to <code className="font-mono font-semibold">.env</code>, or use
            email &amp; password below.
          </p>
        )}
      </div>

      {/* Secondary divider + collapsible Email & Password toggle */}
      <div className="relative flex items-center justify-center">
        <div className="w-full border-t border-border" />
        <span className="absolute bg-surface px-2.5 text-[11px] font-medium text-muted-foreground">
          or
        </span>
      </div>

      <button
        type="button"
        aria-expanded={emailOpen}
        onClick={() => {
          setEmailOpen((prev) => !prev);
          setErrorMsg(null);
        }}
        className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-foreground transition-colors hover:bg-surface-muted"
      >
        <Mail className="h-3.5 w-3.5 text-muted-foreground" />
        <span>
          {emailOpen ? "Hide email & password" : "Use email & password instead"}
        </span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 text-muted-foreground transition-transform",
            emailOpen && "rotate-180",
          )}
        />
      </button>

      {errorMsg && !emailOpen && (
        <p className="rounded-lg border border-danger/35 bg-danger-soft px-3 py-2 text-xs font-medium text-danger-text">
          {errorMsg}
        </p>
      )}

      {emailOpen && (
        <div className="space-y-3 rounded-xl border border-border bg-surface-muted/35 p-3.5">
          {/* Compact Sign In / Create Account switch */}
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-surface p-1">
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setErrorMsg(null);
              }}
              className={cn(
                "inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition-colors",
                mode === "signin"
                  ? "bg-accent-soft text-accent-text shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setErrorMsg(null);
              }}
              className={cn(
                "inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition-colors",
                mode === "signup"
                  ? "bg-accent-soft text-accent-text shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <UserPlus className="h-3.5 w-3.5" />
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            {mode === "signup" && (
              <div className="space-y-1">
                <Label htmlFor="auth-name" className="text-xs">
                  Name (optional)
                </Label>
                <Input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  placeholder="Your name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
            )}

            <div className="space-y-1">
              <Label htmlFor="auth-email" className="text-xs">
                Email
              </Label>
              <Input
                id="auth-email"
                type="email"
                autoComplete="email"
                required
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="auth-password" className="text-xs">
                Password {mode === "signup" ? "(min 8 characters)" : ""}
              </Label>
              <Input
                id="auth-password"
                type="password"
                autoComplete={
                  mode === "signin" ? "current-password" : "new-password"
                }
                required
                minLength={mode === "signup" ? 8 : 1}
                placeholder={
                  mode === "signin"
                    ? "Enter your password"
                    : "Create a password"
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            {errorMsg && (
              <p className="rounded-lg border border-danger/35 bg-danger-soft px-3 py-2 text-xs font-medium text-danger-text">
                {errorMsg}
              </p>
            )}

            <Button
              type="submit"
              variant="outline"
              className="w-full justify-center gap-2 font-semibold"
              disabled={submitting || googleBusy}
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {mode === "signin" ? "Sign In with Email" : "Create Account"}
            </Button>
          </form>
        </div>
      )}

      {!compact && (
        <p className="pt-1 text-center text-[11px] text-muted-foreground">
          Staff member?{" "}
          <Link
            href="/admin/login"
            className="font-semibold text-accent-text hover:underline"
          >
            Admin Console login
          </Link>
        </p>
      )}
    </div>
  );
}
