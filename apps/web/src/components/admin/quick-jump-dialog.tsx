"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  ArrowRight,
  CalendarCog,
  CornerDownLeft,
  Search,
  UserSearch,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { AdminExamCycle } from "@/lib/admin-api";
import { cn } from "@/lib/utils";

export interface QuickJumpNavItem {
  href: string;
  label: string;
  group: string;
  icon: typeof CalendarCog;
}

interface QuickJumpDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  navItems: QuickJumpNavItem[];
  examCycles: AdminExamCycle[];
  selectedCycleId: string;
  onSelectCycle: (id: string) => void;
}

interface JumpOption {
  id: string;
  group: string;
  label: string;
  subtitle?: string;
  icon: typeof CalendarCog;
  onSelect: () => void;
}

/**
 * Keyboard-driven Ctrl+K Quick Jump & Roll-Number Search modal built strictly with @radix-ui/react-dialog.
 */
export function QuickJumpDialog({
  open,
  onOpenChange,
  navItems,
  examCycles,
  selectedCycleId,
  onSelectCycle,
}: QuickJumpDialogProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const cycleSuffix = selectedCycleId
    ? `?cycle=${encodeURIComponent(selectedCycleId)}`
    : "";

  const options = useMemo<JumpOption[]>(() => {
    const trimmed = query.trim();
    const q = trimmed.toLowerCase();
    const list: JumpOption[] = [];

    if (trimmed.length >= 2) {
      const params = new URLSearchParams();
      if (selectedCycleId) params.set("cycle", selectedCycleId);
      params.set("roll", trimmed);
      list.push({
        id: `roll:${trimmed}`,
        group: "Roll-Number Lookup",
        label: `Search candidate roll number "${trimmed}"`,
        subtitle: "Open Candidate Support with live lookup",
        icon: UserSearch,
        onSelect: () => {
          onOpenChange(false);
          router.push(`/admin/candidates?${params.toString()}`);
        },
      });
    }

    for (const item of navItems) {
      if (
        !q ||
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
      ) {
        list.push({
          id: `nav:${item.href}`,
          group: item.group,
          label: item.label,
          subtitle: item.href,
          icon: item.icon,
          onSelect: () => {
            onOpenChange(false);
            router.push(`${item.href}${cycleSuffix}`);
          },
        });
      }
    }

    for (const cycle of examCycles) {
      if (
        !q ||
        cycle.name.toLowerCase().includes(q) ||
        cycle.slug.toLowerCase().includes(q)
      ) {
        list.push({
          id: `cycle:${cycle.id}`,
          group: "Switch Exam Cycle",
          label: cycle.name,
          subtitle: `${cycle.status} · ${cycle.regionType === "RRB_ZONES_21" ? "21 RRB Zones" : "36 States/UTs"}`,
          icon: CalendarCog,
          onSelect: () => {
            onSelectCycle(cycle.id);
            onOpenChange(false);
          },
        });
      }
    }

    return list;
  }, [
    query,
    navItems,
    examCycles,
    selectedCycleId,
    cycleSuffix,
    router,
    onOpenChange,
    onSelectCycle,
  ]);

  const safeIndex =
    options.length === 0 ? 0 : Math.min(activeIndex, options.length - 1);

  const grouped = useMemo(() => {
    const map = new Map<string, { item: JumpOption; index: number }[]>();
    options.forEach((item, index) => {
      const bucket = map.get(item.group) ?? [];
      bucket.push({ item, index });
      map.set(item.group, bucket);
    });
    return Array.from(map.entries());
  }, [options]);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed top-[14%] left-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 overflow-hidden rounded-2xl border border-border bg-surface text-foreground shadow-2xl outline-none"
        >
          <DialogPrimitive.Title className="sr-only">
            Quick Jump and Roll Number Search
          </DialogPrimitive.Title>

          <div className="flex items-center gap-2.5 border-b border-border px-4 py-3">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActiveIndex((i) =>
                    options.length === 0 ? 0 : (i + 1) % options.length,
                  );
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActiveIndex((i) =>
                    options.length === 0
                      ? 0
                      : (i - 1 + options.length) % options.length,
                  );
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  options[safeIndex]?.onSelect();
                }
              }}
              placeholder="Jump to a section, switch exam cycle, or enter a roll number..."
              className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            <kbd className="hidden rounded border border-border bg-surface-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">
              ESC
            </kbd>
          </div>

          <div className="max-h-80 overflow-y-auto p-2">
            {options.length === 0 ? (
              <p className="px-3 py-8 text-center text-xs text-muted-foreground">
                No matching sections or exam cycles. Type at least 2 characters
                to look up a roll number.
              </p>
            ) : (
              grouped.map(([group, entries]) => (
                <div key={group} className="mb-2 last:mb-0">
                  <p className="px-2.5 py-1 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                    {group}
                  </p>
                  {entries.map(({ item, index }) => {
                    const Icon = item.icon;
                    const active = index === safeIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={item.onSelect}
                        className={cn(
                          "flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-xs transition-colors",
                          active
                            ? "bg-accent text-accent-foreground"
                            : "text-foreground hover:bg-surface-muted",
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Icon className="h-3.5 w-3.5 shrink-0 opacity-80" />
                          <div className="min-w-0">
                            <p className="truncate font-medium">{item.label}</p>
                            {item.subtitle && (
                              <p
                                className={cn(
                                  "truncate text-[10px]",
                                  active
                                    ? "text-accent-foreground/80"
                                    : "text-muted-foreground",
                                )}
                              >
                                {item.subtitle}
                              </p>
                            )}
                          </div>
                        </div>
                        {active ? (
                          <CornerDownLeft className="h-3.5 w-3.5 shrink-0 opacity-80" />
                        ) : (
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-40" />
                        )}
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
