CREATE TABLE `user_board_settings` (
	`user_id` text PRIMARY KEY NOT NULL,
	`default_template_id` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `notification_settings` ADD `summary_hour` integer DEFAULT 8 NOT NULL;