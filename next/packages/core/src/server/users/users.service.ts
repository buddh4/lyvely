import { eq } from 'drizzle-orm';
import type { Db } from '../db/database';
import type { SessionUser } from '../rpc/context';
import { users, type UserRow } from './users.tables';

/** Emails are stored lower case; pass any casing. */
export async function findUserByEmail(db: Db, email: string): Promise<UserRow | undefined> {
  const [user] = await db.select().from(users).where(eq(users.email, email.toLowerCase())).limit(1);
  return user;
}

export function toSessionUser(user: UserRow): SessionUser {
  return { id: user.id, email: user.email, displayName: user.displayName };
}
