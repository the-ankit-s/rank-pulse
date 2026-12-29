"use client";

import { MotionConfig, motion, useReducedMotion } from "motion/react";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/**
 * Route transition wrapper pairing a razor-thin cobalt->emerald top sweep bar
 * with a silky fade + lift + subtle scale reveal. Clears transform on completion
 * so sticky headers, sidebars, and modals remain anchored cleanly.
 */
export function PageFade({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const prefersReducedMotion = useReducedMotion();

  return (
    <MotionConfig reducedMotion="user">
      {/* Subtle 2px top route-change sweep hairline */}
      {!prefersReducedMotion && (
        <motion.div
          key={`sweep-${pathname}`}
          aria-hidden="true"
          initial={{ scaleX: 0, opacity: 1 }}
          animate={{ scaleX: 1, opacity: [1, 1, 0] }}
          transition={{
            scaleX: { duration: 0.42, ease: [0.16, 1, 0.3, 1] },
            opacity: { duration: 0.58, times: [0, 0.72, 1], ease: "easeOut" },
          }}
          style={{ transformOrigin: "left center" }}
          className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[2.5px] bg-gradient-to-r from-accent via-info to-success"
        />
      )}

      <motion.div
        key={pathname}
        initial={
          prefersReducedMotion ? false : { opacity: 0, y: 14, scale: 0.994 }
        }
        animate={{
          opacity: 1,
          y: 0,
          scale: 1,
          transitionEnd: { transform: "none" },
        }}
        transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
      >
        {children}
      </motion.div>
    </MotionConfig>
  );
}
