import { pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core';
import { baseColumns } from '../db/columns';

export const users = pgTable(
  'users',
  {
    ...baseColumns(),
    /** Stored lower case. */
    email: text('email').notNull(),
    displayName: text('display_name').notNull(),
    passwordHash: text('password_hash').notNull(),
  },
  (t) => [uniqueIndex('users_email_idx').on(t.email)]
);

export type UserRow = typeof users.$inferSelect;
