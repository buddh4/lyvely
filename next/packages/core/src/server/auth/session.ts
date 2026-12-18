import { createHash, randomBytes } from 'node:crypto';
import { and, desc, eq, gt, inArray, isNull, lte, sql } from 'drizzle-orm';
import type { Db } from '../db/database';
import type { AuthSession, BaseContext, SessionUser } from '../rpc/context';
import { users } from '../users/users.tables';
import { sessions } from './sessions.tables';

const MAX_SESSIONS_PER_USER = 20;

function tokenHash(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export interface SessionOptions {
  ttlSeconds: number;
  previousSessionId?: string;
}

/** Callers create or lock the user row in this transaction, serializing concurrent sign-ins. */
export async function createSession(
  db: Db,
  uid: string,
  { ttlSeconds, previousSessionId }: SessionOptions
) {
  // Replacing a browser session at the limit should leave the other devices signed in.
  const revokedSessionIds: string[] = [];
  if (previousSessionId) {
    await revokeSession(db, previousSessionId);
    revokedSessionIds.push(previousSessionId);
  }

  const excess = db
    .select({ id: sessions.id })
    .from(sessions)
    .where(and(eq(sessions.uid, uid), gt(sessions.expiresAt, sql`now()`)))
    .orderBy(desc(sessions.createdAt), desc(sessions.id))
    .offset(MAX_SESSIONS_PER_USER - 1);
  const evicted = await db
    .delete(sessions)
    .where(inArray(sessions.id, excess))
    .returning({ id: sessions.id });
  for (const { id } of evicted) {
    revokedSessionIds.push(id);
  }

  const token = randomBytes(32).toString('base64url');
  await db.insert(sessions).values({
    uid,
    tokenHash: tokenHash(token),
    expiresAt: sql`now() + make_interval(secs => ${ttlSeconds})`,
  });
  return { token, revokedSessionIds };
}

export async function revokeSession(db: Db, id: string) {
  await db.delete(sessions).where(eq(sessions.id, id));
}

export async function revokeUserSessions(db: Db, uid: string) {
  const revoked = await db
    .delete(sessions)
    .where(eq(sessions.uid, uid))
    .returning({ id: sessions.id });
  return revoked.map(({ id }) => id);
}

export async function deleteExpiredSessions(db: Db) {
  await db.delete(sessions).where(lte(sessions.expiresAt, sql`now()`));
}

const active = and(gt(sessions.expiresAt, sql`now()`), isNull(users.disabledAt));

export async function activeSessionIds(db: Db, ids: string[]) {
  const rows = await db
    .select({ id: sessions.id })
    .from(sessions)
    .innerJoin(users, eq(sessions.uid, users.id))
    .where(and(active, inArray(sessions.id, ids)));
  return new Set(rows.map(({ id }) => id));
}

export function setSessionCookie(context: BaseContext, token: string) {
  const { cookieName, sessionTtlSeconds } = context.platform.config.auth;
  context.resHeaders?.append(
    'Set-Cookie',
    `${cookieName}=${token}; ${cookieAttributes(context)}; Max-Age=${sessionTtlSeconds}`
  );
}

export function clearSessionCookie(context: BaseContext) {
  context.resHeaders?.append(
    'Set-Cookie',
    `${context.platform.config.auth.cookieName}=; ${cookieAttributes(context)}; Max-Age=0`
  );
}

/** Clearing needs the same attributes, as browsers reject a cross-site `Set-Cookie` without `SameSite=none`. */
function cookieAttributes(context: BaseContext) {
  const { cookieSameSite, cookieSecure } = context.platform.config.auth;
  return `Path=/; HttpOnly; SameSite=${cookieSameSite}${cookieSecure ? '; Secure' : ''}`;
}

export async function readSession(
  context: BaseContext
): Promise<{ user: SessionUser; session: AuthSession } | null> {
  const token = readCookie(
    context.reqHeaders.get('cookie'),
    context.platform.config.auth.cookieName
  );
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;

  const [result] = await context.db
    .select({
      user: { id: users.id, email: users.email, displayName: users.displayName, role: users.role },
      session: { id: sessions.id, expiresAt: sessions.expiresAt },
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.uid, users.id))
    .where(and(active, eq(sessions.tokenHash, tokenHash(token))))
    .limit(1);
  return result ?? null;
}

function readCookie(header: string | null, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return value.join('=');
  }
  return undefined;
}
