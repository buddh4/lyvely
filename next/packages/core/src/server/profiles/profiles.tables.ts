import { index, jsonb, pgTable, smallint, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { baseColumns } from '../db/columns';
import { users } from '../users/users.tables';
import type { MembershipRole, ProfileRole } from '@/shared';

export type ProfileType = 'user' | 'group';

/** Per-profile overrides of registered permissions and features, keyed by their ids. */
export interface ProfileSettings {
  permissions?: Record<string, ProfileRole>;
  features?: Record<string, boolean>;
}

export const profiles = pgTable(
  'profiles',
  {
    ...baseColumns(),
    name: text('name').notNull(),
    handle: text('handle').notNull(),
    type: text('type').$type<ProfileType>().notNull(),
    /** Role level that may see the profile, see `roleLevel()`. */
    visibility: smallint('visibility').notNull(),
    settings: jsonb('settings').$type<ProfileSettings>().notNull().default({}),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id),
  },
  (t) => [uniqueIndex('profiles_handle_idx').on(t.handle)]
);

/** Columns of every table whose rows belong to a profile. */
export const profileColumns = () => ({
  ...baseColumns(),
  pid: uuid('pid')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
});

export const memberships = pgTable(
  'memberships',
  {
    ...profileColumns(),
    uid: uuid('uid')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').$type<MembershipRole>().notNull(),
  },
  (t) => [uniqueIndex('memberships_pid_uid_idx').on(t.pid, t.uid), index('memberships_uid_idx').on(t.uid)]
);

export type ProfileRow = typeof profiles.$inferSelect;
export type MembershipRow = typeof memberships.$inferSelect;
