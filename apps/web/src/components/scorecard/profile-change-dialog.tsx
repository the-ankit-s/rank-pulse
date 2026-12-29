"use client";

import {
  GENDERS,
  type Gender,
  HORIZONTAL_CATEGORIES,
  type HorizontalCategory,
  INDIAN_STATES_UTS,
  PAPER_LANGUAGES,
  type PaperLanguage,
  type ProfileDetailsSnapshot,
  type RegionCode,
  type RegionType,
  RRB_ZONES,
  VERTICAL_CATEGORIES,
  type VerticalCategory,
} from "@repo/shared";
import { useMutation } from "@tanstack/react-query";
import {
  ArrowRight,
  Clock,
  KeyRound,
  Loader2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { extractApiError } from "@/lib/http";
import { publicApi } from "@/lib/public-api";

export function ProfileChangeDialog({
  open,
  onOpenChange,
  submissionId,
  regionType,
  current,
  draft,
  hasPasscode,
  usedCorrections,
  lastResolution,
  onResolved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  submissionId: string;
  regionType: RegionType;
  current: ProfileDetailsSnapshot;
  draft?: ProfileDetailsSnapshot | null;
  hasPasscode: boolean;
  usedCorrections: number;
  lastResolution?: {
    status: "AUTO_APPROVED" | "APPROVED" | "REJECTED";
    reviewedAt: string;
    resolutionNote: string | null;
  } | null;
  onResolved: () => void;
}) {
  const [verticalCategory, setVerticalCategory] = useState<VerticalCategory>(
    draft?.verticalCategory ?? current.verticalCategory,
  );
  const [horizontalCategory, setHorizontalCategory] =
    useState<HorizontalCategory>(
      draft?.horizontalCategory ?? current.horizontalCategory,
    );
  const [gender, setGender] = useState<Gender>(draft?.gender ?? current.gender);
  const [regionCode, setRegionCode] = useState<string>(
    draft?.regionCode ?? current.regionCode ?? "",
  );
  const [paperLanguage, setPaperLanguage] = useState<PaperLanguage>(
    draft?.paperLanguage ?? current.paperLanguage,
  );
  const [password, setPassword] = useState("");
  const [note, setNote] = useState("");
  const idemRef = useRef<{ sig: string; key: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setVerticalCategory(draft?.verticalCategory ?? current.verticalCategory);
    setHorizontalCategory(
      draft?.horizontalCategory ?? current.horizontalCategory,
    );
    setGender(draft?.gender ?? current.gender);
    setRegionCode(draft?.regionCode ?? current.regionCode ?? "");
    setPaperLanguage(draft?.paperLanguage ?? current.paperLanguage);
    setPassword("");
    setNote("");
  }, [open, draft, current]);

  const regionOptions =
    regionType === "RRB_ZONES_21" ? RRB_ZONES : INDIAN_STATES_UTS;

  const regionLabel = regionType === "RRB_ZONES_21" ? "RRB Zone" : "State / UT";

  const diffs = useMemo(() => {
    const items: Array<{ label: string; from: string; to: string }> = [];
    if (verticalCategory !== current.verticalCategory) {
      items.push({
        label: "Category",
        from: current.verticalCategory,
        to: verticalCategory,
      });
    }
    if (horizontalCategory !== current.horizontalCategory) {
      items.push({
        label: "Horizontal",
        from: current.horizontalCategory,
        to: horizontalCategory,
      });
    }
    if (gender !== current.gender) {
      items.push({
        label: "Gender",
        from: current.gender,
        to: gender,
      });
    }
    const curRegion = current.regionCode ?? "";
    if (regionCode !== curRegion) {
      items.push({
        label: regionLabel,
        from: curRegion || "—",
        to: regionCode || "—",
      });
    }
    if (paperLanguage !== current.paperLanguage) {
      items.push({
        label: "Language",
        from: current.paperLanguage,
        to: paperLanguage,
      });
    }
    return items;
  }, [
    current,
    verticalCategory,
    horizontalCategory,
    gender,
    regionCode,
    paperLanguage,
    regionLabel,
  ]);

  const hasChanges = diffs.length > 0;
  const hasValidRegion = regionCode.trim().length > 0;
  const isAutoEligible =
    usedCorrections === 0 && (!hasPasscode || password.trim().length > 0);

  const submitMutation = useMutation({
    mutationFn: () => {
      let ownerToken: string | undefined;
      try {
        ownerToken =
          window.localStorage.getItem(`rm-owner-token:${submissionId}`) ??
          undefined;
      } catch {
        ownerToken = undefined;
      }
      const payload = {
        verticalCategory,
        horizontalCategory,
        gender,
        regionCode: regionCode as RegionCode,
        paperLanguage,
        extraFields: draft?.extraFields ?? current.extraFields ?? {},
        note: note.trim() || undefined,
        password: password || undefined,
        ownerToken,
      };
      const sig = JSON.stringify({
        submissionId,
        verticalCategory,
        horizontalCategory,
        gender,
        regionCode,
        paperLanguage,
        note: note.trim(),
      });
      if (!idemRef.current || idemRef.current.sig !== sig) {
        idemRef.current = {
          sig,
          key:
            typeof crypto !== "undefined" && "randomUUID" in crypto
              ? `pc-${crypto.randomUUID()}`
              : `pc-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`,
        };
      }
      return publicApi.requestProfileChange(
        submissionId,
        payload,
        idemRef.current.key,
      );
    },
    onSuccess: (res) => {
      idemRef.current = null;
      try {
        window.sessionStorage.removeItem(`rm-change-draft:${submissionId}`);
      } catch {
        // Ignore storage errors.
      }
      if (res.status === "AUTO_APPROVED") {
        toast.success("Details updated automatically!");
      } else {
        toast.success("Sent to admin for review.");
      }
      onOpenChange(false);
      onResolved();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] w-[calc(100vw-1.5rem)] max-w-xl overflow-y-auto rounded-2xl border border-border bg-surface p-0 shadow-2xl">
        <motion.div
          initial={{ opacity: 0, scale: 0.97, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        >
          {/* Header Banner */}
          <div className="border-b border-border/80 bg-background/60 px-5 pt-5 pb-4 pr-12 sm:px-6">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent ring-1 ring-accent-border">
                <ShieldCheck className="h-4.5 w-4.5" />
              </span>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <DialogTitle className="text-base font-bold text-foreground">
                    Change Your Submitted Details
                  </DialogTitle>
                  {usedCorrections === 0 ? (
                    <Badge variant="safe" className="gap-1 text-[10px]">
                      <Sparkles className="h-3 w-3" />1 auto-update available
                      (24h)
                    </Badge>
                  ) : (
                    <Badge variant="warning" className="gap-1 text-[10px]">
                      <Clock className="h-3 w-3" />
                      Admin review required
                    </Badge>
                  )}
                </div>
                <DialogDescription className="text-xs text-muted-foreground">
                  {usedCorrections === 0
                    ? "Your first correction within 24 hours from the same device (or with your passcode) updates immediately. Later changes go to a moderator."
                    : "You already used your one-time automatic update. This request will be reviewed safely by an admin."}
                </DialogDescription>
              </div>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!hasChanges || !hasValidRegion) return;
              submitMutation.mutate();
            }}
            className="space-y-4 p-5 text-xs sm:p-6"
          >
            {lastResolution && (
              <div
                className={
                  lastResolution.status === "REJECTED"
                    ? "rounded-xl border border-danger-border bg-danger-soft/80 px-3.5 py-2.5 text-[11px] text-danger-foreground"
                    : "rounded-xl border border-success-border bg-success-soft/80 px-3.5 py-2.5 text-[11px] text-success-foreground"
                }
              >
                <strong>
                  Last decision:{" "}
                  {lastResolution.status === "AUTO_APPROVED"
                    ? "Auto-Approved"
                    : lastResolution.status === "APPROVED"
                      ? "Approved by Admin"
                      : "Declined by Admin"}
                </strong>{" "}
                <span className="opacity-75">
                  (
                  {new Date(lastResolution.reviewedAt).toLocaleDateString(
                    "en-IN",
                    {
                      day: "2-digit",
                      month: "short",
                    },
                  )}
                  )
                </span>
                {lastResolution.resolutionNote
                  ? ` — ${lastResolution.resolutionNote}`
                  : ""}
              </div>
            )}

            {/* Live Change Preview Strip */}
            <div className="rounded-xl border border-border bg-surface-muted/45 px-3.5 py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase">
                  Change Preview
                </span>
                {hasChanges && (
                  <span className="text-[10.5px] font-semibold text-accent-text tabular-nums">
                    {diffs.length} field{diffs.length > 1 ? "s" : ""} modified
                  </span>
                )}
              </div>

              <AnimatePresence mode="popLayout">
                {diffs.length === 0 ? (
                  <motion.p
                    key="empty"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="mt-1 text-[11px] text-muted-foreground"
                  >
                    Adjust any field below to preview your exact update before
                    submitting.
                  </motion.p>
                ) : (
                  <motion.div
                    key="chips"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    className="mt-2 flex flex-wrap gap-1.5"
                  >
                    {diffs.map((d) => (
                      <span
                        key={d.label}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-accent-border bg-accent-soft px-2.5 py-1 text-[11px] font-semibold text-accent-text"
                      >
                        <span className="font-sans text-[10px] opacity-80">
                          {d.label}:
                        </span>
                        <span className="font-mono line-through opacity-60">
                          {d.from}
                        </span>
                        <ArrowRight className="h-3 w-3 opacity-75" />
                        <span className="font-mono font-bold text-foreground">
                          {d.to}
                        </span>
                      </span>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Editable Profile Fields */}
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-[11px] font-semibold text-foreground">
                  Category
                </Label>
                <Select
                  value={verticalCategory}
                  onValueChange={(v) =>
                    setVerticalCategory(v as VerticalCategory)
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {VERTICAL_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-[11px] font-semibold text-foreground">
                  Horizontal Category
                </Label>
                <Select
                  value={horizontalCategory}
                  onValueChange={(v) =>
                    setHorizontalCategory(v as HorizontalCategory)
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {HORIZONTAL_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-[11px] font-semibold text-foreground">
                  Gender
                </Label>
                <Select
                  value={gender}
                  onValueChange={(v) => setGender(v as Gender)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {GENDERS.map((g) => (
                      <SelectItem key={g} value={g}>
                        {g}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-[11px] font-semibold text-foreground">
                  {regionLabel} <span className="text-danger">*</span>
                </Label>
                <Select value={regionCode} onValueChange={setRegionCode}>
                  <SelectTrigger>
                    <SelectValue placeholder={`Choose ${regionLabel}`} />
                  </SelectTrigger>
                  <SelectContent>
                    {regionOptions.map((r) => (
                      <SelectItem key={r.code} value={r.code}>
                        {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[10.5px] text-muted-foreground">
                  {regionType === "RRB_ZONES_21"
                    ? "Choose the RRB Zone you applied under — not your exam center."
                    : "Choose the state/UT from your application/domicile — not your exam center."}
                </p>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-[11px] font-semibold text-foreground">
                  Paper Language
                </Label>
                <Select
                  value={paperLanguage}
                  onValueChange={(v) => setPaperLanguage(v as PaperLanguage)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PAPER_LANGUAGES.map((l) => (
                      <SelectItem key={l.code} value={l.code}>
                        {l.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {hasPasscode && (
              <div className="space-y-1.5 rounded-xl border border-accent-border bg-accent-soft/35 p-3">
                <Label
                  htmlFor="pc-pass"
                  className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground"
                >
                  <KeyRound className="h-3.5 w-3.5 text-accent" />
                  Passcode Verification (optional for instant auto-approval)
                </Label>
                <Input
                  id="pc-pass"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Enter your scorecard passcode"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="bg-surface"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label
                  htmlFor="pc-note"
                  className="text-[11px] font-semibold text-foreground"
                >
                  Reason / Note{" "}
                  <span className="font-normal text-muted-foreground">
                    (Optional)
                  </span>
                </Label>
                <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                  {note.length}/300
                </span>
              </div>
              <Textarea
                id="pc-note"
                rows={2}
                maxLength={300}
                placeholder="e.g. Entered UR by mistake, my category is OBC"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/70 pt-3.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={
                  submitMutation.isPending || !hasChanges || !hasValidRegion
                }
                className="bg-accent text-accent-foreground hover:bg-accent/90"
              >
                {submitMutation.isPending ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Submitting...
                  </>
                ) : !hasValidRegion ? (
                  `Choose ${regionLabel}`
                ) : !hasChanges ? (
                  "No changes selected"
                ) : isAutoEligible ? (
                  "Apply Update"
                ) : (
                  "Send Request to Admin"
                )}
              </Button>
            </div>
          </form>
        </motion.div>
      </DialogContent>
    </Dialog>
  );
}
