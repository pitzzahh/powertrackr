import { sqliteTable, index, text, real, integer } from "drizzle-orm/sqlite-core";
import { tenantReading } from "./tenant-reading";
import { timestamps } from ".";

/**
 * Money a tenant actually paid against one period's charge (the tenant
 * reading's `payment` is what they owe). A period can be paid in parts, so a
 * reading has any number of these; paid/remaining/status derive from their sum.
 */
export const tenantPayment = sqliteTable(
  "tenant_payment",
  {
    id: text("id").primaryKey().notNull(),
    tenantReadingId: text("tenant_reading_id")
      .notNull()
      .references(() => tenantReading.id, { onDelete: "cascade", onUpdate: "cascade" }),
    amount: real("amount").notNull(),
    date: integer("date", { mode: "timestamp_ms" }).notNull(),
    ...timestamps,
  },
  (table) => [index("tenant_payment_tenant_reading_id_idx").on(table.tenantReadingId)]
);
