CREATE TABLE `overlay_banners` (
	`guild_id` text PRIMARY KEY NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`subtitle` text DEFAULT '' NOT NULL,
	`hide_at` integer,
	`updated_at` integer NOT NULL
);
