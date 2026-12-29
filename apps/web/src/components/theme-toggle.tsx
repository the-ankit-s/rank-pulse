"use client";

import { MoonStar, Sun } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useTheme } from "next-themes";
import { type MouseEvent, useEffect, useId, useState } from "react";
import { cn } from "@/lib/utils";

type ViewTransitionDoc = Document & {
  startViewTransition?: (callback: () => void) => {
    ready: Promise<void>;
    finished: Promise<void>;
  };
};

export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [hovered, setHovered] = useState(false);
  const prefersReducedMotion = useReducedMotion();
  const thumbLayoutId = useId();

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDimmed = mounted && resolvedTheme === "dimmed";

  const handleToggle = (e: MouseEvent<HTMLButtonElement>) => {
    const nextTheme = isDimmed ? "light" : "dimmed";

    if (prefersReducedMotion || typeof document === "undefined") {
      setTheme(nextTheme);
      return;
    }

    const doc = document as ViewTransitionDoc;
    if (typeof doc.startViewTransition === "function") {
      const rect = e.currentTarget.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const endRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
      );

      const transition = doc.startViewTransition(() => {
        setTheme(nextTheme);
      });

      void transition.ready
        .then(() => {
          document.documentElement.animate(
            {
              clipPath: [
                `circle(0px at ${x}px ${y}px)`,
                `circle(${endRadius}px at ${x}px ${y}px)`,
              ],
            },
            {
              duration: 460,
              easing: "cubic-bezier(0.22, 1, 0.36, 1)",
              pseudoElement: "::view-transition-new(root)",
            },
          );
        })
        .catch(() => {
          // Ignore aborted transition errors on rapid double-clicks.
        });
      return;
    }

    // Smooth CSS fallback for browsers without View Transitions API.
    const root = document.documentElement;
    root.classList.add("theme-transition");
    setTheme(nextTheme);
    window.setTimeout(() => {
      root.classList.remove("theme-transition");
    }, 340);
  };

  return (
    <motion.button
      type="button"
      onClick={handleToggle}
      onHoverStart={() => setHovered(true)}
      onHoverEnd={() => setHovered(false)}
      aria-label={isDimmed ? "Switch to Light theme" : "Switch to Dimmed theme"}
      aria-pressed={isDimmed}
      title={isDimmed ? "Switch to Light mode" : "Switch to Dimmed mode"}
      whileHover={prefersReducedMotion ? undefined : { scale: 1.03, y: -0.5 }}
      whileTap={prefersReducedMotion ? undefined : { scale: 0.94, y: 0.5 }}
      transition={{ type: "spring", stiffness: 520, damping: 28 }}
      className={cn(
        "group relative inline-flex h-8 cursor-pointer items-center gap-1.5 overflow-hidden rounded-full border border-border/90 bg-surface p-0.5 pr-2.5 text-[11px] font-semibold text-foreground shadow-xs transition-[border-color,box-shadow,background-color] duration-200 hover:border-accent-border hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
        className,
      )}
    >
      {/* Segmented dual-slot orbital track */}
      <span
        aria-hidden="true"
        className={cn(
          "relative grid h-6.5 w-[52px] shrink-0 grid-cols-2 items-center rounded-full border p-0.5 transition-colors duration-300",
          isDimmed
            ? "border-accent-border/80 bg-surface-muted"
            : "border-warning-border/80 bg-warning-soft/75",
        )}
      >
        {/* Sliding spring thumb capsule */}
        <motion.span
          layoutId={`theme-thumb-${thumbLayoutId}`}
          transition={
            prefersReducedMotion
              ? { duration: 0 }
              : { type: "spring", stiffness: 540, damping: 30, mass: 0.7 }
          }
          className={cn(
            "absolute top-0.5 bottom-0.5 w-[22px] rounded-full shadow-xs transition-colors duration-300",
            isDimmed
              ? "right-0.5 border border-accent-border bg-accent text-on-solid"
              : "left-0.5 border border-warning-border/60 bg-surface text-warning",
          )}
        />

        {/* Light Sun slot */}
        <span className="relative z-10 flex items-center justify-center">
          <motion.span
            animate={
              prefersReducedMotion
                ? undefined
                : {
                    rotate: !isDimmed ? (hovered ? 45 : 0) : -20,
                    scale: !isDimmed
                      ? hovered
                        ? 1.15
                        : 1
                      : hovered
                        ? 0.95
                        : 0.82,
                  }
            }
            transition={{ type: "spring", stiffness: 420, damping: 22 }}
            className={cn(
              "flex items-center justify-center transition-colors duration-200",
              !isDimmed ? "text-warning" : "text-muted-foreground/70",
            )}
          >
            <Sun className="h-3.5 w-3.5" strokeWidth={2.2} />
          </motion.span>
        </span>

        {/* Dimmed Moon slot */}
        <span className="relative z-10 flex items-center justify-center">
          <motion.span
            animate={
              prefersReducedMotion
                ? undefined
                : {
                    rotate: isDimmed ? (hovered ? -18 : 0) : 16,
                    scale: isDimmed
                      ? hovered
                        ? 1.15
                        : 1
                      : hovered
                        ? 0.95
                        : 0.82,
                  }
            }
            transition={{ type: "spring", stiffness: 420, damping: 22 }}
            className={cn(
              "flex items-center justify-center transition-colors duration-200",
              isDimmed ? "text-on-solid" : "text-muted-foreground/65",
            )}
          >
            <MoonStar className="h-3.5 w-3.5" strokeWidth={2.1} />
          </motion.span>
        </span>
      </span>

      {/* Animated mode label */}
      <span className="relative inline-flex w-[44px] items-center justify-center overflow-hidden tabular-nums">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={mounted ? (isDimmed ? "dimmed" : "light") : "theme"}
            initial={prefersReducedMotion ? false : { y: 9, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={prefersReducedMotion ? undefined : { y: -9, opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className={cn(
              "whitespace-nowrap tracking-tight transition-colors duration-200",
              isDimmed ? "text-accent-text" : "text-foreground",
            )}
          >
            {mounted ? (isDimmed ? "Dim" : "Light") : "Theme"}
          </motion.span>
        </AnimatePresence>
      </span>
    </motion.button>
  );
}
