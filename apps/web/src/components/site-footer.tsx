"use client";

import { APP_NAME, APP_TAGLINE } from "@repo/shared";
import { Send } from "lucide-react";
import Link from "next/link";
import { BrandMark } from "@/components/brand-mark";
import { usePublicSiteConfig } from "@/lib/public-api";

export function SiteFooter() {
  const { data: siteConfig } = usePublicSiteConfig();
  const handle = siteConfig?.telegramHandle ?? "@RankPulse";
  const telegramUrl = siteConfig?.telegramUrl ?? "https://t.me/RankPulse";

  return (
    <footer className="mt-14 border-t border-success/25 bg-footer-bg text-on-solid">
      <div className="mx-auto max-w-6xl px-4 py-9 sm:px-6">
        <div className="grid gap-7 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-2.5">
            <BrandMark
              variant="onDark"
              size="lg"
              subtitle={siteConfig?.tagline ?? APP_TAGLINE}
            />
            <p className="max-w-xs text-[11px] leading-relaxed text-on-solid/70">
              Multi-shift normalization, accuracy analytics, and rank prediction
              for SSC, Railway RRB, and State exams.
            </p>
          </div>

          <div className="space-y-2.5">
            <h2 className="text-[11px] font-bold tracking-wider text-on-solid/65 uppercase">
              Quick Links
            </h2>
            <ul className="space-y-1.5 text-xs text-on-solid/85">
              <li>
                <Link
                  href="/"
                  className="transition-colors hover:text-on-solid"
                >
                  Home
                </Link>
              </li>
              <li>
                <Link
                  href="/exam/universal"
                  className="transition-colors hover:text-on-solid"
                >
                  Universal Marks Calculator
                </Link>
              </li>
              <li>
                <Link
                  href="/admin"
                  className="text-on-solid/65 transition-colors hover:text-on-solid"
                >
                  Admin Console
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h2 className="text-[11px] font-bold tracking-wider text-on-solid/65 uppercase">
              Community &amp; Updates
            </h2>
            <p className="text-[11px] leading-relaxed text-on-solid/75">
              Shift difficulty updates, answer key revisions, and expected
              cutoffs posted directly on Telegram.
            </p>
            <a
              href={telegramUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-accent-foreground shadow-xs transition-opacity hover:opacity-90"
            >
              <Send className="h-3.5 w-3.5" />
              Join {handle}
            </a>
          </div>
        </div>

        <div className="mt-7 rounded-xl border border-on-solid/10 bg-on-solid/5 px-4 py-3 text-[11px] leading-relaxed text-on-solid/80">
          <p className="font-semibold text-on-solid">
            Disclaimer &amp; Privacy Notice (English / हिन्दी)
          </p>
          <p className="mt-0.5">
            {APP_NAME} is not affiliated with SSC, RRB, UP Police, or any
            government exam board. Ranks and normalized scores are provisional
            estimates based on submitted sheets. Raw response sheets are stored
            privately and never shared with third parties.
          </p>
          <p className="mt-0.5 text-on-solid/70">
            यह वेबसाइट SSC, RRB या किसी भी सरकारी परीक्षा बोर्ड से संबद्ध नहीं है। सभी
            रैंक और नॉर्मलाइज़्ड स्कोर अनंतिम अनुमान हैं। आपकी रिस्पॉन्स शीट निजी व एन्क्रिप्टेड
            रूप से सुरक्षित रखी जाती है।
          </p>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-on-solid/10 pt-5 text-[11px] text-on-solid/65">
          <p>
            &copy; {new Date().getFullYear()} {APP_NAME}. Educational rank
            prediction tool.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/contact" className="hover:text-on-solid">
              Contact
            </Link>
            <span>&bull;</span>
            <Link href="/privacy" className="hover:text-on-solid">
              Privacy
            </Link>
            <span>&bull;</span>
            <Link href="/terms" className="hover:text-on-solid">
              Terms
            </Link>
            <span>&bull;</span>
            <Link href="/disclaimer" className="hover:text-on-solid">
              Disclaimer
            </Link>
            <span>&bull;</span>
            <Link href="/refund" className="hover:text-on-solid">
              Refund Policy
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
