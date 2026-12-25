import { APP_NAME } from "@repo/shared";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Providers } from "@/components/providers";
import "./globals.css";

export const metadata: Metadata = {
  title: `${APP_NAME} — Score Calculator & Rank Predictor`,
  description:
    "Exact fixed-point response-sheet scoring, shift normalization, What-If diagnostics, and rank prediction for SSC, RRB, and State exams.",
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
