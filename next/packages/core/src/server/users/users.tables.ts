import { sql } from 'drizzle-orm';
import { check, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import type { CalendarPreferences, UserGlobalRole } from '@/shared';
import { baseColumns } from '../db/columns';

export interface UserSettings {
  calendar?: CalendarPreferences;
}

export const users = pgTable(
  'users',
  {
    ...baseColumns(),
    /** Stored lower case. */
    email: text('email').notNull(),
    displayName: text('display_name').notNull(),
    description: text('description'),
    passwordHash: text('password_hash').notNull(),
    emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
    /** Preferred language, e.g. `de`. Clients use the browser's if unset. */
    /** Role on the whole platform, see `GLOBAL_ROLES`. There is no screen for it yet. */
    role: text('role').$type<UserGlobalRole>().notNull().default('user'),
    /** Set while an admin disabled the account: the user can't sign in, and their sessions stop working. */
    disabledAt: timestamp('disabled_at', { withTimezone: true }),
    locale: text('locale'),
    timezone: text('timezone'),
    settings: jsonb('settings').$type<UserSettings>().notNull().default({}),
    /** Type of the uploaded avatar image, see `setAvatar`. */
    avatarType: text('avatar_type'),
    avatarUpdatedAt: timestamp('avatar_updated_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('users_email_idx').on(t.email),
    check('users_email_lowercase', sql`${t.email} = lower(${t.email})`),
  ]
);

export type UserRow = typeof users.$inferSelect;

/**
 * Audit columns tracking which user created and last updated a row.
 * `tableCrud` populates them automatically from `currentActor()` when not explicitly provided.
 */
export const auditColumns = () => ({
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
});
