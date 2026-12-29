import { BackLink } from "@/components/ui/back-link";

export default function DisclaimerPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="space-y-6 rounded-2xl border border-border bg-surface p-6 shadow-xs sm:p-8">
        <div>
          <p className="text-xs font-bold tracking-wider text-accent-text uppercase">
            Important Notice
          </p>
          <h1 className="mt-1 text-2xl font-extrabold text-foreground">
            Disclaimer
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Last updated: December 2026
          </p>
        </div>

        <section className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            RankPulse is an independent educational analytics tool and is{" "}
            <strong className="text-foreground">
              not affiliated with, endorsed by, or connected to
            </strong>{" "}
            the Staff Selection Commission (SSC), Railway Recruitment Boards
            (RRB), UP Police, IBPS, or any government recruitment agency.
          </p>
          <p>
            Early exam-day submissions are not a random sample of all appearing
            candidates. Predicted overall ranks, shift difficulty orders,
            normalised scores, and cutoff labels (Safe / Borderline / Reach) are
            provisional estimates and should be verified against official board
            notifications.
          </p>
          <p className="rounded-xl border border-border bg-surface-muted/50 p-4 text-xs">
            यह वेबसाइट SSC, RRB, UP Police या किसी भी सरकारी परीक्षा बोर्ड से संबद्ध
            नहीं है। सभी रैंक, कटऑफ और नॉर्मलाइज़्ड स्कोर केवल अनंतिम अनुमान हैं। अंतिम निर्णय
            के लिए आधिकारिक परिणाम ही मान्य होंगे।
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
