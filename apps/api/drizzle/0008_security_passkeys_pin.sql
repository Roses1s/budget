ALTER TABLE `users` ADD COLUMN `pin_hash` text;
--> statement-breakpoint
CREATE TABLE `webauthn_credentials` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`credential_id` text NOT NULL,
	`public_key` text NOT NULL,
	`counter` integer DEFAULT 0 NOT NULL,
	`transports` text DEFAULT '[]' NOT NULL,
	`device_type` text DEFAULT 'singleDevice' NOT NULL,
	`backed_up` integer DEFAULT 0 NOT NULL,
	`device_name` text DEFAULT 'Устройство' NOT NULL,
	`created_at` integer NOT NULL,
	`last_used_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_webauthn_credentials_credential_id` ON `webauthn_credentials` (`credential_id`);
--> statement-breakpoint
CREATE INDEX `idx_webauthn_credentials_user_id` ON `webauthn_credentials` (`user_id`);
