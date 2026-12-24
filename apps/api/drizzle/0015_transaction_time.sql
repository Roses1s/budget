ALTER TABLE `transactions` ADD `time` text;
--> statement-breakpoint
DROP INDEX IF EXISTS `idx_transactions_date_created`;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_transactions_date_time_created` ON `transactions` (`date`,`time`,`created_at`);
