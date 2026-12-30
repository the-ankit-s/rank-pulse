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
import { examCycles } from "../exams/exam-cycles";

export interface DiscoveryOfficialLink {
  label: string;
  url: string;
  host: string;
  category?: "PRIMARY" | "NOTICE" | "PORTAL" | "OTHER";
}

export interface DiscoveryAlsoSeen {
  sourceType: "SARKARI_WEB" | "TELEGRAM_WEB" | "MANUAL_URL";
  sourceUrl: string;
  publishedAt: string | null;
}

export interface DiscoverySuggestedPayload {
  name: string;
  slug: string;
  examBody: string;
  regionType: "STATES_36" | "RRB_ZONES_21";
  supportedLanguages: string[];
  markingScheme: {
    rightMarks: string;
    wrongMarks: string;
    maxMarks: string;
    bonusPolicy: "INCLUDE_IN_TOTAL" | "EXCLUDE_FROM_TOTAL" | "DROPPED_ALL";
  };
  challengeFeeInr: number | null;
  suggestedParserKey: string | null;
  allowedHosts: string[];
  confidence: "HIGH" | "MEDIUM" | "LOW";
  verifyFlags: string[];
  isSupportedBoard: boolean;
}

/**
 * Holds newly discovered answer-key announcements from Sarkari Result / Telegram /
 * manual URL import for 1-click admin verification before creating an exam cycle.
 */
export const examDiscoveryItems = pgTable(
  "exam_discovery_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sourceType: text("source_type").notNull(), // SARKARI_WEB | TELEGRAM_WEB | MANUAL_URL
    sourceUrl: text("source_url").notNull(),
    sourceUrlSha256: text("source_url_sha256").notNull(),
    canonicalExamKey: text("canonical_exam_key"),
    alsoSeenIn: jsonb("also_seen_in")
      .$type<DiscoveryAlsoSeen[]>()
      .notNull()
      .default([]),
    sourceRank: integer("source_rank"),
    rawTitle: text("raw_title").notNull(),
    publishedAtSource: timestamp("published_at_source", { withTimezone: true }),
    seenAt: timestamp("seen_at", { withTimezone: true }),
    officialLinks: jsonb("official_links")
      .$type<DiscoveryOfficialLink[]>()
      .notNull()
      .default([]),
    detectedHosts: jsonb("detected_hosts")
      .$type<string[]>()
      .notNull()
      .default([]),
    suggestedPayload: jsonb("suggested_payload")
      .$type<DiscoverySuggestedPayload>()
      .notNull(),
    duplicateCycleId: uuid("duplicate_cycle_id").references(
      () => examCycles.id,
      { onDelete: "set null" },
    ),
    status: text("status").notNull().default("PENDING"), // PENDING | APPROVED | DISMISSED
    createdCycleId: uuid("created_cycle_id").references(() => examCycles.id, {
      onDelete: "set null",
    }),
    reviewedBy: text("reviewed_by"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    dismissReason: text("dismiss_reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("exam_discovery_items_url_sha_uidx").on(table.sourceUrlSha256),
    index("exam_discovery_items_status_created_idx").on(
      table.status,
      table.createdAt,
    ),
    index("exam_discovery_items_canonical_key_idx").on(table.canonicalExamKey),
  ],
);
