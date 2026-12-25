import { Send } from "lucide-react";
import Link from "next/link";
import { BrandLogoPill } from "@/components/site-header";

export function SiteFooter() {
  return (
    <footer className="mt-16 bg-[var(--footer-purple)] text-white">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-3">
            <BrandLogoPill />
            <p className="max-w-xs text-xs leading-relaxed text-purple-100">
              Score calculator, multi-shift normalisation, and rank prediction
              portal for SSC, Railway RRB, and State exams.
            </p>
          </div>

          <div className="space-y-3">
            <h2 className="text-xs font-bold tracking-wider text-purple-100 uppercase">
              Important Links
            </h2>
            <ul className="space-y-2 text-xs text-purple-50">
              <li>
                <Link href="/" className="hover:underline">
                  Home
                </Link>
              </li>
              <li>
                <Link href="/exam/universal" className="hover:underline">
                  Universal Marks Calculator
                </Link>
              </li>
              <li>
                <Link href="/admin" className="hover:underline">
                  Admin Console
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h2 className="text-xs font-bold tracking-wider text-purple-100 uppercase">
              Community &amp; Updates
            </h2>
            <p className="text-xs leading-relaxed text-purple-100">
              Join Telegram to get hard/easy shift analysis, expected cutoffs,
              and answer key updates.
            </p>
            <a
              href="https://t.me/Rankmitra"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-sky-400 px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-sky-300"
            >
              <Send className="h-3.5 w-3.5" />
              Join @Rankmitra on Telegram
            </a>
          </div>
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-6 text-[11px] text-purple-100">
          <p>
            &copy; {new Date().getFullYear()} RankMitra. Educational rank
            prediction tool.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <span>Privacy Policy</span>
            <span>&bull;</span>
            <span>Terms &amp; Conditions</span>
            <span>&bull;</span>
            <span>Disclaimer</span>
            <span>&bull;</span>
            <span>Refund Policy</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
