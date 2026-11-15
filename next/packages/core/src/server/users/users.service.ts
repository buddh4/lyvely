import { eq, sql } from 'drizzle-orm';
import type { CalendarPreferences } from '@/shared';
import { toAvatarModel } from '../avatars/avatars.service';
import type { Db } from '../db/database';
import type { SessionUser } from '../rpc/context';
import { users, type UserRow } from './users.tables';

/** Emails are stored lower case; pass any casing. */
export async function findUserByEmail(db: Db, email: string): Promise<UserRow | undefined> {
  const [user] = await db.select().from(users).where(eq(users.email, email.toLowerCase())).limit(1);
  return user;
}

export function toSessionUser(user: UserRow): SessionUser {
  return { id: user.id, email: user.email, displayName: user.displayName, role: user.role };
}

/** What the signed-in user can see and change about their own account. */
export function toAccountModel(user: UserRow) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    locale: user.locale,
    timezone: user.timezone,
    settings: user.settings,
    avatar: toAvatarModel(user.id, user.avatarUpdatedAt),
    role: user.role,
    createdAt: user.createdAt,
  };
}

export type AccountModel = ReturnType<typeof toAccountModel>;

export async function findAccount(db: Db, uid: string): Promise<AccountModel | undefined> {
  const [user] = await db.select().from(users).where(eq(users.id, uid)).limit(1);
  return user && toAccountModel(user);
}

/** Changes the given account fields. Calendar preferences are merged, so one of them can change alone. */
export async function updateAccount(
  db: Db,
  uid: string,
  input: { locale?: string; timezone?: string; calendar?: CalendarPreferences }
): Promise<AccountModel | undefined> {
  const [user] = await db
    .update(users)
    .set({
      ...(input.locale ? { locale: input.locale } : {}),
      ...(input.timezone ? { timezone: input.timezone } : {}),
      ...(input.calendar
        ? { settings: sql`jsonb_set(${users.settings}, '{calendar}', coalesce(${users.settings} -> 'calendar', '{}'::jsonb) || ${JSON.stringify(input.calendar)}::jsonb)` }
        : {}),
    })
    .where(eq(users.id, uid))
    .returning();
  return user && toAccountModel(user);
}
