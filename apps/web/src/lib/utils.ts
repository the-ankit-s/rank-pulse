import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Shared tactile press utility for raw `<button>` controls (tabs, preset cards,
 * copy icons, quick filters, pagination) so every click feels crisp and uniform.
 */
export const interactivePressClass =
  "cursor-pointer select-none transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-[var(--duration-press)] ease-[var(--ease-snappy)] active:translate-y-[0.5px] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/45 motion-reduce:transition-none motion-reduce:active:translate-y-0 motion-reduce:active:scale-100";
