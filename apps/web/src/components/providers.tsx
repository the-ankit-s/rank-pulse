"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { ThemeProvider, useTheme } from "next-themes";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import { type ReactNode, useEffect, useState } from "react";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { extractApiError } from "@/lib/http";

function LegacyDarkThemeMigration() {
  const { theme, setTheme } = useTheme();
  useEffect(() => {
    if (theme === "dark") {
      setTheme("dimmed");
    }
  }, [theme, setTheme]);
  return null;
}

function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= 2) return false;
  const { status } = extractApiError(error);
  // Never retry auth/permission/not-found/validation errors.
  if (
    status === 400 ||
    status === 401 ||
    status === 403 ||
    status === 404 ||
    status === 422
  ) {
    return false;
  }
  return status === 0 || status === 408 || status === 429 || status >= 500;
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false,
            retry: shouldRetryQuery,
            retryDelay: (attempt) => Math.min(500 * 3 ** attempt, 4_000),
          },
        },
      }),
  );

  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="light"
      themes={["light", "dimmed"]}
      enableSystem={false}
      disableTransitionOnChange
    >
      <LegacyDarkThemeMigration />
      <QueryClientProvider client={queryClient}>
        <TooltipProvider delayDuration={150}>
          <NuqsAdapter>{children}</NuqsAdapter>
          <Toaster richColors position="bottom-right" />
        </TooltipProvider>
        {process.env.NODE_ENV === "development" && (
          <ReactQueryDevtools initialIsOpen={false} />
        )}
      </QueryClientProvider>
    </ThemeProvider>
  );
}
