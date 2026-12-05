ALTER TABLE `generations` ADD `location` text;--> statement-breakpoint
ALTER TABLE `generations` ADD `endpoint_host` text;--> statement-breakpoint
ALTER TABLE `generations` ADD `model_digest` text;--> statement-breakpoint
ALTER TABLE `generations` ADD `sent_messages` integer;--> statement-breakpoint
ALTER TABLE `generations` ADD `dropped_messages` integer;--> statement-breakpoint
ALTER TABLE `generations` ADD `client_kind` text;--> statement-breakpoint
ALTER TABLE `generations` ADD `client_name` text;--> statement-breakpoint
CREATE INDEX `generations_message_idx` ON `generations` (`message_id`);