import { describe, it, expect, vi } from "vitest";
import { isHttpError } from "@sveltejs/kit";
import { eq } from "drizzle-orm";

const state = vi.hoisted(() => ({ event: null as unknown }));

// Like remoteServerMock, but queries run their handler so getMySessions can be asserted.
vi.mock("$app/server", async () => {
  const { remoteServerMock } =
    await import("#lib/server/crud/__tests__/helpers/remote-handlers.js");
  const base = remoteServerMock(() => state.event);
  return {
    ...base,
    query: (...args: unknown[]) => {
      const handler = args.at(-1) as (arg: unknown) => Promise<unknown>;
      return Object.assign(
        (arg: unknown) => Object.assign(handler(arg), { refresh: async () => {} }),
        { __: { type: "query" } }
      );
    },
  };
});

import { getMySessions, revokeSession, revokeOtherSessions } from "#lib/api/session.remote.js";
import { addUser } from "#lib/server/crud/user-crud.js";
import { addSession } from "#lib/server/crud/session-crud.js";
import { db } from "#lib/server/db/index.js";
import { session as sessionTable } from "#lib/server/db/schema/index.js";
import type { ActiveSession } from "#lib/types/session.js";
import { createUser, createSession } from "#lib/server/crud/__tests__/helpers/factories.js";
import { makeEvent } from "#lib/server/crud/__tests__/helpers/remote-handlers.js";

type Handler = (data?: unknown) => Promise<unknown>;

async function seed() {
  const {
    value: [me, stranger],
  } = await addUser([
    createUser({ githubId: null, emailVerified: true }),
    createUser({ githubId: null, emailVerified: true }),
  ]);
  const hourAgo = new Date(Date.now() - 1000 * 60 * 60);
  const {
    value: [current, other, expired, theirs],
  } = await addSession([
    createSession({ userId: me.id, lastSeenAt: hourAgo }),
    createSession({ userId: me.id, lastSeenAt: new Date() }),
    createSession({ userId: me.id, expiresAt: new Date(Date.now() - 1000) }),
    createSession({ userId: stranger.id }),
  ]);
  state.event = makeEvent({
    user: {
      id: me.id,
      email: me.email,
      name: me.name,
      image: null,
      emailVerified: true,
      registeredTwoFactor: false,
      ownerId: null,
      isOauthUser: false,
    },
    session: current,
  });
  return { me, current, other, expired, theirs };
}

const sessionIds = async (userId: string) =>
  (
    await db()
      .select({ id: sessionTable.id })
      .from(sessionTable)
      .where(eq(sessionTable.userId, userId))
  ).map((r) => r.id);

describe("getMySessions", () => {
  it("lists only my unexpired sessions, current first", async () => {
    const { current, other } = await seed();
    const list = (await (getMySessions as unknown as Handler)({})) as ActiveSession[];

    expect(list.map((s) => [s.id, s.current])).toEqual([
      [current.id, true],
      [other.id, false],
    ]);
  });
});

describe("revokeSession", () => {
  it("signs out another of my sessions", async () => {
    const { me, current, other, expired } = await seed();
    await (revokeSession as unknown as Handler)({ id: other.id });
    expect((await sessionIds(me.id)).sort()).toEqual([current.id, expired.id].sort());
  });

  it("cannot touch someone else's session", async () => {
    const { theirs } = await seed();
    await (revokeSession as unknown as Handler)({ id: theirs.id });
    expect(await sessionIds(theirs.userId)).toEqual([theirs.id]);
  });

  it("refuses the current session", async () => {
    const { current } = await seed();
    await expect((revokeSession as unknown as Handler)({ id: current.id })).rejects.toSatisfy(
      (e) => isHttpError(e) && e.status === 400
    );
  });
});

describe("revokeOtherSessions", () => {
  it("keeps only the current session", async () => {
    const { me, current, theirs } = await seed();
    await (revokeOtherSessions as unknown as Handler)();
    expect(await sessionIds(me.id)).toEqual([current.id]);
    expect(await sessionIds(theirs.userId)).toEqual([theirs.id]);
  });
});
