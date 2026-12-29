import { BackLink } from "@/components/ui/back-link";

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="space-y-6 rounded-2xl border border-border bg-surface p-6 shadow-xs sm:p-8">
        <div>
          <p className="text-xs font-bold tracking-wider text-accent-text uppercase">
            Legal
          </p>
          <h1 className="mt-1 text-2xl font-extrabold text-foreground">
            Terms &amp; Conditions
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Last updated: December 2026
          </p>
        </div>

        <section className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            By submitting a response-sheet link or HTML file on RankPulse, you
            agree to use the platform for personal, non-commercial score
            estimation and analytics.
          </p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong className="text-foreground">Integrity checks:</strong>{" "}
              Manually uploaded HTML files are marked unverified and excluded
              from official ranks. Edited or conflicting payloads may be routed
              to quarantine to protect cohort accuracy.
            </li>
            <li>
              <strong className="text-foreground">Provisional rankings:</strong>{" "}
              All ranks, percentiles, normalized scores, and cutoff labels are
              estimates based on submitted sheets and may differ from official
              commission results.
            </li>
            <li>
              <strong className="text-foreground">Acceptable use:</strong>{" "}
              Automated scraping, abuse of submission queues, or attempts to
              tamper with score data are strictly prohibited.
            </li>
          </ul>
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
