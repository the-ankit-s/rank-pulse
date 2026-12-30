import {
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

/**
 * Private internal storage for unstripped response-sheet HTML captures when
 * running on serverless hosts (e.g. AWS Amplify SSR) without persistent disk.
 * Never exposed on public routes; payloads are gzip-compressed and encrypted
 * with AES-256-GCM whenever CAPTURE_ENCRYPTION_KEY is configured.
 */
export const privateHtmlCaptures = pgTable(
  "private_html_captures",
  {
    storageKey: text("storage_key").primaryKey(),
    examCycleId: text("exam_cycle_id").notNull(),
    reasonTag: text("reason_tag").notNull(),
    sha256: text("sha256").notNull(),
    byteLength: integer("byte_length").notNull(),
    encoding: text("encoding").notNull().default("gzip"),
    encrypted: boolean("encrypted").notNull().default(false),
    payloadBase64: text("payload_base64").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("private_html_captures_cycle_created_idx").on(
      table.examCycleId,
      table.createdAt,
    ),
  ],
);
