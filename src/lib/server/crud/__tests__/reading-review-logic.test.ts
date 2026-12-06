import { describe, it, expect } from "vitest";
import { isHttpError } from "@sveltejs/kit";
import { eq } from "drizzle-orm";
import {
  approveSubmissionLogic,
  getLatestSubmissionFor,
  getPendingReviewsLogic,
  rejectSubmissionLogic,
} from "#lib/server/crud/reading-review-logic.js";
import { createBillingInfoLogic } from "#lib/server/crud/billing-logic.js";
import { addUser } from "#lib/server/crud/user-crud.js";
import { db } from "#lib/server/db/index.js";
import { billingInfo, readingSubmission, tenantReading } from "#lib/server/db/schema/index.js";
import { createUser, createTenantUser } from "#lib/server/crud/__tests__/helpers/factories.js";

async function seed() {
  const {
    value: [owner],
  } = await addUser([createUser({ githubId: null, emailVerified: true })]);
  const {
    value: [tenant],
  } = await addUser([createTenantUser(owner.id, { githubId: null, emailVerified: true })]);
  // Baseline 10, then an open billing waiting for the tenant's reading.
  await createBillingInfoLogic(
    {
      date: "2026-08-01",
      totalkWh: 200,
      balance: 2000,
      status: "pending",
      subMeters: [{ tenantUserId: tenant.id, reading: 10, status: "pending" }],
    },
    owner.id
  );
  const billing = await createBillingInfoLogic(
    {
      date: "2026-09-01",
      totalkWh: 200,
      balance: 2000,
      status: "pending",
      subMeters: [{ tenantUserId: tenant.id, status: "pending" }],
    },
    owner.id
  );
  return { owner, tenant, billing };
}

async function submit(tenantUserId: string, billingInfoId: string, reading: number) {
  const [row] = await db()
    .insert(readingSubmission)
    .values({
      id: crypto.randomUUID(),
      tenantUserId,
      billingInfoId,
      reading,
      reviewStatus: "pending",
    })
    .returning();
  return row;
}

const rowFor = async (billingId: string) =>
  (await db().select().from(tenantReading).where(eq(tenantReading.billingInfoId, billingId)))[0];

const status = (code: number) => (e: unknown) => isHttpError(e) && e.status === code;

describe("approveSubmissionLogic", () => {
  it("applies usage and an unpaid charge, then finalizes the billing", async () => {
    const { owner, tenant, billing } = await seed();
    const sub = await submit(tenant.id, billing.id, 50);
    expect(await getPendingReviewsLogic(owner.id)).toMatchObject([
      { id: sub.id, reading: 50, lastBilledReading: 10 },
    ]);

    await approveSubmissionLogic(owner.id, sub.id);

    const row = await rowFor(billing.id);
    expect(row).toMatchObject({ reading: 50, subkWh: 40, status: "pending" });
    expect(row.paymentId).not.toBeNull();
    const [b] = await db().select().from(billingInfo).where(eq(billingInfo.id, billing.id));
    expect(b.paymentId).not.toBeNull();
    expect(await getPendingReviewsLogic(owner.id)).toEqual([]);
  });

  it("applies once when approved twice at the same time", async () => {
    const { owner, tenant, billing } = await seed();
    const sub = await submit(tenant.id, billing.id, 50);

    const results = await Promise.allSettled([
      approveSubmissionLogic(owner.id, sub.id),
      approveSubmissionLogic(owner.id, sub.id),
    ]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await rowFor(billing.id)).reading).toBe(50);
  });

  it("refuses another owner's submission", async () => {
    const { tenant, billing } = await seed();
    const other = await seed();
    const sub = await submit(tenant.id, billing.id, 50);

    await expect(approveSubmissionLogic(other.owner.id, sub.id)).rejects.toSatisfy(status(404));
    await expect(rejectSubmissionLogic(other.owner.id, sub.id, "no")).rejects.toSatisfy(
      status(404)
    );
    expect((await rowFor(billing.id)).reading).toBeNull();
  });
});

describe("rejectSubmissionLogic", () => {
  it("applies nothing, keeps the reason, and lets the tenant resubmit", async () => {
    const { owner, tenant, billing } = await seed();
    const sub = await submit(tenant.id, billing.id, 50);

    await rejectSubmissionLogic(owner.id, sub.id, "Photo shows 45");

    expect((await rowFor(billing.id)).reading).toBeNull();
    expect(await getLatestSubmissionFor(tenant.id, billing.id)).toMatchObject({
      reviewStatus: "rejected",
      rejectionReason: "Photo shows 45",
    });
    await expect(approveSubmissionLogic(owner.id, sub.id)).rejects.toSatisfy(status(409));

    // A resubmission becomes the latest, even within the same second.
    await submit(tenant.id, billing.id, 45);
    expect(await getLatestSubmissionFor(tenant.id, billing.id)).toMatchObject({
      reading: 45,
      reviewStatus: "pending",
    });
  });

  it("allows only one pending reading per tenant and billing", async () => {
    const { tenant, billing } = await seed();
    await submit(tenant.id, billing.id, 50);
    await expect(submit(tenant.id, billing.id, 55)).rejects.toThrow();
  });
});
