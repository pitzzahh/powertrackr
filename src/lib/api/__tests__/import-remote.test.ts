import { describe, it, expect, vi, beforeEach } from "vitest";
import { isHttpError, isValidationError } from "@sveltejs/kit";

const state = vi.hoisted(() => ({
  event: null as unknown,
  env: {} as Record<string, unknown>,
}));

vi.mock("$app/server", async () => {
  const { remoteServerMock } =
    await import("#lib/server/crud/__tests__/helpers/remote-handlers.js");
  return remoteServerMock(() => state.event);
});
vi.mock("cloudflare:workers", () => ({
  get env() {
    return state.env;
  },
}));

import { importBackupFile } from "#lib/api/import.remote.js";
import { isImportConfirmed } from "#lib/validators/import.js";
import { addUser } from "#lib/server/crud/user-crud.js";
import { addSession } from "#lib/server/crud/session-crud.js";
import { createUser, createSession } from "#lib/server/crud/__tests__/helpers/factories.js";
import { issues, makeEvent } from "#lib/server/crud/__tests__/helpers/remote-handlers.js";

type Handler = (data: unknown, issues: unknown) => Promise<unknown>;

async function signIn(ownerId: string | null = null) {
  const {
    value: [u],
  } = await addUser([createUser({ githubId: null, emailVerified: true, ownerId })]);
  const {
    value: [s],
  } = await addSession([createSession({ userId: u.id })]);
  state.event = makeEvent({
    user: {
      id: u.id,
      email: u.email,
      name: u.name,
      image: null,
      emailVerified: true,
      registeredTwoFactor: false,
      ownerId,
      isOauthUser: false,
    },
    session: s,
  });
  return u;
}

const emptyFile = () => new File(["[]"], "bills.json", { type: "application/json" });

beforeEach(() => {
  state.env = {};
});

describe("importBackupFile", () => {
  it("refuses once the import rate limit is hit", async () => {
    await signIn();
    state.env = { IMPORT_RATE_LIMITER: { limit: async () => ({ success: false }) } };

    await expect(
      (importBackupFile as unknown as Handler)({ file: emptyFile(), confirm: "REPLACE" }, issues)
    ).rejects.toSatisfy(
      (e) => isValidationError(e) && e.issues[0]?.message.startsWith("Too many imports")
    );
  });

  it("refuses tenant accounts", async () => {
    const owner = await signIn();
    await signIn(owner.id);

    await expect(
      (importBackupFile as unknown as Handler)({ file: emptyFile(), confirm: "REPLACE" }, issues)
    ).rejects.toSatisfy((e) => isHttpError(e) && e.status === 403);
  });

  it("requires the typed confirmation phrase before any data is replaced", () => {
    expect(isImportConfirmed({ file: emptyFile(), confirm: "REPLACE" })).toBe(true);
    expect(isImportConfirmed({ file: emptyFile(), confirm: "replace" })).toBe(false);
    expect(isImportConfirmed({ file: emptyFile() })).toBe(false);
  });
});
