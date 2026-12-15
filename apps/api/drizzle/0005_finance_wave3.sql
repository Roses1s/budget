CREATE TABLE `monthly_challenges` (
	`id` text PRIMARY KEY NOT NULL,
	`month` text NOT NULL,
	`title` text NOT NULL,
	`kind` text NOT NULL,
	`category_id` text,
	`target_amount` integer NOT NULL,
	`created_by_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_monthly_challenges_month` ON `monthly_challenges` (`month`,`created_at`);--> statement-breakpoint
CREATE TABLE `planned_purchase_votes` (
	`id` text PRIMARY KEY NOT NULL,
	`purchase_id` text NOT NULL,
	`user_id` text NOT NULL,
	`vote` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`purchase_id`) REFERENCES `planned_purchases`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_planned_purchase_votes_user` ON `planned_purchase_votes` (`purchase_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `planned_purchases` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`amount_kopecks` integer NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`category_id` text,
	`status` text DEFAULT 'discussing' NOT NULL,
	`proposed_by_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`proposed_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_planned_purchases_status_created` ON `planned_purchases` (`status`,`created_at`);