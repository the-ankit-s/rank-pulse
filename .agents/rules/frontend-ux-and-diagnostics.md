---

trigger: glob
globs:

- "**/apps/web/**"
- "**/components/**"
- "**/features/**"

description: Next.js, TanStack Query/Virtual, RHF+Zod, Zustand+Immer, nuqs, Radix UI, Tailwind v4, Motion, Sonner, Embla, and Vidstack frontend standards.

---

# Frontend, Diagnostics & UI Standards

## Data Fetching, URL State & Client State

- Fetch Hono API endpoints using `ofetch` wrapped inside `@tanstack/react-query` hooks (enable `@tanstack/react-query-devtools` in development only).
- Sync all filter controls (vertical category, horizontal tag, gender, 36 States/UTs or 21 RRB Zones, 15 paper languages, shift filter, raw vs. normalized view) with URL query parameters via `nuqs` so scorecards and analytics views are cleanly shareable and bookmarkable.
- Build submission forms, custom marking schemes, and dynamic exam-specific fields (`CCAA Qualified`, `NAC Percentage`) with `react-hook-form` + `@hookform/resolvers/zod` driven directly by the exam cycle's JSON config—never hardcode exam slugs.
- Use `zustand` + `immer` for ephemeral diagnostic state:
  - **What-If Sliders (`@radix-ui/react-slider`):** `Guesses Skipped` (wrong -> unattempted) and `Silly Mistakes Flipped` (wrong -> right) live-recalculate raw score, accuracy %, shift rank, and category rank without mutating saved scorecards.
  - **Multi-Attempt Progress Tracker:** Store and link multiple saved roll numbers under one local profile across cycles/tiers (e.g., SSC CHSL Tier 1 -> SSC CGL Tier 1) to compare accuracy %, unattempted rate, and shift percentile side by side.
  - **Post-Preference & Zone Cutoff Simulator:** Manage ranked user choices with `immer` transitions and render `Safe`, `Borderline`, or `Reach` badges against projected normalized mark bands.

## Rendering, Primitives, Media & Performance

- **Virtualization:** Always render long tables/lists (Top Rankers Board, Mark-by-Mark breakdowns, Question-by-Question Score Diffs, Admin Quarantine & Review Queues) using `@tanstack/react-virtual`.
- **UI Primitives & Styling:** Compose modals, menus, popovers, selects, sliders, tabs, and tooltips strictly from `@radix-ui/react-*` primitives styled with **Tailwind CSS v4** (`@tailwindcss/postcss`, CSS-first `@theme`) plus a shared `cn()` helper (`clsx` + `tailwind-merge`). Support dark/light mode via `next-themes`.
- **Icons, Motion, Feedback & Carousels:** Use `lucide-react` (or `reicon-react` where designated), subtle UI transitions from `motion/react` (never `framer-motion`), toast notifications from `sonner` (copy scorecard link, download confirmation, URL fallback prompts), and swipeable mobile shift/comparison cards via `embla-carousel-react`.
- **Instructional & Analysis Video:** Embed response-sheet download walkthroughs or cutoff explainer videos (HLS streams) using `@vidstack/react` + `vidstack` + `hls.js`.
- **Dates & Sharing:** Format exam dates, shift times, and next scheduled rank-refresh countdowns with `date-fns`. Surface category-wise cutoff notes and `@Rankmitra` Telegram updates cleanly alongside Copy Link / Download / Share actions.

## Visual Design Language (High-Trust Utility Scorecard Aesthetic)

- **Layout Geometry:** Use a cool off-white page canvas (`#F8FAFC`, dark `#0B1120`) with crisp bordered white cards (`rounded-xl border border-slate-200 bg-white shadow-xs`). Keep the Home directory `max-w-6xl` (`8/4` desktop grid), Submission flow centered `max-w-2xl`, and Scorecard analytics centered `max-w-3xl` for clean mobile readability and full-page screenshot exports.
- **Brand Chrome:** Sticky bright-yellow top header bar (`#FDE047` / `#FACC15`) with a crisp white brand badge pill on the left and quick navigation controls on the right; 3-column vibrant purple footer (`#7C3AED` / `#8B5CF6`) with white links and Telegram community CTA.
- **Card Header Hierarchy:**
  - Light slate-blue header strips (`bg-slate-50 border-b`) for candidate metadata, score hero, and breakdowns.
  - Deep royal-navy header bars (`bg-[#1E3A8A] text-white`) with right-aligned subtitle/badges for heavy analytics modules (Distribution Histogram, Subject Comparison, Shift Difficulty, Top Rankers, Score Diff, Objection Detector, Cutoff Simulator).
- **Data Viz & Micro-Patterns:**
  - Tabular numbers (`tabular-nums`) on all marks, ranks, percentages, and diffs.
  - Circular SVG progress ring for primary Raw Score hero.
  - Inline mini progress bars + vertical black `Avg` tick markers on subject comparison rows (emerald when above average, rose when below).
  - Vertical bar histograms highlighting the candidate's own score/shift bar in emerald green (`#16A34A`) against soft blue peers (`#93C5FD`).
  - Subtle `1px` pill badges for `NEW`, exam body (`SSC`, `RRB`, `Universal`), percentile (`Top X%`), `Low Sample`, `High Objection Priority`, and simulator verdicts (`Safe` emerald, `Borderline` amber, `Reach` rose).
