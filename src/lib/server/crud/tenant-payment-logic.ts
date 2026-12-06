import { and, eq, inArray, sql } from "drizzle-orm";
import { error } from "@sveltejs/kit";
import { db } from "#lib/server/db/index.js";
import { billingInfo, payment, tenantPayment, tenantReading } from "#lib/server/db/schema/index.js";
import { settle, totalOutstanding } from "#lib/utils/settlement.js";
import { syncTenantStatus } from "#lib/server/crud/tenant-status.js";
import type { RecordTenantPaymentInput, TenantPayment } from "#lib/types/payment.js";

const paymentsOf = (tenantReadingId: string) =>
  db()
    .select({ id: tenantPayment.id, amount: tenantPayment.amount })
    .from(tenantPayment)
    .where(eq(tenantPayment.tenantReadingId, tenantReadingId));

/**
 * Record money a tenant paid against one period. Only the owner of the billing
 * may, only once the period has a charge, and never more than is still owed.
 * The reading's status follows the payments (pending / partial / paid).
 */
export async function recordTenantPaymentLogic(
  ownerId: string,
  { tenantReadingId, amount, date }: RecordTenantPaymentInput
): Promise<TenantPayment> {
  const [row] = await db()
    .select({ charged: payment.amount })
    .from(tenantReading)
    .innerJoin(billingInfo, eq(billingInfo.id, tenantReading.billingInfoId))
    .leftJoin(payment, eq(payment.id, tenantReading.paymentId))
    .where(and(eq(tenantReading.id, tenantReadingId), eq(billingInfo.userId, ownerId)));
  if (!row) error(404, "Unknown tenant reading");
  if (row.charged == null) {
    error(400, "This period has no charge yet: the tenant's reading is still pending");
  }

  const payments = await paymentsOf(tenantReadingId);
  const before = settle(row.charged, payments);
  if (before.remaining === 0) error(400, "This period is already paid in full");
  if (Math.round(amount * 100) > Math.round(before.remaining * 100)) {
    error(400, `Amount is more than the ${before.remaining.toFixed(2)} still owed`);
  }

  // The checks above read before writing; a concurrent payment could slip in
  // between. The batch is one transaction: insert, undo it if the total now
  // exceeds the charge, then derive the status from whatever stands.
  const id = crypto.randomUUID();
  const overpaid = sql`(select round(sum(tp.amount) * 100) from tenant_payment tp where tp.tenant_reading_id = ${tenantReadingId})
    > (select round(p.amount * 100) from tenant_reading r join payment p on p.id = r.payment_id where r.id = ${tenantReadingId})`;
  const database = db();
  const [[created], undone] = await database.batch([
    database
      .insert(tenantPayment)
      .values({ id, tenantReadingId, amount, date: new Date(date) })
      .returning(),
    database
      .delete(tenantPayment)
      .where(and(eq(tenantPayment.id, id), overpaid))
      .returning({ id: tenantPayment.id }),
    syncTenantStatus(database, eq(tenantReading.id, tenantReadingId)),
  ]);
  if (undone.length > 0) error(409, "Another payment was just recorded; check what is still owed");
  return created;
}

/** Remove a mistaken payment; the reading's status is recomputed from what is left. */
export async function deleteTenantPaymentLogic(ownerId: string, id: string): Promise<void> {
  const [owned] = await db()
    .select({ tenantReadingId: tenantPayment.tenantReadingId })
    .from(tenantPayment)
    .innerJoin(tenantReading, eq(tenantReading.id, tenantPayment.tenantReadingId))
    .innerJoin(billingInfo, eq(billingInfo.id, tenantReading.billingInfoId))
    .where(and(eq(tenantPayment.id, id), eq(billingInfo.userId, ownerId)));
  if (!owned) error(404, "Unknown payment");

  const database = db();
  await database.batch([
    database.delete(tenantPayment).where(eq(tenantPayment.id, id)),
    syncTenantStatus(database, eq(tenantReading.id, owned.tenantReadingId)),
  ]);
}

/**
 * Running balance per tenant: what each still owes across every charged
 * period. Tenants with nothing owed map to 0.
 */
export async function getOutstandingByTenant(tenantIds: string[]): Promise<Map<string, number>> {
  const byTenant = new Map(tenantIds.map((id) => [id, 0]));
  if (tenantIds.length === 0) return byTenant;

  const rows = await db()
    .select({
      id: tenantReading.id,
      tenantUserId: tenantReading.tenantUserId,
      charged: payment.amount,
    })
    .from(tenantReading)
    .innerJoin(payment, eq(payment.id, tenantReading.paymentId))
    .where(inArray(tenantReading.tenantUserId, tenantIds));
  if (rows.length === 0) return byTenant;

  const paidRows = await db()
    .select({ tenantReadingId: tenantPayment.tenantReadingId, amount: tenantPayment.amount })
    .from(tenantPayment)
    .where(
      inArray(
        tenantPayment.tenantReadingId,
        rows.map((r) => r.id)
      )
    );
  const paidByReading = new Map<string, number>();
  for (const p of paidRows) {
    paidByReading.set(p.tenantReadingId, (paidByReading.get(p.tenantReadingId) ?? 0) + p.amount);
  }

  for (const id of tenantIds) {
    byTenant.set(
      id,
      totalOutstanding(
        rows
          .filter((r) => r.tenantUserId === id)
          .map((r) => ({ charged: r.charged, paid: paidByReading.get(r.id) ?? 0 }))
      )
    );
  }
  return byTenant;
}
