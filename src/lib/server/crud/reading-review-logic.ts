import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import { error } from "@sveltejs/kit";
import { db } from "#lib/server/db/index.js";
import {
  billingInfo,
  payment,
  readingSubmission,
  tenantReading,
  user,
} from "#lib/server/db/schema/index.js";
import { getLastTenantReading } from "#lib/server/crud/billing-usage.js";
import { finalizeBillingInfoLogic } from "#lib/server/crud/billing-logic.js";
import { calculatePayPerKwh } from "#lib";
import { settle } from "#lib/utils/settlement.js";
import type { PendingReview, ReadingSubmission } from "#lib/types/tenant.js";

// The submission with its billing, scoped to the owner of that billing.
async function ownedSubmission(ownerId: string, id: string) {
  const [row] = await db()
    .select({
      id: readingSubmission.id,
      tenantUserId: readingSubmission.tenantUserId,
      reading: readingSubmission.reading,
      reviewStatus: readingSubmission.reviewStatus,
      billingInfoId: billingInfo.id,
      billingDate: billingInfo.date,
      balance: billingInfo.balance,
      totalkWh: billingInfo.totalkWh,
      finalized: billingInfo.paymentId,
    })
    .from(readingSubmission)
    .innerJoin(billingInfo, eq(billingInfo.id, readingSubmission.billingInfoId))
    .where(and(eq(readingSubmission.id, id), eq(billingInfo.userId, ownerId)));
  if (!row) error(404, "Unknown submission");
  if (row.reviewStatus !== "pending") error(409, "This reading was already reviewed");
  return row;
}

/**
 * Approve a tenant's reading for a pending billing: fill their row with the
 * reading, usage and charge (unpaid), then finalize the billing once no tenant
 * is left without a reading. Guarded so a second approve or a reject racing
 * this one cannot apply it twice.
 */
export async function approveSubmissionLogic(
  ownerId: string,
  id: string
): Promise<ReadingSubmission> {
  const sub = await ownedSubmission(ownerId, id);
  if (sub.finalized) error(409, "This billing is already finalized");

  const pendingRow = await db().query.tenantReading.findFirst({
    where: {
      billingInfoId: sub.billingInfoId,
      tenantUserId: sub.tenantUserId,
      reading: { isNull: true },
    },
  });
  if (!pendingRow) error(409, "This tenant already has a reading for this billing");

  const prev = await getLastTenantReading(ownerId, sub.tenantUserId, sub.billingDate);
  if (prev !== null && sub.reading < prev) {
    error(400, `The reading is lower than the previous billed reading (${prev})`);
  }
  const usage = prev === null ? 0 : sub.reading - prev;
  const amount = Number((usage * calculatePayPerKwh(sub.balance, sub.totalkWh)).toFixed(2));

  const database = db();
  const reviewedAt = new Date();
  const subPaymentId = crypto.randomUUID();
  // Applies only if this call's review claim landed (same pattern as finalize).
  const claimedByUs = sql`exists (select 1 from ${readingSubmission} where ${readingSubmission.id} = ${id} and ${readingSubmission.reviewStatus} = 'approved' and ${readingSubmission.reviewedAt} = ${reviewedAt.getTime()})`;
  const [claimed, , filled] = await database.batch([
    database
      .update(readingSubmission)
      .set({ reviewStatus: "approved", reviewedAt })
      .where(and(eq(readingSubmission.id, id), eq(readingSubmission.reviewStatus, "pending")))
      .returning(),
    database.insert(payment).values({ id: subPaymentId, amount, date: reviewedAt }),
    database
      .update(tenantReading)
      .set({
        reading: sub.reading,
        subkWh: usage,
        paymentId: subPaymentId,
        // Approving sets the charge; it is unpaid until payments are recorded.
        status: settle(amount, []).status,
      })
      .where(and(eq(tenantReading.id, pendingRow.id), isNull(tenantReading.reading), claimedByUs))
      .returning({ id: tenantReading.id }),
  ]);

  if (claimed.length === 0 || filled.length === 0) {
    // Lost a race: drop our charge, and give the review back if we took it.
    await database.batch([
      database.delete(payment).where(eq(payment.id, subPaymentId)),
      database
        .update(readingSubmission)
        .set({ reviewStatus: "pending", reviewedAt: null })
        .where(and(eq(readingSubmission.id, id), eq(readingSubmission.reviewedAt, reviewedAt))),
    ]);
    error(409, "This reading was already reviewed");
  }

  // Once every tenant has an approved reading, finalize so the main payment lands too.
  const [{ pendingCount }] = await database
    .select({ pendingCount: count() })
    .from(tenantReading)
    .where(and(eq(tenantReading.billingInfoId, sub.billingInfoId), isNull(tenantReading.reading)));
  if ((pendingCount ?? 0) === 0) {
    try {
      await finalizeBillingInfoLogic(sub.billingInfoId, ownerId);
    } catch (err) {
      // The reading is applied; a finalize failure (e.g. implausible balance)
      // stays visible to the owner to fix and finalize manually.
      console.error("Auto-finalize failed for billing", sub.billingInfoId, err);
    }
  }

  return claimed[0];
}

/** Reject with a reason the tenant sees; nothing is applied and they may resubmit. */
export async function rejectSubmissionLogic(
  ownerId: string,
  id: string,
  reason: string
): Promise<ReadingSubmission> {
  await ownedSubmission(ownerId, id);
  const [rejected] = await db()
    .update(readingSubmission)
    .set({ reviewStatus: "rejected", rejectionReason: reason, reviewedAt: new Date() })
    .where(and(eq(readingSubmission.id, id), eq(readingSubmission.reviewStatus, "pending")))
    .returning();
  if (!rejected) error(409, "This reading was already reviewed");
  return rejected;
}

/** Readings waiting for this owner's review, oldest first. */
export async function getPendingReviewsLogic(ownerId: string): Promise<PendingReview[]> {
  const rows = await db()
    .select({
      id: readingSubmission.id,
      tenantUserId: readingSubmission.tenantUserId,
      tenantName: user.name,
      reading: readingSubmission.reading,
      createdAt: readingSubmission.createdAt,
      billingInfoId: billingInfo.id,
      billingDate: billingInfo.date,
    })
    .from(readingSubmission)
    .innerJoin(billingInfo, eq(billingInfo.id, readingSubmission.billingInfoId))
    .innerJoin(user, eq(user.id, readingSubmission.tenantUserId))
    .where(and(eq(billingInfo.userId, ownerId), eq(readingSubmission.reviewStatus, "pending")))
    .orderBy(readingSubmission.createdAt);

  return Promise.all(
    rows.map(async (r) => ({
      ...r,
      lastBilledReading: await getLastTenantReading(ownerId, r.tenantUserId, r.billingDate),
    }))
  );
}

/** The tenant's latest submission for one billing, if any (drives what /tenant shows). */
export async function getLatestSubmissionFor(tenantUserId: string, billingInfoId: string) {
  const [row] = await db()
    .select({
      reading: readingSubmission.reading,
      reviewStatus: readingSubmission.reviewStatus,
      rejectionReason: readingSubmission.rejectionReason,
    })
    .from(readingSubmission)
    .where(
      and(
        eq(readingSubmission.tenantUserId, tenantUserId),
        eq(readingSubmission.billingInfoId, billingInfoId)
      )
    )
    // created_at has second precision; rowid breaks ties (a resubmit right after a reject).
    .orderBy(desc(readingSubmission.createdAt), desc(sql`rowid`))
    .limit(1);
  return row ?? null;
}
