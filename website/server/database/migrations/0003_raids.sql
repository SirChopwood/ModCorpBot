CREATE TABLE `raid_classes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`guild_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`colour` integer DEFAULT 5793266 NOT NULL,
	`icon` text DEFAULT '' NOT NULL,
	`modifiers` text NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `raid_classes_guild` ON `raid_classes` (`guild_id`);--> statement-breakpoint
CREATE TABLE `raid_content` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`guild_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`data` text NOT NULL,
	`timings` text NOT NULL,
	`scoring` text NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `raid_content_guild` ON `raid_content` (`guild_id`);--> statement-breakpoint
CREATE TABLE `raid_players` (
	`raid_id` integer NOT NULL,
	`user_id` text NOT NULL,
	`team_id` integer NOT NULL,
	`class_id` integer NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`raid_id`, `user_id`)
);
--> statement-breakpoint
CREATE TABLE `raid_rounds` (
	`raid_id` integer NOT NULL,
	`encounter` integer NOT NULL,
	`round` integer NOT NULL,
	`user_id` text NOT NULL,
	`team_id` integer NOT NULL,
	`option` integer NOT NULL,
	`roll` integer,
	`total` integer,
	`passed` integer,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`raid_id`, `encounter`, `round`, `user_id`)
);
--> statement-breakpoint
CREATE TABLE `raids` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`guild_id` text NOT NULL,
	`competition_id` integer NOT NULL,
	`event_run_id` integer NOT NULL,
	`content_id` integer,
	`status` text DEFAULT 'running' NOT NULL,
	`snapshot` text NOT NULL,
	`state` text DEFAULT '{}' NOT NULL,
	`overlay` text,
	`results` text,
	`started_by` text,
	`created_at` integer NOT NULL,
	`finished_at` integer
);
--> statement-breakpoint
CREATE INDEX `raids_competition` ON `raids` (`competition_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `raids_event_run` ON `raids` (`event_run_id`);