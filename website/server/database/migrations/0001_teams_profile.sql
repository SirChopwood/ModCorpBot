CREATE TABLE `achievements` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`icon` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `bot_actions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`guild_id` text NOT NULL,
	`type` text NOT NULL,
	`payload` text DEFAULT '{}' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`result` text,
	`created_by` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `bot_actions_status` ON `bot_actions` (`status`);--> statement-breakpoint
CREATE TABLE `competitions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`guild_id` text NOT NULL,
	`name` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`signups_open` integer DEFAULT true NOT NULL,
	`auto_events` integer DEFAULT false NOT NULL,
	`event_interval` integer DEFAULT 60 NOT NULL,
	`event_jitter` integer DEFAULT 15 NOT NULL,
	`starts_at` integer NOT NULL,
	`ends_at` integer
);
--> statement-breakpoint
CREATE INDEX `competitions_guild` ON `competitions` (`guild_id`);--> statement-breakpoint
CREATE TABLE `event_answers` (
	`run_id` integer NOT NULL,
	`user_id` text NOT NULL,
	`team_id` integer NOT NULL,
	`answer` text NOT NULL,
	`correct` integer NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`run_id`, `user_id`)
);
--> statement-breakpoint
CREATE TABLE `event_content` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`guild_id` text NOT NULL,
	`type` text NOT NULL,
	`data` text NOT NULL,
	`reward` integer DEFAULT 10 NOT NULL,
	`author` text,
	`last_used_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `event_content_guild_type` ON `event_content` (`guild_id`,`type`);--> statement-breakpoint
CREATE TABLE `event_runs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`competition_id` integer NOT NULL,
	`type` text NOT NULL,
	`content_id` integer,
	`status` text DEFAULT 'announced' NOT NULL,
	`opens_at` integer,
	`closes_at` integer,
	`state` text DEFAULT '{}' NOT NULL,
	`results` text,
	`started_at` integer NOT NULL,
	`finished_at` integer
);
--> statement-breakpoint
CREATE INDEX `event_runs_status` ON `event_runs` (`status`);--> statement-breakpoint
CREATE TABLE `items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`icon` text,
	`rarity` text DEFAULT 'common' NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `overlay_links` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`token` text NOT NULL,
	`type` text NOT NULL,
	`guild_id` text NOT NULL,
	`competition_id` integer,
	`options` text DEFAULT '{}' NOT NULL,
	`label` text DEFAULT '' NOT NULL,
	`revoked` integer DEFAULT false NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `overlay_links_token` ON `overlay_links` (`token`);--> statement-breakpoint
CREATE TABLE `participation` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`ref_id` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `participation_user` ON `participation` (`user_id`);--> statement-breakpoint
CREATE TABLE `point_ledger` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`competition_id` integer NOT NULL,
	`team_id` integer NOT NULL,
	`user_id` text,
	`amount` integer NOT NULL,
	`reason` text NOT NULL,
	`source` text NOT NULL,
	`given_by` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `point_ledger_competition` ON `point_ledger` (`competition_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `point_ledger_user` ON `point_ledger` (`user_id`);--> statement-breakpoint
CREATE TABLE `team_members` (
	`competition_id` integer NOT NULL,
	`team_id` integer NOT NULL,
	`user_id` text NOT NULL,
	`joined_at` integer NOT NULL,
	PRIMARY KEY(`competition_id`, `user_id`)
);
--> statement-breakpoint
CREATE INDEX `team_members_team` ON `team_members` (`team_id`);--> statement-breakpoint
CREATE TABLE `teams` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`competition_id` integer NOT NULL,
	`name` text NOT NULL,
	`colour` integer DEFAULT 5793266 NOT NULL,
	`role_id` text,
	`channel_id` text,
	`image_large` text,
	`image_small` text
);
--> statement-breakpoint
CREATE INDEX `teams_competition` ON `teams` (`competition_id`);--> statement-breakpoint
CREATE TABLE `user_achievements` (
	`user_id` text NOT NULL,
	`achievement_id` integer NOT NULL,
	`granted_by` text,
	`granted_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `achievement_id`)
);
--> statement-breakpoint
CREATE TABLE `user_items` (
	`user_id` text NOT NULL,
	`item_id` integer NOT NULL,
	`qty` integer DEFAULT 1 NOT NULL,
	PRIMARY KEY(`user_id`, `item_id`)
);
