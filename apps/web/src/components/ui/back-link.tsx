"use client";

import { ArrowLeft } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export interface BackLinkProps {
  href: string;
  children: ReactNode;
  variant?: "pill" | "subtle";
  className?: string;
}

/**
 * Shared animated back navigation control with gentle arrow slide-left on hover,
 * tactile press scale, and a subtle focus/click ring pulse.
 */
export function BackLink({
  href,
  children,
  variant = "pill",
  className,
}: BackLinkProps) {
  const prefersReducedMotion = useReducedMotion();
  const [pressed, setPressed] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleClick = () => {
    setPressed(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setPressed(false), 260);
  };

  return (
    <motion.div
      whileHover={prefersReducedMotion ? undefined : { x: -2 }}
      whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
      className="inline-flex"
    >
      <Link
        href={href}
        data-pressed={pressed ? "true" : undefined}
        onClick={handleClick}
        className={cn(
          "rm-btn-pulse group inline-flex items-center gap-1.5 text-xs font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
          variant === "pill"
            ? "h-8 rounded-lg border border-border bg-surface px-2.5 text-foreground shadow-2xs hover:border-accent-border hover:bg-accent-soft/60 hover:text-accent-text hover:shadow-xs"
            : "rounded-md px-1.5 py-1 text-accent-text hover:bg-accent-soft/60",
          className,
        )}
      >
        <ArrowLeft
          aria-hidden="true"
          className="h-3.5 w-3.5 shrink-0 transition-transform duration-150 ease-out group-hover:-translate-x-1"
        />
        <span>{children}</span>
      </Link>
    </motion.div>
  );
}
