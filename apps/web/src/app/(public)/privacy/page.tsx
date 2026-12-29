import { BackLink } from "@/components/ui/back-link";

export default function PrivacyPolicyPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="space-y-6 rounded-2xl border border-border bg-surface p-6 shadow-xs sm:p-8">
        <div>
          <p className="text-xs font-bold tracking-wider text-accent-text uppercase">
            Legal &amp; DPDP Notice
          </p>
          <h1 className="mt-1 text-2xl font-extrabold text-foreground">
            Privacy Policy
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Last updated: December 2026
          </p>
        </div>

        <section className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            RankPulse collects only the response-sheet data and exam metadata
            required to calculate raw scores, shift-wise normalization, rank
            estimates, and answer-key revision diffs.
          </p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong className="text-foreground">Private storage:</strong>{" "}
              Submitted candidate metadata and raw response-sheet HTML copies
              are stored strictly inside private internal encrypted storage
              protected by role-based access control.
            </li>
            <li>
              <strong className="text-foreground">No third-party sales:</strong>{" "}
              We never sell, rent, or expose raw candidate response sheets to
              third parties or public endpoints.
            </li>
            <li>
              <strong className="text-foreground">Public leaderboard:</strong>{" "}
              Other candidates&apos; names and roll numbers are
              deterministically masked on the public Top Rankers board.
            </li>
            <li>
              <strong className="text-foreground">No portal passwords:</strong>{" "}
              We never ask for official SSC/RRB portal passwords. Any optional
              access passcode you set on RankPulse is hashed using Argon2id.
            </li>
          </ul>
          <p className="rounded-xl border border-border bg-surface-muted/50 p-4 text-xs">
            यह वेबसाइट आपकी रिस्पॉन्स शीट केवल मार्क्स, रैंक और नॉर्मलाइज़ेशन की गणना के लिए
            निजी व एन्क्रिप्टेड स्टोरेज में सुरक्षित रखती है। सार्वजनिक टॉप रैंकर्स बोर्ड पर अन्य
            अभ्यर्थियों के नाम और रोल नंबर मास्क किए जाते हैं।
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
