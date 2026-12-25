---

trigger: always_on
description: Bun monorepo conventions, Biome formatting/linting, Drizzle + postgres.js patterns, Pino logging, and shared Zod contracts.
---

# Monorepo, Runtime & Tooling Standards

## Runtime & Package Hygiene

- Use **Bun** (`bun run`, `bun test`, `bunx`) for scripts, testing, and API execution.
- Validate workspace version consistency with `bunx manypkg check` whenever dependencies change across packages.
- Use `dotenv-cli` for loading environment files across workspace commands and `concurrently` for parallel dev orchestration (Next.js frontend + Hono API + background workers).
- Format and lint exclusively with `@biomejs/biome` (`bunx biome check --write`) enforced via `lint-staged`. Never add `.eslintrc` or `.prettierrc` files.

## Shared Contracts & Database Access

- Define all request, response, parser profile, normalization config, and exam-cycle schemas once using `zod` in the shared workspace package so both Hono validators and `react-hook-form` (`@hookform/resolvers/zod`) reuse the exact same source of truth.
- Connect PostgreSQL via `postgres` (`postgres.js`) with `drizzle-orm/postgres-js`. Manage schema changes exclusively with `drizzle-kit` SQL migrations—never run blind `drizzle-kit push` in production workflows.
- Use `unstorage` (backed by `ioredis` in production and memory/Redis L1+L2 layering) for hot reads: active parser JSON profiles, active normalization formulas, shift aggregate caches, and rank refresh timestamps.

## Structured Logging

- Use `pino` in backend services (`pino-pretty` only in local development) with request IDs, exam cycle IDs, and latency metrics.
- Never forward raw student HTML payloads or password hashes to third-party telemetry or external log aggregators; keep full unstripped student records exclusively in private internal Postgres / encrypted object storage.
