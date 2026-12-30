import type { DlqWaiterSummary, FetchJobPartState } from "@repo/shared";
import { sql } from "drizzle-orm";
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
import { dlqFailureCategoryEnum, dlqStatusEnum } from "../enums";
import { examCycles } from "../exams/exam-cycles";
import { fetchJobs } from "./fetch-jobs";

/**
 * Persistent Dead-Letter Queue (DLQ) archiving terminal fetch job failures
 * with frozen part-state checkpoints and PII-safe waiter summaries (never passwordHash).
 *
 * Retention:
 * - OPEN and REPLAYED rows remain indefinitely until triaged.
 * - ACKNOWLEDGED and DISCARDED rows older than 30 days are auto-purged by maintenance.
 */
export const deadLetterJobs = pgTable(
  "dead_letter_jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    fetchJobId: uuid("fetch_job_id").references(() => fetchJobs.id, {
      onDelete: "set null",
    }),
    examCycleId: uuid("exam_cycle_id")
      .notNull()
      .references(() => examCycles.id, { onDelete: "restrict" }),
    canonicalUrl: text("canonical_url").notNull(),
    canonicalUrlHash: text("canonical_url_hash").notNull(),
    targetHost: text("target_host").notNull(),
    failureCategory: dlqFailureCategoryEnum("failure_category").notNull(),
    status: dlqStatusEnum("status").notNull().default("OPEN"),
    attemptCount: integer("attempt_count").notNull().default(0),
    requeueRound: integer("requeue_round").notNull().default(0),
    lastError: text("last_error"),
    lastErrorCode: text("last_error_code"),
    /** Frozen copy of already-fetched section HTML pointers so replays resume without re-hitting SSC. */
    partStatesSnapshot: jsonb("part_states_snapshot")
      .$type<Record<string, FetchJobPartState>>()
      .notNull()
      .default({}),
    loadedParts: integer("loaded_parts").notNull().default(0),
    totalParts: integer("total_parts"),
    rawHtmlStorageKey: text("raw_html_storage_key"),
    rawHtmlSha256: text("raw_html_sha256"),
    waiterCount: integer("waiter_count").notNull().default(0),
    /** Explicitly omits passwordHash; live waiter rows retain password hashes for replay. */
    waitersSummary: jsonb("waiters_summary")
      .$type<DlqWaiterSummary[]>()
      .notNull()
      .default([]),
    resolutionNote: text("resolution_note"),
    resolvedBy: text("resolved_by"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    replayedAt: timestamp("replayed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("dead_letter_jobs_open_fetch_job_uidx")
      .on(table.fetchJobId)
      .where(sql`${table.status} = 'OPEN'`),
    index("dead_letter_jobs_status_created_idx").on(
      table.status,
      table.createdAt,
    ),
    index("dead_letter_jobs_cycle_status_idx").on(
      table.examCycleId,
      table.status,
    ),
    index("dead_letter_jobs_host_status_idx").on(
      table.targetHost,
      table.status,
    ),
    index("dead_letter_jobs_resolved_purge_idx")
      .on(table.status, table.resolvedAt)
      .where(sql`${table.status} IN ('ACKNOWLEDGED', 'DISCARDED')`),
  ],
);
