-- Additive zero-downtime migration adding private internal HTML capture storage
-- for serverless deployments (e.g. AWS Amplify Basic) without persistent disk.
-- Stores complete unstripped HTML losslessly gzip-compressed and optionally
-- encrypted with AES-256-GCM (never exposed on public routes).

CREATE TABLE IF NOT EXISTS "private_html_captures" (
  "storage_key" text PRIMARY KEY NOT NULL,
  "exam_cycle_id" text NOT NULL,
  "reason_tag" text NOT NULL,
  "sha256" text NOT NULL,
  "byte_length" integer NOT NULL,
  "encoding" text DEFAULT 'gzip' NOT NULL,
  "encrypted" boolean DEFAULT false NOT NULL,
  "payload_base64" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "private_html_captures_cycle_created_idx"
  ON "private_html_captures" USING btree ("exam_cycle_id", "created_at");
