import { and, eq, isNotNull } from "drizzle-orm";
import { error } from "@sveltejs/kit";
import { db } from "#lib/server/db/index.js";
import { billingInfo, payment, tenantReading, user } from "#lib/server/db/schema/index.js";
import { getLastTenantReading } from "#lib/server/crud/billing-usage.js";
import { settle } from "#lib/utils/settlement.js";
import type { TenantStatement } from "#lib/types/tenant.js";

/**
 * One tenant's statement for one billing period. Readable by the billing's
 * owner and by the tenant it belongs to; anyone else gets a 404 (no existence leak).
 */
export async function getStatementLogic(viewerId: string, id: string): Promise<TenantStatement> {
  const [row] = await db()
    .select({
      id: tenantReading.id,
      tenantUserId: tenantReading.tenantUserId,
      tenantName: user.name,
      ownerId: billingInfo.userId,
      billingDate: billingInfo.date,
      dueDate: billingInfo.dueDate,
      payPerkWh: billingInfo.payPerkWh,
      reading: tenantReading.reading,
      usageKwh: tenantReading.subkWh,
      status: tenantReading.status,
      amount: payment.amount,
    })
    .from(tenantReading)
    .innerJoin(billingInfo, eq(billingInfo.id, tenantReading.billingInfoId))
    .innerJoin(user, eq(user.id, tenantReading.tenantUserId))
    .innerJoin(payment, eq(payment.id, tenantReading.paymentId))
    .where(and(eq(tenantReading.id, id), isNotNull(tenantReading.reading)));

  if (!row || (row.ownerId !== viewerId && row.tenantUserId !== viewerId)) {
    error(404, "Statement not found");
  }

  const payments = await db().query.tenantPayment.findMany({
    where: { tenantReadingId: row.id },
    columns: { id: true, amount: true, date: true },
    orderBy: { date: "asc" },
  });
  const settled = settle(row.amount, payments);
  // A row marked paid by hand owes nothing even without payment records.
  const manualPaid = row.status === "paid";

  return {
    id: row.id,
    tenantName: row.tenantName,
    billingDate: row.billingDate,
    dueDate: row.dueDate,
    previousReading: await getLastTenantReading(row.ownerId, row.tenantUserId, row.billingDate),
    reading: row.reading ?? 0,
    usageKwh: row.usageKwh ?? 0,
    payPerkWh: row.payPerkWh,
    amount: settled.charged,
    payments,
    paid: settled.paid,
    remaining: manualPaid ? 0 : settled.remaining,
    status: manualPaid ? "paid" : settled.status,
  };
}
