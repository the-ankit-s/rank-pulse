ALTER TABLE "fetch_job_waiters"
  ADD COLUMN IF NOT EXISTS "expected_candidate_key" text;
--> statement-breakpoint
ALTER TABLE "fetch_job_waiters"
  ADD COLUMN IF NOT EXISTS "refresh_submission_id" uuid REFERENCES "submissions"("id") ON DELETE SET NULL;
