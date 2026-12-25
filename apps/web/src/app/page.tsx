import {
  APP_NAME,
  type HealthResponse,
  healthResponseSchema,
} from "@repo/shared";
import { Suspense } from "react";
import { CategoryFilter } from "@/components/category-filter";
import { GreetingTester } from "@/components/greeting-tester";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { API_URL, api } from "@/lib/api";

export const dynamic = "force-dynamic";

async function fetchHealth(): Promise<HealthResponse | null> {
  try {
    const response = await api.health.$get(undefined, {
      init: { cache: "no-store" },
    });
    if (!response.ok) return null;
    const parsed = healthResponseSchema.safeParse(await response.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export default async function HomePage() {
  const health = await fetchHealth();

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-6 px-6 py-16">
      <header className="flex items-start justify-between gap-4">
        <div className="space-y-2">
          <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
            pnpm &bull; Bun &bull; Next.js &bull; Hono &bull; Drizzle
          </p>
          <h1 className="text-3xl font-semibold tracking-tight">{APP_NAME}</h1>
          <p className="text-sm text-muted-foreground">
            Phase 1 foundation with canonical Zod enums, Drizzle PostgreSQL
            schema, unstorage caching, rate limiting, and Better Auth RBAC.
          </p>
        </div>
        <ThemeToggle />
      </header>

      <section className="rounded-xl border border-border bg-surface p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium">API Health</h2>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
              health
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
            }`}
          >
            {health ? `online (${health.runtime})` : "unreachable"}
          </span>
        </div>
        <p className="mt-2 font-mono text-xs text-muted-foreground">
          {API_URL}/health
        </p>
        {health ? (
          <p className="mt-2 text-xs text-muted-foreground">
            Last checked: {health.timestamp}
          </p>
        ) : (
          <p className="mt-2 text-xs text-muted-foreground">
            Start the backend with{" "}
            <code className="rounded bg-surface-muted px-1.5 py-0.5 text-foreground">
              pnpm dev:api
            </code>
          </p>
        )}
      </section>

      <section className="rounded-xl border border-border bg-surface p-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-medium">URL-Synced Category Filter</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Synced to <code className="text-foreground">?category=...</code>{" "}
              via <code className="text-foreground">nuqs</code> and{" "}
              <code className="text-foreground">@repo/shared</code>.
            </p>
          </div>
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm">
                Stack Info
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogTitle>Radix UI Dialog Ready</DialogTitle>
              <DialogDescription>
                Tailwind CSS v4 theme tokens, next-themes, TanStack Query, nuqs,
                and Radix UI primitives are configured.
              </DialogDescription>
            </DialogContent>
          </Dialog>
        </div>
        <Suspense fallback={<div className="mt-3 h-8" />}>
          <CategoryFilter />
        </Suspense>
      </section>

      <section className="rounded-xl border border-border bg-surface p-5">
        <h2 className="text-sm font-medium">Test Typed RPC Client</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Calls <code className="text-foreground">GET /api/hello?name=...</code>{" "}
          via TanStack Query +{" "}
          <code className="text-foreground">hc&lt;AppType&gt;()</code>.
        </p>
        <GreetingTester />
      </section>
    </main>
  );
}
