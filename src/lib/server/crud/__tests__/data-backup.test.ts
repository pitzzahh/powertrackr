import { describe, it, expect } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "#lib/server/db/index.js";
import { billingInfo, user } from "#lib/server/db/schema/index.js";
import { exportBackup, restoreBackup } from "#lib/server/data-backup.js";
import { parseBackup } from "#lib/validators/import.js";
import { countBackup } from "#lib/utils/backup.js";
import { createBillingInfoLogic } from "../billing-logic";
import { recordTenantPaymentLogic } from "../tenant-payment-logic";
import { addUser } from "../user-crud";
import { createTenantUser, createUser } from "./helpers/factories";

async function seedOwner() {
  const {
    value: [owner],
  } = await addUser([createUser()]);
  const {
    value: [tenant],
  } = await addUser([createTenantUser(owner.id, { name: "Lola" })]);
  await createBillingInfoLogic(
    {
      date: "2026-05-01",
      totalkWh: 100,
      balance: 1000,
      status: "pending",
      subMeters: [{ tenantUserId: tenant.id, reading: 100 }],
    },
    owner.id
  );
  const bill = await createBillingInfoLogic(
    {
      date: "2026-06-01",
      dueDate: "2026-06-15",
      totalkWh: 100,
      balance: 1000,
      status: "pending",
      subMeters: [{ tenantUserId: tenant.id, reading: 150 }],
    },
    owner.id
  );
  const reading = await db().query.tenantReading.findFirst({ where: { billingInfoId: bill.id } });
  await recordTenantPaymentLogic(owner.id, {
    tenantReadingId: reading!.id,
    amount: 50,
    date: "2026-06-05",
  });
  return { owner, tenant };
}

// Through JSON and the schema, exactly like a downloaded file being imported.
const roundTrip = async (ownerId: string) => {
  const result = parseBackup(JSON.parse(JSON.stringify(await exportBackup(ownerId))));
  if (!result.success) throw new Error(result.errors.join("\n"));
  return result.backup;
};

describe("backup export/import", () => {
  it("exports every owned table and restores it exactly, replacing current data", async () => {
    const { owner, tenant } = await seedOwner();
    const backup = await roundTrip(owner.id);
    expect(countBackup(backup.data)).toEqual({
      tenants: 1,
      payments: 4, // 2 billing payments + 2 tenant charges
      billingInfos: 2,
      tenantReadings: 2,
      tenantPayments: 1,
      readingSubmissions: 0,
    });
    expect(backup.data.tenants[0].passwordHash).toBe("hashed-password");

    // Data added after the backup must be gone after the restore.
    await addUser([createTenantUser(owner.id, { name: "Extra" })]);
    await createBillingInfoLogic(
      { date: "2026-07-01", totalkWh: 50, balance: 500, status: "pending", subMeters: [] },
      owner.id
    );

    await restoreBackup(owner.id, backup);
    const after = await roundTrip(owner.id);
    expect({ ...after, exportedAt: null }).toEqual({ ...backup, exportedAt: null });
    expect((await db().select().from(user).where(eq(user.id, tenant.id)))[0].ownerId).toBe(
      owner.id
    );
  });

  it("never touches another owner's data", async () => {
    const a = await seedOwner();
    const b = await seedOwner();
    await restoreBackup(
      a.owner.id,
      await roundTrip(b.owner.id).then((bk) => ({
        ...bk,
        data: {
          ...bk.data,
          tenants: [],
          payments: [],
          billingInfos: [],
          tenantReadings: [],
          tenantPayments: [],
          readingSubmissions: [],
        },
      }))
    );
    expect(
      await db().select().from(billingInfo).where(eq(billingInfo.userId, a.owner.id))
    ).toHaveLength(0);
    expect(
      await db().select().from(billingInfo).where(eq(billingInfo.userId, b.owner.id))
    ).toHaveLength(2);
  });

  it("changes nothing when the restore fails", async () => {
    const a = await seedOwner();
    const b = await seedOwner();
    // b's backup reuses b's tenant ids/emails, which still exist: unique violation.
    await expect(restoreBackup(a.owner.id, await roundTrip(b.owner.id))).rejects.toThrow();
    expect(
      await db().select().from(billingInfo).where(eq(billingInfo.userId, a.owner.id))
    ).toHaveLength(2);
  });

  it("rejects files with dangling links or from older versions", () => {
    expect(parseBackup({ items: [] })).toMatchObject({ success: false });
    const bad = parseBackup({
      app: "powertrackr",
      version: 2,
      exportedAt: "2026-01-01T00:00:00.000Z",
      data: {
        tenants: [],
        payments: [],
        billingInfos: [],
        tenantReadings: [],
        tenantPayments: [
          {
            id: "p",
            tenantReadingId: "missing",
            amount: 1,
            date: "2026-01-01",
            createdAt: "2026-01-01",
            updatedAt: "2026-01-01",
          },
        ],
        readingSubmissions: [],
      },
    });
    expect(bad.success).toBe(false);
    if (!bad.success) expect(bad.errors[0]).toContain("damaged");
  });
});
