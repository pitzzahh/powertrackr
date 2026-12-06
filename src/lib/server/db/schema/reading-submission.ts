import { sql } from "drizzle-orm";
import { sqliteTable, index, uniqueIndex, text, integer } from "drizzle-orm/sqlite-core";
import { user } from "./user";
import { billingInfo } from "./billing-info";
import { timestamps } from ".";

/**
 * A tenant-submitted meter reading. The tenant submits readings for their own
 * sub-meter, so the row is keyed by the tenant user id only.
 *
 * A reading for a pending billing (`billingInfoId` set) waits for the owner:
 * `reviewStatus` is "pending" until approved (usage and payment are then
 * applied) or "rejected" (with a reason, so the tenant can resubmit). Readings
 * not tied to a billing, and rows from before reviews existed, have no status.
 */
export const readingSubmission = sqliteTable(
  "reading_submission",
  {
    id: text("id").primaryKey().notNull(),
    tenantUserId: text("tenant_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade", onUpdate: "cascade" }),
    reading: integer("reading").notNull(),
    billingInfoId: text("billing_info_id").references(() => billingInfo.id, {
      onDelete: "cascade",
      onUpdate: "cascade",
    }),
    reviewStatus: text("review_status", { enum: ["pending", "approved", "rejected"] }),
    rejectionReason: text("rejection_reason"),
    reviewedAt: integer("reviewed_at", { mode: "timestamp_ms" }),
    ...timestamps,
  },
  (table) => [
    index("reading_submission_tenant_user_id_idx").on(table.tenantUserId),
    index("reading_submission_billing_info_id_idx").on(table.billingInfoId),
    // At most one reading per tenant waits for review on a billing.
    uniqueIndex("reading_submission_one_pending_review")
      .on(table.tenantUserId, table.billingInfoId)
      .where(sql`${table.reviewStatus} = 'pending'`),
  ]
);
