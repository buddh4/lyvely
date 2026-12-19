import { revokeUserSessions } from '../auth/session';
import { asc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { hasPermissionRole, type CalendarPreferences, type UserGlobalRole } from '@/shared';
import { fail, ok, type Result } from '../common/result';
import { toAvatarModel } from '../avatars/avatars.service';
import type { Db } from '../db/database';
import { crudTransaction } from '../db/table-crud';
import type { LyvelyPlatform } from '../platform/platform';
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
    description: user.description,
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
  platform: LyvelyPlatform,
  uid: string,
  input: {
    displayName?: string;
    description?: string | null;
    locale?: string;
    timezone?: string;
    calendar?: CalendarPreferences;
  }
): Promise<AccountModel | undefined> {
  const user = await crudTransaction(db, platform, ({ crud }) =>
    crud.update(users, uid, {
      displayName: input.displayName,
      description: input.description,
      ...(input.locale ? { locale: input.locale } : {}),
      ...(input.timezone ? { timezone: input.timezone } : {}),
      ...(input.calendar
        ? {
            settings: sql`jsonb_set(${users.settings}, '{calendar}', coalesce(${users.settings} -> 'calendar', '{}'::jsonb) || ${JSON.stringify(input.calendar)}::jsonb)`,
          }
        : {}),
    })
  );
  return user && toAccountModel(user);
}

/** Gives the configured admins the global role `admin`, e.g. on start. Emails without an account are skipped. */
export async function promoteAdmins(db: Db, emails: readonly string[]): Promise<void> {
  if (!emails.length) return;
  await db
    .update(users)
    .set({ role: 'admin' })
    .where(
      inArray(
        users.email,
        emails.map((email) => email.toLowerCase())
      )
    );
}

/** A user as admins see it in the user list. */
export function toUserAdminModel(user: UserRow) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    emailVerified: !!user.emailVerifiedAt,
    disabled: !!user.disabledAt,
    createdAt: user.createdAt,
  };
}

/** Users by registration date, optionally only those whose email or name contains `query`. */
export async function listUsers(
  db: Db,
  options: { query?: string; limit: number; offset: number }
) {
  const pattern = options.query && `%${options.query.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const rows = await db
    .select()
    .from(users)
    .where(pattern ? or(ilike(users.email, pattern), ilike(users.displayName, pattern)) : undefined)
    .orderBy(asc(users.createdAt), asc(users.id))
    .limit(options.limit)
    .offset(options.offset);
  return rows.map(toUserAdminModel);
}

export type UserChangeFailure = 'not_found' | 'self' | 'forbidden';

/**
 * Changes another user's global role or disables their account. Nobody changes their own account this way, or a user
 * with a higher role than their own, so admins can't lock themselves out and moderators can't change admins.
 */
export async function changeUser(
  db: Db,
  platform: LyvelyPlatform,
  actor: { id: string; role: UserGlobalRole },
  uid: string,
  change: { role?: UserGlobalRole; disabled?: boolean }
): Promise<
  Result<
    { user: ReturnType<typeof toUserAdminModel>; revokedSessionIds: string[] },
    UserChangeFailure
  >
> {
  if (uid === actor.id) return fail('self');
  return crudTransaction(db, platform, async ({ tx, crud }) => {
    const [user] = await tx.select().from(users).where(eq(users.id, uid)).for('update');
    if (!user) return fail('not_found');
    if (!hasPermissionRole('global', actor.role, user.role)) return fail('forbidden');
    if (change.role && !hasPermissionRole('global', actor.role, change.role)) {
      return fail('forbidden');
    }

    const updated = await crud.update(users, uid, {
      ...(change.role ? { role: change.role } : {}),
      ...(change.disabled === undefined
        ? {}
        : { disabledAt: change.disabled ? (user.disabledAt ?? new Date()) : null }),
    });
    const revokedSessionIds = change.disabled ? await revokeUserSessions(tx, uid) : [];
    return ok({ user: toUserAdminModel(updated!), revokedSessionIds });
  });
}
