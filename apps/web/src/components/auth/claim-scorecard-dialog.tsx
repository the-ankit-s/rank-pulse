"use client";

import { KeyRound, RefreshCw, ShieldCheck, Smartphone } from "lucide-react";
import { ClaimScorecardForm } from "@/components/auth/claim-scorecard-form";
import { QuickAuthModal } from "@/components/auth/quick-auth-modal";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useSession } from "@/lib/auth-client";
import { usePublicExamCycles } from "@/lib/public-api";

export function ClaimScorecardDialog({
  open,
  onOpenChange,
  examCycleId,
  examName,
  rollNumber,
  lockExamCycle = false,
  onClaimed,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  examCycleId?: string;
  examName?: string;
  rollNumber?: string;
  lockExamCycle?: boolean;
  onClaimed?: (submissionId: string) => void;
}) {
  const { data: sessionData } = useSession();
  const isSignedIn = Boolean(sessionData?.user);
  const cyclesQuery = usePublicExamCycles();
  const examCycles = cyclesQuery.data?.examCycles ?? [];

  if (open && !isSignedIn) {
    return (
      <QuickAuthModal
        open={open}
        onOpenChange={onOpenChange}
        title="Sign in to claim your scorecard"
        description="Sign in once with Google (or email) so we can link this scorecard safely to your account."
      />
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md rounded-2xl">
        <div className="space-y-1 pr-6">
          <DialogTitle className="flex items-center gap-2 text-base font-extrabold tracking-tight">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent-soft text-accent-text">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <span>Claim Scorecard</span>
          </DialogTitle>
          <DialogDescription className="text-xs leading-relaxed">
            {examName
              ? `Link your ${examName} scorecard right here without leaving this page.`
              : "Link a guest scorecard to your account using your saved link, enckey, or passcode."}
          </DialogDescription>
        </div>

        {/* Concise benefits strip */}
        <div className="mt-1 grid grid-cols-3 gap-1.5 rounded-xl border border-border bg-surface-muted/40 p-2 text-center text-[10.5px] font-medium text-muted-foreground">
          <span className="flex flex-col items-center gap-1">
            <RefreshCw className="h-3.5 w-3.5 text-accent" />
            Final Key Sync
          </span>
          <span className="flex flex-col items-center gap-1">
            <KeyRound className="h-3.5 w-3.5 text-success" />
            Protected Edits
          </span>
          <span className="flex flex-col items-center gap-1">
            <Smartphone className="h-3.5 w-3.5 text-accent" />
            Any Device
          </span>
        </div>

        <div className="mt-2">
          <ClaimScorecardForm
            examCycles={examCycles}
            defaultExamCycleId={examCycleId}
            defaultRollNumber={rollNumber}
            lockExamCycle={lockExamCycle}
            compact
            onSuccess={(subId) => {
              onOpenChange(false);
              onClaimed?.(subId);
            }}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
