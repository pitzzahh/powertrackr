import { and, eq, lte } from "drizzle-orm";
import { sha256 } from "@noble/hashes/sha2.js";
import { encodeHexLowerCase } from "@oslojs/encoding";
import { user, session } from "#lib/server/db/schema/index.js";
import { db } from "#lib/server/db/index.js";
import { getRequestEvent } from "$app/server";
import { error, redirect, type RequestEvent } from "@sveltejs/kit";
import type { Session } from "#lib/types/session.js";
import type { SessionFlags } from "#lib/types/session.js";
import { omit } from "#lib/utils/mapper.js";
import { addSession, deleteSessionBy } from "./crud/session-crud";
import { dev } from "$app/env";

export function requireAuth() {
  const { locals } = getRequestEvent();

  if (locals.user === null || locals.session === null) {
    redirect(307, "/auth?act=login");
  }

  if (!locals.user.emailVerified) {
    redirect(303, "/auth?act=verify-email");
  }
  if (locals.user.registeredTwoFactor && !locals.session.twoFactorVerified) {
    redirect(303, "/auth?act=2fa-checkpoint");
  }

  return {
    user: locals.user,
    session: locals.session,
  };
}

const HOUR_IN_MS = 1000 * 60 * 60;
const DAY_IN_MS = HOUR_IN_MS * 24;

export const sessionCookieName = "auth-session";

export async function createSession(
  token: string,
  userId: string,
  flags: SessionFlags
): Promise<Session> {
  // Sessions that expired unused are never presented again: drop this user's on sign-in.
  await db()
    .delete(session)
    .where(and(eq(session.userId, userId), lte(session.expiresAt, new Date())));

  const {
    value: [created],
  } = await addSession([
    {
      id: encodeHexLowerCase(sha256(new TextEncoder().encode(token))),
      userId,
      expiresAt: new Date(Date.now() + DAY_IN_MS * 30),
      ...flags,
    },
  ]);

  return created;
}

export async function validateSessionToken(token: string) {
  const sessionId = encodeHexLowerCase(sha256(new TextEncoder().encode(token)));
  const [result] = await db()
    .select({
      // Adjust user table here to tweak returned data
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        image: user.image,
        emailVerified: user.emailVerified,
        registeredTwoFactor: user.registeredTwoFactor,
        githubId: user.githubId,
        ownerId: user.ownerId,
      },
      session,
    })
    .from(session)
    .innerJoin(user, eq(session.userId, user.id))
    .where(eq(session.id, sessionId));

  if (!result) {
    return { session: null, user: null };
  }
  const { session: sessionResult, user: userResult } = result;

  const now = Date.now();

  // delete expired sessions
  if (now >= sessionResult.expiresAt.getTime()) {
    await invalidateSession(sessionId);
    return { session: null, user: null };
  }

  const patch: { expiresAt?: Date; lastSeenAt?: Date } = {};
  // renew session if it's within 15 days of expiry
  if (now >= sessionResult.expiresAt.getTime() - DAY_IN_MS * 15) {
    patch.expiresAt = new Date(now + DAY_IN_MS * 30);
  }
  // last seen is kept to the hour, so most requests stay a single read
  if (!sessionResult.lastSeenAt || now - sessionResult.lastSeenAt.getTime() >= HOUR_IN_MS) {
    patch.lastSeenAt = new Date(now);
  }
  if (patch.expiresAt || patch.lastSeenAt) {
    await db().update(session).set(patch).where(eq(session.id, sessionResult.id));
    Object.assign(sessionResult, patch);
  }

  return {
    session: sessionResult,
    user: omit(
      {
        ...userResult,
        isOauthUser: Boolean(userResult.githubId),
      },
      ["githubId"]
    ),
  };
}
export async function invalidateSession(sessionId: string) {
  await deleteSessionBy({ query: { id: sessionId } });
}

export function setSessionTokenCookie(event: RequestEvent, token: string, expiresAt: Date) {
  event.cookies.set(sessionCookieName, token, {
    expires: expiresAt,
    path: "/",
    sameSite: "lax",
    httpOnly: true,
    secure: !dev,
  });
}

export function deleteSessionTokenCookie(event: RequestEvent) {
  event.cookies.delete(sessionCookieName, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: !dev,
  });
}

export function originCheck() {
  const event = getRequestEvent();
  const origin = event.request.headers.get("origin");
  const referer = event.request.headers.get("referer");
  // `event.url` is unavailable inside remote queries; the request URL carries
  // the same origin and is accessible everywhere.
  const siteOrigin = new URL(event.request.url).origin;
  const isAllowedOrigin =
    origin === siteOrigin || origin === null || (referer && referer.startsWith(siteOrigin));

  if (!isAllowedOrigin) {
    throw error(403, "Forbidden");
  }
}
