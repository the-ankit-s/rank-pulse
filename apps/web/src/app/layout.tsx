import { APP_NAME, APP_TAGLINE } from "@repo/shared";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Providers } from "@/components/providers";
import { env } from "@/env";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  applicationName: APP_NAME,
  title: {
    default: `${APP_NAME} — Score Calculator & Rank Predictor`,
    template: `%s · ${APP_NAME}`,
  },
  description: `${APP_TAGLINE} Exact fixed-point response-sheet scoring, shift normalization, What-If diagnostics, and rank prediction for SSC, RRB, and State exams.`,
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
  },
  openGraph: {
    type: "website",
    siteName: APP_NAME,
    title: `${APP_NAME} — Score Calculator & Rank Predictor`,
    description: `${APP_TAGLINE} Exact fixed-point scoring and normalization for SSC, RRB, and State exams.`,
  },
  twitter: {
    card: "summary_large_image",
    title: `${APP_NAME} — Score Calculator & Rank Predictor`,
    description: APP_TAGLINE,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen bg-background text-foreground antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
