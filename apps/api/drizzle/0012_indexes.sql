DROP INDEX IF EXISTS `idx_budgets_month`;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_budgets_category_id` ON `budgets` (`category_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_transactions_user_id` ON `transactions` (`user_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_game_matches_status_updated` ON `game_matches` (`status`,`updated_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_game_matches_status_mode_finished` ON `game_matches` (`status`,`mode`,`finished_at`,`updated_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_game_matches_status_finished` ON `game_matches` (`status`,`finished_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_planned_purchases_category_id` ON `planned_purchases` (`category_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_monthly_challenges_category_id` ON `monthly_challenges` (`category_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_recurring_payments_active_due` ON `recurring_payments` (`is_active`,`next_due_date`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_recurring_payments_category` ON `recurring_payments` (`category_id`);
