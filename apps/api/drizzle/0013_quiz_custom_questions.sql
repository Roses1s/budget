CREATE TABLE `quiz_custom_questions` (
	`id` text PRIMARY KEY NOT NULL,
	`author_id` text NOT NULL,
	`category` text DEFAULT 'everyday' NOT NULL,
	`prompt` text NOT NULL,
	`options_json` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_quiz_custom_questions_created` ON `quiz_custom_questions` (`created_at`);
