import { index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { baseColumns } from '../db/columns';
import { users } from '../users/users.tables';

/** The current one-time code of a user for a purpose; a new code replaces the previous one. */
export const userOtps = pgTable(
  'user_otps',
  {
    ...baseColumns(),
    uid: uuid('uid')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    purpose: text('purpose').notNull(),
    codeHash: text('code_hash').notNull(),
    attempts: integer('attempts').notNull().default(0),
    issuedAt: timestamp('issued_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex('user_otps_uid_purpose_idx').on(t.uid, t.purpose),
    index('user_otps_expires_at_idx').on(t.expiresAt),
  ]
);
