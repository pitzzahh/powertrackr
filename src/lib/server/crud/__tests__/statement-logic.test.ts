import { describe, it, expect } from "vitest";
import { isHttpError } from "@sveltejs/kit";
import { eq } from "drizzle-orm";
import { getStatementLogic } from "#lib/server/crud/statement-logic.js";
import { recordTenantPaymentLogic } from "#lib/server/crud/tenant-payment-logic.js";
import { createBillingInfoLogic } from "#lib/server/crud/billing-logic.js";
import { addUser } from "#lib/server/crud/user-crud.js";
import { db } from "#lib/server/db/index.js";
import { tenantReading } from "#lib/server/db/schema/index.js";
import { createUser, createTenantUser } from "#lib/server/crud/__tests__/helpers/factories.js";

async function seed() {
  const {
    value: [owner],
  } = await addUser([createUser({ githubId: null, emailVerified: true })]);
  const {
    value: [tenant],
  } = await addUser([createTenantUser(owner.id, { githubId: null, emailVerified: true })]);
  for (const [date, reading] of [
    ["2026-08-01", 10],
    ["2026-09-01", 50],
  ] as const) {
    await createBillingInfoLogic(
      {
        date,
        totalkWh: 200,
        balance: 2000,
        status: "pending",
        subMeters: [{ tenantUserId: tenant.id, reading, status: "pending" }],
      },
      owner.id
    );
  }
  const [row] = await db()
    .select({ id: tenantReading.id })
    .from(tenantReading)
    .where(eq(tenantReading.reading, 50));
  return { owner, tenant, id: row.id };
}

describe("getStatementLogic", () => {
  it("shows readings, usage, charge and payments to the owner and the tenant", async () => {
    const { owner, tenant, id } = await seed();
    await recordTenantPaymentLogic(owner.id, {
      tenantReadingId: id,
      amount: 100,
      date: "2026-09-05",
    });

    for (const viewer of [owner.id, tenant.id]) {
      const s = await getStatementLogic(viewer, id);
      expect(s).toMatchObject({ previousReading: 10, reading: 50, usageKwh: 40, paid: 100 });
      expect(s.remaining).toBeCloseTo(s.amount - 100, 2);
      expect(s.payments).toHaveLength(1);
    }
  });

  it("is a 404 for anyone else", async () => {
    const { id } = await seed();
    const stranger = await seed();

    await expect(getStatementLogic(stranger.owner.id, id)).rejects.toSatisfy(
      (e) => isHttpError(e) && e.status === 404
    );
    await expect(getStatementLogic(stranger.tenant.id, id)).rejects.toSatisfy(
      (e) => isHttpError(e) && e.status === 404
    );
  });
});
