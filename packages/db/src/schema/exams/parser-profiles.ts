import type { ParserFingerprint, ParserProfileConfig } from "@repo/shared";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { parserStrategyTypeEnum } from "../enums";
import { examCycles } from "./exam-cycles";

export const parserProfiles = pgTable(
  "parser_profiles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examCycleId: uuid("exam_cycle_id").references(() => examCycles.id, {
      onDelete: "restrict",
    }),
    version: integer("version").notNull(),
    strategyType: parserStrategyTypeEnum("strategy_type")
      .notNull()
      .default("nested_block"),
    variantKey: text("variant_key").notNull().default("default"),
    priority: integer("priority").notNull().default(100),
    isGlobalTemplate: boolean("is_global_template").notNull().default(false),
    fingerprint: jsonb("fingerprint")
      .$type<ParserFingerprint>()
      .notNull()
      .default({
        hostPatterns: [],
        requiredSelectors: [],
        forbiddenSelectors: [],
        textMarkers: [],
      }),
    profileJson: jsonb("profile_json").$type<ParserProfileConfig>().notNull(),
    checksum: text("checksum").notNull(),
    fixturePassCount: integer("fixture_pass_count").notNull().default(0),
    fixtureTotalCount: integer("fixture_total_count").notNull().default(0),
    notes: text("notes"),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("parser_profiles_cycle_version_uidx").on(
      table.examCycleId,
      table.version,
    ),
    index("parser_profiles_cycle_created_idx").on(
      table.examCycleId,
      table.createdAt,
    ),
    index("parser_profiles_cycle_variant_version_idx").on(
      table.examCycleId,
      table.variantKey,
      table.version,
    ),
    index("parser_profiles_global_tpl_idx").on(table.isGlobalTemplate),
  ],
);

/**
 * Ordered multi-variant routing table allowing multiple active parser strategies
 * per exam cycle while keeping parser_profiles rows strictly immutable.
 */
export const examCycleParserVariants = pgTable(
  "exam_cycle_parser_variants",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examCycleId: uuid("exam_cycle_id")
      .notNull()
      .references(() => examCycles.id, { onDelete: "restrict" }),
    variantKey: text("variant_key").notNull(),
    label: text("label").notNull(),
    activeParserProfileId: uuid("active_parser_profile_id")
      .notNull()
      .references(() => parserProfiles.id, { onDelete: "restrict" }),
    priority: integer("priority").notNull().default(100),
    enabled: boolean("enabled").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("exam_cycle_variants_cycle_key_uidx").on(
      table.examCycleId,
      table.variantKey,
    ),
    index("exam_cycle_variants_route_idx").on(
      table.examCycleId,
      table.enabled,
      table.priority,
    ),
  ],
);
