import type {
  ExtraFieldDef,
  MarkingScheme,
  ObjectionThresholds,
  PaperLanguage,
  TieBreakerRule,
} from "@repo/shared";
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { regionTypeEnum } from "../enums";

/**
 * Mutable authoring blueprints storing reusable per-exam-family config defaults
 * for both the Exam Cycle Builder and Auto-Discovery matching.
 * Existing live exam_cycles stay untouched snapshots on creation; every write
 * logs full before/after JSON in audit_logs.
 */
export const examConfigTemplates = pgTable(
  "exam_config_templates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slugKey: text("slug_key").notNull().unique(),
    displayName: text("display_name").notNull(),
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
    objectionThresholds: jsonb(
      "objection_thresholds",
    ).$type<ObjectionThresholds>(),
    defaultParserTemplateKey: text("default_parser_template_key"),
    defaultNormalizationPresetKey: text("default_normalization_preset_key"),
    matchKeywords: jsonb("match_keywords")
      .$type<string[]>()
      .notNull()
      .default([]),
    hostPatterns: jsonb("host_patterns")
      .$type<string[]>()
      .notNull()
      .default([]),
    priority: integer("priority").notNull().default(100),
    enabled: boolean("enabled").notNull().default(true),
    notes: text("notes"),
    updatedBy: text("updated_by"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("exam_config_templates_enabled_priority_idx").on(
      table.enabled,
      table.priority,
    ),
  ],
);
