-- A tenant's status now always follows its charge and the payments recorded
-- against it (same rule as syncTenantStatus): no charge yet = pending,
-- settled (including a zero charge) = paid, some money in = partial.
UPDATE `tenant_reading` SET `status` = CASE
  WHEN (SELECT round(p.`amount` * 100) FROM `payment` p WHERE p.`id` = `tenant_reading`.`payment_id`) IS NULL THEN 'pending'
  WHEN (SELECT round(p.`amount` * 100) FROM `payment` p WHERE p.`id` = `tenant_reading`.`payment_id`)
     - coalesce((SELECT round(sum(tp.`amount`) * 100) FROM `tenant_payment` tp WHERE tp.`tenant_reading_id` = `tenant_reading`.`id`), 0) <= 0 THEN 'paid'
  WHEN coalesce((SELECT round(sum(tp.`amount`) * 100) FROM `tenant_payment` tp WHERE tp.`tenant_reading_id` = `tenant_reading`.`id`), 0) > 0 THEN 'partial'
  ELSE 'pending'
END;
