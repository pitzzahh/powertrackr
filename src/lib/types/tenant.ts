import type { Infer } from "#lib/validators/shared.js";
import type { BillingInfo, TenantReading } from "#lib/types/billing-info.js";
import type { User } from "#lib/types/user.js";
import type { TenantPaymentEntry } from "#lib/types/payment.js";
import type {
  READING_SUBMISSION_INSERT_SCHEMA,
  READING_SUBMISSION_SELECT_SCHEMA,
} from "#lib/validators/entities.js";

export type ReadingSubmission = Infer<typeof READING_SUBMISSION_SELECT_SCHEMA>;

export type NewReadingSubmission = Infer<typeof READING_SUBMISSION_INSERT_SCHEMA>;

type LatestSubmission = Pick<ReadingSubmission, "reading" | "createdAt">;
// The tenant's own view also knows if the owner approved it (then it can't be edited).
type MyLatestSubmission = LatestSubmission & Pick<ReadingSubmission, "reviewStatus">;

// Remote query outputs, derived from the entity types.
export type TenantWithMeters = Pick<User, "id" | "name" | "email"> & {
  lastBilledReading: TenantReading["reading"];
  latestSubmission: LatestSubmission | null;
  /** Running balance: unpaid charges across every billed period. */
  outstanding: number;
};

export type MyMeter = Pick<User, "name"> & {
  tenantUserId: User["id"];
  lastBilledReading: TenantReading["reading"];
  latestSubmission: MyLatestSubmission | null;
  /** Running balance: unpaid charges across every billed period. */
  outstanding: number;
};

export type PendingBilling = Pick<BillingInfo, "date"> & {
  billingInfoId: BillingInfo["id"];
  lastBilledReading: TenantReading["reading"];
  /** The tenant's latest reading for this billing: waiting for review, or rejected (with why). */
  submission: Pick<ReadingSubmission, "reading" | "reviewStatus" | "rejectionReason"> | null;
};

/** A tenant reading waiting for the owner's approval. */
export type PendingReview = Pick<
  ReadingSubmission,
  "id" | "tenantUserId" | "reading" | "createdAt"
> & {
  tenantName: User["name"];
  billingInfoId: BillingInfo["id"];
  billingDate: BillingInfo["date"];
  /** Baseline the reading's usage will be measured from (null for a first reading). */
  lastBilledReading: TenantReading["reading"];
};

/** A billing period whose bill has been computed for this tenant (reading
 * submitted and payment materialized). */
export type ComputedBilling = Pick<BillingInfo, "date" | "dueDate" | "payPerkWh"> & {
  billingInfoId: BillingInfo["id"];
  /** Opens the printable statement for this period. */
  tenantReadingId: TenantReading["id"];
  /** This tenant's payment status for the period (not the owner's bill status). */
  status: TenantReading["status"];
  reading: NonNullable<TenantReading["reading"]>;
  usageKwh: NonNullable<TenantReading["subkWh"]>;
  amount: number;
  /** Recorded payments against `amount`, and what is left. */
  paid: number;
  remaining: number;
};

/** Printable per-tenant statement for one billing period. */
export type TenantStatement = Pick<BillingInfo, "dueDate" | "payPerkWh"> & {
  id: TenantReading["id"];
  tenantName: User["name"];
  billingDate: BillingInfo["date"];
  previousReading: TenantReading["reading"];
  reading: number;
  usageKwh: number;
  amount: number;
  payments: TenantPaymentEntry[];
  paid: number;
  remaining: number;
  status: TenantReading["status"];
};
