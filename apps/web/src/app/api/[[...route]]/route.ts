export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Mounts the full Hono backend (`@repo/api/app`) inside Next.js App Router on
 * Node.js SSR compute so RankPulse can run 100% inside AWS Amplify Basic
 * (single origin, zero separate backend server).
 *
 * Uses dynamic import so `next build` never evaluates `apps/api/src/env.ts`
 * or opens a Postgres pool during static build/collection phases.
 */
async function dispatch(req: Request): Promise<Response> {
  const { app } = await import("@repo/api/app");
  return app.fetch(req);
}

export const GET = dispatch;
export const POST = dispatch;
export const PUT = dispatch;
export const PATCH = dispatch;
export const DELETE = dispatch;
export const OPTIONS = dispatch;
export const HEAD = dispatch;
