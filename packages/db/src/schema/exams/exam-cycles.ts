import type {
  ExtraFieldDef,
  MarkingScheme,
  ObjectionThresholds,
  PaperLanguage,
  TieBreakerRule,
} from "@repo/shared";
import {
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { examCycleStatusEnum, regionTypeEnum } from "../enums";

export const examCycles = pgTable(
  "exam_cycles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    examBody: text("exam_body").notNull(),
    regionType: regionTypeEnum("region_type").notNull(),
    supportedLanguages: jsonb("supported_languages")
      .$type<PaperLanguage[]>()
      .notNull(),
    markingScheme: jsonb("marking_scheme").$type<MarkingScheme>().notNull(),
    tieBreakerSequence: jsonb("tie_breaker_sequence")
      .$type<TieBreakerRule[]>()
      .notNull()
      .default([]),
    extraFieldsSchema: jsonb("extra_fields_schema")
      .$type<ExtraFieldDef[]>()
      .notNull()
      .default([]),
    allowedHosts: jsonb("allowed_hosts")
      .$type<string[]>()
      .notNull()
      .default([]),
    challengeFeeInr: integer("challenge_fee_inr"),
    parseFailureThresholdPct: numeric("parse_failure_threshold_pct", {
      precision: 12,
      scale: 5,
    })
      .notNull()
      .default("2.00000"),
    // Active pointers swapped atomically inside db.transaction() to avoid circular FK DDL deadlocks.
    activeParserProfileId: uuid("active_parser_profile_id"),
    activeNormalizationFormulaId: uuid("active_normalization_formula_id"),
    activeAnswerKeyReleaseId: uuid("active_answer_key_release_id"),
    objectionThresholds: jsonb(
      "objection_thresholds",
    ).$type<ObjectionThresholds>(),
    status: examCycleStatusEnum("status").notNull().default("DRAFT"),
    examStartAt: timestamp("exam_start_at", { withTimezone: true }),
    examEndAt: timestamp("exam_end_at", { withTimezone: true }),
    rankRefreshAt: timestamp("rank_refresh_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("exam_cycles_status_idx").on(table.status)],
);
