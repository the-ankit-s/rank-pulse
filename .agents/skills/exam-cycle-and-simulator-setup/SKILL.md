---

name: exam-cycle-and-simulator-setup
description: Configure a full exam cycle (36 States/UTs or 21 RRB Zones, 15 languages, CCAA/NAC extra fields, marking/bonus rules, date-fns tie-breaker sequence, attendance/vacancy tables, cutoff simulator, and @Rankmitra broadcasts) across Drizzle, Hono, and Next.js RHF/nuqs UI. Do NOT use for parser selectors or normalization AST authoring.
---

# Exam Cycle & Cutoff Simulator Setup Skill

## When to Use

Use when onboarding a new exam cycle (SSC CGL/CHSL, RRB Group-D/NTPC, State exams) or configuring its Post-Preference / Zone Cutoff Simulator and scheduled updates.

## Workflow

1. **Configure Cycle Schema (`drizzle-orm` + `zod`):** Define active dates (`date-fns` / `timestamptz`), shift schedule, supported languages (up to 15), region type (`STATES_36` or `RRB_ZONES_21`), marking/bonus rules, and declarative extra inputs (e.g., `CCAA Qualified`, `NAC Percentage` for RRB Group-D).
2. **Sequence Official Tie-Breakers:** Store ordered tie-breaker rules (section marks priority, DOB/age via `date-fns`, alphabetical name) and verify Tie-Breaker Preview returns `shared_score_rank`, `tie_broken_rank`, and `deciding_rule`.
3. **Seed Attendance & Vacancy Tables:** Load expected shift/vertical-category attendance (for Selection-Bias Uploaded vs. Projected Overall Rank Range) and historical vacancy-to-candidate ratios + prior-year cutoff margins (for `Safe`, `Borderline`, `Reach` simulator outputs).
4. **Wire Frontend Controls (`nuqs` + `react-hook-form` + `zustand`/`immer`):** Ensure exam pages dynamically render region selects, extra fields, and ranked preference lists without hardcoding exam slugs.
5. **Schedule Refreshes & Broadcasts:** Configure `ioredis`-tracked rank-refresh schedules, category-wise cutoff notes, and `@Rankmitra` Telegram broadcast updates under `SUPER_ADMIN` / `KEY_MODERATOR` audit logging.
