import type { LabelHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Label({
  className,
  ...props
}: LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: Reusable label primitive receives htmlFor from callers
    <label
      className={cn(
        "block text-xs font-medium text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}
