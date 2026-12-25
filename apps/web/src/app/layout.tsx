import { APP_NAME } from "@repo/shared";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Providers } from "@/components/providers";
import { SiteHeader } from "@/components/site-header";
import "./globals.css";

export const metadata: Metadata = {
  title: APP_NAME,
  description:
    "Exam analytics and rank predictor platform built with Next.js, Hono, Drizzle, and Bun",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen bg-background text-foreground antialiased">
        <Providers>
          <SiteHeader />
          <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">{children}</div>
        </Providers>
      </body>
    </html>
  );
}
