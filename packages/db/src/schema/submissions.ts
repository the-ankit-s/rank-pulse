import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import {
  genderEnum,
  horizontalCategoryEnum,
  paperLanguageEnum,
  parserStrategyTypeEnum,
  submissionSourceEnum,
  verticalCategoryEnum,
} from "./enums";
import { examCycles } from "./exam-cycles";
import { parserProfiles } from "./parser-profiles";

/**
 * Stores complete, unstripped student metadata and raw capture pointers.
 * Raw HTML payloads live exclusively in private internal encrypted storage.
 */
export const submissions = pgTable(
  "submissions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examCycleId: uuid("exam_cycle_id")
      .notNull()
      .references(() => examCycles.id, { onDelete: "restrict" }),
    rollNumber: text("roll_number").notNull(),
    passwordHash: text("password_hash"),
    candidateName: text("candidate_name").notNull(),
    dob: timestamp("dob", { withTimezone: true }),
    examDate: timestamp("exam_date", { withTimezone: true }),
    examTime: text("exam_time"),
    shiftKey: text("shift_key").notNull(),
    venue: text("venue"),
    examSubject: text("exam_subject"),
    verticalCategory: verticalCategoryEnum("vertical_category").notNull(),
    horizontalCategory: horizontalCategoryEnum("horizontal_category")
      .notNull()
      .default("NONE"),
    gender: genderEnum("gender").notNull().default("NONE"),
    regionCode: text("region_code"),
    paperLanguage: paperLanguageEnum("paper_language").notNull().default("EN"),
    extraFields: jsonb("extra_fields")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    sourceType: submissionSourceEnum("source_type").notNull(),
    sourceUrl: text("source_url"),
    rawHtmlStorageKey: text("raw_html_storage_key"),
    rawHtmlSha256: text("raw_html_sha256").notNull(),
    parsedPayload: jsonb("parsed_payload")
      .$type<Record<string, unknown>>()
      .notNull(),
    parserProfileId: uuid("parser_profile_id")
      .notNull()
      .references(() => parserProfiles.id, { onDelete: "restrict" }),
    matchedParserProfileId: uuid("matched_parser_profile_id").references(
      () => parserProfiles.id,
      { onDelete: "restrict" },
    ),
    matchedStrategyType: parserStrategyTypeEnum("matched_strategy_type")
      .notNull()
      .default("nested_block"),
    isQuarantined: boolean("is_quarantined").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("submissions_cycle_roll_idx").on(table.examCycleId, table.rollNumber),
    index("submissions_active_shift_idx")
      .on(table.examCycleId, table.shiftKey)
      .where(sql`${table.isQuarantined} = false`),
    index("submissions_active_category_idx")
      .on(table.examCycleId, table.verticalCategory, table.horizontalCategory)
      .where(sql`${table.isQuarantined} = false`),
    index("submissions_active_region_idx")
      .on(table.examCycleId, table.regionCode)
      .where(sql`${table.isQuarantined} = false`),
    index("submissions_active_cat_region_idx")
      .on(
        table.examCycleId,
        table.verticalCategory,
        table.horizontalCategory,
        table.regionCode,
      )
      .where(sql`${table.isQuarantined} = false`),
    index("submissions_cycle_strategy_idx").on(
      table.examCycleId,
      table.matchedStrategyType,
    ),
  ],
);
