import { describe, it, expect } from "vitest";
import { eq } from "drizzle-orm";
import { isHttpError } from "@sveltejs/kit";
import { db } from "#lib/server/db/index.js";
import { tenantPayment, tenantReading } from "#lib/server/db/schema/index.js";
import { createBillingInfoLogic, updateBillingInfoLogic } from "../billing-logic";
import type { BillingUpdateForm } from "#lib/types/billing-info.js";
import {
  deleteTenantPaymentLogic,
  getOutstandingByTenant,
  recordTenantPaymentLogic,
} from "../tenant-payment-logic";
import { addUser } from "../user-crud";
import { createUser, createTenantUser } from "./helpers/factories";

// Owner bills two periods with one tenant; the second period charges the tenant 100.
async function seedCharged() {
  const {
    value: [owner],
  } = await addUser([createUser()]);
  const {
    value: [tenant],
  } = await addUser([createTenantUser(owner.id, { name: "Unit A" })]);
  // Baseline period: reading 100, no usage yet.
  await createBillingInfoLogic(
    {
      date: "2026-01-01",
      totalkWh: 100,
      balance: 1000,
      status: "pending",
      subMeters: [{ tenantUserId: tenant.id, reading: 100 }],
    },
    owner.id
  );
  // 50 kWh at 2.00/kWh = 100 owed.
  const billing = await createBillingInfoLogic(
    {
      date: "2026-02-01",
      totalkWh: 500,
      balance: 1000,
      status: "pending",
      subMeters: [{ tenantUserId: tenant.id, reading: 150 }],
    },
    owner.id
  );
  const [row] = await db()
    .select()
    .from(tenantReading)
    .where(eq(tenantReading.billingInfoId, billing.id));
  return { owner, tenant, readingId: row.id };
}

const statusOf = async (id: string) =>
  (await db().select().from(tenantReading).where(eq(tenantReading.id, id)))[0].status;

const rejects = (p: Promise<unknown>, status: number) =>
  expect(p).rejects.toSatisfy((e) => isHttpError(e) && e.status === status);

describe("recordTenantPaymentLogic", () => {
  it("goes pending → partial → paid as payments come in", async () => {
    const { owner, tenant, readingId } = await seedCharged();
    expect(await statusOf(readingId)).toBe("pending");
    expect((await getOutstandingByTenant([tenant.id])).get(tenant.id)).toBe(100);

    await recordTenantPaymentLogic(owner.id, {
      tenantReadingId: readingId,
      amount: 40,
      date: "2026-02-05",
    });
    expect(await statusOf(readingId)).toBe("partial");
    expect((await getOutstandingByTenant([tenant.id])).get(tenant.id)).toBe(60);

    await recordTenantPaymentLogic(owner.id, {
      tenantReadingId: readingId,
      amount: 60,
      date: "2026-02-20",
    });
    expect(await statusOf(readingId)).toBe("paid");
    expect((await getOutstandingByTenant([tenant.id])).get(tenant.id)).toBe(0);
  });

  it("refuses more than is owed, and anything once paid in full", async () => {
    const { owner, readingId } = await seedCharged();
    await rejects(
      recordTenantPaymentLogic(owner.id, {
        tenantReadingId: readingId,
        amount: 100.01,
        date: "2026-02-05",
      }),
      400
    );
    await recordTenantPaymentLogic(owner.id, {
      tenantReadingId: readingId,
      amount: 100,
      date: "2026-02-05",
    });
    await rejects(
      recordTenantPaymentLogic(owner.id, {
        tenantReadingId: readingId,
        amount: 1,
        date: "2026-02-06",
      }),
      400
    );
  });

  it("refuses another owner's reading", async () => {
    const { readingId } = await seedCharged();
    const {
      value: [stranger],
    } = await addUser([createUser()]);
    await rejects(
      recordTenantPaymentLogic(stranger.id, {
        tenantReadingId: readingId,
        amount: 10,
        date: "2026-02-05",
      }),
      404
    );
  });

  it("refuses a pending reading that has no charge yet", async () => {
    const {
      value: [owner],
    } = await addUser([createUser()]);
    const {
      value: [tenant],
    } = await addUser([createTenantUser(owner.id)]);
    const billing = await createBillingInfoLogic(
      {
        date: "2026-03-01",
        totalkWh: 100,
        balance: 1000,
        status: "pending",
        subMeters: [{ tenantUserId: tenant.id }],
      },
      owner.id
    );
    const [row] = await db()
      .select()
      .from(tenantReading)
      .where(eq(tenantReading.billingInfoId, billing.id));
    await rejects(
      recordTenantPaymentLogic(owner.id, {
        tenantReadingId: row.id,
        amount: 10,
        date: "2026-03-05",
      }),
      400
    );
  });
});

describe("deleteTenantPaymentLogic", () => {
  it("recomputes the status from the payments left", async () => {
    const { owner, tenant, readingId } = await seedCharged();
    const first = await recordTenantPaymentLogic(owner.id, {
      tenantReadingId: readingId,
      amount: 30,
      date: "2026-02-05",
    });
    const second = await recordTenantPaymentLogic(owner.id, {
      tenantReadingId: readingId,
      amount: 70,
      date: "2026-02-06",
    });
    expect(await statusOf(readingId)).toBe("paid");

    await deleteTenantPaymentLogic(owner.id, second.id);
    expect(await statusOf(readingId)).toBe("partial");
    expect((await getOutstandingByTenant([tenant.id])).get(tenant.id)).toBe(70);

    await deleteTenantPaymentLogic(owner.id, first.id);
    expect(await statusOf(readingId)).toBe("pending");
  });

  it("refuses another owner's payment", async () => {
    const { owner, readingId } = await seedCharged();
    const p = await recordTenantPaymentLogic(owner.id, {
      tenantReadingId: readingId,
      amount: 30,
      date: "2026-02-05",
    });
    const {
      value: [stranger],
    } = await addUser([createUser()]);
    await rejects(deleteTenantPaymentLogic(stranger.id, p.id), 404);
  });
});

describe("getOutstandingByTenant", () => {
  it("is 0 once paid in full, and for tenants with no charges", async () => {
    const { owner, tenant, readingId } = await seedCharged();
    const {
      value: [idle],
    } = await addUser([createTenantUser(owner.id)]);
    await recordTenantPaymentLogic(owner.id, {
      tenantReadingId: readingId,
      amount: 100,
      date: "2026-09-05",
    });

    const balances = await getOutstandingByTenant([tenant.id, idle.id]);
    expect(balances.get(tenant.id)).toBe(0);
    expect(balances.get(idle.id)).toBe(0);
  });
});

describe("concurrent payments", () => {
  it("never let the total exceed the charge", async () => {
    const { owner, readingId } = await seedCharged();
    const pay = () =>
      recordTenantPaymentLogic(owner.id, {
        tenantReadingId: readingId,
        amount: 60,
        date: "2026-02-10",
      });

    const results = await Promise.allSettled([pay(), pay()]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const left = await db()
      .select()
      .from(tenantPayment)
      .where(eq(tenantPayment.tenantReadingId, readingId));
    expect(left.map((p) => p.amount)).toEqual([60]);
    const [row] = await db().select().from(tenantReading).where(eq(tenantReading.id, readingId));
    expect(row.status).toBe("partial");
  });
});

describe("editing a billing with payments", () => {
  async function billingOf(readingId: string) {
    const [row] = await db().select().from(tenantReading).where(eq(tenantReading.id, readingId));
    return row;
  }

  it("re-derives the status when the charge changes", async () => {
    const { owner, tenant, readingId } = await seedCharged();
    await recordTenantPaymentLogic(owner.id, {
      tenantReadingId: readingId,
      amount: 100,
      date: "2026-02-10",
    });
    const { billingInfoId } = await billingOf(readingId);

    // 60 kWh instead of 50: the charge grows past what was paid.
    await updateBillingInfoLogic(
      {
        id: billingInfoId,
        date: "2026-02-01",
        totalkWh: 500,
        balance: 1000,
        status: "pending",
        subMeters: [{ id: readingId, tenantUserId: tenant.id, reading: 160 }],
      } as BillingUpdateForm,
      owner.id
    );

    expect((await billingOf(readingId)).status).toBe("partial");
  });

  it("refuses to lower a charge below what was already paid", async () => {
    const { owner, tenant, readingId } = await seedCharged();
    await recordTenantPaymentLogic(owner.id, {
      tenantReadingId: readingId,
      amount: 100,
      date: "2026-02-10",
    });
    const { billingInfoId } = await billingOf(readingId);

    await expect(
      updateBillingInfoLogic(
        {
          id: billingInfoId,
          date: "2026-02-01",
          totalkWh: 500,
          balance: 1000,
          status: "pending",
          subMeters: [{ id: readingId, tenantUserId: tenant.id, reading: 120 }],
        } as BillingUpdateForm,
        owner.id
      )
    ).rejects.toSatisfy((e) => isHttpError(e) && e.status === 400);
    expect((await billingOf(readingId)).reading).toBe(150);
  });
});
