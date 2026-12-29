import {
  DEFAULT_PUBLIC_TELEGRAM_HANDLE,
  DEFAULT_PUBLIC_TELEGRAM_URL,
  DEFAULT_TELEGRAM_ALERT_TOGGLES,
  type TelegramAlertToggles,
} from "@repo/shared";
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

/**
 * Singleton row (id = 1) storing live-adjustable peak-day operational settings,
 * emergency kill switches, encrypted Telegram alert config, and public channel links.
 */
export const runtimeSettings = pgTable("runtime_settings", {
  id: integer("id").primaryKey().default(1),
  // --- Fetch & Queue ---
  fetchWorkerEnabled: boolean("fetch_worker_enabled").notNull().default(true),
  hostConcurrency: integer("host_concurrency").notNull().default(5),
  fetchMaxConcurrency: integer("fetch_max_concurrency").notNull().default(15),
  fetchTimeoutMs: integer("fetch_timeout_ms").notNull().default(30_000),
  maxAttemptsPerWave: integer("max_attempts_per_wave").notNull().default(3),
  maxRequeueRounds: integer("max_requeue_rounds").notNull().default(3),
  fetchRequeueDelayMs: integer("fetch_requeue_delay_ms")
    .notNull()
    .default(180_000),
  staleLockMs: integer("stale_lock_ms").notNull().default(120_000),
  // --- Circuit Breaker & Safety ---
  fetchBreakerMinCooldownMs: integer("fetch_breaker_min_cooldown_ms")
    .notNull()
    .default(60_000),
  fetchBreakerMaxCooldownMs: integer("fetch_breaker_max_cooldown_ms")
    .notNull()
    .default(120_000),
  fetchBreakerFailureRatePct: integer("fetch_breaker_failure_rate_pct")
    .notNull()
    .default(50),
  fetchBreakerMinSamples: integer("fetch_breaker_min_samples")
    .notNull()
    .default(6),
  maxHtmlBytes: integer("max_html_bytes").notNull().default(2_097_152),
  parseFailurePauseThresholdPct: integer("parse_failure_pause_threshold_pct")
    .notNull()
    .default(5),
  parseFailurePauseMinSamples: integer("parse_failure_pause_min_samples")
    .notNull()
    .default(10),
  // --- Analytics, Normalization & Kill Switches ---
  minShiftSamplesForNorm: integer("min_shift_samples_for_norm")
    .notNull()
    .default(500),
  submissionsPaused: boolean("submissions_paused").notNull().default(false),
  chartsEnabled: boolean("charts_enabled").notNull().default(true),
  championsEnabled: boolean("champions_enabled").notNull().default(true),
  aggregatorIntervalMs: integer("aggregator_interval_ms")
    .notNull()
    .default(120_000),
  normScheduleMode: text("norm_schedule_mode").notNull().default("AUTO_SMART"),
  normDailyRunTimeIst: text("norm_daily_run_time_ist")
    .notNull()
    .default("00:00"),
  normLastDailyRunDateIst: text("norm_last_daily_run_date_ist"),
  rawHtmlRetentionDays: integer("raw_html_retention_days")
    .notNull()
    .default(30),
  autoRescoreEnabled: boolean("auto_rescore_enabled").notNull().default(true),
  autoRescoreMinQuorum: integer("auto_rescore_min_quorum").notNull().default(2),
  autoRescoreMaxFlipPct: integer("auto_rescore_max_flip_pct")
    .notNull()
    .default(15),
  // --- Rate Limits (per 60s window) ---
  rateLimitSubmissionsPerMin: integer("rate_limit_submissions_per_min")
    .notNull()
    .default(30),
  rateLimitJobPollPerMin: integer("rate_limit_job_poll_per_min")
    .notNull()
    .default(120),
  rateLimitRollLoginPerMin: integer("rate_limit_roll_login_per_min")
    .notNull()
    .default(20),
  rateLimitApiPerMin: integer("rate_limit_api_per_min").notNull().default(300),
  rateLimitAdminPerMin: integer("rate_limit_admin_per_min")
    .notNull()
    .default(300),
  rateLimitProfileChangePerMin: integer("rate_limit_profile_change_per_min")
    .notNull()
    .default(10),
  // --- Network & CORS Allowed Origins (zero-restart dynamic allowlist) ---
  allowedOrigins: jsonb("allowed_origins")
    .$type<string[]>()
    .notNull()
    .default([]),
  // --- Telegram uptime alerts & public channel settings ---
  telegramBotTokenEnc: text("telegram_bot_token_enc"),
  telegramChatId: text("telegram_chat_id"),
  telegramAlertsEnabled: boolean("telegram_alerts_enabled")
    .notNull()
    .default(true),
  telegramAlertToggles: jsonb("telegram_alert_toggles")
    .$type<TelegramAlertToggles>()
    .notNull()
    .default(DEFAULT_TELEGRAM_ALERT_TOGGLES),
  telegramQuietHoursEnabled: boolean("telegram_quiet_hours_enabled")
    .notNull()
    .default(false),
  telegramQuietStartIst: text("telegram_quiet_start_ist")
    .notNull()
    .default("23:00"),
  telegramQuietEndIst: text("telegram_quiet_end_ist")
    .notNull()
    .default("07:00"),
  alertDlqThreshold: integer("alert_dlq_threshold").notNull().default(5),
  alertCooldownMs: integer("alert_cooldown_ms").notNull().default(300_000),
  telegramPublicHandle: text("telegram_public_handle")
    .notNull()
    .default(DEFAULT_PUBLIC_TELEGRAM_HANDLE),
  telegramPublicUrl: text("telegram_public_url")
    .notNull()
    .default(DEFAULT_PUBLIC_TELEGRAM_URL),
  // --- Automated Exam Discovery (Sarkari RSS Primary + Telegram Fallback) ---
  examDiscoveryEnabled: boolean("exam_discovery_enabled")
    .notNull()
    .default(false),
  examDiscoverySourceStrategy: text("exam_discovery_source_strategy")
    .notNull()
    .default("PRIMARY_WITH_FALLBACK"),
  examDiscoveryScheduleMode: text("exam_discovery_schedule_mode")
    .notNull()
    .default("AUTO_ADAPTIVE"),
  examDiscoveryIntervalMs: integer("exam_discovery_interval_ms")
    .notNull()
    .default(1_800_000),
  examDiscoverySarkariUrl: text("exam_discovery_sarkari_url")
    .notNull()
    .default("https://www.sarkariresult.com/answerkey/"),
  examDiscoverySarkariRssUrl: text("exam_discovery_sarkari_rss_url")
    .notNull()
    .default("https://www.sarkariresult.com/feed/"),
  examDiscoveryTelegramHandle: text("exam_discovery_telegram_handle").default(
    "SarkariResult2012",
  ),
  examDiscoverySupportedOnly: boolean("exam_discovery_supported_only")
    .notNull()
    .default(true),
  examDiscoveryFastWatchUntil: timestamp("exam_discovery_fast_watch_until", {
    withTimezone: true,
  }),
  examDiscoveryConfigJson: jsonb("exam_discovery_config_json")
    .$type<Record<string, unknown>>()
    .notNull()
    .default({}),
  examDiscoverySourceStates: jsonb("exam_discovery_source_states")
    .$type<Record<string, unknown>>()
    .notNull()
    .default({}),
  examDiscoveryLastScanSummary: jsonb("exam_discovery_last_scan_summary").$type<
    Record<string, unknown>
  >(),
  examDiscoveryLastRunAt: timestamp("exam_discovery_last_run_at", {
    withTimezone: true,
  }),
  examDiscoveryLastStatus: text("exam_discovery_last_status"),
  examDiscoveryLastError: text("exam_discovery_last_error"),
  // --- Latest Released Exams / Recruitment Notices ---
  latestExamsEnabled: boolean("latest_exams_enabled").notNull().default(false),
  latestExamsAutoPublish: boolean("latest_exams_auto_publish")
    .notNull()
    .default(true),
  latestExamsSupportedOnly: boolean("latest_exams_supported_only")
    .notNull()
    .default(false),
  latestExamsListingUrl: text("latest_exams_listing_url")
    .notNull()
    .default("https://www.sarkariresult.com/latestjob/"),
  latestExamsTopListSyncEnabled: boolean("latest_exams_top_list_sync_enabled")
    .notNull()
    .default(true),
  latestExamsTopListIntervalHours: integer(
    "latest_exams_top_list_interval_hours",
  )
    .notNull()
    .default(6),
  latestExamsPostExamGraceDays: integer("latest_exams_post_exam_grace_days")
    .notNull()
    .default(15),
  latestExamsAwaitingExamGraceDays: integer(
    "latest_exams_awaiting_exam_grace_days",
  )
    .notNull()
    .default(120),
  latestExamsBackfillClosedWindowDays: integer(
    "latest_exams_backfill_closed_window_days",
  )
    .notNull()
    .default(60),
  latestExamsKeepLinkedCycles: boolean("latest_exams_keep_linked_cycles")
    .notNull()
    .default(true),
  latestExamsLastListSha256: text("latest_exams_last_list_sha256"),
  latestExamsLastListSyncAt: timestamp("latest_exams_last_list_sync_at", {
    withTimezone: true,
  }),
  latestExamsLastPurgeAt: timestamp("latest_exams_last_purge_at", {
    withTimezone: true,
  }),
  latestExamsLastPurgeCount: integer("latest_exams_last_purge_count")
    .notNull()
    .default(0),
  updatedBy: text("updated_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
