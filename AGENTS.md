# Exam Analytics & Rank Predictor SaaS — Core Architecture & Stack Invariants

## Domain Overview

Multi-exam competitive scorecard platform (SSC, RRB, State exams, plus Generic Fallback Calculator) supporting response-sheet URL/HTML ingestion, crowdsourced wrong-question detection, versioned normalization, shift analytics, post/zone cutoff simulation, interactive what-if diagnostics, and zero-deploy admin engines.

## Approved Tech Stack (Strict — Do Not Introduce Competing Packages)

- **Runtime & Monorepo:** Bun (`@types/bun`, `bun-types`), strict `typescript`, `@manypkg/cli`, `concurrently`, `dotenv-cli`, `@biomejs/biome`, `lint-staged`
- **Backend / API:** `hono`, `hono-rate-limiter`, `better-auth`, `drizzle-orm` + `postgres` (`postgres.js`) + `drizzle-kit`, `ioredis`, `unstorage`, `ofetch`, `zod`, `immer`, `pino` + `pino-pretty`
- **Frontend / Next.js:** `next`, `react`, `react-dom`, `@tanstack/react-query` (+ `@tanstack/react-query-devtools`), `@tanstack/react-virtual`, `react-hook-form` + `@hookform/resolvers`, `zustand`, `nuqs`, `next-themes`, `motion` (import from `motion/react`), `sonner`, `date-fns`
- **UI & Styling:** `tailwindcss` v4 (`@tailwindcss/postcss`, `postcss`), `clsx`, `tailwind-merge`, `@radix-ui/react-{dialog,dropdown-menu,popover,select,slider,slot,tabs,tooltip}`, `lucide-react`, `reicon-react`, `embla-carousel-react`
- **Video / Media:** `@vidstack/react`, `vidstack`, `hls.js`
- **Banned Substitutes:** NEVER add or generate code for Prisma, TypeORM, `pg`, Express, NextAuth, Axios, Redux, ESLint, Prettier, `framer-motion`, or Moment.js.

## Non-Negotiable Engineering Invariants

1. **Zero Arbitrary Code Execution:** The Config-Driven Response-Sheet Parser Engine and Versioned Normalization Formula Engine MUST execute declarative JSON and whitelisted math ASTs only. Never use `eval`, `new Function`, or dynamic script execution.
2. **Exact Fixed-Point Math:** All scoring, bonus marks, normalization formulas, accuracy percentages, and tentative-to-final score diffs MUST use PostgreSQL `NUMERIC` columns (via `drizzle-orm`) and fixed-point scaled `BigInt` decimal math in TypeScript—never native IEEE-754 floating point.
3. **Immutable Versioning & Instant Rollback:** Parser profiles (`v1, v2, v3`), normalization formulas, and answer-key snapshots are append-only immutable rows. Publishing atomically swaps the active pointer in Postgres and broadcasts invalidation via `ioredis` / `unstorage`.
4. **Quarantine Before Aggregation:** Submissions flagged for edited HTML, impossible score spikes, or conflicting payloads for an existing roll number MUST route to `quarantine` and NEVER enter shift averages, normalization stats, wrong-question cohorts, or the Top Rankers board.
5. **Full Student Data Retention & Private Access Control:** NEVER strip, redact, or discard student data (candidate name, roll number, DOB, venue, exam metadata, or raw response-sheet HTML) during ingestion, parsing, or failure capture. Store all student records and captured `.html` uploads privately inside internal encrypted storage gated by `better-auth` RBAC—never share with third parties or expose raw captures on public routes.
6. **Non-Destructive Client Diagnostics:** What-If sliders (`Guesses Skipped`, `Silly Mistakes Flipped`) and Post-Preference/Zone Cutoff Simulators MUST compute via ephemeral `zustand` + `immer` state or read-only endpoints and never mutate saved scorecards.
7. **Audit Every Admin Mutation:** Every Admin Panel write MUST pass `better-auth` RBAC (`SUPER_ADMIN`, `KEY_MODERATOR`, `SUPPORT`), run inside a single `drizzle-orm` transaction, and insert an immutable `audit_logs` record.

## Canonical Domain Enums (Shared via Zod Package)

- **Vertical Categories:** `UR`, `OBC`, `EWS`, `SC`, `ST`
- **Horizontal Categories:** `NONE`, `EX_SM`, `OH`, `VH`, `HH`, `OTHER_PWD`
- **Gender:** `NONE`, `MALE`, `FEMALE`
- **Regions:** 36 Indian States/UTs OR 21 RRB Zones (Railway exams such as RRB Group-D)
- **Paper Languages:** 15 supported exam languages
- **Normalized Subjects:** `Subject-1`, `Subject-2`, `Subject-3`, `Subject-4`
- **Cutoff Simulator Labels:** `SAFE`, `BORDERLINE`, `REACH`
- **Question Flip States:** `WRONG_TO_RIGHT`, `RIGHT_TO_BONUS`, `WRONG_TO_DROPPED`, `RIGHT_TO_WRONG`, `UNATTEMPTED_TO_BONUS`
