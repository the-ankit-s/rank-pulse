import { Send } from "lucide-react";
import { BackLink } from "@/components/ui/back-link";

export default function ContactPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="space-y-6 rounded-2xl border border-border bg-surface p-6 shadow-xs sm:p-8">
        <div>
          <p className="text-xs font-bold tracking-wider text-accent-text uppercase">
            Support
          </p>
          <h1 className="mt-1 text-2xl font-extrabold text-foreground">
            Contact Us
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Need help with a scorecard, passcode reset, or data deletion
            request?
          </p>
        </div>

        <section className="space-y-4 text-sm leading-relaxed text-muted-foreground">
          <p>
            Reach our team through our official Telegram community channel for
            answer-key parsing issues, shift corrections, or general support.
            Never share your response-sheet link publicly in group chats.
          </p>
          <a
            href="https://t.me/RankPulse"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-lg bg-info px-4 py-2.5 text-xs font-bold text-on-solid shadow-xs transition-colors hover:bg-info/90"
          >
            <Send className="h-3.5 w-3.5" />
            Message @RankPulse on Telegram
          </a>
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
