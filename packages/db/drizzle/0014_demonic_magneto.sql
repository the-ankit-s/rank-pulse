ALTER TABLE "runtime_settings" ADD COLUMN "norm_schedule_mode" text DEFAULT 'AUTO_SMART' NOT NULL;--> statement-breakpoint
ALTER TABLE "runtime_settings" ADD COLUMN "norm_daily_run_time_ist" text DEFAULT '00:00' NOT NULL;--> statement-breakpoint
ALTER TABLE "runtime_settings" ADD COLUMN "norm_last_daily_run_date_ist" text;