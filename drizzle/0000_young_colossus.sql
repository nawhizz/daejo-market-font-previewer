CREATE TABLE `memos` (
	`id` text PRIMARY KEY NOT NULL,
	`content` text NOT NULL,
	`styles` text NOT NULL,
	`bg_color` text NOT NULL,
	`author_name` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_memos_created_at` ON `memos` (`created_at`);