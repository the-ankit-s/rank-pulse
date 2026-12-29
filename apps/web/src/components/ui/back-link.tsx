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
 * Modern animated back navigation pill featuring a circular icon well
 * whose arrow glides left on hover, subtle elevation lift, tactile tap scale,
 * and click-pulse feedback.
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

  if (variant === "subtle") {
    return (
      <motion.div
        whileHover={prefersReducedMotion ? undefined : { x: -2 }}
        whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
        transition={{ type: "spring", stiffness: 520, damping: 28 }}
        className="inline-flex"
      >
        <Link
          href={href}
          data-pressed={pressed ? "true" : undefined}
          onClick={handleClick}
          className={cn(
            "rm-btn-pulse group inline-flex items-center gap-2 rounded-full px-2 py-1 text-xs font-semibold text-accent-text transition-colors duration-150 hover:bg-accent-soft/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
            className,
          )}
        >
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-text transition-all duration-150 group-hover:bg-accent group-hover:text-on-solid">
            <ArrowLeft
              aria-hidden="true"
              className="h-3 w-3 transition-transform duration-150 ease-out group-hover:-translate-x-0.5"
            />
          </span>
          <span>{children}</span>
        </Link>
      </motion.div>
    );
  }

  return (
    <motion.div
      whileHover={prefersReducedMotion ? undefined : { x: -2, y: -0.5 }}
      whileTap={prefersReducedMotion ? undefined : { scale: 0.96, y: 0 }}
      transition={{ type: "spring", stiffness: 520, damping: 28 }}
      className="inline-flex"
    >
      <Link
        href={href}
        data-pressed={pressed ? "true" : undefined}
        onClick={handleClick}
        className={cn(
          "rm-btn-pulse group inline-flex h-8.5 items-center gap-2 rounded-full border border-border/90 bg-surface py-1 pr-3.5 pl-1.5 text-xs font-semibold text-foreground shadow-2xs transition-all duration-150 hover:border-accent-border hover:bg-surface hover:text-accent-text hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
          className,
        )}
      >
        <span className="flex h-5.5 w-5.5 shrink-0 items-center justify-center rounded-full bg-surface-muted text-muted-foreground transition-all duration-200 group-hover:bg-accent group-hover:text-on-solid group-hover:shadow-xs">
          <ArrowLeft
            aria-hidden="true"
            className="h-3 w-3 transition-transform duration-200 ease-out group-hover:-translate-x-0.5"
          />
        </span>
        <span className="tracking-[-0.01em]">{children}</span>
      </Link>
    </motion.div>
  );
}
