"use client";

import { Calculator, HelpCircle, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

export function BrandLogoPill() {
  return (
    <span className="inline-flex items-center rounded-lg bg-white px-3 py-1 text-sm font-black tracking-tight shadow-2xs ring-1 ring-black/5">
      <span className="text-slate-900">RANK</span>
      <span className="text-rose-600">MITRA</span>
    </span>
  );
}

export function SiteHeader() {
  const pathname = usePathname();
  const isHome = pathname === "/";

  return (
    <header className="sticky top-0 z-40 border-b border-amber-400/70 bg-gradient-to-r from-[var(--brand-yellow-soft)] to-[var(--brand-yellow)] shadow-2xs">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link
          href="/"
          className="inline-flex items-center gap-2 transition-transform hover:scale-[1.01]"
          aria-label="RankMitra Home"
        >
          <BrandLogoPill />
        </Link>

        <nav
          className="flex items-center gap-2"
          aria-label="Primary navigation"
        >
          <Link
            href="/exam/universal"
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 shadow-2xs ring-1 ring-black/5 transition-colors hover:bg-slate-50",
              pathname === "/exam/universal" && "ring-2 ring-blue-600",
            )}
          >
            <Calculator className="h-3.5 w-3.5 text-blue-600" />
            <span className="hidden sm:inline">Universal Calculator</span>
            <span className="sm:hidden">Universal</span>
          </Link>

          <Link
            href={isHome ? "#video-guide" : "/#video-guide"}
            className="hidden items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold text-slate-900 transition-colors hover:bg-black/5 sm:inline-flex"
          >
            <HelpCircle className="h-3.5 w-3.5" />
            How To Check
          </Link>

          <Link
            href="/admin"
            className={cn(
              "hidden items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold text-slate-900 transition-colors hover:bg-black/5 md:inline-flex",
              pathname.startsWith("/admin") && "bg-black/10",
            )}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Admin
          </Link>

          <div className="rounded-full bg-white/80 p-0.5 text-slate-900 ring-1 ring-black/5">
            <ThemeToggle />
          </div>
        </nav>
      </div>
    </header>
  );
}
