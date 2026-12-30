ALTER TABLE "submissions"
  ADD COLUMN IF NOT EXISTS "user_id" text REFERENCES "user"("id") ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "submissions_user_created_idx"
  ON "submissions" ("user_id", "created_at");
--> statement-breakpoint
ALTER TABLE "fetch_job_waiters"
  ADD COLUMN IF NOT EXISTS "user_id" text REFERENCES "user"("id") ON DELETE SET NULL;
