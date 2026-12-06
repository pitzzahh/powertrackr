import { describe, it, expect, vi } from "vitest";

const state = vi.hoisted(() => ({ event: null as unknown }));

// Queries run their handler so their results can be asserted.
vi.mock("$app/server", async () => {
  const { remoteServerMock } =
    await import("#lib/server/crud/__tests__/helpers/remote-handlers.js");
  return remoteServerMock(() => state.event, { runQueries: true });
});

import { getMyMeter } from "#lib/api/tenant.remote.js";
import { createBillingInfoLogic } from "#lib/server/crud/billing-logic.js";
import { addUser } from "#lib/server/crud/user-crud.js";
import { addSession } from "#lib/server/crud/session-crud.js";
import {
  createUser,
  createTenantUser,
  createSession,
} from "#lib/server/crud/__tests__/helpers/factories.js";
import { makeEvent } from "#lib/server/crud/__tests__/helpers/remote-handlers.js";
import type { MyMeter } from "#lib/types/tenant.js";

const bill = (date: string, tenantUserId: string, reading?: number) => ({
  date,
  totalkWh: 200,
  balance: 2000,
  status: "pending" as const,
  subMeters: [{ tenantUserId, ...(reading != null && { reading }) }],
});

describe("getMyMeter", () => {
  it("shows the last billed reading even while a newer billing waits for one", async () => {
    const {
      value: [owner],
    } = await addUser([createUser({ githubId: null, emailVerified: true })]);
    const {
      value: [tenant],
    } = await addUser([createTenantUser(owner.id, { githubId: null, emailVerified: true })]);
    await createBillingInfoLogic(bill("2026-08-01", tenant.id, 10), owner.id);
    await createBillingInfoLogic(bill("2026-09-01", tenant.id), owner.id);
    const {
      value: [s],
    } = await addSession([createSession({ userId: tenant.id })]);
    state.event = makeEvent({
      user: {
        id: tenant.id,
        email: tenant.email,
        name: tenant.name,
        image: null,
        emailVerified: true,
        registeredTwoFactor: false,
        ownerId: owner.id,
        isOauthUser: false,
      },
      session: s,
    });

    const meter = (await (getMyMeter as unknown as (a: unknown) => Promise<MyMeter>)(
      {}
    )) as MyMeter;
    expect(meter.lastBilledReading).toBe(10);
  });
});
