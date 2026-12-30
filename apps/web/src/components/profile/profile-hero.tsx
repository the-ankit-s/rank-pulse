"use client";

import type { MeProfileDto } from "@repo/shared";
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Link2,
  LogOut,
  MoreHorizontal,
  Plus,
  Shield,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { accountApi } from "@/lib/account-api";
import { cn } from "@/lib/utils";

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "U"
  );
}

function formatJoined(iso: string | undefined): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString("en-IN", {
      month: "short",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

export function ProfileHero({
  profile,
  fallbackName,
  fallbackEmail,
  fallbackImage,
  isAdmin,
  onOpenClaim,
  onSignOut,
}: {
  profile: MeProfileDto | undefined;
  fallbackName?: string | null;
  fallbackEmail?: string | null;
  fallbackImage?: string | null;
  isAdmin: boolean;
  onOpenClaim: () => void;
  onSignOut: () => void;
}) {
  const [avatarFailedSrc, setAvatarFailedSrc] = useState<string | null>(null);
  const [copiedEmail, setCopiedEmail] = useState(false);

  const displayName = profile?.name ?? fallbackName ?? "Student";
  const displayEmail = profile?.email ?? fallbackEmail ?? "";
  const avatarUrl = profile?.image ?? fallbackImage ?? null;
  const avatarFailed = Boolean(avatarUrl && avatarFailedSrc === avatarUrl);
  const hasGoogle = Boolean(profile?.providers.includes("google"));
  const joinedLabel = formatJoined(profile?.createdAt);

  const copyEmail = async () => {
    if (!displayEmail) return;
    try {
      await navigator.clipboard.writeText(displayEmail);
      setCopiedEmail(true);
      toast.success("Email copied");
      window.setTimeout(() => setCopiedEmail(false), 1600);
    } catch {
      toast.error("Could not copy email");
    }
  };

  return (
    <header className="flex flex-col gap-4 rounded-2xl border border-border bg-surface px-4 py-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-5">
      {/* Compact Identity */}
      <div className="flex min-w-0 items-center gap-3.5 sm:gap-4">
        <div className="relative shrink-0">
          {avatarUrl && !avatarFailed ? (
            <img
              src={avatarUrl}
              alt={displayName}
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailedSrc(avatarUrl)}
              className="h-13 w-13 rounded-2xl object-cover ring-1 ring-border sm:h-14 sm:w-14"
            />
          ) : (
            <div className="flex h-13 w-13 items-center justify-center rounded-2xl bg-accent-soft text-lg font-extrabold tracking-tight text-accent-text ring-1 ring-accent-border/70 sm:h-14 sm:w-14">
              {getInitials(displayName)}
            </div>
          )}
          {profile?.emailVerified && (
            <span
              title="Verified email"
              className="absolute -right-0.5 -bottom-0.5 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-success text-on-solid ring-2 ring-surface"
            >
              <CheckCircle2 className="h-2.5 w-2.5" />
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-lg font-extrabold tracking-tight text-foreground sm:text-xl">
              {displayName}
            </h1>
            {hasGoogle && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-surface-muted/70 px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                <span className="font-black text-foreground">G</span>
                Google
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
            {displayEmail && (
              <button
                type="button"
                onClick={() => void copyEmail()}
                title="Copy email"
                className="inline-flex min-w-0 items-center gap-1.5 rounded transition-colors hover:text-foreground"
              >
                <span className="truncate">{displayEmail}</span>
                {copiedEmail ? (
                  <Check className="h-3 w-3 shrink-0 text-success" />
                ) : (
                  <Copy className="h-3 w-3 shrink-0 opacity-45" />
                )}
              </button>
            )}
            {joinedLabel && (
              <span className="hidden text-muted-foreground/70 sm:inline">
                · Joined {joinedLabel}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Restrained Action Group */}
      <div className="flex shrink-0 items-center gap-2">
        <Button size="sm" asChild className="flex-1 sm:flex-none">
          <Link href="/">
            <Plus className="h-3.5 w-3.5" />
            Check Exam
          </Link>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onOpenClaim}
          className="flex-1 sm:flex-none"
        >
          <Link2 className="h-3.5 w-3.5" />
          Claim
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label="More account actions"
              className="px-2"
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52 rounded-xl">
            <DropdownMenuItem asChild>
              <a
                href={accountApi.getExportUrl()}
                download
                className="flex items-center gap-2"
              >
                <Download className="h-3.5 w-3.5 text-muted-foreground" />
                Export My Data (JSON)
              </a>
            </DropdownMenuItem>
            {isAdmin && (
              <DropdownMenuItem asChild>
                <Link href="/admin" className="flex items-center gap-2">
                  <Shield className="h-3.5 w-3.5 text-accent" />
                  Admin Console
                </Link>
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={onSignOut}
              className={cn(
                "flex items-center gap-2 text-danger-foreground focus:bg-danger-soft focus:text-danger-foreground",
              )}
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
