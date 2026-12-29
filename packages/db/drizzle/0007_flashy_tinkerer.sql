CREATE INDEX "score_snapshots_sub_version_idx" ON "score_snapshots" USING btree ("submission_id","version");--> statement-breakpoint
CREATE INDEX "submissions_cycle_created_id_idx" ON "submissions" USING btree ("exam_cycle_id","created_at","id");--> statement-breakpoint
CREATE INDEX "submissions_cycle_quarantined_created_id_idx" ON "submissions" USING btree ("exam_cycle_id","is_quarantined","created_at","id");--> statement-breakpoint
CREATE INDEX "submissions_cycle_source_created_idx" ON "submissions" USING btree ("exam_cycle_id","source_type","created_at");--> statement-breakpoint
CREATE INDEX "submissions_cycle_language_idx" ON "submissions" USING btree ("exam_cycle_id","paper_language");