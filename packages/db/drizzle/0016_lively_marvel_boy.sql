ALTER TABLE "runtime_settings" ADD COLUMN "telegram_bot_token_enc" text;--> statement-breakpoint
ALTER TABLE "runtime_settings" ADD COLUMN "telegram_chat_id" text;--> statement-breakpoint
ALTER TABLE "runtime_settings" ADD COLUMN "telegram_alerts_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "runtime_settings" ADD COLUMN "telegram_alert_toggles" jsonb DEFAULT '{"db_down":true,"worker_stale":true,"aggregator_stale":true,"dlq_threshold":true,"host_breaker_open":true,"redis_down":true}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "runtime_settings" ADD COLUMN "telegram_quiet_hours_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "runtime_settings" ADD COLUMN "telegram_quiet_start_ist" text DEFAULT '23:00' NOT NULL;--> statement-breakpoint
ALTER TABLE "runtime_settings" ADD COLUMN "telegram_quiet_end_ist" text DEFAULT '07:00' NOT NULL;--> statement-breakpoint
ALTER TABLE "runtime_settings" ADD COLUMN "alert_dlq_threshold" integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE "runtime_settings" ADD COLUMN "alert_cooldown_ms" integer DEFAULT 300000 NOT NULL;--> statement-breakpoint
ALTER TABLE "runtime_settings" ADD COLUMN "telegram_public_handle" text DEFAULT '@RankPulse' NOT NULL;--> statement-breakpoint
ALTER TABLE "runtime_settings" ADD COLUMN "telegram_public_url" text DEFAULT 'https://t.me/RankPulse' NOT NULL;