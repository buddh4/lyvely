import { and, eq, isNull } from 'drizzle-orm';
import { sign, verify } from 'hono/jwt';
import { users } from '../users/users.tables';
import type { BaseContext, SessionUser } from '../rpc/context';

export async function createSessionToken(context: BaseContext, uid: string): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + context.platform.config.auth.sessionTtlSeconds;
  return sign({ sub: uid, exp }, context.platform.config.auth.jwtSecret, 'HS256');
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

/** Resolves the user from the session cookie, or `null` for guests, invalid sessions and disabled users. */
export async function readSessionUser(context: BaseContext): Promise<SessionUser | null> {
  const token = readCookie(context.reqHeaders.get('cookie'), context.platform.config.auth.cookieName);
  if (!token) return null;

  let uid: unknown;
  try {
    ({ sub: uid } = await verify(token, context.platform.config.auth.jwtSecret, 'HS256'));
  } catch {
    return null;
  }
  if (typeof uid !== 'string') return null;

  const [user] = await context.db
    .select({ id: users.id, email: users.email, displayName: users.displayName, role: users.role })
    .from(users)
    .where(and(eq(users.id, uid), isNull(users.disabledAt)))
    .limit(1);

  return user ?? null;
}

function readCookie(header: string | null, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return value.join('=');
  }
  return undefined;
}
