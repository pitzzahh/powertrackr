import { describe, it, expect } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "#lib/server/db/index.js";
import { billingInfo } from "#lib/server/db/schema/index.js";
import { createBillingInfoLogic, updateBillingInfoLogic } from "../billing-logic";
import { importBillingHandler } from "#lib/server/data-import.js";
import { parseImportItems } from "#lib/validators/import.js";
import { createUser } from "./helpers/factories";
import { addUser } from "../user-crud";

async function owner() {
  const {
    value: [u],
  } = await addUser([createUser()]);
  return u.id;
}

const storedDueDate = async (id: string) =>
  (
    await db()
      .select({ dueDate: billingInfo.dueDate })
      .from(billingInfo)
      .where(eq(billingInfo.id, id))
  )[0].dueDate;

const bill = {
  date: "2026-06-01",
  totalkWh: 100,
  balance: 1000,
  status: "pending" as const,
  subMeters: [],
};

describe("billing due date", () => {
  it("is saved on create, and absent means none", async () => {
    const userId = await owner();
    const withDue = await createBillingInfoLogic({ ...bill, dueDate: "2026-06-15" }, userId);
    const without = await createBillingInfoLogic({ ...bill, date: "2026-07-01" }, userId);

    expect((await storedDueDate(withDue.id))?.toISOString()).toBe("2026-06-15T00:00:00.000Z");
    expect(await storedDueDate(without.id)).toBeNull();
  });

  it("is kept when an update leaves it out, changed when given, cleared by an empty string", async () => {
    const userId = await owner();
    const created = await createBillingInfoLogic({ ...bill, dueDate: "2026-06-15" }, userId);
    const update = { id: created.id, ...bill };

    await updateBillingInfoLogic({ ...update, balance: 1100 }, userId);
    expect((await storedDueDate(created.id))?.toISOString()).toBe("2026-06-15T00:00:00.000Z");

    await updateBillingInfoLogic({ ...update, dueDate: "2026-06-20" }, userId);
    expect((await storedDueDate(created.id))?.toISOString()).toBe("2026-06-20T00:00:00.000Z");

    await updateBillingInfoLogic({ ...update, dueDate: "" }, userId);
    expect(await storedDueDate(created.id)).toBeNull();
  });

  it("comes through an import", async () => {
    const userId = await owner();
    const items = parseImportItems([{ ...bill, dueDate: "2026-06-10" }]);
    const { created } = await importBillingHandler(items, userId);
    expect((await storedDueDate(created[0].id))?.toISOString()).toBe("2026-06-10T00:00:00.000Z");
  });
});
