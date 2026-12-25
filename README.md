# Monorepo Starter (pnpm + Next.js + Hono on Bun)

A minimal pnpm workspace monorepo without Turborepo:

- **`apps/web`** (`@repo/web`) — Next.js App Router frontend with Tailwind CSS v4 and typed Hono RPC client
- **`apps/api`** (`@repo/api`) — Hono v5 backend running on Bun with Pino logging
- **`packages/shared`** (`@repo/shared`) — Shared TypeScript types and constants

## Prerequisites

- [Node.js](https://nodejs.org/) `>= 22.12.0`
- [pnpm](https://pnpm.io/) `>= 10.0.0` (configured for `11.11.0`)
- [Bun](https://bun.sh/) `>= 1.2`

## Getting Started

1. Install dependencies:

   ```bash
   pnpm install
   ```

2. (Optional) Copy environment variable templates:

   ```bash
   cp apps/api/.env.example apps/api/.env
   cp apps/web/.env.example apps/web/.env.local
   ```

   Defaults work out of the box (`api` on `http://localhost:3001`, `web` on `http://localhost:3000`).

3. Run both apps in parallel using `concurrently`:

   ```bash
   pnpm dev
   ```

   Or run them in separate terminals:

   ```bash
   pnpm dev:api
   pnpm dev:web
   ```

## Scripts

| Command          | Description                                              |
| ---------------- | -------------------------------------------------------- |
| `pnpm dev`       | Run `apps/api` and `apps/web` with `concurrently`        |
| `pnpm dev:api`   | Run the Hono API with `bun --watch`                      |
| `pnpm dev:web`   | Run the Next.js frontend dev server                      |
| `pnpm build`     | Build workspace packages in topological order            |
| `pnpm start:api` | Run the built Bun API bundle (`dist/index.js`)           |
| `pnpm start:web` | Start the built Next.js server                           |
| `pnpm typecheck` | Run `tsc --noEmit` across all workspaces                 |
| `pnpm test`      | Run tests across workspaces (`bun test` in `@repo/api`)  |
| `pnpm lint`      | Check formatting, imports, and lint rules with Biome     |
| `pnpm lint:fix`  | Auto-fix lint issues, imports, and formatting with Biome |
| `pnpm format`    | Format files with Biome                                  |

## Logging

`@repo/api` uses [Pino](https://getpino.io/) for request, error (`onError`), and process-level error logging (`unhandledRejection` / `uncaughtException`):

- Development defaults to readable output via `pino-pretty` (`LOG_PRETTY=true`).
- Production (`NODE_ENV=production` or `LOG_PRETTY=false`) writes structured JSON logs.
- Adjust verbosity with `LOG_LEVEL` (defaults to `info`).

## Validation (Zod)

[Zod](https://zod.dev/) v4 is pinned in `pnpm-workspace.yaml` (`catalog:`) and shared across all packages:

- **Shared API schemas**: `packages/shared/src/index.ts` defines request, response, and error schemas (`healthResponseSchema`, `helloQuerySchema`, `helloResponseSchema`, `validationErrorResponseSchema`) and infers TypeScript types from them.
- **API routes**: `apps/api/src/app.ts` uses Hono v5's built-in Standard Schema support (`defineHandler` from `hono/handler`) to validate both request queries and responses, returning structured `400` JSON errors on invalid input.
- **Environment variables**: `apps/api/src/env.ts` (`NODE_ENV`, `PORT`, `CORS_ORIGIN`, `LOG_LEVEL`, `LOG_PRETTY`) and `apps/web/src/env.ts` (`NEXT_PUBLIC_API_URL`) validate env vars on startup with `parseEnv()` and fail fast with formatted errors.

## End-to-End Type Safety

- Shared domain types live in `@repo/shared` and are exported directly from TypeScript source (`transpilePackages` in Next.js, native TS in Bun).
- The API separates route definition (`apps/api/src/app.ts`, exporting `AppType`) from server startup (`apps/api/src/index.ts`), so `apps/web` imports `type { AppType } from "@repo/api/app"` into `hc<AppType>()` with zero runtime coupling.
