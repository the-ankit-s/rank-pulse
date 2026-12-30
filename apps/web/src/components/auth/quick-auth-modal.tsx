"use client";

import { useRouter } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

export function QuickAuthModal({
  open,
  onOpenChange,
  defaultMode = "signin",
  nextPath,
  title = "Sign in to RankPulse",
  description = "Save scorecards across devices, check final answer key updates, and manage your profile.",
  redirectOnSuccess = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultMode?: "signin" | "signup";
  nextPath?: string;
  title?: string;
  description?: string;
  redirectOnSuccess?: boolean;
}) {
  const router = useRouter();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
        <AuthForm
          compact
          defaultMode={defaultMode}
          nextPath={nextPath}
          onSuccess={(target) => {
            onOpenChange(false);
            if (redirectOnSuccess) {
              router.push(target);
            }
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
