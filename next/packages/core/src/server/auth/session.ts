import { eq } from 'drizzle-orm';
import { sign, verify } from 'hono/jwt';
import { users } from '../users/users.tables';
import type { BaseContext, SessionUser } from '../rpc/context';

export async function createSessionToken(context: BaseContext, uid: string): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + context.platform.config.auth.sessionTtlSeconds;
  return sign({ sub: uid, exp }, context.platform.config.auth.jwtSecret, 'HS256');
}

export function setSessionCookie(context: BaseContext, token: string) {
  const { cookieName, cookieSecure, sessionTtlSeconds } = context.platform.config.auth;
  const secure = cookieSecure ? '; Secure' : '';
  context.resHeaders?.append(
    'Set-Cookie',
    `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${sessionTtlSeconds}${secure}`
  );
}

export function clearSessionCookie(context: BaseContext) {
  context.resHeaders?.append(
    'Set-Cookie',
    `${context.platform.config.auth.cookieName}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
}

/** Resolves the user from the session cookie, or `null` for guests and invalid sessions. */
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
    .select({ id: users.id, email: users.email, displayName: users.displayName })
    .from(users)
    .where(eq(users.id, uid))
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
