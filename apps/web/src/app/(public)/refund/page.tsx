import { BackLink } from "@/components/ui/back-link";

export default function RefundPolicyPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="space-y-6 rounded-2xl border border-border bg-surface p-6 shadow-xs sm:p-8">
        <div>
          <p className="text-xs font-bold tracking-wider text-accent-text uppercase">
            Policies
          </p>
          <h1 className="mt-1 text-2xl font-extrabold text-foreground">
            Refund Policy
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Last updated: December 2026
          </p>
        </div>

        <section className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            Checking marks, viewing shift averages, histogram analysis, and
            downloading your provisional scorecard on RankPulse are currently
            provided free of charge.
          </p>
          <p>
            Note that official answer-key objection fees (for example, ₹100 per
            question on SSC portals) are paid directly to the respective
            examination board on their official website — RankPulse does not
            collect or refund government exam challenge fees.
          </p>
        </section>

        <div className="pt-2">
          <BackLink href="/" variant="subtle">
            Back to Home
          </BackLink>
        </div>
      </div>
    </main>
  );
}
