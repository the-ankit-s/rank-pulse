import type { FetchJobPartState } from "@repo/shared";
import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "../auth/auth";
import {
  fetchJobStatusEnum,
  genderEnum,
  horizontalCategoryEnum,
  paperLanguageEnum,
  verticalCategoryEnum,
} from "../enums";
import { user } from "../auth/auth";
import { examCycles } from "../exams/exam-cycles";
import { submissions } from "./submissions";

/**
 * Durable Postgres-backed polite URL fetch queue (FOR UPDATE SKIP LOCKED).
 * Deduplicates canonical URLs per exam cycle so SSC's portal is hit at most once per sheet.
 */
export const fetchJobs = pgTable(
  "fetch_jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examCycleId: uuid("exam_cycle_id")
      .notNull()
      .references(() => examCycles.id, { onDelete: "restrict" }),
    canonicalUrl: text("canonical_url").notNull(),
    canonicalUrlHash: text("canonical_url_hash").notNull(),
    targetHost: text("target_host").notNull(),
    status: fetchJobStatusEnum("status").notNull().default("QUEUED"),
    attemptCount: integer("attempt_count").notNull().default(0),
    requeueRound: integer("requeue_round").notNull().default(0),
    nextRunAt: timestamp("next_run_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    workerId: text("worker_id"),
    lastError: text("last_error"),
    lastErrorCode: text("last_error_code"),
    rawHtmlStorageKey: text("raw_html_storage_key"),
    rawHtmlSha256: text("raw_html_sha256"),
    /** Per-part cached HTML checkpoints so already-fetched sections are never re-fetched from SSC. */
    partStates: jsonb("part_states")
      .$type<Record<string, FetchJobPartState>>()
      .notNull()
      .default({}),
    totalParts: integer("total_parts"),
    loadedParts: integer("loaded_parts").notNull().default(0),
    primarySubmissionId: uuid("primary_submission_id").references(
      () => submissions.id,
      { onDelete: "set null" },
    ),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("fetch_jobs_cycle_url_hash_uidx").on(
      table.examCycleId,
      table.canonicalUrlHash,
    ),
    index("fetch_jobs_claim_idx").on(
      table.status,
      table.targetHost,
      table.nextRunAt,
    ),
    index("fetch_jobs_created_idx").on(table.examCycleId, table.createdAt),
  ],
);

/**
 * Merges duplicate user submissions (e.g. double-clicks or repeated pastes) onto
 * one single upstream `fetch_jobs` record while keeping each submission's form selections.
 */
export const fetchJobWaiters = pgTable(
  "fetch_job_waiters",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    jobId: uuid("job_id")
      .notNull()
      .references(() => fetchJobs.id, { onDelete: "cascade" }),
    examCycleId: uuid("exam_cycle_id")
      .notNull()
      .references(() => examCycles.id, { onDelete: "restrict" }),
    verticalCategory: verticalCategoryEnum("vertical_category").notNull(),
    horizontalCategory: horizontalCategoryEnum("horizontal_category")
      .notNull()
      .default("NONE"),
    gender: genderEnum("gender").notNull().default("NONE"),
    regionCode: text("region_code"),
    paperLanguage: paperLanguageEnum("paper_language").notNull().default("EN"),
    passwordHash: text("password_hash"),
    extraFields: jsonb("extra_fields")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    submissionId: uuid("submission_id").references(() => submissions.id, {
      onDelete: "set null",
    }),
    expectedCandidateKey: text("expected_candidate_key"),
    refreshSubmissionId: uuid("refresh_submission_id").references(
      () => submissions.id,
      { onDelete: "set null" },
    ),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("fetch_job_waiters_job_idx").on(table.jobId)],
);
