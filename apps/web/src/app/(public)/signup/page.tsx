"use client";

import { UserPlus } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AuthForm, sanitizeNextPath } from "@/components/auth/auth-form";
import { BackLink } from "@/components/ui/back-link";

function SignupContent() {
  const router = useRouter();
  const params = useSearchParams();
  const nextPath = sanitizeNextPath(params.get("next"));

  return (
    <main className="mx-auto max-w-md px-4 py-10 sm:py-14">
      <div className="mb-4">
        <BackLink href="/">Home</BackLink>
      </div>
      <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
        <div className="mb-4 flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent-text">
            <UserPlus className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-foreground">
              Create your student account
            </h1>
            <p className="text-xs text-muted-foreground">
              Sync scorecards, check final keys, and manage profile details.
            </p>
          </div>
        </div>
        <AuthForm
          defaultMode="signup"
          nextPath={nextPath}
          onSuccess={(target) => router.replace(target)}
        />
      </div>
    </main>
  );
}

export default function SignupPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-md px-4 py-16 text-center text-sm text-muted-foreground">
          Loading sign up...
        </div>
      }
    >
      <SignupContent />
    </Suspense>
  );
}
