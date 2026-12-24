DROP INDEX IF EXISTS `idx_game_matches_players`;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_game_matches_game_updated` ON `game_matches` (`game_id`,`updated_at`) WHERE `status` != 'abandoned';
