"use client";

import {
  CheckCircle2,
  ClipboardPaste,
  KeyRound,
  Link2,
  Loader2,
  ShieldAlert,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useClaimSubmissionMutation } from "@/lib/account-api";
import { extractApiError } from "@/lib/http";
import type { PublicExamCycle } from "@/lib/public-api";
import { cn } from "@/lib/utils";

function looksLikeUrl(raw: string): boolean {
  return /^https?:\/\//i.test(raw.trim());
}

export function ClaimScorecardForm({
  examCycles,
  defaultExamCycleId,
  defaultRollNumber,
  lockExamCycle = false,
  compact = false,
  onSuccess,
}: {
  examCycles: PublicExamCycle[];
  defaultExamCycleId?: string;
  defaultRollNumber?: string;
  lockExamCycle?: boolean;
  compact?: boolean;
  onSuccess?: (submissionId: string) => void;
}) {
  const claimMutation = useClaimSubmissionMutation();

  const [mode, setMode] = useState<"url" | "passcode">("url");
  const [urlOrKey, setUrlOrKey] = useState("");
  const [cycleId, setCycleId] = useState(
    defaultExamCycleId ?? examCycles[0]?.id ?? "",
  );
  const [rollNumber, setRollNumber] = useState(defaultRollNumber ?? "");
  const [passcode, setPasscode] = useState("");
  const [blockedAlert, setBlockedAlert] = useState<{
    title: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (defaultExamCycleId) {
      setCycleId(defaultExamCycleId);
    } else if (!cycleId && examCycles[0]?.id) {
      setCycleId(examCycles[0].id);
    }
  }, [defaultExamCycleId, cycleId, examCycles]);

  useEffect(() => {
    if (defaultRollNumber) {
      setRollNumber(defaultRollNumber);
    }
  }, [defaultRollNumber]);

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        toast.info("Clipboard is empty.");
        return;
      }
      setUrlOrKey(text.trim());
    } catch {
      toast.info("Paste manually with Ctrl+V.");
    }
  };

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setBlockedAlert(null);
    try {
      if (mode === "url") {
        const trimmed = urlOrKey.trim();
        if (!trimmed) return;
        const scopeCycle = lockExamCycle ? defaultExamCycleId : undefined;
        const payload = looksLikeUrl(trimmed)
          ? {
              sourceUrl: trimmed,
              ...(scopeCycle ? { examCycleId: scopeCycle } : {}),
            }
          : {
              enckey: trimmed,
              ...(scopeCycle ? { examCycleId: scopeCycle } : {}),
            };
        const res = await claimMutation.mutateAsync(payload);
        if (res.warning) {
          toast.warning(res.warning);
        } else {
          toast.success(
            res.alreadyOwned
              ? "Already linked to your account."
              : "Scorecard claimed and linked to your account!",
          );
        }
        setUrlOrKey("");
        onSuccess?.(res.submissionId);
      } else {
        if (!cycleId || !rollNumber.trim() || !passcode) return;
        const res = await claimMutation.mutateAsync({
          examCycleId: cycleId,
          rollNumber: rollNumber.trim(),
          password: passcode,
        });
        if (res.warning) {
          toast.warning(res.warning);
        } else {
          toast.success(
            res.alreadyOwned
              ? "Already linked to your account."
              : "Scorecard claimed and linked to your account!",
          );
        }
        setPasscode("");
        if (!defaultRollNumber) setRollNumber("");
        onSuccess?.(res.submissionId);
      }
    } catch (err) {
      const info = extractApiError(err);
      if (info.code === "ALREADY_CLAIMED") {
        setBlockedAlert({
          title: "Already claimed by another account",
          message: info.message,
        });
        return;
      }
      if (info.code === "SUSPICIOUS_CLAIM") {
        setBlockedAlert({
          title: "Claim blocked for account safety",
          message: info.message,
        });
        return;
      }
      toast.error(info.message);
    }
  };

  const detectedAs = urlOrKey.trim()
    ? looksLikeUrl(urlOrKey)
      ? "Full URL detected"
      : "enckey detected"
    : null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-background p-1">
        <button
          type="button"
          onClick={() => {
            setMode("url");
            setBlockedAlert(null);
          }}
          className={cn(
            "inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors",
            mode === "url"
              ? "bg-accent text-accent-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Link2 className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">URL / enckey</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setMode("passcode");
            setBlockedAlert(null);
          }}
          className={cn(
            "inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors",
            mode === "passcode"
              ? "bg-accent text-accent-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <KeyRound className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Roll + Passcode</span>
        </button>
      </div>

      <form onSubmit={handleClaim} className="space-y-3.5">
        {mode === "url" ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="claim-form-url" className="text-xs font-semibold">
                Answer Key URL or <code className="font-mono">enckey</code>
              </Label>
              {detectedAs && (
                <span className="rounded-full border border-success-border bg-success-soft px-2 py-0.5 text-[10px] font-semibold text-success-foreground">
                  {detectedAs}
                </span>
              )}
            </div>
            <div className="flex gap-2">
              <Input
                id="claim-form-url"
                required
                placeholder="https://sscexams.cbexams.com/...?enckey=... or enckey"
                value={urlOrKey}
                onChange={(e) => {
                  setUrlOrKey(e.target.value);
                  if (blockedAlert) setBlockedAlert(null);
                }}
                className="font-mono text-xs"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handlePaste()}
                className="h-9 shrink-0"
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                Paste
              </Button>
            </div>
            <p className="rounded-xl border border-success-border/70 bg-success-soft/50 px-3 py-2 text-[11px] leading-snug text-success-foreground">
              <strong>Expired links still work.</strong> We match against the
              link saved inside RankPulse — SSC/RRB is not re-fetched.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div
              className={cn(
                "grid items-end gap-3",
                compact || lockExamCycle ? "sm:grid-cols-2" : "sm:grid-cols-3",
              )}
            >
              {!lockExamCycle && (
                <div className="space-y-1.5 sm:col-span-full lg:col-span-1">
                  <Label
                    htmlFor="claim-form-cycle"
                    className="text-xs font-semibold"
                  >
                    Exam
                  </Label>
                  <select
                    id="claim-form-cycle"
                    className="flex h-9 w-full rounded-md border border-border bg-surface px-3 text-xs text-foreground"
                    value={cycleId}
                    onChange={(e) => setCycleId(e.target.value)}
                  >
                    {examCycles.map((ec) => (
                      <option key={ec.id} value={ec.id}>
                        {ec.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="space-y-1.5">
                <Label
                  htmlFor="claim-form-roll"
                  className="text-xs font-semibold"
                >
                  Roll Number
                </Label>
                <Input
                  id="claim-form-roll"
                  required
                  placeholder="e.g. 226130049110"
                  value={rollNumber}
                  onChange={(e) => {
                    setRollNumber(e.target.value);
                    if (blockedAlert) setBlockedAlert(null);
                  }}
                  className="font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <Label
                  htmlFor="claim-form-pass"
                  className="flex items-center justify-between gap-2 text-xs font-semibold"
                >
                  <span>Passcode</span>
                  <span className="rounded bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                    Only if set
                  </span>
                </Label>
                <Input
                  id="claim-form-pass"
                  type="password"
                  required
                  placeholder="Enter passcode you set"
                  value={passcode}
                  onChange={(e) => {
                    setPasscode(e.target.value);
                    if (blockedAlert) setBlockedAlert(null);
                  }}
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-info-border/70 bg-info-soft/50 px-3 py-2 text-[11px] leading-snug text-info-foreground">
              <span>
                <strong>Passcode is only required if you set one</strong> when
                submitting your sheet. Didn&apos;t set one?
              </span>
              <button
                type="button"
                onClick={() => {
                  setMode("url");
                  setBlockedAlert(null);
                }}
                className="shrink-0 font-bold underline underline-offset-2 hover:opacity-80"
              >
                Use URL / enckey
              </button>
            </div>
          </div>
        )}

        {blockedAlert && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-warning-border bg-warning-soft px-3.5 py-3 text-xs leading-relaxed text-warning-foreground"
          >
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="space-y-0.5">
              <p className="font-semibold">{blockedAlert.title}</p>
              <p>{blockedAlert.message}</p>
            </div>
          </div>
        )}

        <div className="flex justify-end pt-0.5">
          <Button
            type="submit"
            disabled={claimMutation.isPending}
            className={compact ? "w-full justify-center" : undefined}
          >
            {claimMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            Claim Scorecard
          </Button>
        </div>
      </form>
    </div>
  );
}
