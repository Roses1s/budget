CREATE TABLE `game_matches` (
	`id` text PRIMARY KEY NOT NULL,
	`game_id` text NOT NULL,
	`mode` text NOT NULL,
	`status` text NOT NULL,
	`player1_id` text NOT NULL,
	`player2_id` text,
	`turn_player` text DEFAULT 'p1' NOT NULL,
	`winner_role` text,
	`state_json` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`finished_at` integer,
	FOREIGN KEY (`player1_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`player2_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_game_matches_game_status` ON `game_matches` (`game_id`,`status`,`updated_at`);--> statement-breakpoint
CREATE INDEX `idx_game_matches_players` ON `game_matches` (`player1_id`,`player2_id`);