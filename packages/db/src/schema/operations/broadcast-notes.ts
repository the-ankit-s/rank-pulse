import {
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { examCycles } from "../exams/exam-cycles";

export const broadcastStatusEnum = pgEnum("broadcast_status", [
  "DRAFT",
  "SCHEDULED",
  "PUBLISHED",
]);

export const broadcastNotes = pgTable(
  "broadcast_notes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examCycleId: uuid("exam_cycle_id")
      .notNull()
      .references(() => examCycles.id, { onDelete: "restrict" }),
    channel: text("channel").notNull().default("@Rankmitra"),
    title: text("title").notNull(),
    body: text("body").notNull(),
    categoryTag: text("category_tag").notNull().default("CUTOFF_UPDATE"),
    status: broadcastStatusEnum("status").notNull().default("DRAFT"),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("broadcast_notes_cycle_status_idx").on(
      table.examCycleId,
      table.status,
    ),
    index("broadcast_notes_created_idx").on(table.createdAt),
  ],
);
