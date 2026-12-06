ALTER TABLE `reading_submission` ADD `billing_info_id` text REFERENCES billing_info(id) ON UPDATE CASCADE ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE `reading_submission` ADD `review_status` text;--> statement-breakpoint
ALTER TABLE `reading_submission` ADD `rejection_reason` text;--> statement-breakpoint
ALTER TABLE `reading_submission` ADD `reviewed_at` integer;--> statement-breakpoint
CREATE INDEX `reading_submission_billing_info_id_idx` ON `reading_submission` (`billing_info_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `reading_submission_one_pending_review` ON `reading_submission` (`tenant_user_id`,`billing_info_id`) WHERE "reading_submission"."review_status" = 'pending';