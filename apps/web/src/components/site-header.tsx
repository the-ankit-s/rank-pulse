"use client";

import { APP_NAME, APP_TAGLINE } from "@repo/shared";
import {
  Briefcase,
  Calculator,
  GitCompareArrows,
  HelpCircle,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark } from "@/components/brand-mark";
import { ThemeToggle } from "@/components/theme-toggle";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { cn, interactivePressClass } from "@/lib/utils";

/** Backwards-compatible export for any remaining shared imports. */
export function BrandLogoPill() {
  return <BrandMark variant="onDark" />;
}

export function SiteHeader() {
  const pathname = usePathname();
  const isHome = pathname === "/";

  return (
    <header className="sticky top-0 z-40 border-b border-success/35 bg-gradient-to-r from-brand-bar to-brand-bar-end shadow-sm">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <ActionTooltip content={`${APP_NAME} — ${APP_TAGLINE}`} side="bottom">
          <Link
            href="/"
            className={cn(
              "inline-flex items-center rounded-lg px-1 py-0.5 transition-transform hover:scale-[1.01]",
              interactivePressClass,
            )}
            aria-label={`${APP_NAME} Home`}
          >
            <BrandMark variant="onDark" size="md" />
          </Link>
        </ActionTooltip>

        <nav
          className="flex items-center gap-2"
          aria-label="Primary navigation"
        >
          <ActionTooltip
            content="Calculate raw marks for any exam without an answer-key parser"
            side="bottom"
          >
            <Link
              href="/exam/universal"
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full bg-on-solid/12 px-3 text-xs font-semibold text-on-solid ring-1 ring-on-solid/20 backdrop-blur-xs transition-colors hover:bg-on-solid/20",
                interactivePressClass,
                pathname === "/exam/universal" &&
                  "bg-accent text-accent-foreground ring-accent-border/60",
              )}
            >
              <Calculator className="h-3.5 w-3.5 text-success" />
              <span className="hidden sm:inline">Universal Calculator</span>
              <span className="sm:hidden">Calculator</span>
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
                "hidden h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-on-solid/85 transition-colors hover:bg-on-solid/12 hover:text-on-solid sm:inline-flex",
                interactivePressClass,
              )}
            >
              <HelpCircle className="h-3.5 w-3.5" />
              How To Check
            </Link>
          </ActionTooltip>

          <ThemeToggle className="shadow-sm ring-1 ring-on-solid/20" />
        </nav>
      </div>
    </header>
  );
}
