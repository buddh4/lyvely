import { pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { baseColumns } from '../db/columns';

export const users = pgTable(
  'users',
  {
    ...baseColumns(),
    /** Stored lower case. */
    email: text('email').notNull(),
    displayName: text('display_name').notNull(),
    passwordHash: text('password_hash').notNull(),
    emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
  },
  (t) => [uniqueIndex('users_email_idx').on(t.email)]
);

export type UserRow = typeof users.$inferSelect;
