"use client";

import { formatDistanceToNow } from "date-fns";
import {
  AlertTriangle,
  ClipboardPaste,
  Download,
  GitCompareArrows,
  Link2,
  Plus,
  ShieldCheck,
  X,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useRef } from "react";
import { toast } from "sonner";
import { BackLink } from "@/components/ui/back-link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { SharedScorecardSummary } from "@/lib/public-api";
import { cn } from "@/lib/utils";
import { getComparePalette, getParticipantInitials } from "./compare-math";

export function CompareHeroAndSlots({
  tokens,
  participants,
  examCycleName,
  snapshotBuiltAt,
  invalidCount,
  inputVal,
  onInputChange,
  onAddToken,
  onRemoveToken,
  onCopyLink,
  onDownloadPng,
  downloadingPng,
  activeToken,
  onHoverToken,
}: {
  tokens: string[];
  participants: SharedScorecardSummary[];
  examCycleName?: string;
  snapshotBuiltAt?: string;
  invalidCount: number;
  inputVal: string;
  onInputChange: (val: string) => void;
  onAddToken: (raw?: string) => void;
  onRemoveToken: (token: string) => void;
  onCopyLink: () => void;
  onDownloadPng: () => void;
  downloadingPng: boolean;
  activeToken: string | null;
  onHoverToken: (token: string | null) => void;
}) {
  const prefersReducedMotion = useReducedMotion();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handlePasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        toast.info("Clipboard is empty.");
        return;
      }
      onInputChange(text.trim());
      onAddToken(text.trim());
    } catch {
      toast.info("Paste directly into the box using Ctrl+V.");
      inputRef.current?.focus();
    }
  };

  const slotIndexes = [0, 1, 2, 3];

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <BackLink href="/">All Exams</BackLink>
        {participants.length > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              tooltip="Export a crisp shareable PNG comparison card"
              loading={downloadingPng}
              loadingText="Rendering..."
              onClick={onDownloadPng}
            >
              <Download className="h-3.5 w-3.5" />
              Download PNG
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-8 text-xs"
              tooltip="Copy privacy-safe comparison link to share in chat"
              onClick={onCopyLink}
            >
              <Link2 className="h-3.5 w-3.5" />
              Copy Link
            </Button>
          </div>
        )}
      </div>

      {/* Signature RankPulse Hero Banner */}
      <motion.section
        initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="relative overflow-hidden rounded-3xl border border-on-solid/15 bg-gradient-to-br from-brand-bar via-navy to-accent p-6 text-on-solid shadow-lg sm:p-7"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-gradient-to-r from-transparent via-success/75 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.12]"
          style={{
            backgroundImage:
              "radial-gradient(var(--on-solid) 0.9px, transparent 0.9px)",
            backgroundSize: "20px 20px",
            maskImage:
              "radial-gradient(ellipse 75% 80% at 85% 25%, black 20%, transparent 100%)",
            WebkitMaskImage:
              "radial-gradient(ellipse 75% 80% at 85% 25%, black 20%, transparent 100%)",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-12 h-56 w-56 rounded-full bg-success/20 blur-3xl"
        />

        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-2xl space-y-2.5">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-on-solid/20 bg-on-solid/10 px-2.5 py-0.5 text-on-solid backdrop-blur-xs">
                <ShieldCheck className="h-3.5 w-3.5 text-success" />
                Privacy-Safe · Roll No. &amp; DOB Hidden
              </span>
              {examCycleName && (
                <span className="rounded-full border border-on-solid/15 bg-on-solid/10 px-2.5 py-0.5 text-on-solid/95">
                  {examCycleName}
                </span>
              )}
              {snapshotBuiltAt && (
                <span className="rounded-full border border-on-solid/10 bg-on-solid/8 px-2.5 py-0.5 text-[10.5px] text-on-solid/80">
                  Ranks updated{" "}
                  {formatDistanceToNow(new Date(snapshotBuiltAt), {
                    addSuffix: true,
                  })}
                </span>
              )}
            </div>

            <h1 className="flex items-center gap-2.5 text-xl font-extrabold tracking-[-0.025em] text-on-solid sm:text-2xl lg:text-[1.75rem]">
              <GitCompareArrows className="h-6 w-6 shrink-0 text-success" />
              Compare with Friends
            </h1>
            <p className="text-xs leading-relaxed text-on-solid/80 sm:text-[13px]">
              Stack up to 4 scorecards side-by-side from the same exam cycle.
              Hover any friend to spotlight their marks, accuracy, and balance.
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-3 rounded-2xl border border-on-solid/20 bg-on-solid/10 px-4 py-3 backdrop-blur-sm">
            <div>
              <p className="text-[10px] font-semibold tracking-wider text-on-solid/75 uppercase">
                Arena Slots
              </p>
              <p className="font-mono text-2xl font-extrabold text-on-solid tabular-nums">
                {tokens.length}
                <span className="text-base font-semibold text-on-solid/60">
                  /4
                </span>
              </p>
            </div>
          </div>
        </div>
      </motion.section>

      {/* Smart Paste + 4-Slot Friend Dock */}
      <Card className="space-y-3.5 p-4 sm:p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Input
              ref={inputRef}
              value={inputVal}
              onChange={(e) => onInputChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onAddToken();
                }
              }}
              placeholder="Paste friend's share link (https://.../s/v1...) or share code"
              className="h-10 pr-20 text-xs sm:h-9"
            />
            <button
              type="button"
              disabled={tokens.length >= 4}
              onClick={() => void handlePasteFromClipboard()}
              className="absolute top-1/2 right-1.5 inline-flex h-7 -translate-y-1/2 items-center gap-1 rounded-md border border-border bg-surface-muted/70 px-2 text-[10.5px] font-semibold text-muted-foreground transition-colors hover:border-accent-border hover:text-accent-text disabled:opacity-40 sm:h-6"
            >
              <ClipboardPaste className="h-3 w-3" />
              Paste
            </button>
          </div>

          <Button
            type="button"
            size="sm"
            className="h-10 w-full px-3.5 text-xs sm:h-9 sm:w-auto"
            disabled={tokens.length >= 4 || !inputVal.trim()}
            onClick={() => onAddToken()}
          >
            <Plus className="h-3.5 w-3.5" />
            Add Friend
          </Button>
        </div>

        {/* 4 Visual Friend Slots */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {slotIndexes.map((slotIdx) => {
            const token = tokens[slotIdx];
            const participant = participants.find((p) => p.token === token);
            const palette = getComparePalette(slotIdx);
            const isHighlighted =
              Boolean(token) && activeToken !== null && activeToken === token;
            const isDimmed =
              Boolean(token) && activeToken !== null && activeToken !== token;

            return (
              <AnimatePresence key={slotIdx} mode="wait" initial={false}>
                {token ? (
                  <motion.div
                    key={token}
                    initial={
                      prefersReducedMotion
                        ? false
                        : { opacity: 0, scale: 0.94, y: 4 }
                    }
                    animate={{ opacity: isDimmed ? 0.52 : 1, scale: 1, y: 0 }}
                    exit={
                      prefersReducedMotion
                        ? undefined
                        : { opacity: 0, scale: 0.92 }
                    }
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                    onMouseEnter={() => onHoverToken(token)}
                    onMouseLeave={() => onHoverToken(null)}
                    className={cn(
                      "group relative flex items-center gap-2.5 rounded-xl border bg-background/70 p-2.5 transition-all duration-150",
                      isHighlighted
                        ? cn("shadow-sm ring-2", palette.border, palette.ring)
                        : "border-border hover:border-accent-border/70",
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold ring-1",
                        palette.soft,
                        palette.text,
                        palette.ring,
                      )}
                    >
                      {participant
                        ? getParticipantInitials(
                            participant.candidate.displayName,
                          )
                        : `P${slotIdx + 1}`}
                    </span>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-foreground">
                        {participant
                          ? participant.candidate.displayName
                          : "Loading…"}
                      </p>
                      <p className="truncate text-[10.5px] text-muted-foreground">
                        {participant
                          ? `${participant.candidate.category} · ${participant.candidate.shiftKey.replace("|", " · ")}`
                          : "Fetching scorecard"}
                      </p>
                    </div>

                    <button
                      type="button"
                      aria-label={`Remove ${participant?.candidate.displayName ?? `slot ${slotIdx + 1}`}`}
                      onClick={() => onRemoveToken(token)}
                      className="shrink-0 rounded-lg p-1 text-muted-foreground opacity-75 transition-colors hover:bg-danger-soft hover:text-danger-foreground hover:opacity-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </motion.div>
                ) : (
                  <motion.button
                    key={`empty-${slotIdx}`}
                    type="button"
                    initial={prefersReducedMotion ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.18 }}
                    onClick={() => inputRef.current?.focus()}
                    className="flex items-center gap-2.5 rounded-xl border border-dashed border-border bg-surface-muted/25 p-2.5 text-left transition-colors hover:border-accent-border hover:bg-accent-soft/35"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-muted-foreground">
                      <Plus className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-muted-foreground">
                        Slot {slotIdx + 1}
                      </p>
                      <p className="text-[10.5px] text-muted-foreground/80">
                        Click to add link
                      </p>
                    </div>
                  </motion.button>
                )}
              </AnimatePresence>
            );
          })}
        </div>

        {invalidCount > 0 && (
          <div className="flex items-center gap-2 rounded-xl border border-warning-border bg-warning-soft/65 px-3 py-2 text-[11px] font-medium text-warning-foreground">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>
              {invalidCount} pasted link{invalidCount === 1 ? " was" : "s were"}{" "}
              invalid or expired and skipped automatically.
            </span>
          </div>
        )}
      </Card>
    </div>
  );
}
