CREATE TABLE `fridge_notes` (
	`id` text PRIMARY KEY NOT NULL,
	`text` text NOT NULL,
	`author_id` text NOT NULL,
	`hearted_by_id` text,
	`hearted_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`hearted_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_fridge_notes_created` ON `fridge_notes` (`created_at`);--> statement-breakpoint
CREATE TABLE `important_dates` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`date` text NOT NULL,
	`kind` text DEFAULT 'countdown' NOT NULL,
	`repeat_yearly` integer DEFAULT false NOT NULL,
	`icon` text DEFAULT 'Heart' NOT NULL,
	`created_by_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_important_dates_date` ON `important_dates` (`date`,`created_at`);--> statement-breakpoint
CREATE TABLE `shopping_items` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`quantity` text DEFAULT '' NOT NULL,
	`is_checked` integer DEFAULT false NOT NULL,
	`added_by_id` text NOT NULL,
	`checked_by_id` text,
	`checked_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`added_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`checked_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_shopping_items_checked_created` ON `shopping_items` (`is_checked`,`created_at`);