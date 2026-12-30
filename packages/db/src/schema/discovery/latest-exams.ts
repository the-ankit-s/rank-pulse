import type {
  LatestExamActionLink,
  LatestExamAge,
  LatestExamCategoryVacancyRow,
  LatestExamDateItem,
  LatestExamExtraTable,
  LatestExamFaqItem,
  LatestExamFeeItem,
  LatestExamQualification,
  LatestExamVacancyRow,
} from "@repo/shared";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { examCycles } from "../exams/exam-cycles";

/**
 * Self-cleaning public recruitment / exam notification notices extracted strictly as
 * factual public data (dates, fees, age limits, vacancies, official board links).
 * New items save lightweight card metadata first; full detail is lazily fetched on
 * first student click, saved here, and served from unstorage/Redis cache thereafter.
 */
export const latestExams = pgTable(
  "latest_exams",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: text("slug").notNull().unique(),
    sourceUrl: text("source_url").notNull(),
    sourceUrlSha256: text("source_url_sha256").notNull(),
    canonicalExamKey: text("canonical_exam_key"),
    title: text("title").notNull(),
    rawTitle: text("raw_title").notNull(),
    examBody: text("exam_body").notNull().default("OTHER"),
    advertisementNo: text("advertisement_no"),
    shortSummary: text("short_summary"),
    totalVacancies: integer("total_vacancies"),
    applicationBeginAt: date("application_begin_at"),
    lastDateApply: date("last_date_apply"),
    examDateIso: date("exam_date_iso"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    detailLoaded: boolean("detail_loaded").notNull().default(false),
    detailFetchedAt: timestamp("detail_fetched_at", { withTimezone: true }),
    qualifications: jsonb("qualifications")
      .$type<LatestExamQualification[]>()
      .notNull()
      .default([]),
    minAgeYears: integer("min_age_years"),
    maxAgeYears: integer("max_age_years"),
    feeGeneralInr: integer("fee_general_inr"),
    hasZeroFee: boolean("has_zero_fee").notNull().default(false),
    femaleExempt: boolean("female_exempt").notNull().default(false),
    stateTags: jsonb("state_tags").$type<string[]>().notNull().default([]),
    contentSha256: text("content_sha256"),
    lastSourceUpdateAt: timestamp("last_source_update_at", {
      withTimezone: true,
    }),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
    updateNote: text("update_note"),
    publishedAtSource: timestamp("published_at_source", { withTimezone: true }),
    importantDates: jsonb("important_dates")
      .$type<LatestExamDateItem[]>()
      .notNull()
      .default([]),
    applicationFees: jsonb("application_fees")
      .$type<LatestExamFeeItem[]>()
      .notNull()
      .default([]),
    ageLimit: jsonb("age_limit")
      .$type<LatestExamAge>()
      .notNull()
      .default({ asOnDate: null, minAge: null, maxAge: null, notes: [] }),
    vacancyRows: jsonb("vacancy_rows")
      .$type<LatestExamVacancyRow[]>()
      .notNull()
      .default([]),
    categoryVacancies: jsonb("category_vacancies")
      .$type<LatestExamCategoryVacancyRow[]>()
      .notNull()
      .default([]),
    extraTables: jsonb("extra_tables")
      .$type<LatestExamExtraTable[]>()
      .notNull()
      .default([]),
    faqs: jsonb("faqs").$type<LatestExamFaqItem[]>().notNull().default([]),
    officialLinks: jsonb("official_links")
      .$type<LatestExamActionLink[]>()
      .notNull()
      .default([]),
    linkedExamCycleId: uuid("linked_exam_cycle_id").references(
      () => examCycles.id,
      { onDelete: "set null" },
    ),
    status: text("status").notNull().default("PUBLISHED"), // DRAFT | PUBLISHED | HIDDEN
    updatedBy: text("updated_by"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("latest_exams_url_sha_uidx").on(table.sourceUrlSha256),
    index("latest_exams_canonical_key_idx").on(table.canonicalExamKey),
    index("latest_exams_status_pub_idx").on(
      table.status,
      table.publishedAtSource,
    ),
    index("latest_exams_last_date_idx").on(table.lastDateApply),
    index("latest_exams_expires_at_idx").on(table.expiresAt),
  ],
);
