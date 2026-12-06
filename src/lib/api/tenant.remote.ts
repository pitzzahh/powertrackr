import { query, form, command } from "$app/server";
import { requireAuth } from "#lib/server/auth.js";
import { EMPTY_SCHEMA } from "#lib/validators/shared.js";
import { db } from "#lib/server/db/index.js";
import { and, desc, eq, inArray, isNull, max, ne, or, sql } from "drizzle-orm";
import {
  tenantReading,
  readingSubmission,
  billingInfo,
  user,
  payment,
  tenantPayment,
} from "#lib/server/db/schema/index.js";
import { deleteUserBy, getUserBy } from "#lib/server/crud/user-crud.js";
import { addUser } from "#lib/server/crud/user-crud.js";
import { getLastTenantReading } from "#lib/server/crud/billing-usage.js";
import { hashPassword } from "#lib/server/encryption.js";
import { refreshBillingData } from "./billing-refresh";
import { settle } from "#lib/utils/settlement.js";
import { getOutstandingByTenant } from "#lib/server/crud/tenant-payment-logic.js";
import {
  approveSubmissionLogic,
  getLatestSubmissionFor,
  getPendingReviewsLogic,
  rejectSubmissionLogic,
} from "#lib/server/crud/reading-review-logic.js";
import { getStatementLogic } from "#lib/server/crud/statement-logic.js";
import { error, invalid } from "@sveltejs/kit";
import {
  CREATE_TENANT_SCHEMA,
  UPDATE_TENANT_SCHEMA,
  DELETE_TENANT_SCHEMA,
  SUBMIT_READING_SCHEMA,
  UPDATE_SUBMISSION_SCHEMA,
  APPROVE_SUBMISSION_SCHEMA,
  REJECT_SUBMISSION_SCHEMA,
  STATEMENT_SCHEMA,
} from "#lib/validators/tenant.js";
import type {
  ComputedBilling,
  MyMeter,
  PendingBilling,
  PendingReview,
  ReadingSubmission,
  TenantStatement,
  TenantWithMeters,
} from "#lib/types/tenant.js";
import type { NewUser } from "#lib/types/user.js";

// Rejected readings are not the tenant's real reading, so they never raise the floor.
const notRejected = or(
  isNull(readingSubmission.reviewStatus),
  ne(readingSubmission.reviewStatus, "rejected")
);

// Drizzle wraps driver errors, so the constraint message may sit in `cause`.
function isUniqueViolation(err: unknown): boolean {
  for (let e: unknown = err; e; e = (e as { cause?: unknown }).cause) {
    if (String(e).includes("UNIQUE constraint failed")) return true;
  }
  return false;
}

// Form to create a tenant account (owner vouches for the credentials)
export const createTenant = form(CREATE_TENANT_SCHEMA, async (data, issues): Promise<NewUser> => {
  const { user: authUser, session } = requireAuth();
  if (authUser.ownerId) error(403, "Only owners can create tenants");

  const { name, email, password } = data;

  const {
    value: [userEmailCheck],
  } = await getUserBy({
    query: { email },
    options: { with_session: false },
  });

  if (userEmailCheck !== undefined && userEmailCheck !== null) {
    invalid(issues.email("Email is already used"));
  }

  const passwordHash = await hashPassword(password);
  const {
    valid,
    value: [tenant],
  } = await addUser([
    {
      email,
      name,
      passwordHash,
      ownerId: session.userId,
      emailVerified: true,
    },
  ]);

  if (!valid) {
    error(400, "Failed to create tenant");
  }
  void getTenants({}).refresh();
  return tenant;
});

// Query to get all tenants of the authenticated owner with their meter info
export const getTenants = query(EMPTY_SCHEMA, async (): Promise<TenantWithMeters[]> => {
  const { user: authUser, session } = requireAuth();
  if (authUser.ownerId) error(403, "Only owners can view tenants");

  const tenants = await db().query.user.findMany({
    where: { ownerId: session.userId },
  });

  if (tenants.length === 0) return [];

  const tenantIds = tenants.map((t) => t.id);

  // Most recent billed reading per tenant
  const billedReadings = await db()
    .select({
      tenantUserId: tenantReading.tenantUserId,
      reading: tenantReading.reading,
      date: billingInfo.date,
    })
    .from(tenantReading)
    .innerJoin(billingInfo, eq(billingInfo.id, tenantReading.billingInfoId))
    .where(inArray(tenantReading.tenantUserId, tenantIds));
  const lastBilledByTenant = new Map<string, number>();
  const billedDateByTenant = new Map<string, Date>();
  for (const r of billedReadings) {
    if (r.reading == null) continue; // pending rows are not billed yet
    const current = billedDateByTenant.get(r.tenantUserId);
    if (!current || r.date.getTime() > current.getTime()) {
      lastBilledByTenant.set(r.tenantUserId, r.reading);
      billedDateByTenant.set(r.tenantUserId, r.date);
    }
  }

  // Latest submission per tenant
  const submissions = await db()
    .select({
      tenantUserId: readingSubmission.tenantUserId,
      reading: readingSubmission.reading,
      createdAt: readingSubmission.createdAt,
    })
    .from(readingSubmission)
    .where(and(inArray(readingSubmission.tenantUserId, tenantIds), notRejected));
  const latestSubmissionByTenant = new Map<string, { reading: number; createdAt: Date }>();
  for (const s of submissions) {
    const current = latestSubmissionByTenant.get(s.tenantUserId);
    if (!current || s.createdAt.getTime() > current.createdAt.getTime()) {
      latestSubmissionByTenant.set(s.tenantUserId, { reading: s.reading, createdAt: s.createdAt });
    }
  }

  const outstandingByTenant = await getOutstandingByTenant(tenantIds);

  return tenants.map((t) => ({
    id: t.id,
    name: t.name,
    email: t.email,
    lastBilledReading: lastBilledByTenant.get(t.id) ?? null,
    latestSubmission: latestSubmissionByTenant.get(t.id) ?? null,
    outstanding: outstandingByTenant.get(t.id) ?? 0,
  }));
});

// Query to get the authenticated tenant's own sub-meter
export const getMyMeter = query(EMPTY_SCHEMA, async (): Promise<MyMeter> => {
  const { user: authUser, session } = requireAuth();
  if (!authUser.ownerId) error(403, "Only tenants can view their meter");
  const ownerId = authUser.ownerId;

  const [lastBilled] = await db()
    .select({ reading: tenantReading.reading })
    .from(tenantReading)
    .innerJoin(billingInfo, eq(billingInfo.id, tenantReading.billingInfoId))
    .where(
      and(
        eq(tenantReading.tenantUserId, session.userId),
        ownerId ? eq(billingInfo.userId, ownerId) : undefined
      )
    )
    .orderBy(desc(billingInfo.date))
    .limit(1);

  const [latestSubmission] = await db()
    .select({
      reading: readingSubmission.reading,
      createdAt: readingSubmission.createdAt,
      reviewStatus: readingSubmission.reviewStatus,
    })
    .from(readingSubmission)
    .where(and(eq(readingSubmission.tenantUserId, session.userId), notRejected))
    .orderBy(desc(readingSubmission.createdAt), desc(sql`rowid`))
    .limit(1);

  const outstanding = (await getOutstandingByTenant([session.userId])).get(session.userId) ?? 0;

  return {
    tenantUserId: session.userId,
    name: authUser.name,
    lastBilledReading: lastBilled?.reading ?? null,
    latestSubmission: latestSubmission ?? null,
    outstanding,
  };
});

// Form for a tenant to submit their current meter reading, optionally for a
// specific pending billing period
export const submitReading = form(
  SUBMIT_READING_SCHEMA,
  async ({ billingInfoId, reading }, issues) => {
    const { user: authUser, session } = requireAuth();
    if (!authUser.ownerId) error(403, "Only tenants can submit readings");

    const [{ billedMax }] = await db()
      .select({ billedMax: max(tenantReading.reading) })
      .from(tenantReading)
      .where(eq(tenantReading.tenantUserId, session.userId));
    const [{ submittedMax }] = await db()
      .select({ submittedMax: max(readingSubmission.reading) })
      .from(readingSubmission)
      .where(and(eq(readingSubmission.tenantUserId, session.userId), notRejected));

    const floor = Math.max(billedMax ?? 0, submittedMax ?? 0);
    if (reading < floor) {
      invalid(issues.reading("Reading must not be lower than the last recorded reading"));
    }

    const submission = {
      id: crypto.randomUUID(),
      tenantUserId: session.userId,
      reading,
    };

    if (!billingInfoId) {
      const [created] = await db().insert(readingSubmission).values(submission).returning();
      void getMyMeter({}).refresh();
      return created;
    }

    // Submitting for a pending billing: check everything before writing, so a
    // repeat submit or a foreign billing id leaves no stray rows behind.
    const ownerId = authUser.ownerId;
    const billing = await db().query.billingInfo.findFirst({
      where: { id: billingInfoId, userId: ownerId },
    });
    if (!billing) {
      error(400, "Unknown billing");
    }
    // Finalize already billed this row's usage to the owner's main payment.
    if (billing.paymentId) {
      error(409, "This billing is already finalized");
    }
    const pendingRow = await db().query.tenantReading.findFirst({
      where: { billingInfoId, tenantUserId: session.userId, reading: { isNull: true } },
    });
    if (!pendingRow) {
      error(400, "This billing has no pending reading for you");
    }

    // The owner reviews it first: usage, payment and finalize run on approval.
    const waiting = await getLatestSubmissionFor(session.userId, billingInfoId);
    if (waiting?.reviewStatus === "pending") {
      error(409, "Your reading for this billing is waiting for the owner's approval");
    }
    let created: ReadingSubmission;
    try {
      [created] = await db()
        .insert(readingSubmission)
        .values({ ...submission, billingInfoId, reviewStatus: "pending" })
        .returning();
    } catch (err) {
      // The partial unique index refused a second pending reading (a concurrent submit).
      if (isUniqueViolation(err)) {
        error(409, "Your reading for this billing is waiting for the owner's approval");
      }
      throw err;
    }

    void getMyMeter({}).refresh();
    void getPendingBillings({}).refresh();
    return created;
  }
);

// Query to get billing periods awaiting this tenant's reading submission
export const getPendingBillings = query(EMPTY_SCHEMA, async (): Promise<PendingBilling[]> => {
  const { user: authUser, session } = requireAuth();
  if (!authUser.ownerId) error(403, "Only tenants can view pending billings");
  const ownerId = authUser.ownerId;

  const pending = await db()
    .select({
      billingInfoId: tenantReading.billingInfoId,
      date: billingInfo.date,
    })
    .from(tenantReading)
    .innerJoin(billingInfo, eq(billingInfo.id, tenantReading.billingInfoId))
    .where(and(eq(tenantReading.tenantUserId, session.userId), isNull(tenantReading.reading)))
    .orderBy(desc(billingInfo.date));

  return Promise.all(
    pending.map(async (p) => ({
      billingInfoId: p.billingInfoId,
      date: p.date,
      lastBilledReading: ownerId
        ? await getLastTenantReading(ownerId, session.userId, p.date)
        : null,
      submission: await getLatestSubmissionFor(session.userId, p.billingInfoId),
    }))
  );
});

// Query to get the tenant's most recent computed bill (reading submitted and
// payment materialized). Returns null when no billing period has been billed
// for this tenant yet.
export const getCurrentBilling = query(EMPTY_SCHEMA, async (): Promise<ComputedBilling | null> => {
  const { user: authUser, session } = requireAuth();
  if (!authUser.ownerId) error(403, "Only tenants can view their billing");
  const ownerId = authUser.ownerId;

  const [row] = await db()
    .select({
      id: tenantReading.id,
      billingInfoId: tenantReading.billingInfoId,
      date: billingInfo.date,
      dueDate: billingInfo.dueDate,
      status: tenantReading.status,
      reading: tenantReading.reading,
      usageKwh: tenantReading.subkWh,
      payPerkWh: billingInfo.payPerkWh,
      amount: payment.amount,
    })
    .from(tenantReading)
    .innerJoin(billingInfo, eq(billingInfo.id, tenantReading.billingInfoId))
    .innerJoin(payment, eq(payment.id, tenantReading.paymentId))
    .where(
      and(
        eq(tenantReading.tenantUserId, session.userId),
        ownerId ? eq(billingInfo.userId, ownerId) : undefined
      )
    )
    .orderBy(desc(billingInfo.date))
    .limit(1);

  if (!row || row.reading == null || row.usageKwh == null) return null;
  const payments = await db()
    .select({ amount: tenantPayment.amount })
    .from(tenantPayment)
    .where(eq(tenantPayment.tenantReadingId, row.id));
  const { paid, remaining } = settle(row.amount, payments);
  return {
    billingInfoId: row.billingInfoId,
    tenantReadingId: row.id,
    date: row.date,
    dueDate: row.dueDate,
    status: row.status,
    reading: row.reading,
    usageKwh: row.usageKwh,
    payPerkWh: row.payPerkWh,
    amount: row.amount,
    paid,
    // A row marked paid by hand owes nothing even without payment records.
    remaining: row.status === "paid" ? 0 : remaining,
  };
});

// Form to rename a tenant (owner vouches for the tenant)
export const updateTenant = form(UPDATE_TENANT_SCHEMA, async ({ tenantUserId, name }) => {
  const { user: authUser, session } = requireAuth();
  if (authUser.ownerId) error(403, "Only owners can update tenants");

  const tenant = await db().query.user.findFirst({ where: { id: tenantUserId } });
  if (!tenant || tenant.ownerId !== session.userId) {
    error(400, "Unknown tenant");
  }

  const [updated] = await db()
    .update(user)
    .set({ name })
    .where(eq(user.id, tenantUserId))
    .returning();

  // The renamed tenant appears in the billing queries too (sub-meter rows),
  // so refresh every query that reads tenant/billing/stats data.
  refreshBillingData();
  return updated;
});

// Command to delete a tenant (removes their readings and submissions via cascade)
export const deleteTenant = command(DELETE_TENANT_SCHEMA, async ({ tenantUserId }) => {
  const { user: authUser, session } = requireAuth();
  if (authUser.ownerId) error(403, "Only owners can delete tenants");

  const tenant = await db().query.user.findFirst({ where: { id: tenantUserId } });
  if (!tenant || tenant.ownerId !== session.userId) {
    error(400, "Unknown tenant");
  }

  // deleteUserBy also removes the tenant's payment rows, which the cascade misses.
  await deleteUserBy({ query: { id: tenantUserId } });

  // Deleting cascades into readings and submissions — refresh every
  // query that reads tenant/billing/stats data.
  refreshBillingData();
  return { ok: true };
});

// Form for a tenant to correct their most recent submission (e.g. forgot or typo)
export const updateSubmission = form(UPDATE_SUBMISSION_SCHEMA, async ({ reading }, issues) => {
  const { user: authUser, session } = requireAuth();
  if (!authUser.ownerId) error(403, "Only tenants can update submissions");

  const [latest] = await db()
    .select({ id: readingSubmission.id, reviewStatus: readingSubmission.reviewStatus })
    .from(readingSubmission)
    .where(and(eq(readingSubmission.tenantUserId, session.userId), notRejected))
    .orderBy(desc(readingSubmission.createdAt), desc(sql`rowid`))
    .limit(1);

  if (!latest) {
    error(400, "No submission to update");
  }
  // An approved reading is already billed; editing it here would not change the bill.
  if (latest.reviewStatus === "approved") {
    error(409, "This reading was already approved by the owner");
  }

  // Floor: the last billed reading or the tenant's other submissions
  const [{ billedMax }] = await db()
    .select({ billedMax: max(tenantReading.reading) })
    .from(tenantReading)
    .where(eq(tenantReading.tenantUserId, session.userId));
  const [{ submittedMax }] = await db()
    .select({ submittedMax: max(readingSubmission.reading) })
    .from(readingSubmission)
    .where(
      and(
        eq(readingSubmission.tenantUserId, session.userId),
        ne(readingSubmission.id, latest.id),
        notRejected
      )
    );

  const floor = Math.max(billedMax ?? 0, submittedMax ?? 0);
  if (reading < floor) {
    invalid(issues.reading("Reading must not be lower than the last recorded reading"));
  }

  // Guarded: the owner may have reviewed it since it was read above.
  const [updated] = await db()
    .update(readingSubmission)
    .set({ reading })
    .where(
      and(
        eq(readingSubmission.id, latest.id),
        or(isNull(readingSubmission.reviewStatus), eq(readingSubmission.reviewStatus, "pending"))
      )
    )
    .returning();
  if (!updated) error(409, "This reading was already reviewed by the owner");

  void getMyMeter({}).refresh();
  void getPendingBillings({}).refresh();
  return updated;
});

// Owner: tenant readings for pending billings that wait for approval.
export const getPendingReviews = query(EMPTY_SCHEMA, async (): Promise<PendingReview[]> => {
  const { user: authUser, session } = requireAuth();
  if (authUser.ownerId) error(403, "Only owners review readings");
  return getPendingReviewsLogic(session.userId);
});

// Owner approves: the reading's usage and charge are applied, finalizing when it was the last one.
export const approveSubmission = command(APPROVE_SUBMISSION_SCHEMA, async ({ id }) => {
  const { user: authUser, session } = requireAuth();
  if (authUser.ownerId) error(403, "Only owners review readings");
  const approved = await approveSubmissionLogic(session.userId, id);
  void getPendingReviews({}).refresh();
  refreshBillingData();
  return approved;
});

// Owner rejects with a reason the tenant sees; they can resubmit.
export const rejectSubmission = command(REJECT_SUBMISSION_SCHEMA, async ({ id, reason }) => {
  const { user: authUser, session } = requireAuth();
  if (authUser.ownerId) error(403, "Only owners review readings");
  const rejected = await rejectSubmissionLogic(session.userId, id, reason);
  void getPendingReviews({}).refresh();
  void getTenants({}).refresh();
  return rejected;
});

// A tenant's statement for one period: the billing's owner or that tenant only.
export const getStatement = query(STATEMENT_SCHEMA, async ({ id }): Promise<TenantStatement> => {
  const { session } = requireAuth();
  return getStatementLogic(session.userId, id);
});
