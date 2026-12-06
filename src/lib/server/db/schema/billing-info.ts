import { sqliteTable, index, foreignKey, text, integer, real } from "drizzle-orm/sqlite-core";
import { payment } from "./payment";
import { user } from "./user";
import { timestamps } from ".";

export const billingInfo = sqliteTable(
  "billing_info",
  {
    id: text().primaryKey().notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade", onUpdate: "cascade" }),
    date: integer("date", { mode: "timestamp_ms" }).notNull(),
    // Optional. Overdue is derived (due date passed and not paid), never stored.
    dueDate: integer("due_date", { mode: "timestamp_ms" }),
    totalkWh: integer("total_kWh").notNull(),
    balance: real().notNull(),
    status: text().notNull(),
    payPerkWh: real("pay_per_kWh").notNull(),
    // NULL until the billing is finalized (pending billings await tenant readings).
    paymentId: text("payment_id").references(() => payment.id, {
      onDelete: "cascade",
      onUpdate: "cascade",
    }),
    ...timestamps,
  },
  (table) => [
    index("billing_info_user_id_idx").on(table.userId),
    foreignKey({
      columns: [table.paymentId],
      foreignColumns: [payment.id],
      name: "billing_info_payment_id_fkey",
    })
      .onUpdate("cascade")
      .onDelete("cascade"),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [user.id],
      name: "billing_info_user_id_fkey",
    })
      .onUpdate("cascade")
      .onDelete("cascade"),
  ]
);
