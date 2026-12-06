import { query, command } from "$app/server";
import { error } from "@sveltejs/kit";
import { EMPTY_SCHEMA } from "#lib/validators/shared.js";
import { REVOKE_SESSION_SCHEMA } from "#lib/validators/session.js";
import { requireAuth } from "#lib/server/auth.js";
import { deleteSessionBy, getSessionBy } from "#lib/server/crud/session-crud.js";
import type { ActiveSession, Session } from "#lib/types/session.js";

// The signed-in user's unexpired sessions, most recently active first.
export const getMySessions = query(EMPTY_SCHEMA, async (): Promise<ActiveSession[]> => {
  const { session: current } = requireAuth();
  const { value } = await getSessionBy({
    query: { userId: current.userId },
    options: { fields: ["id", "createdAt", "lastSeenAt", "userAgent", "expiresAt"] },
  });
  const now = Date.now();
  return (value as Session[])
    .filter((s) => s.expiresAt.getTime() > now)
    .map(({ id, createdAt, lastSeenAt, userAgent }) => ({
      id,
      createdAt,
      lastSeenAt,
      userAgent,
      current: id === current.id,
    }))
    .sort(
      (a, b) =>
        Number(b.current) - Number(a.current) ||
        (b.lastSeenAt?.getTime() ?? 0) - (a.lastSeenAt?.getTime() ?? 0)
    );
});

// Sign out one other device. The current one signs out through `signout`.
export const revokeSession = command(REVOKE_SESSION_SCHEMA, async ({ id }) => {
  const { session: current } = requireAuth();
  if (id === current.id) error(400, "Use sign out to end the current session");
  // userId scopes the delete to the caller's own sessions.
  const { value } = await deleteSessionBy({ query: { id, userId: current.userId } });
  void getMySessions({}).refresh();
  return value;
});

export const revokeOtherSessions = command(async () => {
  const { session: current } = requireAuth();
  const { value } = await deleteSessionBy({
    query: { userId: current.userId },
    options: { exclude_id: current.id },
  });
  void getMySessions({}).refresh();
  return value;
});
