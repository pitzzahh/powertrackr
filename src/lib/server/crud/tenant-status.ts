import { sql, type SQL } from "drizzle-orm";
import { payment, tenantPayment, tenantReading } from "#lib/server/db/schema/index.js";
import type { db } from "#lib/server/db/index.js";

type Database = ReturnType<typeof db>;

// Cents, like `settle`: the charge of the outer tenant_reading row, and what was paid against it.
const chargeCents = sql`(select round(${payment.amount} * 100) from ${payment} where ${payment.id} = ${tenantReading.paymentId})`;
const paidCents = sql`coalesce((select round(sum(${tenantPayment.amount}) * 100) from ${tenantPayment} where ${tenantPayment.tenantReadingId} = ${tenantReading.id}), 0)`;

/** SQL twin of `settle(...).status`: no charge yet = pending, settled = paid, some money = partial. */
const derivedStatus = sql<string>`case
  when ${chargeCents} is null then 'pending'
  when ${chargeCents} - ${paidCents} <= 0 then 'paid'
  when ${paidCents} > 0 then 'partial'
  else 'pending' end`;

/**
 * Recompute the status of the matching tenant readings from their charge and
 * payments, inside the caller's batch, so it always reflects what was written.
 */
export function syncTenantStatus(database: Database, where: SQL | undefined) {
  return database.update(tenantReading).set({ status: derivedStatus }).where(where);
}
