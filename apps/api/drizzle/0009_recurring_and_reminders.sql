CREATE TABLE `recurring_payments` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`type` text NOT NULL,
	`amount` integer NOT NULL,
	`account_id` text NOT NULL,
	`category_id` text NOT NULL,
	`day_of_month` integer NOT NULL,
	`next_due_date` text NOT NULL,
	`comment` text DEFAULT '' NOT NULL,
	`remind_before_days` integer DEFAULT 1 NOT NULL,
	`is_active` integer DEFAULT 1 NOT NULL,
	`last_paid_at` integer,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_recurring_payments_next_due` ON `recurring_payments` (`next_due_date`);
--> statement-breakpoint
CREATE INDEX `idx_recurring_payments_account` ON `recurring_payments` (`account_id`);
--> statement-breakpoint
CREATE TABLE `reminder_deliveries` (
	`delivery_key` text PRIMARY KEY NOT NULL,
	`sent_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_reminder_deliveries_sent_at` ON `reminder_deliveries` (`sent_at`);
