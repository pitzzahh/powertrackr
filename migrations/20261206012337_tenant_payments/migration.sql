CREATE TABLE `tenant_payment` (
	`id` text PRIMARY KEY,
	`tenant_reading_id` text NOT NULL,
	`amount` real NOT NULL,
	`date` integer NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_tenant_payment_tenant_reading_id_tenant_reading_id_fk` FOREIGN KEY (`tenant_reading_id`) REFERENCES `tenant_reading`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `tenant_payment_tenant_reading_id_idx` ON `tenant_payment` (`tenant_reading_id`);--> statement-breakpoint
-- Rows already marked paid had no record of the money: give each one payment
-- for its full charge, dated on the charge, so paid/remaining agree with the
-- status shown before. The payment reuses the reading id (one per reading here).
INSERT INTO `tenant_payment` (`id`, `tenant_reading_id`, `amount`, `date`, `created_at`, `updated_at`)
SELECT t.`id`, t.`id`, p.`amount`, p.`date`, unixepoch() * 1000, unixepoch() * 1000
FROM `tenant_reading` t
JOIN `payment` p ON p.`id` = t.`payment_id`
WHERE t.`status` = 'paid' AND p.`amount` > 0;
