import { describe, it, expect } from "vitest";
import { eq } from "drizzle-orm";
import { isHttpError } from "@sveltejs/kit";
import { db } from "#lib/server/db/index.js";
import { tenantReading } from "#lib/server/db/schema/index.js";
import { createBillingInfoLogic } from "../billing-logic";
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
      subMeters: [{ tenantUserId: tenant.id, reading: 100, status: "pending" }],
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
      subMeters: [{ tenantUserId: tenant.id, reading: 150, status: "pending" }],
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
        subMeters: [{ tenantUserId: tenant.id, status: "pending" }],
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
  it("counts a row marked paid by hand as settled, and 0 for tenants with no charges", async () => {
    const { owner, tenant, readingId } = await seedCharged();
    const {
      value: [idle],
    } = await addUser([createTenantUser(owner.id)]);
    await db().update(tenantReading).set({ status: "paid" }).where(eq(tenantReading.id, readingId));

    const balances = await getOutstandingByTenant([tenant.id, idle.id]);
    expect(balances.get(tenant.id)).toBe(0);
    expect(balances.get(idle.id)).toBe(0);
  });
});
