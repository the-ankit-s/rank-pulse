export default function LatestExamDetailLoading() {
  return (
    <main className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6 sm:py-6">
      <div className="flex items-center justify-between">
        <div className="h-4 w-28 animate-pulse rounded bg-surface-muted" />
        <div className="flex gap-2">
          <div className="h-8 w-24 animate-pulse rounded-lg bg-surface-muted" />
          <div className="h-8 w-20 animate-pulse rounded-lg bg-surface-muted" />
        </div>
      </div>

      <div className="h-44 w-full animate-pulse rounded-3xl bg-navy/20" />

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-8">
          <div className="h-48 animate-pulse rounded-2xl border border-border bg-surface" />
          <div className="h-56 animate-pulse rounded-2xl border border-border bg-surface" />
        </div>
        <div className="space-y-4 lg:col-span-4">
          <div className="h-44 animate-pulse rounded-2xl border border-border bg-surface" />
          <div className="h-44 animate-pulse rounded-2xl border border-border bg-surface" />
        </div>
      </div>
    </main>
  );
}
