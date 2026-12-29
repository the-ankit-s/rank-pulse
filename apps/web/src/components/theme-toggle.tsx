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

export function ThemeToggle({
  variant = "surface",
  className,
}: {
  variant?: "surface" | "glass";
  className?: string;
}) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [hovered, setHovered] = useState(false);
  const prefersReducedMotion = useReducedMotion();
  const thumbLayoutId = useId();

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDimmed = mounted && resolvedTheme === "dimmed";
  const isGlass = variant === "glass";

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
      whileHover={prefersReducedMotion ? undefined : { scale: 1.04, y: -0.5 }}
      whileTap={prefersReducedMotion ? undefined : { scale: 0.93, y: 0.5 }}
      transition={{ type: "spring", stiffness: 520, damping: 26 }}
      className={cn(
        "group relative inline-flex h-8 cursor-pointer items-center gap-2 overflow-hidden rounded-full border p-0.5 pr-3 text-[11px] font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        isGlass
          ? "border-on-solid/20 bg-on-solid/10 text-on-solid backdrop-blur-md hover:border-on-solid/35 hover:bg-on-solid/16"
          : "border-border/90 bg-surface text-foreground shadow-2xs hover:border-accent-border hover:shadow-xs",
        className,
      )}
    >
      {/* Orbital dual-slot track */}
      <span
        aria-hidden="true"
        className={cn(
          "relative grid h-6.5 w-[50px] shrink-0 grid-cols-2 items-center rounded-full border p-0.5 transition-colors duration-300",
          isGlass
            ? isDimmed
              ? "border-accent-border/45 bg-navy/70"
              : "border-on-solid/20 bg-on-solid/15"
            : isDimmed
              ? "border-accent-border/80 bg-surface-muted"
              : "border-warning-border/75 bg-warning-soft/75",
        )}
      >
        {/* Sliding spring thumb */}
        <motion.span
          layoutId={`theme-thumb-${thumbLayoutId}`}
          transition={
            prefersReducedMotion
              ? { duration: 0 }
              : { type: "spring", stiffness: 560, damping: 30, mass: 0.65 }
          }
          className={cn(
            "absolute top-0.5 bottom-0.5 w-[21px] rounded-full shadow-xs transition-colors duration-300",
            isDimmed
              ? "right-0.5 bg-accent"
              : isGlass
                ? "left-0.5 bg-on-solid"
                : "left-0.5 border border-warning-border/60 bg-surface",
          )}
        />

        {/* Twinkling micro-spark visible in dimmed mode */}
        {isDimmed && !prefersReducedMotion && (
          <motion.span
            initial={{ opacity: 0, scale: 0 }}
            animate={{
              opacity: hovered ? [0.4, 1, 0.4] : [0.25, 0.85, 0.25],
              scale: [0.8, 1.25, 0.8],
            }}
            transition={{
              duration: 2.2,
              repeat: Number.POSITIVE_INFINITY,
              ease: "easeInOut",
            }}
            className="pointer-events-none absolute top-1 left-2.5 h-1 w-1 rounded-full bg-info"
          />
        )}

        {/* Sun slot */}
        <span className="relative z-10 flex items-center justify-center">
          <motion.span
            animate={
              prefersReducedMotion
                ? undefined
                : {
                    rotate: !isDimmed ? (hovered ? 90 : 0) : -35,
                    scale: !isDimmed
                      ? hovered
                        ? 1.15
                        : 1
                      : hovered
                        ? 0.9
                        : 0.78,
                  }
            }
            transition={{ type: "spring", stiffness: 400, damping: 20 }}
            className={cn(
              "flex items-center justify-center transition-colors duration-200",
              !isDimmed
                ? "text-warning"
                : isGlass
                  ? "text-on-solid/45"
                  : "text-muted-foreground/60",
            )}
          >
            <Sun className="h-3.5 w-3.5" strokeWidth={2.3} />
          </motion.span>
        </span>

        {/* Moon slot */}
        <span className="relative z-10 flex items-center justify-center">
          <motion.span
            animate={
              prefersReducedMotion
                ? undefined
                : {
                    rotate: isDimmed ? (hovered ? -22 : 0) : 25,
                    scale: isDimmed
                      ? hovered
                        ? 1.15
                        : 1
                      : hovered
                        ? 0.9
                        : 0.78,
                  }
            }
            transition={{ type: "spring", stiffness: 400, damping: 20 }}
            className={cn(
              "flex items-center justify-center transition-colors duration-200",
              isDimmed
                ? "text-on-solid"
                : isGlass
                  ? "text-on-solid/55"
                  : "text-muted-foreground/60",
            )}
          >
            <MoonStar className="h-3.5 w-3.5" strokeWidth={2.2} />
          </motion.span>
        </span>
      </span>

      {/* Animated mode label */}
      <span className="relative inline-flex w-[32px] items-center justify-center overflow-hidden tabular-nums">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={mounted ? (isDimmed ? "dim" : "light") : "theme"}
            initial={prefersReducedMotion ? false : { y: 8, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={prefersReducedMotion ? undefined : { y: -8, opacity: 0 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className={cn(
              "whitespace-nowrap tracking-tight transition-colors duration-200",
              isGlass
                ? "text-on-solid/95"
                : isDimmed
                  ? "text-accent-text"
                  : "text-foreground",
            )}
          >
            {mounted ? (isDimmed ? "Dim" : "Light") : "Light"}
          </motion.span>
        </AnimatePresence>
      </span>
    </motion.button>
  );
}
