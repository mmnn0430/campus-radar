CREATE TABLE `alert_log` (
	`user_id` text NOT NULL,
	`series_key` text NOT NULL,
	`type` text NOT NULL,
	`target_date` text NOT NULL,
	`contest_id` text NOT NULL,
	`status` text NOT NULL,
	`sent_at` text NOT NULL,
	PRIMARY KEY(`user_id`, `series_key`, `type`, `target_date`)
);

--> statement-breakpoint
CREATE TABLE `alert_settings` (
	`user_id` text PRIMARY KEY NOT NULL,
	`email` text,
	`enabled` integer DEFAULT 0 NOT NULL,
	`token` text NOT NULL,
	`updated_at` text NOT NULL
);

--> statement-breakpoint
CREATE TABLE `app_state` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);

--> statement-breakpoint
CREATE TABLE `classification_overrides` (
	`notice_key` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`updated_by` text NOT NULL,
	`updated_at` text NOT NULL
);

--> statement-breakpoint
CREATE TABLE `collection_runs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source` text NOT NULL,
	`started_at` text NOT NULL,
	`finished_at` text,
	`ok` integer DEFAULT 0 NOT NULL,
	`listed` integer DEFAULT 0 NOT NULL,
	`saved` integer DEFAULT 0 NOT NULL,
	`details` integer DEFAULT 0 NOT NULL,
	`summary` text,
	`error` text
);

--> statement-breakpoint
CREATE TABLE `contests` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`source_name` text NOT NULL,
	`external_id` text NOT NULL,
	`raw_title` text NOT NULL,
	`title` text NOT NULL,
	`series_key` text NOT NULL,
	`edition` text,
	`organizer` text,
	`eligibility` text,
	`restriction` text,
	`fields` text,
	`posted_at` text,
	`apply_start` text,
	`apply_end` text,
	`url` text NOT NULL,
	`apply_url` text,
	`official` integer DEFAULT 0 NOT NULL,
	`kind` text NOT NULL,
	`reason` text DEFAULT '' NOT NULL,
	`detail_checked` integer DEFAULT 0 NOT NULL,
	`is_test` integer DEFAULT 0 NOT NULL,
	`created_by` text,
	`first_seen` text NOT NULL,
	`last_seen` text NOT NULL
);

--> statement-breakpoint
CREATE TABLE `saved_contests` (
	`user_id` text NOT NULL,
	`series_key` text NOT NULL,
	`title` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`user_id`, `series_key`)
);
