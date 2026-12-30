"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ADMIN_ROLES, APP_NAME, APP_TAGLINE } from "@repo/shared";
import { useQueryClient } from "@tanstack/react-query";
import {
  Briefcase,
  Calculator,
  ChevronDown,
  ClipboardList,
  FileCheck2,
  GitCompareArrows,
  HelpCircle,
  Home,
  Link2,
  LogIn,
  LogOut,
  Menu,
  Shield,
  ShieldCheck,
  User,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { ClaimScorecardDialog } from "@/components/auth/claim-scorecard-dialog";
import { QuickAuthModal } from "@/components/auth/quick-auth-modal";
import { BrandMark } from "@/components/brand-mark";
import { ThemeToggle } from "@/components/theme-toggle";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { signOut, useSession } from "@/lib/auth-client";
import { clearLocalScorecardPointers } from "@/lib/local-scorecard-storage";
import { cn, interactivePressClass } from "@/lib/utils";

/** Backwards-compatible export for any remaining shared imports. */
export function BrandLogoPill() {
  return <BrandMark variant="onDark" />;
}

export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const isHome = pathname === "/";
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [claimModalOpen, setClaimModalOpen] = useState(false);
  const [avatarFailedSrc, setAvatarFailedSrc] = useState<string | null>(null);
  const { data: sessionData } = useSession();
  const signedInUser = sessionData?.user ?? null;
  const avatarFailed = Boolean(
    signedInUser?.image && avatarFailedSrc === signedInUser.image,
  );
  const userInitials =
    (signedInUser?.name ?? signedInUser?.email ?? "U")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "U";
  const isAdmin = Boolean(
    signedInUser?.role &&
      (ADMIN_ROLES as readonly string[]).includes(signedInUser.role),
  );

  const handleSignOut = async () => {
    await signOut();
    clearLocalScorecardPointers();
    await queryClient.clear();
    setMobileMenuOpen(false);
    router.refresh();
  };

  const mobileLinks = [
    { href: "/", label: "Home", icon: Home, active: pathname === "/" },
    {
      href: "/exams",
      label: "Latest Exams",
      icon: Briefcase,
      active: pathname.startsWith("/exams"),
    },
    {
      href: "/compare",
      label: "Compare with Friends",
      icon: GitCompareArrows,
      active: pathname === "/compare",
    },
    {
      href: "/exam/universal",
      label: "Universal Calculator",
      icon: Calculator,
      active: pathname === "/exam/universal",
    },
    {
      href: isHome ? "#video-guide" : "/#video-guide",
      label: "How To Check Marks",
      icon: HelpCircle,
      active: false,
    },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-success/35 bg-gradient-to-r from-brand-bar to-brand-bar-end shadow-sm">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:gap-3 sm:px-6">
        <ActionTooltip content={`${APP_NAME} — ${APP_TAGLINE}`} side="bottom">
          <Link
            href="/"
            className={cn(
              "inline-flex min-w-0 shrink-0 items-center rounded-lg px-1 py-0.5 transition-transform hover:scale-[1.01]",
              interactivePressClass,
            )}
            aria-label={`${APP_NAME} Home`}
          >
            <BrandMark variant="onDark" size="md" />
          </Link>
        </ActionTooltip>

        <nav
          className="flex shrink-0 items-center gap-1.5 sm:gap-2"
          aria-label="Primary navigation"
        >
          <ActionTooltip
            content="Calculate raw marks for any exam without an answer-key parser"
            side="bottom"
          >
            <Link
              href="/exam/universal"
              className={cn(
                "hidden h-8 items-center gap-1.5 rounded-full bg-on-solid/12 px-3 text-xs font-semibold text-on-solid ring-1 ring-on-solid/20 backdrop-blur-xs transition-colors hover:bg-on-solid/20 sm:inline-flex",
                interactivePressClass,
                pathname === "/exam/universal" &&
                  "bg-accent text-accent-foreground ring-accent-border/60",
              )}
            >
              <Calculator className="h-3.5 w-3.5 text-success" />
              <span className="hidden lg:inline">Universal Calculator</span>
              <span className="lg:hidden">Calculator</span>
            </Link>
          </ActionTooltip>

          <ActionTooltip
            content="Browse latest released exam notifications, dates, fees, and vacancies"
            side="bottom"
          >
            <Link
              href="/exams"
              className={cn(
                "hidden h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-on-solid/85 transition-colors hover:bg-on-solid/12 hover:text-on-solid md:inline-flex",
                interactivePressClass,
                pathname.startsWith("/exams") &&
                  "bg-on-solid/18 font-semibold text-on-solid ring-1 ring-on-solid/25",
              )}
            >
              <Briefcase className="h-3.5 w-3.5 text-success" />
              Latest Exams
            </Link>
          </ActionTooltip>

          <ActionTooltip
            content="Compare up to 4 scorecards side-by-side using privacy-safe share links"
            side="bottom"
          >
            <Link
              href="/compare"
              className={cn(
                "hidden h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-on-solid/85 transition-colors hover:bg-on-solid/12 hover:text-on-solid md:inline-flex",
                interactivePressClass,
                pathname === "/compare" &&
                  "bg-on-solid/18 font-semibold text-on-solid ring-1 ring-on-solid/25",
              )}
            >
              <GitCompareArrows className="h-3.5 w-3.5 text-success" />
              Compare
            </Link>
          </ActionTooltip>

          <ActionTooltip
            content="Watch the step-by-step response-sheet guide"
            side="bottom"
          >
            <Link
              href={isHome ? "#video-guide" : "/#video-guide"}
              className={cn(
                "hidden h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-on-solid/85 transition-colors hover:bg-on-solid/12 hover:text-on-solid lg:inline-flex",
                interactivePressClass,
              )}
            >
              <HelpCircle className="h-3.5 w-3.5" />
              How To Check
            </Link>
          </ActionTooltip>

          {signedInUser ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Open account menu"
                  className={cn(
                    "hidden h-8 shrink-0 items-center gap-1.5 rounded-full bg-on-solid/15 pr-2.5 pl-1 text-xs leading-none font-semibold whitespace-nowrap text-on-solid ring-1 ring-on-solid/25 transition-colors hover:bg-on-solid/25 sm:inline-flex",
                    interactivePressClass,
                    pathname === "/profile" &&
                      "bg-accent text-accent-foreground ring-accent-border/60",
                  )}
                >
                  {signedInUser.image && !avatarFailed ? (
                    <img
                      src={signedInUser.image}
                      alt={signedInUser.name || "Account"}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setAvatarFailedSrc(signedInUser.image ?? null)
                      }
                      className="h-6 w-6 shrink-0 rounded-full object-cover ring-1 ring-on-solid/30"
                    />
                  ) : (
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[10px] font-black text-accent-text">
                      {userInitials}
                    </span>
                  )}
                  <span className="max-w-[100px] truncate">
                    {signedInUser.name || "Profile"}
                  </span>
                  <ChevronDown className="h-3 w-3 shrink-0 opacity-80" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60 rounded-xl">
                <DropdownMenuLabel className="flex items-center gap-2.5 px-2.5 py-2 font-normal">
                  {signedInUser.image && !avatarFailed ? (
                    <img
                      src={signedInUser.image}
                      alt={signedInUser.name || "Account"}
                      referrerPolicy="no-referrer"
                      className="h-9 w-9 shrink-0 rounded-xl border border-border object-cover"
                    />
                  ) : (
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-xs font-extrabold text-accent-text">
                      {userInitials}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-foreground">
                      {signedInUser.name || "Student"}
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {signedInUser.email}
                    </p>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/profile" className="flex items-center gap-2">
                    <User className="h-3.5 w-3.5 text-muted-foreground" />
                    My Profile
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link
                    href="/profile?tab=scorecards"
                    className="flex items-center gap-2"
                  >
                    <FileCheck2 className="h-3.5 w-3.5 text-muted-foreground" />
                    My Scorecards
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => {
                    window.requestAnimationFrame(() => setClaimModalOpen(true));
                  }}
                  className="flex items-center gap-2"
                >
                  <Link2 className="h-3.5 w-3.5 text-accent" />
                  Claim a Scorecard
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link
                    href="/profile?tab=requests"
                    className="flex items-center gap-2"
                  >
                    <ClipboardList className="h-3.5 w-3.5 text-muted-foreground" />
                    Requests
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link
                    href="/profile?tab=security"
                    className="flex items-center gap-2"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-muted-foreground" />
                    Account &amp; Security
                  </Link>
                </DropdownMenuItem>
                {isAdmin && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                      <Link href="/admin" className="flex items-center gap-2">
                        <Shield className="h-3.5 w-3.5 text-accent" />
                        Admin Console
                      </Link>
                    </DropdownMenuItem>
                  </>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={() => void handleSignOut()}
                  className="flex items-center gap-2 text-danger-text focus:text-danger-text"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className={cn(
                "hidden h-8 shrink-0 items-center gap-1.5 rounded-full bg-on-solid/15 px-3 text-xs leading-none font-semibold whitespace-nowrap text-on-solid ring-1 ring-on-solid/25 transition-colors hover:bg-on-solid/25 sm:inline-flex",
                interactivePressClass,
              )}
            >
              <LogIn className="h-3.5 w-3.5 shrink-0" />
              <span>Sign In</span>
            </button>
          )}

          <ThemeToggle variant="glass" />

          {/* Mobile & compact-tablet navigation drawer trigger */}
          <DialogPrimitive.Root
            open={mobileMenuOpen}
            onOpenChange={setMobileMenuOpen}
          >
            <DialogPrimitive.Trigger asChild>
              <button
                type="button"
                aria-label="Open navigation menu"
                className={cn(
                  "inline-flex h-8 w-8 items-center justify-center rounded-full border border-on-solid/20 bg-on-solid/12 text-on-solid backdrop-blur-md transition-colors hover:bg-on-solid/20 md:hidden",
                  interactivePressClass,
                )}
              >
                <Menu className="h-4 w-4" />
              </button>
            </DialogPrimitive.Trigger>
            <DialogPrimitive.Portal>
              <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-overlay backdrop-blur-xs md:hidden" />
              <DialogPrimitive.Content className="fixed inset-y-0 right-0 z-50 flex w-[290px] max-w-[85vw] flex-col border-l border-border bg-surface text-foreground shadow-2xl outline-none md:hidden">
                <div className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-gradient-to-r from-brand-bar to-brand-bar-end px-4 text-on-solid">
                  <DialogPrimitive.Title className="text-sm font-extrabold tracking-tight">
                    {APP_NAME} Menu
                  </DialogPrimitive.Title>
                  <DialogPrimitive.Close
                    aria-label="Close navigation menu"
                    className="rounded-full p-1.5 text-on-solid/85 transition-colors hover:bg-on-solid/15 hover:text-on-solid"
                  >
                    <X className="h-4 w-4" />
                  </DialogPrimitive.Close>
                </div>

                <div className="flex-1 space-y-1.5 overflow-y-auto p-3">
                  {mobileLinks.map(({ href, label, icon: Icon, active }) => (
                    <Link
                      key={href}
                      href={href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={cn(
                        "flex min-h-[42px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors",
                        active
                          ? "bg-accent-soft text-accent-text ring-1 ring-accent-border"
                          : "text-foreground hover:bg-surface-muted",
                      )}
                    >
                      <Icon
                        className={cn(
                          "h-4 w-4 shrink-0",
                          active ? "text-accent-text" : "text-muted-foreground",
                        )}
                      />
                      <span>{label}</span>
                    </Link>
                  ))}

                  <div className="my-2 border-t border-border pt-2">
                    {signedInUser ? (
                      <>
                        <Link
                          href="/profile"
                          onClick={() => setMobileMenuOpen(false)}
                          className={cn(
                            "flex min-h-[42px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors",
                            pathname === "/profile"
                              ? "bg-accent-soft text-accent-text ring-1 ring-accent-border"
                              : "text-foreground hover:bg-surface-muted",
                          )}
                        >
                          <User className="h-4 w-4 shrink-0" />
                          <span>My Profile</span>
                        </Link>
                        <button
                          type="button"
                          onClick={() => {
                            setMobileMenuOpen(false);
                            setClaimModalOpen(true);
                          }}
                          className="flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold text-foreground transition-colors hover:bg-surface-muted"
                        >
                          <Link2 className="h-4 w-4 shrink-0 text-accent" />
                          <span>Claim a Scorecard</span>
                        </button>
                        {isAdmin && (
                          <Link
                            href="/admin"
                            onClick={() => setMobileMenuOpen(false)}
                            className="flex min-h-[42px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-surface-muted"
                          >
                            <Shield className="h-4 w-4 shrink-0" />
                            <span>Admin Console</span>
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={handleSignOut}
                          className="flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold text-danger-text transition-colors hover:bg-surface-muted"
                        >
                          <LogOut className="h-4 w-4 shrink-0" />
                          <span>Sign Out</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setMobileMenuOpen(false);
                          setAuthModalOpen(true);
                        }}
                        className="flex min-h-[42px] w-full items-center gap-3 rounded-xl bg-accent-soft px-3.5 py-2.5 text-left text-sm font-semibold text-accent-text transition-colors hover:opacity-90"
                      >
                        <LogIn className="h-4 w-4 shrink-0" />
                        <span>Sign In / Quick Sign Up</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-border bg-surface-muted/40 px-4 py-3">
                  <span className="text-xs font-medium text-muted-foreground">
                    Appearance
                  </span>
                  <ThemeToggle variant="surface" />
                </div>
              </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
          </DialogPrimitive.Root>
        </nav>
      </div>
      <QuickAuthModal
        open={authModalOpen}
        onOpenChange={setAuthModalOpen}
        nextPath={pathname}
      />
      <ClaimScorecardDialog
        open={claimModalOpen}
        onOpenChange={setClaimModalOpen}
      />
    </header>
  );
}
