import { eq, inArray } from "drizzle-orm";
import { db } from "#lib/server/db/index.js";
import {
  billingInfo,
  emailVerificationRequest,
  passwordResetSession,
  payment,
  readingSubmission,
  session,
  tenantPayment,
  tenantReading,
  user,
} from "#lib/server/db/schema/index.js";
import { BACKUP_VERSION } from "#lib/validators/import.js";
import type { Backup, BackupCounts } from "#lib/types/import.js";
import { countBackup } from "#lib/utils/backup.js";
import type { BatchQuery, NonEmptyArray } from "#lib/types/db.js";

// D1 binds at most 100 parameters per statement.
const MAX_PARAMS = 100;

/** Everything one owner has: tenant accounts and all billing data hanging off them. */
export async function exportBackup(ownerId: string) {
  const database = db();
  const tenantIds = database.select({ id: user.id }).from(user).where(eq(user.ownerId, ownerId));
  const billIds = database
    .select({ id: billingInfo.id })
    .from(billingInfo)
    .where(eq(billingInfo.userId, ownerId));
  const readingIds = database
    .select({ id: tenantReading.id })
    .from(tenantReading)
    .where(inArray(tenantReading.billingInfoId, billIds));

  const [tenants, billingInfos, tenantReadings, tenantPayments, readingSubmissions] =
    await Promise.all([
      database
        .select({
          id: user.id,
          name: user.name,
          email: user.email,
          emailVerified: user.emailVerified,
          image: user.image,
          passwordHash: user.passwordHash,
          createdAt: user.createdAt,
          updatedAt: user.updatedAt,
        })
        .from(user)
        .where(eq(user.ownerId, ownerId)),
      database
        .select({
          id: billingInfo.id,
          date: billingInfo.date,
          dueDate: billingInfo.dueDate,
          totalkWh: billingInfo.totalkWh,
          balance: billingInfo.balance,
          status: billingInfo.status,
          payPerkWh: billingInfo.payPerkWh,
          paymentId: billingInfo.paymentId,
          createdAt: billingInfo.createdAt,
          updatedAt: billingInfo.updatedAt,
        })
        .from(billingInfo)
        .where(eq(billingInfo.userId, ownerId)),
      database.select().from(tenantReading).where(inArray(tenantReading.billingInfoId, billIds)),
      database
        .select()
        .from(tenantPayment)
        .where(inArray(tenantPayment.tenantReadingId, readingIds)),
      database
        .select()
        .from(readingSubmission)
        .where(inArray(readingSubmission.tenantUserId, tenantIds)),
    ]);

  const paymentRows = await Promise.all([
    database
      .select()
      .from(payment)
      .where(
        inArray(
          payment.id,
          database
            .select({ id: billingInfo.paymentId })
            .from(billingInfo)
            .where(eq(billingInfo.userId, ownerId))
        )
      ),
    database
      .select()
      .from(payment)
      .where(
        inArray(
          payment.id,
          database
            .select({ id: tenantReading.paymentId })
            .from(tenantReading)
            .where(inArray(tenantReading.billingInfoId, billIds))
        )
      ),
  ]);
  const payments = [...new Map(paymentRows.flat().map((p) => [p.id, p])).values()];

  const backup: Backup = {
    app: "powertrackr",
    version: BACKUP_VERSION,
    exportedAt: new Date(),
    data: { tenants, payments, billingInfos, tenantReadings, tenantPayments, readingSubmissions },
  };
  return backup;
}

/**
 * Replace ALL of an owner's data (tenants included) with the backup, in one
 * D1 batch: it either fully applies or changes nothing.
 */
export async function restoreBackup(ownerId: string, backup: Backup): Promise<BackupCounts> {
  const database = db();
  const d = backup.data;
  const tenantIds = database.select({ id: user.id }).from(user).where(eq(user.ownerId, ownerId));
  const billIds = database
    .select({ id: billingInfo.id })
    .from(billingInfo)
    .where(eq(billingInfo.userId, ownerId));
  const readingIds = database
    .select({ id: tenantReading.id })
    .from(tenantReading)
    .where(inArray(tenantReading.billingInfoId, billIds));

  // Children first, so this holds even without FK cascades. Payments go before
  // the rows that point at them, while those rows still find them.
  const deletes: BatchQuery[] = [
    database.delete(tenantPayment).where(inArray(tenantPayment.tenantReadingId, readingIds)),
    database
      .delete(payment)
      .where(
        inArray(
          payment.id,
          database
            .select({ id: tenantReading.paymentId })
            .from(tenantReading)
            .where(inArray(tenantReading.billingInfoId, billIds))
        )
      ),
    database
      .delete(payment)
      .where(
        inArray(
          payment.id,
          database
            .select({ id: billingInfo.paymentId })
            .from(billingInfo)
            .where(eq(billingInfo.userId, ownerId))
        )
      ),
    database.delete(readingSubmission).where(inArray(readingSubmission.tenantUserId, tenantIds)),
    database.delete(readingSubmission).where(inArray(readingSubmission.billingInfoId, billIds)),
    database.delete(tenantReading).where(inArray(tenantReading.billingInfoId, billIds)),
    database.delete(tenantReading).where(inArray(tenantReading.tenantUserId, tenantIds)),
    database.delete(billingInfo).where(eq(billingInfo.userId, ownerId)),
    database.delete(session).where(inArray(session.userId, tenantIds)),
    database
      .delete(emailVerificationRequest)
      .where(inArray(emailVerificationRequest.userId, tenantIds)),
    database.delete(passwordResetSession).where(inArray(passwordResetSession.userId, tenantIds)),
    database.delete(user).where(eq(user.ownerId, ownerId)),
  ];

  const inserts: BatchQuery[] = [
    ...chunked(
      d.tenants.map((t) => ({ ...t, ownerId })),
      (rows) => database.insert(user).values(rows)
    ),
    ...chunked(d.payments, (rows) => database.insert(payment).values(rows)),
    ...chunked(
      d.billingInfos.map((b) => ({ ...b, userId: ownerId })),
      (rows) => database.insert(billingInfo).values(rows)
    ),
    ...chunked(d.tenantReadings, (rows) => database.insert(tenantReading).values(rows)),
    ...chunked(d.tenantPayments, (rows) => database.insert(tenantPayment).values(rows)),
    ...chunked(d.readingSubmissions, (rows) => database.insert(readingSubmission).values(rows)),
  ];

  await database.batch([...deletes, ...inserts] as NonEmptyArray<BatchQuery>);
  return countBackup(d);
}

/** Split rows into inserts that each stay under D1's bound-parameter limit. */
function chunked<T extends object>(rows: T[], insert: (rows: T[]) => BatchQuery): BatchQuery[] {
  if (rows.length === 0) return [];
  const size = Math.max(1, Math.floor(MAX_PARAMS / Object.keys(rows[0]).length));
  const out: BatchQuery[] = [];
  for (let i = 0; i < rows.length; i += size) out.push(insert(rows.slice(i, i + size)));
  return out;
}
